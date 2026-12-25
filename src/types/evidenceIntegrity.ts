export type EvidenceVerificationStatus = 'pending' | 'verified' | 'mismatch';
export type VerificationResultStatus = 'verified' | 'mismatch' | 'not_found';
export type EvidenceSource = 'manual_upload' | 'report_center' | 'investigation_report';

export type EvidenceCategory =
  | 'Investigation Report'
  | 'Wallet Analysis Report'
  | 'Transaction Analysis Report'
  | 'Fund Flow Report'
  | 'Blockchain Evidence'
  | 'Supporting Document'
  | 'Screenshot / Visual'
  | 'Dataset / Export'
  | 'Other';

export interface EvidenceIntegrityRecord {
  id: string;
  evidenceId: string;
  title: string;
  description: string;
  category: EvidenceCategory | string;
  fileName: string;
  mimeType: string;
  fileExtension: string;
  fileSize: number;
  hashAlgorithm: 'SHA-256' | string;
  originalHash: string;
  latestCalculatedHash: string | null;
  registeredAt: string | null;
  registeredByName: string;
  investigationCaseId: string | null;
  caseId: string | null;
  reportId: string | null;
  reportVersion: number | null;
  latestVerificationStatus: EvidenceVerificationStatus;
  lastVerifiedAt: string | null;
  verificationCount: number;
  version: number;
  previousEvidenceId: string | null;
  source: EvidenceSource;
  archivedAt: string | null;
  isArchived: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface EvidenceVerificationEntry {
  id: string;
  verificationId: string;
  evidenceId: string | null;
  evidenceObjectId: string | null;
  performedByName: string;
  originalHash: string | null;
  calculatedHash: string;
  comparedFileName: string;
  comparedFileSize: number | null;
  verificationStatus: VerificationResultStatus;
  verifiedAt: string | null;
  notes: string;
}

export interface EvidenceAuditEntry {
  id: string;
  eventId: string;
  evidenceId: string | null;
  userId: string | null;
  performedByName: string;
  caseId: string | null;
  eventType:
    | 'evidence_registered'
    | 'original_hash_generated'
    | 'file_verified'
    | 'integrity_mismatch_detected'
    | 'evidence_not_found_check'
    | 'evidence_downloaded'
    | 'new_evidence_version_registered'
    | 'evidence_archived'
    | string;
  timestamp: string | null;
  relevantHash: string | null;
  verificationResult: VerificationResultStatus | null;
  metadata: Record<string, unknown>;
}

export interface EvidenceIntegrityStats {
  totalRegistered: number;
  totalVerified: number;
  totalMismatches: number;
  totalPending: number;
  totalArchived: number;
  totalVerificationAttempts: number;
  totalHashesGenerated: number;
}

export interface EvidenceListResponse {
  success: boolean;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  stats: EvidenceIntegrityStats;
  items: EvidenceIntegrityRecord[];
  categories: string[];
  allowedExtensions: string[];
  maxFileBytes: number;
}

export interface EvidenceDetailsResponse {
  success: boolean;
  evidence: EvidenceIntegrityRecord;
  verificationHistory: EvidenceVerificationEntry[];
  auditLogs: EvidenceAuditEntry[];
  disclaimer: string;
  auditDisclaimer: string;
}

export interface EvidenceVerificationResponse {
  status: VerificationResultStatus;
  badge: 'INTEGRITY VERIFIED' | 'INTEGRITY MISMATCH' | 'EVIDENCE NOT FOUND';
  matched: boolean;
  algorithm: string;
  evidence: EvidenceIntegrityRecord | null;
  originalHash: string | null;
  calculatedHash: string;
  comparedFileName: string;
  comparedFileSize: number;
  verifiedAt: string;
  verification: EvidenceVerificationEntry;
  message: string;
  disclaimer: string;
}

export interface EvidenceHistoryListResponse {
  success: boolean;
  evidenceId?: string;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  items: EvidenceVerificationEntry[];
}
