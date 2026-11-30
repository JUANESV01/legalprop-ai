"""
Integración oficial con Wompi Colombia (PSE, Nequi, Bancolombia, Tarjetas).

Implementa:
- Generación de firma de integridad SHA-256 oficial de Wompi Checkout:
  SHA256(f"{reference}{amount_in_cents}{currency}{WOMPI_INTEGRITY_SECRET}")
- Verificación criptográfica de webhooks `transaction.updated` (SHA-256 en tiempo constante).
- Consulta directa a la API de Wompi (`/v1/transactions/{id}`) para confirmar el estado
  inmediatamente cuando el usuario regresa del checkout.
- Activación idempotente de +30 días de LegalProp Pro ($55.900 COP).
"""

import hashlib
import hmac
import json
import logging
import uuid
from datetime import datetime, timedelta
from typing import Any, Dict, Optional, Tuple
from urllib.parse import urlencode
import httpx
from sqlalchemy.orm import Session
from app.core.config import settings
from app.models.db_models import AuditLog, PaymentTransaction, User

logger = logging.getLogger(__name__)


def build_integrity_signature(
    reference: str,
    amount_in_cents: int,
    currency: str = "COP",
    integrity_secret: Optional[str] = None,
) -> str:
    """Calcula la firma SHA-256 exigida por Wompi Web Checkout."""
    secret = (integrity_secret if integrity_secret is not None else settings.WOMPI_INTEGRITY_SECRET).strip()
    raw = f"{reference}{amount_in_cents}{currency}{secret}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _extract_dot_path(data: Dict[str, Any], path: str) -> str:
    cur: Any = data
    for key in path.split("."):
        if isinstance(cur, dict) and key in cur:
            cur = cur[key]
        else:
            return ""
    return "" if cur is None else str(cur)


def verify_wompi_webhook_signature(
    event_body: Dict[str, Any],
    header_checksum: Optional[str] = None,
    events_secret: Optional[str] = None,
) -> bool:
    """
    Valida la firma criptográfica oficial de los eventos de Wompi:
    concatena los valores de `signature.properties` sobre `data`, agrega `timestamp`
    y el secreto de eventos (`WOMPI_EVENTS_SECRET`), y compara el SHA-256 en tiempo constante.
    """
    secret = (events_secret if events_secret is not None else settings.WOMPI_EVENTS_SECRET).strip()
    if not secret:
        logger.warning("WOMPI_EVENTS_SECRET no está configurado; webhook rechazado por seguridad.")
        return False

    sig_obj = event_body.get("signature") or {}
    properties = sig_obj.get("properties") or []
    expected_checksum = (sig_obj.get("checksum") or header_checksum or "").strip().lower()
    timestamp = event_body.get("timestamp")
    data = event_body.get("data") or {}

    if not properties or not expected_checksum or timestamp is None:
        return False

    concat_parts = [_extract_dot_path(data, prop) for prop in properties]
    concat_parts.append(str(timestamp))
    concat_parts.append(secret)
    computed = hashlib.sha256("".join(concat_parts).encode("utf-8")).hexdigest().lower()
    return hmac.compare_digest(computed, expected_checksum)


def create_pro_checkout_session(
    db: Session,
    user: User,
    redirect_url: Optional[str] = None,
) -> Dict[str, Any]:
    """Crea una transacción PENDING en BD y retorna la URL firmada de Wompi Checkout."""
    amount_in_cents = int(settings.PRO_PLAN_PRICE_COP) * 100
    currency = "COP"
    reference = f"LP-PRO-{user.id[:8].upper()}-{uuid.uuid4().hex[:8].upper()}"

    tx = PaymentTransaction(
        user_id=user.id,
        reference=reference,
        plan_code="pro_monthly",
        amount_in_cents=amount_in_cents,
        currency=currency,
        status="PENDING",
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)

    final_redirect = (redirect_url or settings.WOMPI_REDIRECT_URL or "https://legalprop.site/chat/new").strip()
    integrity_sig = build_integrity_signature(reference, amount_in_cents, currency)

    params = {
        "public-key": settings.WOMPI_PUBLIC_KEY.strip(),
        "currency": currency,
        "amount-in-cents": str(amount_in_cents),
        "reference": reference,
        "signature:integrity": integrity_sig,
        "redirect-url": final_redirect,
        "customer-data:email": user.email,
        "customer-data:full-name": user.full_name,
    }
    checkout_url = f"https://checkout.wompi.co/p/?{urlencode(params)}"

    return {
        "transaction_record_id": tx.id,
        "reference": reference,
        "amount_in_cents": amount_in_cents,
        "price_cop": settings.PRO_PLAN_PRICE_COP,
        "currency": currency,
        "public_key": settings.WOMPI_PUBLIC_KEY.strip(),
        "integrity_signature": integrity_sig,
        "redirect_url": final_redirect,
        "checkout_url": checkout_url,
        "sandbox": settings.wompi_is_sandbox,
    }


async def fetch_wompi_transaction(transaction_id: str) -> Dict[str, Any]:
    """Consulta el estado oficial de una transacción directamente en la API de Wompi."""
    clean_id = (transaction_id or "").strip()
    if not clean_id:
        raise ValueError("ID de transacción Wompi vacío.")

    url = f"{settings.wompi_api_base_url}/transactions/{clean_id}"
    headers: Dict[str, str] = {}
    if settings.WOMPI_PRIVATE_KEY:
        headers["Authorization"] = f"Bearer {settings.WOMPI_PRIVATE_KEY.strip()}"

    async with httpx.AsyncClient(timeout=httpx.Timeout(15.0, connect=6.0)) as client:
        resp = await client.get(url, headers=headers)
        if resp.status_code != 200:
            raise RuntimeError(f"Wompi respondió HTTP {resp.status_code} al consultar la transacción.")
        payload = resp.json()
        return payload.get("data") or payload


def apply_wompi_transaction_update(
    db: Session,
    tx_data: Dict[str, Any],
    source: str = "webhook",
) -> Tuple[Optional[PaymentTransaction], bool]:
    """
    Actualiza el registro `PaymentTransaction` y activa +30 días de LegalProp Pro
    de manera 100% idempotente si la transacción fue APPROVED por el monto correcto.
    Retorna `(payment_record, activated_now)`.
    """
    reference = (tx_data.get("reference") or "").strip()
    wompi_id = (tx_data.get("id") or "").strip()
    tx_status = (tx_data.get("status") or "PENDING").strip().upper()
    amount_cents = int(tx_data.get("amount_in_cents") or 0)
    currency = (tx_data.get("currency") or "COP").strip().upper()
    payment_method = (tx_data.get("payment_method_type") or "").strip().upper() or None

    payment = None
    if reference:
        payment = db.query(PaymentTransaction).filter(PaymentTransaction.reference == reference).first()
    if payment is None and wompi_id:
        payment = (
            db.query(PaymentTransaction)
            .filter(PaymentTransaction.wompi_transaction_id == wompi_id)
            .first()
        )
    if payment is None:
        logger.warning(f"Evento Wompi ignorado: referencia '{reference}' / id '{wompi_id}' no encontrada.")
        return None, False

    already_approved = payment.status == "APPROVED" and payment.approved_at is not None
    payment.wompi_transaction_id = wompi_id or payment.wompi_transaction_id
    payment.payment_method_type = payment_method or payment.payment_method_type
    payment.raw_event_json = json.dumps(tx_data, ensure_ascii=False)[:4000]
    payment.updated_at = datetime.utcnow()

    if already_approved:
        db.commit()
        return payment, False

    min_expected_cents = int(settings.PRO_PLAN_PRICE_COP) * 100
    activated_now = False

    if tx_status == "APPROVED":
        if currency != "COP" or amount_cents < min_expected_cents:
            logger.error(
                f"Pago Wompi '{reference}' con monto/moneda inválido: {amount_cents} {currency} < {min_expected_cents} COP"
            )
            payment.status = "ERROR"
            db.commit()
            return payment, False

        payment.status = "APPROVED"
        payment.approved_at = datetime.utcnow()

        user = db.query(User).filter(User.id == payment.user_id).first()
        if user:
            now = datetime.utcnow()
            base_start = user.plan_expires_at if (user.plan == "pro" and user.plan_expires_at and user.plan_expires_at > now) else now
            user.plan = "pro"
            user.plan_expires_at = base_start + timedelta(days=int(settings.PRO_PLAN_DURATION_DAYS))
            db.add(
                AuditLog(
                    user_id=user.id,
                    action="PRO_PLAN_ACTIVATED",
                    status="SUCCESS",
                    details=(
                        f"Wompi ({source}) ref={reference} | {payment_method or 'WOMPI'} | "
                        f"${amount_cents // 100:,} COP | vence {user.plan_expires_at.strftime('%Y-%m-%d')}"
                    ),
                )
            )
            activated_now = True
    elif tx_status in ("DECLINED", "VOIDED", "ERROR"):
        payment.status = tx_status

    db.commit()
    db.refresh(payment)
    return payment, activated_now
