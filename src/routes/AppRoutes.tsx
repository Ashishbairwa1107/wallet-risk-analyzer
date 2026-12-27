import { Navigate, Route, Routes } from 'react-router-dom';
import { HomePage } from '@/pages/Home/HomePage';
import { LoginPage } from '@/pages/Login/LoginPage';
import { RegisterPage } from '@/pages/Register/RegisterPage';
import { DashboardPage } from '@/pages/Dashboard/DashboardPage';
import { AnalyzeWalletPage } from '@/pages/AnalyzeWallet/AnalyzeWalletPage';
import { WalletResultPage } from '@/pages/WalletResult/WalletResultPage';
import { WalletIntelligenceProfilePage } from '@/pages/WalletIntelligenceProfile/WalletIntelligenceProfilePage';
import { BehavioralFingerprintingPage } from '@/pages/BehavioralFingerprinting/BehavioralFingerprintingPage';
import { FundFlowTracingPage } from '@/pages/FundFlow/FundFlowTracingPage';
import { MultiHopInvestigationPage } from '@/pages/MultiHopInvestigation/MultiHopInvestigationPage';
import { SuspiciousWalletsPage } from '@/pages/SuspiciousWallets/SuspiciousWalletsPage';
import { AdvancedNetworkVisualization } from '@/pages/NetworkVisualization/AdvancedNetworkVisualization';
import { HistoryPage } from '@/pages/History/HistoryPage';
import { ComparePage } from '@/pages/Compare/ComparePage';
import { WalletComparisonPage } from '@/pages/WalletComparison/WalletComparisonPage';
import { ReportsPage } from '@/pages/Reports/ReportsPage';
import { ReportCenterPage } from '@/pages/ReportCenter/ReportCenterPage';
import { EvidenceIntegrityPage } from '@/pages/EvidenceIntegrity/EvidenceIntegrityPage';
import { EvidenceIntegrityDetailsPage } from '@/pages/EvidenceIntegrity/EvidenceIntegrityDetailsPage';
import { SettingsPage } from '@/pages/Settings/SettingsPage';
import { TransactionExplorerPage } from '@/pages/Explorer/TransactionExplorerPage';
import { TransactionTimelinePage } from '@/pages/TransactionTimeline/TransactionTimelinePage';
import { RiskHeatmapPage } from '@/pages/RiskHeatmap/RiskHeatmapPage';
import { WatchlistPage } from '@/pages/Watchlist/WatchlistPage';
import { WatchlistDetailPage } from '@/pages/Watchlist/WatchlistDetailPage';
import { NotificationsPage } from '@/pages/Notifications/NotificationsPage';
import { ModelEvaluationPage } from '@/pages/ModelEvaluation/ModelEvaluationPage';
import { SmartContractAnalysisPage } from '@/pages/SmartContracts/SmartContractAnalysisPage';
import { ExplainableAIPage } from '@/pages/ExplainableAI/ExplainableAIPage';
import { InvestigationDashboard } from '@/pages/Investigations/InvestigationDashboard';
import { CreateInvestigationPage } from '@/pages/Investigations/CreateInvestigationPage';
import { InvestigationDetailsPage } from '@/pages/Investigations/InvestigationDetailsPage';
import { AIInvestigationAssistantPage } from '@/pages/AIInvestigation/AIInvestigationAssistantPage';
import { SearchResultsPage } from '@/pages/Search/SearchResultsPage';
import { ProtectedRoute } from './ProtectedRoute';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/model-evaluation" element={<ModelEvaluationPage />} />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/ai-investigation-assistant"
        element={
          <ProtectedRoute>
            <AIInvestigationAssistantPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/investigations"
        element={
          <ProtectedRoute>
            <InvestigationDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/investigations/new"
        element={
          <ProtectedRoute>
            <CreateInvestigationPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/investigations/:caseId"
        element={
          <ProtectedRoute>
            <InvestigationDetailsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/analyze"
        element={
          <ProtectedRoute>
            <AnalyzeWalletPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/results/:analysisId"
        element={
          <ProtectedRoute>
            <WalletResultPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/xai"
        element={
          <ProtectedRoute>
            <ExplainableAIPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/xai/:analysisId"
        element={
          <ProtectedRoute>
            <ExplainableAIPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/intelligence-profile"
        element={
          <ProtectedRoute>
            <WalletIntelligenceProfilePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/intelligence-profile/:profileId"
        element={
          <ProtectedRoute>
            <WalletIntelligenceProfilePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/wallet-behavioral-fingerprinting"
        element={
          <ProtectedRoute>
            <BehavioralFingerprintingPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/fund-flow"
        element={
          <ProtectedRoute>
            <FundFlowTracingPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/fund-flow/:traceId"
        element={
          <ProtectedRoute>
            <FundFlowTracingPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/multi-hop-investigation"
        element={
          <ProtectedRoute>
            <MultiHopInvestigationPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/multi-hop-investigation/:investigationId"
        element={
          <ProtectedRoute>
            <MultiHopInvestigationPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/suspicious-wallets"
        element={
          <ProtectedRoute>
            <SuspiciousWalletsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/suspicious-wallets/:analysisId"
        element={
          <ProtectedRoute>
            <SuspiciousWalletsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/network-visualization"
        element={
          <ProtectedRoute>
            <AdvancedNetworkVisualization />
          </ProtectedRoute>
        }
      />
      <Route
        path="/network-visualization/:address"
        element={
          <ProtectedRoute>
            <AdvancedNetworkVisualization />
          </ProtectedRoute>
        }
      />
      <Route
        path="/contracts"
        element={
          <ProtectedRoute>
            <SmartContractAnalysisPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/contracts/:analysisId"
        element={
          <ProtectedRoute>
            <SmartContractAnalysisPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/transactions"
        element={
          <ProtectedRoute>
            <TransactionExplorerPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/transaction-timeline"
        element={
          <ProtectedRoute>
            <TransactionTimelinePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/transaction-timeline/:walletAddress"
        element={
          <ProtectedRoute>
            <TransactionTimelinePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/risk-heatmap"
        element={
          <ProtectedRoute>
            <RiskHeatmapPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/watchlist"
        element={
          <ProtectedRoute>
            <WatchlistPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/watchlist/:id"
        element={
          <ProtectedRoute>
            <WatchlistDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/history"
        element={
          <ProtectedRoute>
            <HistoryPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/compare"
        element={
          <ProtectedRoute>
            <ComparePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/wallet-comparison"
        element={
          <ProtectedRoute>
            <WalletComparisonPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/reports"
        element={
          <ProtectedRoute>
            <ReportsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/report-center"
        element={
          <ProtectedRoute>
            <ReportCenterPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/evidence-integrity"
        element={
          <ProtectedRoute>
            <EvidenceIntegrityPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/evidence-integrity/:id"
        element={
          <ProtectedRoute>
            <EvidenceIntegrityDetailsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/notifications"
        element={
          <ProtectedRoute>
            <NotificationsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedRoute>
            <SettingsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/search"
        element={
          <ProtectedRoute>
            <SearchResultsPage />
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
