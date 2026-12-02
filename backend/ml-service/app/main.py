from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routes.prediction import router as prediction_router

app = FastAPI(
    title="Wallet Risk Analyzer — ML Microservice",
    description=(
        "Python FastAPI service for behavioral feature extraction, Elliptic Bitcoin transaction-level "
        "inference, and compatible wallet-level ML prediction."
    ),
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

app.include_router(prediction_router)


@app.get("/")
def root():
    return {
        "service": "Wallet Risk Analyzer ML Service",
        "docs": "/docs",
        "health": "/health",
    }
