# Wallet Risk Analyzer

**Blockchain-Based Suspicious Wallet Detection Using Machine Learning**

> *Analyze. Detect. Understand Blockchain Wallet Risks.*

Wallet Risk Analyzer is an academic machine learning blockchain analytics frontend designed to inspect public wallet transaction histories, surface potential risk indicators, visualize counterparty networks, and export structured PDF risk reports.

---

## Academic & Responsible Use Notice

- This application is built for an **academic machine learning project**, not commercial compliance or law-enforcement attribution.
- Automated risk scores and suspicious activity indicators reflect statistical and structural patterns in public transaction data and **do not constitute proof of wrongdoing, fraud, or criminal intent**.
- When no live backend API is configured (`VITE_API_BASE_URL` unset), the application runs in an explicit **Demo Mode** clearly labelled with:
  > *"DEMO DATA — This result is illustrative and is not a live blockchain analysis."*

---

## Tech Stack

- **React 18 + Vite + TypeScript**
- **Tailwind CSS** (Dark-first SaaS palette + Light mode)
- **React Router DOM** (Multi-page navigation & protected route structure)
- **Recharts** (Risk distribution donut, activity trends, volume bars, interactive timeline)
- **Cytoscape.js** (Interactive wallet counterparty graph with zoom, pan, hover tooltips, node selection)
- **Axios** (Centralized REST service layer ready for backend ML integration)
- **jsPDF + jspdf-autotable** (Real multi-section PDF report generation)
- **Lucide React**, **Framer Motion**, **Sonner**

---

## Pages Implemented

1. **Landing Page (`/`)**: Hero quick-analyzer, interactive network diagram, 6 feature cards, 4-step workflow, capabilities, tech stack, and responsible use limitations.
2. **Authentication (`/login`, `/register`)**: Input validation, password visibility toggles, honest backend connectivity notices, and Demo Workspace access.
3. **Dashboard Overview (`/dashboard`)**: KPI stat cards, risk distribution donut chart, suspicious activity trend line chart, transaction volume bar chart, and filterable recent analyses table.
4. **Analyze Wallet (`/analyze`)**: Address validation, network selector (Ethereum active, multi-chain extensible), sample wallet presets, and 5-stage analysis pipeline progress indicator.
5. **Wallet Analysis Result (`/results/:analysisId`)**: Wallet overview, circular risk gauge with configurable thresholds, evidence-backed insights, transaction statistics, switchable timeline chart, interactive Cytoscape network graph, qualitative risk breakdown, searchable/sortable transaction table, CSV export, and PDF export.
6. **Analysis History (`/history`)**: Search, date range filters, risk category filter, pagination, view report, and delete confirmation modal.
7. **Compare Wallets (`/compare`)**: Side-by-side Wallet A vs Wallet B risk comparison, grouped metric bar chart, and behavioral summary.
8. **Reports (`/reports`)**: Report catalog and real PDF export with academic limitations disclaimer.
9. **Wallet Watchlist (`/watchlist`, `/watchlist/:id`)**: MongoDB-backed personal watchlist to save, search, filter, sort, label, annotate, inspect, and manually re-analyze blockchain wallet addresses, with summary cards and latest `WalletAnalysis` integration.
10. **Notification Center (`/notifications` & Navbar Bell Dropdown)**: MongoDB-backed notifications for completed wallet analyses (`analysis_completed`), High/Critical risk indicator alerts (`high_risk`), and generated PDF reports (`report_generated`), with unread count badge, status/category filters, mark-as-read, delete, clear-all confirmation, and pagination.
11. **Settings (`/settings`)**: Profile settings, theme preference, default network, explicit Demo Mode toggle, configurable risk score thresholds, persisted notification category preferences, and change password UI.
12. **Wallet Intelligence Profile (`/intelligence-profile`, `/intelligence-profile/:profileId`)**: Behavioral wallet profiling from historical on-chain transactions — overview KPIs, activity lifespan & frequency charts, counterparty analysis & Top Interacted Wallets table, incoming vs outgoing count/volume comparison, value distribution & statistical outlier highlights, transparent rule-based activity classification, explainable behavioral insights, saved profile history, and PDF export.

---

## Installation & Running Locally

```bash
# 1. Install dependencies
npm install

# 2. Optional: configure backend API URL
cp .env.example .env
# Edit .env and set VITE_API_BASE_URL=http://localhost:8000

# 3. Start development server
npm run dev

# 4. Type-check and production build
npm run build
```

---

## Backend API Integration Contract

Set `VITE_API_BASE_URL` in `.env` to connect your backend ML service. Expected endpoints in `src/services/walletService.ts`:

- `POST /api/wallet/analyze` — `{ "wallet_address": "0x...", "chain": "ethereum" }`
- `GET /api/wallet/history`
- `GET /api/wallet/:analysisId`
- `POST /api/wallet/compare` — `{ "wallet_a": "0x...", "wallet_b": "0x...", "chain": "ethereum" }`
- `GET /api/wallet/report/:analysisId`
- `GET /api/dashboard/metrics`
- `POST /api/watchlist` — `{ "walletAddress": "0x...", "blockchain": "ethereum", "label"?: "...", "notes"?: "..." }`
- `GET /api/watchlist` — Supports `?search=&blockchain=&riskCategory=&sortBy=&order=`
- `GET /api/watchlist/:id`
- `PUT /api/watchlist/:id` — `{ "label"?: "...", "notes"?: "..." }`
- `DELETE /api/watchlist/:id`
- `GET /api/notifications` — Supports `?page=&limit=&status=all|unread|read&type=all|analysis_completed|high_risk|report_generated`
- `GET /api/notifications/unread-count`
- `PATCH /api/notifications/:id/read`
- `PATCH /api/notifications/mark-all-read`
- `DELETE /api/notifications/:id`
- `DELETE /api/notifications`
- `GET /api/notifications/preferences`
- `PUT /api/notifications/preferences` — `{ "analysisCompleted"?: boolean, "highRisk"?: boolean, "reportGenerated"?: boolean }`
- `POST /api/wallet/intelligence-profile` — `{ "walletAddress": "0x...", "blockchain": "ethereum", "dateRange"?: { "preset": "all|7d|30d|90d|1y|custom", "startDate"?: "...", "endDate"?: "..." }, "dormancyDays"?: 90 }`
- `GET /api/wallet/intelligence-profile/history` — Lists saved intelligence profiles for the authenticated user (supports `?walletAddress=&blockchain=&limit=`)
- `GET /api/wallet/intelligence-profile/:profileId` — Retrieves a saved intelligence profile (owner only)
- `DELETE /api/wallet/intelligence-profile/:profileId` — Deletes a saved intelligence profile (owner only)

### Wallet Intelligence Profile Classification Rules

Classifications are purely descriptive behavioral indicators derived from confirmed native transactions (never proof of fraud or real-world identity):

- **Insufficient Data for Classification**: Fewer than 3 confirmed transactions in the observed window.
- **Highly Active Wallet**: `>= 5` transactions/day on average, or `>= 50` transactions within `<= 30` days.
- **Regular Wallet**: Not highly active or dormant, with `>= 0.2` transactions/day or `>= 5` active days (`>= 10` total transactions).
- **Occasional Wallet**: `< 0.2` transactions/day and not meeting Regular/Highly Active criteria.
- **Dormant Wallet**: No observed transaction within the configured dormancy window (default `90` days).
- **High-Volume Wallet**: Cumulative native transfer volume `>= 100` ETH (or chain native asset).
- **Exchange-Like Activity**: `>= 25` unique counterparties, `>= 50` transactions, `>= 3` tx/day, and bidirectional flows (`>= 5` incoming and `>= 5` outgoing).
- **Contract-Interacting Wallet**: `>= 3` contract interactions representing `>= 30%` of native transfers or `>= 5` ERC-20 token transfers.
