import { apiClient, ApiError, isApiConfigured } from './api';
import { BlockchainNetworkId } from '@/types/wallet';
import {
  BehavioralDeviationRecord,
  ComparisonPeriodPreset,
  CounterpartyRecord,
  FingerprintComparisonResponse,
  FingerprintHistoryItem,
  WalletBehavioralFingerprintRecord,
} from '@/types/behavioralFingerprinting';

export interface GenerateFingerprintParams {
  walletAddress: string;
  blockchain?: BlockchainNetworkId;
  period?: ComparisonPeriodPreset;
  startDate?: string;
  endDate?: string;
  baselineStartDate?: string;
  baselineEndDate?: string;
  asset?: string;
  timezone?: string;
  refreshFromChain?: boolean;
  force?: boolean;
  signal?: AbortSignal;
}

export interface FingerprintListItem {
  _id: string;
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  fingerprintVersion: number;
  totalTransactions: number;
  primaryAsset: string;
  baselineStartDate?: string | null;
  baselineEndDate?: string | null;
  firstObservedTxDate?: string | null;
  latestObservedTxDate?: string | null;
  deviationScore: { score: number | null; label: string } | null;
  deviationSummary: { totalDeviations: number; highOrCritical: number; status: string };
  dataCoverage: { status: string };
  generatedAt: string;
}

export interface PaginatedListResponse<T> {
  success: boolean;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  items: T[];
}

export interface RecentDeviationItem {
  detectionId: string;
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  fingerprintVersion: number;
  category: string;
  title: string;
  severity: string;
  methodology: string;
  detectedAt: string;
  supportingTxHashes?: string[];
}

export interface NormalizedGenerateFingerprintResponse {
  success: boolean;
  status: string;
  duplicatePrevented: boolean;
  message: string;
  fingerprint: WalletBehavioralFingerprintRecord | null;
  deviations: BehavioralDeviationRecord[];
}

export interface NormalizedGetFingerprintResponse {
  success: boolean;
  found: boolean;
  message?: string;
  fingerprint: WalletBehavioralFingerprintRecord | null;
  deviations: BehavioralDeviationRecord[];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDevEnvironment(): boolean {
  try {
    return Boolean(import.meta.env?.DEV);
  } catch {
    return false;
  }
}

function logContractWarning(context: string, payload: unknown): void {
  if (isDevEnvironment()) {
    console.warn(`[BehavioralFingerprinting] Unexpected API response for ${context}:`, payload);
  }
}

function assertApiConfigured(): void {
  if (!isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Configure your backend URL in .env to use Behavioral Fingerprinting.',
      { isNotConfigured: true }
    );
  }
}

function ensureValidResponseObject(payload: unknown, context: string): Record<string, unknown> {
  if (payload === null || payload === undefined || !isPlainObject(payload)) {
    logContractWarning(context, payload);
    const kind = payload === null ? 'null' : payload === undefined ? 'undefined' : typeof payload;
    throw new ApiError(
      `Invalid API response format received from ${context} (expected JSON object, received ${kind}).`
    );
  }
  if (payload.success === false) {
    const message =
      typeof payload.message === 'string' && payload.message.trim()
        ? payload.message
        : `Request failed for ${context}.`;
    throw new ApiError(message);
  }
  return payload;
}

/**
 * Extracts a validated array from supported Behavioral Fingerprinting API envelopes:
 * 1. Raw array: `[...]`
 * 2. Canonical backend envelope: `{ success: true, items: [...] }`
 * 3. Alternative wrapped envelopes:
 *    - `{ success: true, data: { fingerprints: [...] } }`
 *    - `{ success: true, data: { items: [...] } }`
 *    - `{ success: true, data: [...] }`
 *    - `{ success: true, fingerprints: [...] }`
 *
 * Throws an explicit contract error when the response is null, undefined, a primitive/HTML
 * string, `{ success: false }`, or an object missing a valid array field.
 */
export function extractArrayFromPayload<T>(
  payload: unknown,
  context: string,
  preferredKeys: string[] = ['items', 'fingerprints']
): { items: T[]; container: Record<string, unknown> } {
  if (Array.isArray(payload)) {
    return { items: payload as T[], container: {} };
  }

  const obj = ensureValidResponseObject(payload, context);

  for (const key of preferredKeys) {
    if (key in obj) {
      if (Array.isArray(obj[key])) {
        return { items: obj[key] as T[], container: obj };
      }
      logContractWarning(context, payload);
      throw new ApiError(
        `Invalid API response format for ${context}: expected "${key}" to be an array.`
      );
    }
  }

  if ('data' in obj) {
    const dataField = obj.data;
    if (Array.isArray(dataField)) {
      return { items: dataField as T[], container: obj };
    }
    if (isPlainObject(dataField)) {
      for (const key of preferredKeys) {
        if (key in dataField) {
          if (Array.isArray(dataField[key])) {
            return { items: dataField[key] as T[], container: dataField };
          }
          logContractWarning(context, payload);
          throw new ApiError(
            `Invalid API response format for ${context}: expected "data.${key}" to be an array.`
          );
        }
      }
    }
    logContractWarning(context, payload);
    throw new ApiError(
      `Invalid API response format for ${context}: "data" does not contain a valid list.`
    );
  }

  logContractWarning(context, payload);
  throw new ApiError(
    `Invalid API response format for ${context}: missing expected list field (${preferredKeys.join(' or ')}).`
  );
}

function toSafeNumber(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function sanitizeDeviationRecord(raw: unknown): BehavioralDeviationRecord | null {
  if (!isPlainObject(raw) || typeof raw.detectionId !== 'string') return null;
  return {
    ...(raw as unknown as BehavioralDeviationRecord),
    supportingTransactionIds: Array.isArray(raw.supportingTransactionIds)
      ? (raw.supportingTransactionIds as string[])
      : [],
    supportingTxHashes: Array.isArray(raw.supportingTxHashes)
      ? (raw.supportingTxHashes as string[])
      : [],
  };
}

function sanitizeFingerprintRecord(raw: unknown): WalletBehavioralFingerprintRecord | null {
  if (!isPlainObject(raw) || typeof raw.walletAddress !== 'string') return null;
  const rawCoverage = isPlainObject(raw.dataCoverage) ? raw.dataCoverage : {};
  const rawSummary = isPlainObject(raw.deviationSummary) ? raw.deviationSummary : {};
  return {
    ...(raw as unknown as WalletBehavioralFingerprintRecord),
    totalTransactions: toSafeNumber(raw.totalTransactions, 0),
    rawTransactionsScanned: toSafeNumber(raw.rawTransactionsScanned, 0),
    duplicateTransactionsRemoved: toSafeNumber(raw.duplicateTransactionsRemoved, 0),
    availableAssets: Array.isArray(raw.availableAssets) ? raw.availableAssets : [],
    deviationSummary: {
      totalDeviations: toSafeNumber(rawSummary.totalDeviations, 0),
      highOrCritical: toSafeNumber(rawSummary.highOrCritical, 0),
      categories: Array.isArray(rawSummary.categories) ? (rawSummary.categories as string[]) : [],
      status:
        rawSummary.status === 'ok' ||
        rawSummary.status === 'insufficient_data' ||
        rawSummary.status === 'no_changes_detected'
          ? rawSummary.status
          : 'no_changes_detected',
    },
    dataCoverage: {
      ...(rawCoverage as unknown as WalletBehavioralFingerprintRecord['dataCoverage']),
      status:
        rawCoverage.status === 'complete' ||
        rawCoverage.status === 'partial' ||
        rawCoverage.status === 'limited' ||
        rawCoverage.status === 'insufficient'
          ? rawCoverage.status
          : 'insufficient',
      message:
        typeof rawCoverage.message === 'string'
          ? rawCoverage.message
          : 'Data coverage details unavailable.',
      totalTransactions: toSafeNumber(rawCoverage.totalTransactions, 0),
      validTimestampCount: toSafeNumber(rawCoverage.validTimestampCount, 0),
      missingTimestampCount: toSafeNumber(rawCoverage.missingTimestampCount, 0),
      validValueCount: toSafeNumber(rawCoverage.validValueCount, 0),
      missingValueCount: toSafeNumber(rawCoverage.missingValueCount, 0),
      duplicateTransactionsRemoved: toSafeNumber(rawCoverage.duplicateTransactionsRemoved, 0),
      truncated: Boolean(rawCoverage.truncated),
      availableMetrics: Array.isArray(rawCoverage.availableMetrics)
        ? (rawCoverage.availableMetrics as string[])
        : [],
      missingMetrics: Array.isArray(rawCoverage.missingMetrics)
        ? (rawCoverage.missingMetrics as string[])
        : [],
    },
  };
}

export function normalizeGenerateFingerprintResponse(
  payload: unknown
): NormalizedGenerateFingerprintResponse {
  const obj = ensureValidResponseObject(payload, 'generateBehavioralFingerprint');
  const rawDevs = obj.deviations;
  if (rawDevs !== undefined && !Array.isArray(rawDevs)) {
    logContractWarning('generateBehavioralFingerprint.deviations', payload);
    throw new ApiError(
      'Invalid API response format for fingerprint generation: expected "deviations" to be an array.'
    );
  }
  const fingerprint =
    obj.fingerprint === null || obj.fingerprint === undefined
      ? null
      : sanitizeFingerprintRecord(obj.fingerprint);
  if (obj.fingerprint !== null && obj.fingerprint !== undefined && !fingerprint) {
    logContractWarning('generateBehavioralFingerprint.fingerprint', payload);
    throw new ApiError(
      'Invalid API response format for fingerprint generation: malformed fingerprint object.'
    );
  }
  const deviations = Array.isArray(rawDevs)
    ? rawDevs.map(sanitizeDeviationRecord).filter((d): d is BehavioralDeviationRecord => d !== null)
    : [];

  return {
    success: true,
    status: typeof obj.status === 'string' ? obj.status : fingerprint ? 'ok' : 'no_data',
    duplicatePrevented: Boolean(obj.duplicatePrevented),
    message: typeof obj.message === 'string' ? obj.message : 'Fingerprint request completed.',
    fingerprint,
    deviations,
  };
}

export function normalizeGetFingerprintResponse(
  payload: unknown
): NormalizedGetFingerprintResponse {
  const obj = ensureValidResponseObject(payload, 'getBehavioralFingerprint');
  const rawDevs = obj.deviations;
  if (rawDevs !== undefined && !Array.isArray(rawDevs)) {
    logContractWarning('getBehavioralFingerprint.deviations', payload);
    throw new ApiError(
      'Invalid API response format for fingerprint retrieval: expected "deviations" to be an array.'
    );
  }
  const rawFp = obj.fingerprint;
  const fingerprint =
    rawFp === null || rawFp === undefined ? null : sanitizeFingerprintRecord(rawFp);
  if (rawFp !== null && rawFp !== undefined && !fingerprint) {
    logContractWarning('getBehavioralFingerprint.fingerprint', payload);
    throw new ApiError(
      'Invalid API response format for fingerprint retrieval: malformed fingerprint object.'
    );
  }

  return {
    success: true,
    found: Boolean(obj.found && fingerprint),
    message: typeof obj.message === 'string' ? obj.message : undefined,
    fingerprint,
    deviations: Array.isArray(rawDevs)
      ? rawDevs.map(sanitizeDeviationRecord).filter((d): d is BehavioralDeviationRecord => d !== null)
      : [],
  };
}

export function normalizeComparisonResponse(payload: unknown): FingerprintComparisonResponse {
  const obj = ensureValidResponseObject(payload, 'compareBehavioralFingerprint');
  const rawMetrics = obj.metricsTable;
  if (rawMetrics !== undefined && !Array.isArray(rawMetrics)) {
    logContractWarning('compareBehavioralFingerprint.metricsTable', payload);
    throw new ApiError(
      'Invalid API response format for comparison: expected "metricsTable" to be an array.'
    );
  }
  const rawDevs = obj.deviations;
  if (rawDevs !== undefined && !Array.isArray(rawDevs)) {
    logContractWarning('compareBehavioralFingerprint.deviations', payload);
    throw new ApiError(
      'Invalid API response format for comparison: expected "deviations" to be an array.'
    );
  }
  return {
    ...(obj as unknown as FingerprintComparisonResponse),
    metricsTable: Array.isArray(rawMetrics) ? rawMetrics : [],
    deviations: Array.isArray(rawDevs)
      ? rawDevs.map(sanitizeDeviationRecord).filter((d): d is BehavioralDeviationRecord => d !== null)
      : [],
    availableAssets: Array.isArray(obj.availableAssets) ? obj.availableAssets : [],
  };
}

export function normalizeFingerprintListResponse(
  payload: unknown
): PaginatedListResponse<FingerprintListItem> {
  const { items, container } = extractArrayFromPayload<unknown>(
    payload,
    'listBehavioralFingerprints',
    ['items', 'fingerprints']
  );

  const sanitized = items
    .filter((entry): entry is Record<string, unknown> => {
      return isPlainObject(entry) && typeof entry.walletAddress === 'string';
    })
    .map((entry) => ({
      ...(entry as unknown as FingerprintListItem),
      fingerprintVersion: toSafeNumber(entry.fingerprintVersion, 1),
      totalTransactions: toSafeNumber(entry.totalTransactions, 0),
    }));

  const limit = Math.max(1, toSafeNumber(container.limit, sanitized.length || 12));
  const total = Math.max(sanitized.length, toSafeNumber(container.total, sanitized.length));
  const page = Math.max(1, toSafeNumber(container.page, 1));
  const totalPages = Math.max(1, toSafeNumber(container.totalPages, Math.ceil(total / limit)));

  return {
    success: true,
    total,
    page,
    limit,
    totalPages,
    items: sanitized,
  };
}

export function normalizeDeviationsResponse(
  payload: unknown
): PaginatedListResponse<BehavioralDeviationRecord> {
  const { items, container } = extractArrayFromPayload<unknown>(
    payload,
    'getBehavioralDeviations',
    ['items', 'deviations']
  );
  const sanitized = items
    .map(sanitizeDeviationRecord)
    .filter((d): d is BehavioralDeviationRecord => d !== null);
  const limit = Math.max(1, toSafeNumber(container.limit, 25));
  const total = Math.max(sanitized.length, toSafeNumber(container.total, sanitized.length));
  const page = Math.max(1, toSafeNumber(container.page, 1));
  const totalPages = Math.max(1, toSafeNumber(container.totalPages, Math.ceil(total / limit)));

  return { success: true, total, page, limit, totalPages, items: sanitized };
}

export function normalizeCounterpartiesResponse(
  payload: unknown
): PaginatedListResponse<CounterpartyRecord> & { disclaimer: string } {
  const { items, container } = extractArrayFromPayload<unknown>(
    payload,
    'getBehavioralCounterparties',
    ['items', 'counterparties']
  );
  const sanitized = items
    .filter((entry): entry is Record<string, unknown> => {
      return isPlainObject(entry) && typeof entry.walletAddress === 'string';
    })
    .map((entry) => ({
      ...(entry as unknown as CounterpartyRecord),
      volumeByAsset: Array.isArray(entry.volumeByAsset) ? entry.volumeByAsset : [],
      relatedTxHashes: Array.isArray(entry.relatedTxHashes) ? entry.relatedTxHashes : [],
    }));

  const limit = Math.max(1, toSafeNumber(container.limit, 15));
  const total = Math.max(sanitized.length, toSafeNumber(container.total, sanitized.length));
  const page = Math.max(1, toSafeNumber(container.page, 1));
  const totalPages = Math.max(1, toSafeNumber(container.totalPages, Math.ceil(total / limit)));

  return {
    success: true,
    total,
    page,
    limit,
    totalPages,
    items: sanitized,
    disclaimer:
      typeof container.disclaimer === 'string'
        ? container.disclaimer
        : 'A shared or repeated counterparty is an observed interaction pattern, not proof of common ownership or coordination.',
  };
}

export function normalizeHistoryResponse(
  payload: unknown
): PaginatedListResponse<FingerprintHistoryItem> {
  const { items, container } = extractArrayFromPayload<unknown>(
    payload,
    'getBehavioralFingerprintHistory',
    ['items', 'history', 'fingerprints']
  );
  const sanitized = items
    .filter((entry): entry is Record<string, unknown> => isPlainObject(entry) && typeof entry._id === 'string')
    .map((entry) => ({
      ...(entry as unknown as FingerprintHistoryItem),
      fingerprintVersion: toSafeNumber(entry.fingerprintVersion, 1),
      totalTransactions: toSafeNumber(entry.totalTransactions, 0),
    }));

  const limit = Math.max(1, toSafeNumber(container.limit, 20));
  const total = Math.max(sanitized.length, toSafeNumber(container.total, sanitized.length));
  const page = Math.max(1, toSafeNumber(container.page, 1));
  const totalPages = Math.max(1, toSafeNumber(container.totalPages, Math.ceil(total / limit)));

  return { success: true, total, page, limit, totalPages, items: sanitized };
}

export function normalizeRecentDeviationsResponse(
  payload: unknown
): { success: boolean; total: number; items: RecentDeviationItem[] } {
  const { items, container } = extractArrayFromPayload<unknown>(
    payload,
    'listRecentBehavioralDeviations',
    ['items', 'deviations']
  );
  const sanitized = items
    .filter((entry): entry is Record<string, unknown> => isPlainObject(entry) && typeof entry.detectionId === 'string')
    .map((entry) => ({
      ...(entry as unknown as RecentDeviationItem),
      supportingTxHashes: Array.isArray(entry.supportingTxHashes)
        ? (entry.supportingTxHashes as string[])
        : [],
    }));
  return {
    success: true,
    total: Math.max(sanitized.length, toSafeNumber(container.total, sanitized.length)),
    items: sanitized,
  };
}

export async function generateBehavioralFingerprint(params: GenerateFingerprintParams) {
  assertApiConfigured();
  const { walletAddress, signal, ...body } = params;
  const res = await apiClient.post<unknown>(
    `/api/behavioral-fingerprinting/${encodeURIComponent(walletAddress)}/generate`,
    body,
    { signal }
  );
  return normalizeGenerateFingerprintResponse(res.data);
}

export async function getBehavioralFingerprint(params: {
  walletAddress: string;
  blockchain?: BlockchainNetworkId;
  version?: number;
  signal?: AbortSignal;
}) {
  assertApiConfigured();
  const res = await apiClient.get<unknown>(
    `/api/behavioral-fingerprinting/${encodeURIComponent(params.walletAddress)}`,
    {
      params: {
        blockchain: params.blockchain || 'ethereum',
        ...(params.version ? { version: params.version } : {}),
      },
      signal: params.signal,
    }
  );
  return normalizeGetFingerprintResponse(res.data);
}

export async function compareBehavioralFingerprint(params: {
  walletAddress: string;
  blockchain?: BlockchainNetworkId;
  period?: ComparisonPeriodPreset;
  startDate?: string;
  endDate?: string;
  baselineStartDate?: string;
  baselineEndDate?: string;
  asset?: string;
  timezone?: string;
  signal?: AbortSignal;
}) {
  assertApiConfigured();
  const res = await apiClient.get<unknown>(
    `/api/behavioral-fingerprinting/${encodeURIComponent(params.walletAddress)}/compare`,
    {
      params: {
        blockchain: params.blockchain || 'ethereum',
        period: params.period || '30d',
        ...(params.startDate ? { startDate: params.startDate } : {}),
        ...(params.endDate ? { endDate: params.endDate } : {}),
        ...(params.baselineStartDate ? { baselineStartDate: params.baselineStartDate } : {}),
        ...(params.baselineEndDate ? { baselineEndDate: params.baselineEndDate } : {}),
        ...(params.asset ? { asset: params.asset } : {}),
        ...(params.timezone ? { timezone: params.timezone } : {}),
      },
      signal: params.signal,
    }
  );
  return normalizeComparisonResponse(res.data);
}

export async function getBehavioralDeviations(params: {
  walletAddress: string;
  blockchain?: BlockchainNetworkId;
  category?: string;
  severity?: string;
  methodology?: string;
  version?: number;
  page?: number;
  limit?: number;
  signal?: AbortSignal;
}) {
  assertApiConfigured();
  const res = await apiClient.get<unknown>(
    `/api/behavioral-fingerprinting/${encodeURIComponent(params.walletAddress)}/deviations`,
    {
      params: {
        blockchain: params.blockchain || 'ethereum',
        ...(params.category && params.category !== 'all' ? { category: params.category } : {}),
        ...(params.severity && params.severity !== 'all' ? { severity: params.severity } : {}),
        ...(params.methodology && params.methodology !== 'all'
          ? { methodology: params.methodology }
          : {}),
        ...(params.version ? { version: params.version } : {}),
        page: params.page || 1,
        limit: params.limit || 25,
      },
      signal: params.signal,
    }
  );
  return normalizeDeviationsResponse(res.data);
}

export async function getBehavioralCounterparties(params: {
  walletAddress: string;
  blockchain?: BlockchainNetworkId;
  search?: string;
  direction?: string;
  asset?: string;
  page?: number;
  limit?: number;
  signal?: AbortSignal;
}) {
  assertApiConfigured();
  const res = await apiClient.get<unknown>(
    `/api/behavioral-fingerprinting/${encodeURIComponent(params.walletAddress)}/counterparties`,
    {
      params: {
        blockchain: params.blockchain || 'ethereum',
        ...(params.search ? { search: params.search } : {}),
        ...(params.direction && params.direction !== 'all' ? { direction: params.direction } : {}),
        ...(params.asset ? { asset: params.asset } : {}),
        page: params.page || 1,
        limit: params.limit || 15,
      },
      signal: params.signal,
    }
  );
  return normalizeCounterpartiesResponse(res.data);
}

export async function getBehavioralFingerprintHistory(params: {
  walletAddress: string;
  blockchain?: BlockchainNetworkId;
  page?: number;
  limit?: number;
  signal?: AbortSignal;
}) {
  assertApiConfigured();
  const res = await apiClient.get<unknown>(
    `/api/behavioral-fingerprinting/${encodeURIComponent(params.walletAddress)}/history`,
    {
      params: {
        blockchain: params.blockchain || 'ethereum',
        page: params.page || 1,
        limit: params.limit || 20,
      },
      signal: params.signal,
    }
  );
  return normalizeHistoryResponse(res.data);
}

export async function listBehavioralFingerprints(params?: {
  blockchain?: BlockchainNetworkId;
  page?: number;
  limit?: number;
  signal?: AbortSignal;
}) {
  assertApiConfigured();
  const { signal, ...query } = params || {};
  const res = await apiClient.get<unknown>('/api/behavioral-fingerprinting', {
    params: query,
    signal,
  });
  return normalizeFingerprintListResponse(res.data);
}

export async function listRecentBehavioralDeviations(limit = 20, signal?: AbortSignal) {
  assertApiConfigured();
  const res = await apiClient.get<unknown>('/api/behavioral-fingerprinting/deviations/recent', {
    params: { limit },
    signal,
  });
  return normalizeRecentDeviationsResponse(res.data);
}
