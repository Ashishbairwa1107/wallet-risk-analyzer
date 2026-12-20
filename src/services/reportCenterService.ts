import { apiClient, ApiError, isApiConfigured } from './api';
import {
  GenerateReportPayload,
  ReportCenterRecord,
  ReportListResponse,
  ReportPreviewPayload,
  ReportSourcesResponse,
  ReportVerificationResult,
} from '@/types/reportCenter';

function ensureReportApiReady(useDemoMode?: boolean): void {
  if (!isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Advanced Report Center requires the live backend and MongoDB.',
      { isNotConfigured: true }
    );
  }
  if (useDemoMode) {
    throw new ApiError(
      'Demo Mode is enabled. The Advanced Report Center generates evidence-based PDF reports strictly from persisted backend records — switch to API Mode to generate reports.',
      { isNotConfigured: true }
    );
  }
  const hasToken =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('wra_auth_token'));
  if (!hasToken) {
    throw new ApiError('Authentication required. Please sign in to access the Report Center.', {
      status: 401,
    });
  }
}

export async function listReportCenterReports(
  params: {
    reportType?: string;
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
  } = {},
  options: { useDemoMode?: boolean } = {}
): Promise<ReportListResponse> {
  ensureReportApiReady(options.useDemoMode);
  const { data } = await apiClient.get<ReportListResponse>('/api/reports', { params });
  return data;
}

export async function fetchReportSources(
  options: { useDemoMode?: boolean } = {}
): Promise<ReportSourcesResponse> {
  ensureReportApiReady(options.useDemoMode);
  const { data } = await apiClient.get<ReportSourcesResponse>('/api/reports/sources');
  return data;
}

export async function previewReportData(
  payload: GenerateReportPayload,
  options: { useDemoMode?: boolean } = {}
): Promise<ReportPreviewPayload> {
  ensureReportApiReady(options.useDemoMode);
  const { data } = await apiClient.post<{ success: boolean; preview: ReportPreviewPayload }>(
    '/api/reports/preview',
    payload
  );
  return data.preview;
}

export async function generateReportPdf(
  payload: GenerateReportPayload,
  options: { useDemoMode?: boolean } = {}
): Promise<ReportCenterRecord> {
  ensureReportApiReady(options.useDemoMode);
  const { data } = await apiClient.post<{ success: boolean; report: ReportCenterRecord }>(
    '/api/reports/generate',
    payload,
    { timeout: 60000 }
  );
  return data.report;
}

export async function getReportById(
  id: string,
  options: { useDemoMode?: boolean } = {}
): Promise<ReportCenterRecord> {
  ensureReportApiReady(options.useDemoMode);
  const { data } = await apiClient.get<{ success: boolean; report: ReportCenterRecord }>(
    `/api/reports/${encodeURIComponent(id)}`
  );
  return data.report;
}

export async function downloadReportFile(
  id: string,
  fallbackFileName = 'investigation-report.pdf',
  options: { useDemoMode?: boolean } = {}
): Promise<string> {
  ensureReportApiReady(options.useDemoMode);
  const response = await apiClient.get<Blob>(`/api/reports/${encodeURIComponent(id)}/download`, {
    responseType: 'blob',
    timeout: 60000,
  });

  const disposition = response.headers['content-disposition'] as string | undefined;
  let fileName = fallbackFileName;
  if (disposition) {
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    if (match && match[1]) {
      fileName = match[1];
    }
  }

  const blob = new Blob([response.data], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return fileName;
}

export async function verifyReportHash(
  id: string,
  options: { useDemoMode?: boolean } = {}
): Promise<ReportVerificationResult> {
  ensureReportApiReady(options.useDemoMode);
  const { data } = await apiClient.get<{
    success: boolean;
    verification: ReportVerificationResult;
  }>(`/api/reports/${encodeURIComponent(id)}/verify`);
  return data.verification;
}

export async function regenerateReportVersion(
  id: string,
  options: { useDemoMode?: boolean } = {}
): Promise<ReportCenterRecord> {
  ensureReportApiReady(options.useDemoMode);
  const { data } = await apiClient.post<{ success: boolean; report: ReportCenterRecord }>(
    `/api/reports/${encodeURIComponent(id)}/regenerate`,
    {},
    { timeout: 60000 }
  );
  return data.report;
}

export async function deleteReportById(
  id: string,
  options: { useDemoMode?: boolean } = {}
): Promise<void> {
  ensureReportApiReady(options.useDemoMode);
  await apiClient.delete(`/api/reports/${encodeURIComponent(id)}`);
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return 'Unavailable';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const REPORT_TYPE_META: Record<
  string,
  { label: string; shortLabel: string; description: string; accent: string; badgeClass: string }
> = {
  wallet_analysis: {
    label: 'Wallet Analysis Report',
    shortLabel: 'Wallet Analysis',
    description:
      'Individual wallet risk assessment, transaction statistics, activity timeline, counterparties, and indicators.',
    accent: 'amber',
    badgeClass:
      'bg-amber-500/15 text-amber-800 border-amber-300/70 dark:text-amber-300 dark:border-amber-500/30',
  },
  transaction_analysis: {
    label: 'Transaction Analysis Report',
    shortLabel: 'Transaction',
    description:
      'Single-transaction details, sender/receiver flow diagram, fees/gas, explorer links, and wallet risk context.',
    accent: 'blue',
    badgeClass:
      'bg-blue-500/15 text-blue-700 border-blue-300/70 dark:text-sky-300 dark:border-sky-500/30',
  },
  fund_flow: {
    label: 'Fund Flow Investigation Report',
    shortLabel: 'Fund Flow',
    description:
      'Multi-hop fund-flow paths, source/destination mapping, interactive path graph, and movement observations.',
    accent: 'orange',
    badgeClass:
      'bg-orange-500/15 text-orange-700 border-orange-300/70 dark:text-orange-300 dark:border-orange-500/30',
  },
  complete_investigation: {
    label: 'Complete Investigation Report',
    shortLabel: 'Complete Case',
    description:
      'Comprehensive dossier from an investigation case with wallets, evidence tables, graphs, notes, and limitations.',
    accent: 'purple',
    badgeClass:
      'bg-purple-500/15 text-purple-700 border-purple-300/70 dark:text-purple-300 dark:border-purple-500/30',
  },
};
