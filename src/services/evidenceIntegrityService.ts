import { apiClient, ApiError, isApiConfigured } from './api';
import {
  EvidenceDetailsResponse,
  EvidenceHistoryListResponse,
  EvidenceIntegrityRecord,
  EvidenceIntegrityStats,
  EvidenceListResponse,
  EvidenceVerificationResponse,
} from '@/types/evidenceIntegrity';

export const ALLOWED_EVIDENCE_EXTENSIONS = [
  '.pdf',
  '.txt',
  '.csv',
  '.json',
  '.png',
  '.jpg',
  '.jpeg',
  '.docx',
  '.xlsx',
];

export const DEFAULT_MAX_FILE_BYTES = 25 * 1024 * 1024;

export const EVIDENCE_CATEGORIES = [
  'Investigation Report',
  'Wallet Analysis Report',
  'Transaction Analysis Report',
  'Fund Flow Report',
  'Blockchain Evidence',
  'Supporting Document',
  'Screenshot / Visual',
  'Dataset / Export',
  'Other',
];

function ensureEvidenceApiReady(useDemoMode?: boolean): void {
  if (!isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Evidence Integrity Verification requires the live backend and MongoDB.',
      { isNotConfigured: true }
    );
  }
  if (useDemoMode) {
    throw new ApiError(
      'Demo Mode is active. SHA-256 Evidence Integrity Verification requires real server-side hashing and MongoDB persistence — switch to API Mode to use this module.',
      { isNotConfigured: true }
    );
  }
  const hasToken =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('wra_auth_token'));
  if (!hasToken) {
    throw new ApiError(
      'Authentication required. Please sign in to access Evidence Integrity Verification.',
      { status: 401 }
    );
  }
}

export async function fetchEvidenceStats(
  options: { useDemoMode?: boolean } = {}
): Promise<{
  stats: EvidenceIntegrityStats;
  categories: string[];
  allowedExtensions: string[];
  maxFileBytes: number;
  disclaimer: string;
}> {
  ensureEvidenceApiReady(options.useDemoMode);
  const { data } = await apiClient.get<{
    success: boolean;
    stats: EvidenceIntegrityStats;
    categories: string[];
    allowedExtensions: string[];
    maxFileBytes: number;
    disclaimer: string;
  }>('/api/evidence-integrity/stats');
  return data;
}

export async function listEvidenceRecords(
  params: {
    search?: string;
    status?: string;
    category?: string;
    caseId?: string;
    fileType?: string;
    includeArchived?: boolean;
    sortBy?: string;
    order?: 'asc' | 'desc';
    page?: number;
    limit?: number;
  } = {},
  options: { useDemoMode?: boolean } = {}
): Promise<EvidenceListResponse> {
  ensureEvidenceApiReady(options.useDemoMode);
  const { data } = await apiClient.get<EvidenceListResponse>('/api/evidence-integrity', {
    params,
  });
  return data;
}

export async function registerEvidenceFile(
  payload: {
    file: File;
    title: string;
    description?: string;
    category: string;
    caseId?: string;
  },
  onProgress?: (percent: number) => void,
  options: { useDemoMode?: boolean } = {}
): Promise<{ evidence: EvidenceIntegrityRecord; disclaimer: string }> {
  ensureEvidenceApiReady(options.useDemoMode);
  const formData = new FormData();
  formData.append('title', payload.title.trim());
  formData.append('category', payload.category);
  if (payload.description) formData.append('description', payload.description.trim());
  if (payload.caseId) formData.append('caseId', payload.caseId.trim());
  formData.append('file', payload.file);

  const { data } = await apiClient.post<{
    success: boolean;
    evidence: EvidenceIntegrityRecord;
    disclaimer: string;
  }>('/api/evidence-integrity/register', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 120000,
    onUploadProgress: (evt) => {
      if (onProgress && evt.total) {
        onProgress(Math.min(100, Math.round((evt.loaded * 100) / evt.total)));
      }
    },
  });
  return data;
}

export async function verifyEvidenceById(
  evidenceId: string,
  file: File,
  notes?: string,
  onProgress?: (percent: number) => void,
  options: { useDemoMode?: boolean } = {}
): Promise<EvidenceVerificationResponse> {
  ensureEvidenceApiReady(options.useDemoMode);
  const formData = new FormData();
  if (notes) formData.append('notes', notes.trim());
  formData.append('file', file);

  const { data } = await apiClient.post<{
    success: boolean;
    verificationResult: EvidenceVerificationResponse;
  }>(`/api/evidence-integrity/${encodeURIComponent(evidenceId)}/verify`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 120000,
    onUploadProgress: (evt) => {
      if (onProgress && evt.total) {
        onProgress(Math.min(100, Math.round((evt.loaded * 100) / evt.total)));
      }
    },
  });
  return data.verificationResult;
}

export async function verifyEvidenceByLookup(
  file: File,
  notes?: string,
  onProgress?: (percent: number) => void,
  options: { useDemoMode?: boolean } = {}
): Promise<EvidenceVerificationResponse> {
  ensureEvidenceApiReady(options.useDemoMode);
  const formData = new FormData();
  if (notes) formData.append('notes', notes.trim());
  formData.append('file', file);

  const { data } = await apiClient.post<{
    success: boolean;
    verificationResult: EvidenceVerificationResponse;
  }>('/api/evidence-integrity/verify-lookup', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 120000,
    onUploadProgress: (evt) => {
      if (onProgress && evt.total) {
        onProgress(Math.min(100, Math.round((evt.loaded * 100) / evt.total)));
      }
    },
  });
  return data.verificationResult;
}

export async function fetchEvidenceDetails(
  id: string,
  options: { useDemoMode?: boolean } = {}
): Promise<EvidenceDetailsResponse> {
  ensureEvidenceApiReady(options.useDemoMode);
  const { data } = await apiClient.get<EvidenceDetailsResponse>(
    `/api/evidence-integrity/${encodeURIComponent(id)}`
  );
  return data;
}

export async function fetchAllVerificationHistory(
  params: { status?: string; page?: number; limit?: number } = {},
  options: { useDemoMode?: boolean } = {}
): Promise<EvidenceHistoryListResponse> {
  ensureEvidenceApiReady(options.useDemoMode);
  const { data } = await apiClient.get<EvidenceHistoryListResponse>(
    '/api/evidence-integrity/history',
    { params }
  );
  return data;
}

export async function downloadEvidenceFile(
  id: string,
  fallbackFileName = 'evidence-file',
  options: { useDemoMode?: boolean } = {}
): Promise<string> {
  ensureEvidenceApiReady(options.useDemoMode);
  const response = await apiClient.get<Blob>(
    `/api/evidence-integrity/${encodeURIComponent(id)}/download`,
    {
      responseType: 'blob',
      timeout: 120000,
    }
  );

  const disposition = response.headers['content-disposition'] as string | undefined;
  let fileName = fallbackFileName;
  if (disposition) {
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    if (match && match[1]) {
      fileName = match[1];
    }
  }

  const blob = new Blob([response.data]);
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

export async function archiveEvidenceById(
  id: string,
  reason?: string,
  options: { useDemoMode?: boolean } = {}
): Promise<EvidenceIntegrityRecord> {
  ensureEvidenceApiReady(options.useDemoMode);
  const { data } = await apiClient.patch<{
    success: boolean;
    evidence: EvidenceIntegrityRecord;
  }>(`/api/evidence-integrity/${encodeURIComponent(id)}/archive`, { reason });
  return data.evidence;
}

export function formatEvidenceSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return 'Unavailable';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function shortenHash(hash: string | null | undefined, start = 10, end = 8): string {
  if (!hash) return '—';
  if (hash.length <= start + end + 3) return hash;
  return `${hash.slice(0, start)}...${hash.slice(-end)}`;
}

export function formatAuditEventLabel(eventType: string): string {
  const map: Record<string, string> = {
    evidence_registered: 'Evidence Registered',
    original_hash_generated: 'Original SHA-256 Generated',
    file_verified: 'Integrity Verified',
    integrity_mismatch_detected: 'Integrity Mismatch Detected',
    evidence_not_found_check: 'Unregistered File Check',
    evidence_downloaded: 'Original File Downloaded',
    new_evidence_version_registered: 'New Evidence Version Registered',
    evidence_archived: 'Evidence Archived',
  };
  return map[eventType] || eventType;
}
