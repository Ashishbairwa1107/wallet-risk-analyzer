import hmac
import logging
import os
import re
import uuid

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.routes.prediction import router as prediction_router
from app.routes.contract import router as contract_router
from app.routes.explain import router as explain_router
from app.routes.behavioral import router as behavioral_router
from app.routes.evaluation import router as evaluation_router

logger = logging.getLogger("wra_ml_service")
if not logger.handlers:
    logging.basicConfig(
        level=os.getenv("LOG_LEVEL", "INFO").upper(),
        format='{"timestamp":"%(asctime)s","level":"%(levelname)s","service":"wallet-risk-analyzer-ml-service","message":"%(message)s"}',
    )

ENV_NAME = os.getenv("ENVIRONMENT", os.getenv("ENV", "development")).strip().lower()
IS_PRODUCTION = ENV_NAME == "production"
_REQUEST_ID_RE = re.compile(r"^[a-zA-Z0-9._-]{8,64}$")

_raw_origins = os.getenv("ML_ALLOWED_ORIGINS", "").strip()
if _raw_origins:
    ALLOWED_ORIGINS = [o.strip() for o in _raw_origins.split(",") if o.strip() and o.strip() != "*"]
elif IS_PRODUCTION:
    ALLOWED_ORIGINS = []
else:
    ALLOWED_ORIGINS = [
        "http://localhost:5000",
        "http://127.0.0.1:5000",
    ]

_PUBLIC_PATHS = {"/", "/health", "/docs", "/redoc", "/openapi.json"}

app = FastAPI(
    title="Wallet Risk Analyzer — ML Microservice",
    description=(
        "Python FastAPI service for behavioral feature extraction, Elliptic Bitcoin transaction-level "
        "inference, compatible wallet-level ML prediction, and isolated smart contract ML analysis."
    ),
    version="1.1.0",
    docs_url=None if IS_PRODUCTION and os.getenv("ENABLE_ML_DOCS", "false").lower() != "true" else "/docs",
    redoc_url=None if IS_PRODUCTION and os.getenv("ENABLE_ML_DOCS", "false").lower() != "true" else "/redoc",
    openapi_url=None if IS_PRODUCTION and os.getenv("ENABLE_ML_DOCS", "false").lower() != "true" else "/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-Request-Id", "X-ML-Admin-Key", "X-ML-Internal-Key"],
)


@app.middleware("http")
async def security_and_correlation_middleware(request: Request, call_next):
    incoming_id = request.headers.get("x-request-id", "")
    request_id = incoming_id if _REQUEST_ID_RE.match(incoming_id) else str(uuid.uuid4())
    request.state.request_id = request_id

    # Optional internal service-to-service API key protection when configured
    internal_key = os.getenv("ML_INTERNAL_API_KEY", "").strip()
    if internal_key and request.url.path not in _PUBLIC_PATHS and request.method != "OPTIONS":
        provided_key = request.headers.get("x-ml-internal-key", "")
        if not provided_key or not hmac.compare_digest(provided_key, internal_key):
            return JSONResponse(
                status_code=401,
                content={
                    "success": False,
                    "detail": "Unauthorized: invalid or missing X-ML-Internal-Key header.",
                    "request_id": request_id,
                },
                headers={"X-Request-Id": request_id},
            )

    response = await call_next(request)
    response.headers["X-Request-Id"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    request_id = getattr(request.state, "request_id", None)
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "success": False,
            "detail": exc.detail,
            "message": exc.detail if isinstance(exc.detail, str) else "Request failed.",
            **({"request_id": request_id} if request_id else {}),
        },
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    request_id = getattr(request.state, "request_id", None)
    errors = [
        {"field": ".".join(str(loc) for loc in e.get("loc", [])), "message": e.get("msg", "Invalid value")}
        for e in exc.errors()
    ]
    return JSONResponse(
        status_code=422,
        content={
            "success": False,
            "detail": errors,
            "message": "Request validation failed.",
            **({"request_id": request_id} if request_id else {}),
        },
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    request_id = getattr(request.state, "request_id", None)
    logger.error("Unhandled ML service error request_id=%s path=%s err=%s", request_id, request.url.path, type(exc).__name__)
    return JSONResponse(
        status_code=500,
        content={
            "success": False,
            "detail": "An internal ML service error occurred.",
            "message": "An internal ML service error occurred.",
            **({"request_id": request_id} if request_id else {}),
        },
    )


app.include_router(prediction_router)
app.include_router(contract_router)
app.include_router(explain_router)
app.include_router(behavioral_router)
app.include_router(evaluation_router)


@app.get("/")
def root():
    return {
        "service": "Wallet Risk Analyzer ML Service",
        "health": "/health",
    }
