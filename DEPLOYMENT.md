# Wallet Risk Analyzer — Production Deployment Guide

## Architecture Overview

```
React + Vite Frontend (Vercel)
        │  HTTPS (VITE_API_BASE_URL)
        ▼
Node.js + Express Backend (Render / Docker)
   ├── MongoDB Atlas (MONGODB_URI)
   ├── Blockchain Provider API (ETHERSCAN_API_KEY / ALCHEMY_API_KEY)
   ├── Optional LLM Provider (AI_PROVIDER / AI_API_KEY / AI_MODEL)
   └── Python FastAPI ML Service (Render / Docker) via ML_SERVICE_URL + X-ML-Internal-Key
```

## Exact Local Run Commands

### 1. Backend API (Node.js + Express)
```powershell
cd backend
copy .env.example .env   # Configure MONGODB_URI, JWT_SECRET, etc.
npm install
npm run dev              # Runs on http://localhost:5000
```

### 2. Python FastAPI ML Service
```powershell
cd backend\ml-service
copy .env.example .env
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

### 3. React + Vite Frontend
```powershell
# From repository root
copy .env.example .env   # Set VITE_API_BASE_URL=http://localhost:5000 for live mode
npm install
npm run dev              # Runs on http://localhost:5173
```

## Configured Rate Limits

| Scope | Env Variables | Default Limit | Keying |
| --- | --- | --- | --- |
| General `/api/*` (excludes health probes) | `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS` | 150 / 15 min | Client IP |
| Auth (`/api/auth/register`, `/login`, `/change-password`) | `AUTH_RATE_LIMIT_WINDOW_MS`, `AUTH_RATE_LIMIT_MAX_REQUESTS` | 20 / 15 min | Client IP |
| Wallet & Contract Analysis / Comparison / ML Train | `ANALYSIS_RATE_LIMIT_WINDOW_MS`, `ANALYSIS_RATE_LIMIT_MAX_REQUESTS` | 30 / 15 min | User ID or IP |
| Report Generation / Regeneration / PDF Download | `REPORT_RATE_LIMIT_WINDOW_MS`, `REPORT_RATE_LIMIT_MAX_REQUESTS` | 20 / 15 min | User ID or IP |
| AI Investigation Assistant | `AI_RATE_LIMIT_WINDOW_MS`, `AI_RATE_LIMIT_MAX_REQUESTS` | 30 / 15 min | User ID or IP |
| Evidence Integrity Verification | `EVIDENCE_VERIFY_RATE_LIMIT_WINDOW_MS`, `EVIDENCE_VERIFY_RATE_LIMIT_MAX_REQUESTS` | 60 / 15 min | Client IP |

> **Scaling Note**: In-memory rate-limit counters work cleanly for a single backend instance. When horizontally scaling to multiple replicas, attach a shared Redis store (e.g., `rate-limit-redis`).

## Health Endpoints

| Endpoint | Purpose | HTTP Status |
| --- | --- | --- |
| `GET /api/health/live` | Process liveness probe | `200` when running |
| `GET /api/health/ready` | Readiness probe (MongoDB connected) | `200` connected, `503` disconnected |
| `GET /api/health` | Independent dependency summary (`application`, `database`, `blockchainProvider`, `mlService`) | `200` when DB connected (`status`: `healthy` or `degraded`), `503` when DB disconnected |
| `GET {ML_SERVICE_URL}/health` | ML service & loaded model artifact status | `200` (`status`: `ok` or `degraded` if load errors exist) |

## Deployment Steps

### Frontend (Vercel)
1. Import repository with root directory `.`.
2. `vercel.json` is preconfigured with `npm run build`, output directory `dist`, SPA fallback rewrite, and security headers.
3. Set `VITE_API_BASE_URL` to your deployed backend HTTPS URL (no trailing slash). **Never put secrets in `VITE_*` variables.**

### Backend & ML Service (Render Blueprint)
1. Connect repository in Render and use `render.yaml` Blueprint.
2. Fill in secret env vars (`sync: false`):
   - **Backend**: `MONGODB_URI`, `FRONTEND_URL` (exact Vercel origin, comma-separated if multiple, no wildcard `*` or localhost), `ETHERSCAN_API_KEY` or `ALCHEMY_API_KEY`, `ML_SERVICE_URL`, `ML_INTERNAL_API_KEY` (matching ML service), `ML_ADMIN_API_KEY` (matching ML service), optional `AI_*`.
   - **ML Service**: `ML_ALLOWED_ORIGINS` (exact backend origin), `ML_INTERNAL_API_KEY`, `ML_ADMIN_API_KEY`, `ML_ALLOWED_DATA_DIR` (if training enabled).
3. Verify `GET /api/health`, `GET /api/health/ready`, and `{ML_SERVICE_URL}/health` after deployment.

## Test Commands
```powershell
# Frontend typecheck & production build
npm run lint
npm run build

# Backend Jest suite (uses isolated mongodb-memory-server)
npm --prefix backend test

# Python ML Pytest suite
.\backend\ml-service\.venv\Scripts\python.exe -m pytest backend\ml-service\tests -q
```
