"""
Motor de Planes y Límites de Uso — LegalProp AI.

Reglas de negocio:
- Invitado (sin cuenta):
  * 5 consultas/día (por IP anonimizada)
  * Sin subida de archivos propios
  * Sin exportación de borradores (.docx/.pdf/.txt)
  * Motores permitidos: Auto y Gemini
- Cuenta Gratis (`plan = "free"`):
  * 15 consultas/día
  * Hasta 4 documentos privados activos
  * Motores permitidos: Auto, Gemini y NVIDIA Nemotron (máx. 2 consultas/día)
  * Sin exportación de borradores (.docx/.pdf/.txt)
- Plan Pro (`plan = "pro"`, $55.900 COP / 30 días vía Wompi, o cuenta master):
  * Consultas ilimitadas (sujetas a rate-limit anti-abuso)
  * Hasta 50 documentos privados activos
  * Exportación ilimitada de borradores (.docx, .pdf, .txt)
  * Todos los motores Multi-IA sin límites diarios (Auto, Gemini, Grok, Nemotron)
"""

from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional
from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from app.core.config import settings
from app.models.db_models import DocumentRecord, UsageDaily, User

PLAN_CONFIG: Dict[str, Dict[str, Any]] = {
    "guest": {
        "label": "Invitado",
        "queries_per_day": 5,
        "nemotron_per_day": 0,
        "max_documents": 0,
        "can_upload_documents": False,
        "can_export_drafts": False,
        "allowed_providers": ["auto", "gemini"],
    },
    "free": {
        "label": "Plan Gratis",
        "queries_per_day": 15,
        "nemotron_per_day": 2,
        "max_documents": 4,
        "can_upload_documents": True,
        "can_export_drafts": False,
        "allowed_providers": ["auto", "gemini", "nemotron"],
    },
    "pro": {
        "label": "LegalProp Pro",
        "queries_per_day": None,  # Ilimitado
        "nemotron_per_day": None,  # Ilimitado
        "max_documents": 50,
        "can_upload_documents": True,
        "can_export_drafts": True,
        "allowed_providers": ["auto", "gemini", "grok", "nemotron"],
    },
}


def today_colombia_str() -> str:
    """Fecha actual en hora Colombia (UTC-5) en formato YYYY-MM-DD."""
    return (datetime.utcnow() - timedelta(hours=5)).strftime("%Y-%m-%d")


def is_user_pro(user: Optional[User]) -> bool:
    """Determina si el usuario tiene acceso Pro activo (o rol master)."""
    if not user:
        return False
    if getattr(user, "role", None) == "master":
        return True
    if getattr(user, "plan", "free") != "pro":
        return False
    expires = getattr(user, "plan_expires_at", None)
    if expires is None:
        return True
    return expires > datetime.utcnow()


def resolve_user_tier(user: Optional[User]) -> str:
    if not user:
        return "guest"
    return "pro" if is_user_pro(user) else "free"


def _subject_key(user: Optional[User], ip_hash: Optional[str]) -> str:
    if user:
        return f"user:{user.id}"
    return f"guest:{ip_hash or 'unknown'}"


def _get_or_create_daily_usage(db: Session, subject_key: str, day_str: str) -> UsageDaily:
    row = (
        db.query(UsageDaily)
        .filter(UsageDaily.subject_key == subject_key, UsageDaily.usage_date == day_str)
        .first()
    )
    if row is None:
        row = UsageDaily(
            subject_key=subject_key,
            usage_date=day_str,
            queries_count=0,
            nemotron_queries_count=0,
        )
        db.add(row)
        db.flush()
    return row


def get_plan_status(
    db: Session,
    user: Optional[User],
    ip_hash: Optional[str],
) -> Dict[str, Any]:
    """Construye el estado completo de plan, consumo diario y beneficios para el frontend."""
    tier = resolve_user_tier(user)
    cfg = PLAN_CONFIG[tier]
    day_str = today_colombia_str()
    subj = _subject_key(user, ip_hash)

    usage = (
        db.query(UsageDaily)
        .filter(UsageDaily.subject_key == subj, UsageDaily.usage_date == day_str)
        .first()
    )
    queries_today = usage.queries_count if usage else 0
    nemotron_today = usage.nemotron_queries_count if usage else 0

    docs_count = 0
    if user:
        docs_count = (
            db.query(DocumentRecord)
            .filter(
                DocumentRecord.owner_id == user.id,
                DocumentRecord.is_public == False,  # noqa: E712
            )
            .count()
        )

    plan_expires = getattr(user, "plan_expires_at", None) if (user and tier == "pro") else None
    days_remaining: Optional[int] = None
    if plan_expires is not None:
        delta = plan_expires - datetime.utcnow()
        days_remaining = max(0, delta.days + (1 if delta.seconds > 0 else 0))

    return {
        "tier": tier,
        "label": cfg["label"],
        "is_pro": tier == "pro",
        "plan_expires_at": plan_expires.isoformat() + "Z" if plan_expires else None,
        "days_remaining": days_remaining,
        "usage_date": day_str,
        "queries_today": queries_today,
        "queries_limit": cfg["queries_per_day"],
        "nemotron_today": nemotron_today,
        "nemotron_limit": cfg["nemotron_per_day"],
        "documents_count": docs_count,
        "documents_limit": cfg["max_documents"],
        "can_upload_documents": cfg["can_upload_documents"],
        "can_export_drafts": cfg["can_export_drafts"],
        "allowed_providers": list(cfg["allowed_providers"]),
        "pro_plan": {
            "code": "pro_monthly",
            "name": "LegalProp Pro",
            "price_cop": settings.PRO_PLAN_PRICE_COP,
            "duration_days": settings.PRO_PLAN_DURATION_DAYS,
            "currency": "COP",
            "wompi_configured": settings.is_wompi_configured,
            "wompi_sandbox": settings.wompi_is_sandbox,
        },
    }


def check_and_consume_chat_quota(
    db: Session,
    user: Optional[User],
    ip_hash: Optional[str],
    requested_provider: str = "auto",
    enforce_in_test: bool = False,
) -> None:
    """
    Valida acceso al motor IA solicitado y cuota diaria antes de ejecutar la consulta,
    consumiendo 1 crédito diario cuando procede.
    """
    if settings.ENVIRONMENT == "test" and not enforce_in_test:
        return

    tier = resolve_user_tier(user)
    cfg = PLAN_CONFIG[tier]
    provider = (requested_provider or "auto").lower()

    # 1. Validar acceso al motor IA elegido
    if provider not in cfg["allowed_providers"]:
        if tier == "guest":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"El motor '{provider.upper()}' no está disponible en modo Invitado. "
                    "Crea una cuenta gratis (incluye 2 pruebas diarias de Nemotron) o activa LegalProp Pro ($55.900 COP/mes)."
                ),
            )
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"El motor '{provider.upper()}' está disponible exclusivamente en LegalProp Pro ($55.900 COP / 30 días)."
            ),
        )

    day_str = today_colombia_str()
    subj = _subject_key(user, ip_hash)
    usage = _get_or_create_daily_usage(db, subj, day_str)

    # 2. Validar cuota diaria general
    q_limit = cfg["queries_per_day"]
    if q_limit is not None and usage.queries_count >= q_limit:
        if tier == "guest":
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail=(
                    f"Alcanzaste el límite de {q_limit} consultas diarias para invitados. "
                    "Crea una cuenta gratis para tener 15 consultas/día y subir hasta 4 archivos, o activa LegalProp Pro ($55.900 COP/mes)."
                ),
            )
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"Alcanzaste tu límite de {q_limit} consultas diarias del Plan Gratis. "
                "Activa LegalProp Pro ($55.900 COP / 30 días) para consultas ilimitadas, 50 documentos y todos los motores de IA."
            ),
        )

    # 3. Validar cuota diaria específica de NVIDIA Nemotron en Plan Gratis (2/día)
    n_limit = cfg["nemotron_per_day"]
    if provider == "nemotron" and n_limit is not None and usage.nemotron_queries_count >= n_limit:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"Usaste tus {n_limit} consultas diarias gratuitas con NVIDIA Nemotron. "
                "Puedes continuar hoy con Gemini o activar LegalProp Pro ($55.900 COP / 30 días) para usar Nemotron y Grok sin límites."
            ),
        )

    # 4. Consumir cuota de forma persistente
    usage.queries_count += 1
    if provider == "nemotron":
        usage.nemotron_queries_count += 1
    usage.updated_at = datetime.utcnow()
    db.commit()


def check_document_upload_allowed(
    db: Session,
    user: Optional[User],
    is_public_master: bool = False,
    enforce_in_test: bool = False,
) -> None:
    """Valida si el usuario puede subir/ingestar un nuevo documento privado."""
    if is_public_master:
        return
    if settings.ENVIRONMENT == "test" and not enforce_in_test:
        return

    tier = resolve_user_tier(user)
    cfg = PLAN_CONFIG[tier]

    if not cfg["can_upload_documents"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Los usuarios invitados no pueden subir archivos. "
                "Crea una cuenta gratis para analizar hasta 4 documentos o activa LegalProp Pro ($55.900 COP/mes) para subir hasta 50."
            ),
        )

    max_docs = cfg["max_documents"]
    if user and max_docs is not None:
        current_count = (
            db.query(DocumentRecord)
            .filter(
                DocumentRecord.owner_id == user.id,
                DocumentRecord.is_public == False,  # noqa: E712
            )
            .count()
        )
        if current_count >= max_docs:
            if tier == "free":
                raise HTTPException(
                    status_code=status.HTTP_402_PAYMENT_REQUIRED,
                    detail=(
                        f"Alcanzaste el límite de {max_docs} documentos privados del Plan Gratis. "
                        "Elimina un archivo antiguo o activa LegalProp Pro ($55.900 COP / 30 días) para subir hasta 50 documentos."
                    ),
                )
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail=f"Alcanzaste el límite de {max_docs} documentos privados activos en tu cuenta.",
            )


def check_draft_export_allowed(
    user: Optional[User],
    enforce_in_test: bool = False,
) -> None:
    """Valida si el usuario tiene permiso para descargar borradores (.docx, .pdf, .txt)."""
    if settings.ENVIRONMENT == "test" and not enforce_in_test:
        return

    tier = resolve_user_tier(user)
    cfg = PLAN_CONFIG[tier]
    if not cfg["can_export_drafts"]:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                "La descarga de borradores editables (.docx, .pdf y .txt) está incluida en LegalProp Pro ($55.900 COP / 30 días)."
            ),
        )
