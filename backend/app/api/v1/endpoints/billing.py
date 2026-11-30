"""
Controlador REST de Planes, Cuotas y Pagos Wompi Colombia.

Endpoints:
- GET  /api/v1/billing/plan               -> Estado del plan actual, cuotas usadas hoy y oferta Pro ($55.900 COP)
- POST /api/v1/billing/checkout           -> Genera sesión firmada Wompi Web Checkout (PSE, Nequi, Bancolombia, Tarjeta)
- POST /api/v1/billing/verify-transaction -> Confirma en vivo un `transaction_id` al volver de Wompi
- POST /api/v1/billing/wompi/webhook      -> Webhook oficial firmado SHA-256 de Wompi (`transaction.updated`)
- GET  /api/v1/billing/payments           -> Historial de pagos del usuario autenticado
"""

import logging
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.rate_limiter import get_trusted_client_ip, rate_limiter
from app.core.security import anonymize_client_ip, get_current_user, get_optional_user
from app.db.database import get_db
from app.models.db_models import PaymentTransaction, User
from app.services.plan_service import get_plan_status
from app.services.wompi_service import (
    apply_wompi_transaction_update,
    create_pro_checkout_session,
    fetch_wompi_transaction,
    verify_wompi_webhook_signature,
)

logger = logging.getLogger(__name__)
router = APIRouter()


class CheckoutRequest(BaseModel):
    redirect_url: Optional[str] = Field(None, max_length=500)


class VerifyTransactionRequest(BaseModel):
    transaction_id: str = Field(..., min_length=4, max_length=120)


@router.get("/plan", summary="Consultar plan actual, límites diarios y oferta LegalProp Pro")
def get_my_plan_status(
    request: Request,
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    ip_hash = anonymize_client_ip(request)
    return get_plan_status(db=db, user=current_user, ip_hash=ip_hash)


@router.post("/checkout", summary="Iniciar pago de LegalProp Pro ($55.900 COP / 30 días) con Wompi")
def create_wompi_checkout(
    payload: CheckoutRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rate_limiter.check(f"billing:checkout:u:{current_user.id}", limit=10, window_seconds=60)

    if not settings.is_wompi_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "La pasarela de pagos Wompi aún no tiene sus llaves configuradas en el servidor "
                "(WOMPI_PUBLIC_KEY y WOMPI_INTEGRITY_SECRET)."
            ),
        )

    redirect = payload.redirect_url
    if redirect and not (redirect.startswith("https://legalprop.site") or redirect.startswith("http://localhost")):
        redirect = settings.WOMPI_REDIRECT_URL

    return create_pro_checkout_session(db=db, user=current_user, redirect_url=redirect)


@router.post("/verify-transaction", summary="Verificar transacción Wompi al regresar del checkout")
async def verify_wompi_transaction(
    payload: VerifyTransactionRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rate_limiter.check(f"billing:verify:u:{current_user.id}", limit=15, window_seconds=60)

    try:
        tx_data = await fetch_wompi_transaction(payload.transaction_id)
    except Exception as exc:
        logger.error(f"Error consultando transacción Wompi {payload.transaction_id}: {exc}")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="No fue posible verificar la transacción con Wompi en este momento. Intenta en unos segundos.",
        )

    reference = (tx_data.get("reference") or "").strip()
    existing = db.query(PaymentTransaction).filter(PaymentTransaction.reference == reference).first()
    if not existing or existing.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="La transacción no pertenece a tu cuenta o no fue encontrada.",
        )

    payment, activated = apply_wompi_transaction_update(db=db, tx_data=tx_data, source="verify_redirect")
    ip_hash = anonymize_client_ip(request)
    db.refresh(current_user)
    plan_info = get_plan_status(db=db, user=current_user, ip_hash=ip_hash)

    return {
        "status": payment.status if payment else "UNKNOWN",
        "activated_pro": activated or plan_info["is_pro"],
        "reference": reference,
        "payment_method_type": payment.payment_method_type if payment else None,
        "plan": plan_info,
    }


@router.post("/wompi/webhook", summary="Webhook oficial de eventos Wompi Colombia")
async def wompi_webhook(
    request: Request,
    db: Session = Depends(get_db),
):
    client_ip = get_trusted_client_ip(request)
    rate_limiter.check(f"billing:webhook:{client_ip}", limit=60, window_seconds=60)

    try:
        event_body = await request.json()
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="JSON inválido.")

    header_checksum = request.headers.get("x-event-checksum")
    if not verify_wompi_webhook_signature(event_body, header_checksum=header_checksum):
        logger.warning("Webhook Wompi rechazado por firma inválida.")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Firma de evento inválida.")

    event_name = (event_body.get("event") or "").strip()
    if event_name != "transaction.updated":
        return {"received": True, "ignored_event": event_name}

    tx_data = (event_body.get("data") or {}).get("transaction") or {}
    payment, activated = apply_wompi_transaction_update(db=db, tx_data=tx_data, source="webhook")
    return {
        "received": True,
        "reference": payment.reference if payment else None,
        "status": payment.status if payment else None,
        "activated_pro": activated,
    }


@router.get("/payments", summary="Listar historial de pagos Wompi del usuario")
def list_my_payments(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(PaymentTransaction)
        .filter(PaymentTransaction.user_id == current_user.id)
        .order_by(PaymentTransaction.created_at.desc())
        .limit(20)
        .all()
    )
    return [
        {
            "id": r.id,
            "reference": r.reference,
            "wompi_transaction_id": r.wompi_transaction_id,
            "plan_code": r.plan_code,
            "amount_cop": r.amount_in_cents // 100,
            "currency": r.currency,
            "status": r.status,
            "payment_method_type": r.payment_method_type,
            "created_at": r.created_at,
            "approved_at": r.approved_at,
        }
        for r in rows
    ]
