# Wallet Risk Analyzer — Backend & ML Service

**Project Title:** Blockchain-Based Suspicious Wallet Detection Using Machine Learning  
**Tagline:** *Analyze. Detect. Understand Blockchain Wallet Risks.*

## Architecture Overview

```text
React + Vite + Tailwind Frontend
        │  (VITE_API_BASE_URL=http://localhost:5000)
        ▼
Node.js / Express Backend (port 5000)
  ├── JWT Auth + HTTP-Only Cookies + Helmet + Rate Limiting + CORS
  ├── Blockchain Data Provider (Ethereum Mainnet via Etherscan v2 or Alchemy)
  ├── Behavioral Feature Extraction & Rule-Based Baseline (src/utils/riskCalculator.js)
  ├── Python FastAPI ML Microservice (port 8000, optional / isolated Elliptic pipeline)
  ├── MongoDB via Mongoose (Users, WalletAnalyses, Transactions, Reports)
  └── PDFKit Report Generator (saved on disk in reports/, metadata in MongoDB)
```

---

## 1. Setup & Installation

### A. Node.js Backend

```bash
cd backend
npm install
cp .env.example .env
```

Edit `backend/.env`:
- `MONGODB_URI` — MongoDB Atlas connection string or local MongoDB URI (e.g. `mongodb://127.0.0.1:27017/wallet_risk_analyzer`)
- `JWT_SECRET` — Strong random secret string (32+ characters)
- `ETHERSCAN_API_KEY` or `ALCHEMY_API_KEY` — Required for live Ethereum transaction retrieval
- `FRONTEND_URL` — Default `http://localhost:5173`
- `ML_SERVICE_URL` — Default `http://127.0.0.1:8000`
- `ML_SERVICE_ENABLED` — Set `true` when running the FastAPI ML service

Run in development:
```bash
npm run dev
```

Run tests (Jest + Supertest + `mongodb-memory-server`):
```bash
npm test
```

### B. Python FastAPI ML Service

```bash
cd backend/ml-service
python -m venv venv
# Windows:
venv\Scripts\activate
# macOS/Linux:
# source venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Run ML service tests:
```bash
pytest
```

### C. Connect Existing React Frontend

In the project root (`.env` or `.env.local`):
```env
VITE_API_BASE_URL=http://localhost:5000
```
*(Both `http://localhost:5000` and `http://localhost:5000/api` are handled cleanly by the Express backend.)*

---

## 2. Database Collections (MongoDB / Mongoose)

- **`users`**: `fullName`, `email` (unique), `password` (bcrypt hashed), `role`, `organization`, `notificationPreferences` (`analysisCompleted`, `highRisk`, `reportGenerated`), `createdAt`, `updatedAt`.
- **`walletanalyses`**: `userId`, `walletAddress`, `blockchain`, `riskScore`, `riskLevel`, `riskCategory`, `confidence`, `analysisSource`, `totalTransactions`, `incomingTransactions`, `outgoingTransactions`, `incomingValue`, `outgoingValue`, `averageTransactionValue`, `uniqueCounterparties`, `suspiciousIndicators`, `featureSummary`, `analysisPeriod`, `timeline`, `networkGraph`, `riskBreakdown`, `modelVersion`, `mlStatus`, `disclaimer`, `createdAt`. Indexed on `userId`, `walletAddress`, `blockchain`, `createdAt`.
- **`transactions`**: `analysisId`, `transactionHash`, `fromAddress`, `toAddress`, `value`, `timestamp`, `blockNumber`, `direction`, `status`, `createdAt`. Indexed on `analysisId` and `transactionHash`; capped at 200 recent transactions per analysis.
- **`reports`**: `userId`, `analysisId`, `reportName`, `reportType`, `filePath`, `createdAt`. PDF binaries are written to `backend/reports/` on disk rather than stored inside MongoDB documents.
- **`watchlists`**: `userId`, `walletAddress` (normalized lowercase), `blockchain`, `label`, `notes`, `monitoringStatus`, `createdAt`, `updatedAt`. Compound unique index on `{ userId, walletAddress, blockchain }` prevents duplicate entries per user and network.
- **`notifications`**: `userId`, `type` (`analysis_completed` | `high_risk` | `report_generated`), `title`, `message`, `walletAddress`, `blockchain`, `analysisId`, `reportId`, `metadata`, `isRead`, `createdAt`. Indexed on `userId`, `isRead`, `createdAt`, `{ userId, createdAt }`, `{ userId, isRead, createdAt }`, `{ userId, type, createdAt }`, and sparse unique `dedupKey`.

---

## 3. Express API Endpoints

Interactive Swagger/OpenAPI documentation is available at `http://localhost:5000/api/docs` (JSON at `/api/docs.json`).

### System
- `GET /api/health` — Database, blockchain provider configuration status, and ML service reachability.

### Authentication
- `POST /api/auth/register` — `{ fullName, email, password }` → `201` `{ success, token, user }` (also sets HTTP-only `wra_token` cookie). Errors: `400`, `409`.
- `POST /api/auth/login` — `{ email, password, rememberMe? }` → `200` `{ success, token, user }`. Errors: `400`, `401`.
- `GET /api/auth/me` — Auth required → `200` `{ success, user }`.
- `POST /api/auth/logout` — Clears `wra_token` cookie → `200`.
- `POST /api/auth/change-password` — Auth required, `{ currentPassword, newPassword }` → `200`.

### Wallet Analysis & Comparison
- `POST /api/wallet/analyze` — Optional auth, `{ wallet_address, chain: "ethereum" }` → `200` structured wallet assessment (`riskScore`, `riskLevel`, `riskCategory`, `statistics`, `suspiciousIndicators`, `insights`, `timeline`, `networkGraph`, `transactions`, `riskBreakdown`, `disclaimer`). Persisted to MongoDB when authenticated. Errors: `400`, `429`, `502`, `503`.
- `POST /api/wallet/compare` — Optional auth, `{ walletA, walletB, chain }` (also accepts `wallet_a`, `wallet_b`) → `200` side-by-side comparison (`walletA`, `walletB`, `behavioralSummary`, `comparison`). Errors: `400`, `409`, `503`.

### History, Dashboard & Reports (Auth Required + Owner-Scoped)
- `GET /api/wallet/history` — Supports `?page=&limit=&search=&chain=&riskCategory=&sortBy=&order=&paginated=true`. Returns `AnalysisHistoryItem[]` by default (with `X-Total-Count`, `X-Page`, `X-Limit` headers) or `{ total, page, limit, items }` when `paginated=true`.
- `GET /api/wallet/:analysisId` — Returns full analysis record if owned by `req.user` (`403` otherwise).
- `DELETE /api/wallet/:analysisId` — Deletes user-owned analysis, associated transactions, and report metadata.
- `GET /api/dashboard/metrics` — Aggregates real user KPIs, risk distribution, activity trend, and daily volume from MongoDB.
- `GET /api/wallet/reports` — Lists user's available report metadata records.
- `GET /api/wallet/report/:analysisId` — Generates and streams a downloadable PDF report (`application/pdf`).

### Wallet Watchlist (Auth Required + Owner-Scoped)
- `POST /api/watchlist` — Adds a validated wallet address (`{ walletAddress, blockchain, label?, notes? }`) to the user's watchlist (`201`). Returns `409` on duplicate `(userId, walletAddress, blockchain)`.
- `GET /api/watchlist` — Lists saved watchlist entries joined with the user's latest completed `WalletAnalysis` (`latestRiskScore`, `latestRiskCategory`, `lastAnalyzedAt`, `analysisCount`, `status`) and summary counts. Supports `?search=&blockchain=&riskCategory=&sortBy=&order=`.
- `GET /api/watchlist/:id` — Returns one saved watchlist entry and its recent `WalletAnalysis` history (`403` if not owner).
- `PUT /api/watchlist/:id` — Updates custom `label` and `notes` for an owned watchlist entry.
- `DELETE /api/watchlist/:id` — Removes a wallet from the watchlist without deleting historical `WalletAnalysis` records.

### Notification Center (Auth Required + Owner-Scoped)
- `GET /api/notifications` — Lists authenticated user notifications in reverse chronological order. Supports `?page=&limit=&status=all|unread|read&isRead=true|false&type=all|analysis_completed|high_risk|report_generated`.
- `GET /api/notifications/unread-count` — Returns `{ success, unreadCount }` for the authenticated user.
- `PATCH /api/notifications/:id/read` — Marks an individual owned notification as read (`403` if not owner).
- `PATCH /api/notifications/mark-all-read` — Marks all notifications belonging to the authenticated user as read.
- `DELETE /api/notifications/:id` — Deletes an individual owned notification (`403` if not owner).
- `DELETE /api/notifications` — Clears all notifications belonging to the authenticated user.
- `GET /api/notifications/preferences` — Retrieves persisted notification category toggles (`analysisCompleted`, `highRisk`, `reportGenerated`).
- `PUT /api/notifications/preferences` (and `PATCH`) — Updates persisted notification category toggles without deleting existing notifications.

---

## 4. Python FastAPI ML Service Endpoints

- `GET /health` — Reports loaded models (`ethereum_wallet_model_available`, `elliptic_rf_model_available`).
- `POST /predict` — Extracts behavioral and NetworkX graph features from `wallet_features`. Returns trained ML prediction only if a compatible Ethereum wallet model is loaded; otherwise explicitly returns `"ml_status": "ML model unavailable"`.
- `POST /predict/elliptic` — Evaluates 165/166-feature Elliptic Bitcoin transaction vectors using `RandomForestClassifier` and `IsolationForest` (requires running `ml-service/training/train_elliptic.py` first).

---

## 5. Risk Threshold Configuration

Default score classification (`0–100`):
- `0 – 29`: `Low` (`LOW`)
- `30 – 59`: `Medium` (`MEDIUM`)
- `60 – 79`: `High` (`HIGH`)
- `80 – 100`: `Critical` (`CRITICAL`)

Configurable via `RISK_LOW_MAX`, `RISK_MEDIUM_MAX`, and `RISK_HIGH_MAX` in `backend/.env`.
