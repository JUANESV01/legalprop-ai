from datetime import datetime
from fastapi import APIRouter
from app.core.config import settings
from app.db.database import DB_ENGINE_NAME
from app.services.ai_orchestrator import ai_orchestrator
from app.services.rag_engine import rag_engine

router = APIRouter()


@router.get("", summary="Estado de Salud del Backend y Servicios")
@router.get("/", include_in_schema=False)
def health_check():
    stats = rag_engine.get_collection_stats()
    providers = ai_orchestrator.get_available_providers()

    # En producción minimizar detalles internos de infraestructura (sin motor de BD ni nombres internos)
    if settings.ENVIRONMENT == "production":
        return {
            "status": "healthy",
            "timestamp": datetime.utcnow().isoformat(),
            "service": settings.PROJECT_NAME,
            "version": settings.VERSION,
            "corpus_ready": stats.get("total_chunks", 0) > 0,
            "gemini_api_configured": settings.is_gemini_configured,
            "xai_api_configured": settings.is_xai_configured,
            "nvidia_api_configured": settings.is_nvidia_configured,
            "wompi_configured": settings.is_wompi_configured,
            "ai_providers": {
                k: {"enabled": bool(v.get("enabled")), "label": v.get("label", k)}
                for k, v in providers.items()
            },
            "vector_store": {
                "total_chunks": stats.get("total_chunks", 0),
                "status": stats.get("status", "ready"),
            },
        }

    return {
        "status": "healthy",
        "timestamp": datetime.utcnow().isoformat(),
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "environment": settings.ENVIRONMENT,
        "database_engine": DB_ENGINE_NAME,
        "gemini_api_configured": settings.is_gemini_configured,
        "gemini_model": settings.GEMINI_MODEL,
        "xai_api_configured": settings.is_xai_configured,
        "xai_model": settings.XAI_MODEL,
        "nvidia_api_configured": settings.is_nvidia_configured,
        "nvidia_model": settings.NVIDIA_MODEL,
        "wompi_configured": settings.is_wompi_configured,
        "wompi_sandbox": settings.wompi_is_sandbox,
        "ai_providers": providers,
        "features": {
            "sse_streaming": True,
            "async_streaming": True,
            "multi_ai_providers": ["auto", "gemini", "grok", "nemotron"],
            "wompi_billing": True,
            "jwt_auth": True,
            "pdf_export": True,
            "ipc_calculator": True,
            "web_grounding": True,
            "multi_format_docs": ["pdf", "docx", "xlsx", "odt", "txt", "md", "png", "jpg", "webp"],
        },
        "vector_store": stats,
    }
