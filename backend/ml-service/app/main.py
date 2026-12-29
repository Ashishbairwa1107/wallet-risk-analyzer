from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routes.prediction import router as prediction_router
from app.routes.contract import router as contract_router
from app.routes.explain import router as explain_router
from app.routes.behavioral import router as behavioral_router
from app.routes.evaluation import router as evaluation_router

app = FastAPI(
    title="Wallet Risk Analyzer — ML Microservice",
    description=(
        "Python FastAPI service for behavioral feature extraction, Elliptic Bitcoin transaction-level "
        "inference, compatible wallet-level ML prediction, and isolated smart contract ML analysis."
    ),
    version="1.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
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
        "docs": "/docs",
        "health": "/health",
    }
