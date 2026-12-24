import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  ArrowLeftRight,
  FileCode2,
  FileText,
  FolderKanban,
  GitBranch,
  LayoutDashboard,
  Network,
  NotebookPen,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { CasePriorityBadge, CaseStatusBadge } from '@/components/investigations/CaseBadges';
import { CaseOverview } from '@/components/investigations/CaseOverview';
import { CaseWallets } from '@/components/investigations/CaseWallets';
import { CaseTransactions } from '@/components/investigations/CaseTransactions';
import { CaseFundFlow } from '@/components/investigations/CaseFundFlow';
import { CaseRelationshipFindings } from '@/components/investigations/CaseRelationshipFindings';
import { CaseContracts } from '@/components/investigations/CaseContracts';
import { CaseEvidence } from '@/components/investigations/CaseEvidence';
import { CaseNotes } from '@/components/investigations/CaseNotes';
import { CaseActivityTimeline } from '@/components/investigations/CaseActivityTimeline';
import { CaseReportGenerator } from '@/components/investigations/CaseReportGenerator';
import { ErrorState } from '@/components/common/ErrorState';
import { InvestigationDetailsSkeleton } from '@/components/common/Skeleton';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import {
  addCaseEvidence,
  addCaseNote,
  addTransactionToCase,
  addWalletToCase,
  attachContractToCase,
  attachFundFlowToCase,
  attachRelationshipToCase,
  deleteCaseNote,
  deleteInvestigationCase,
  downloadInvestigationReportPdf,
  generateInvestigationReport,
  getCaseActivityTimeline,
  getInvestigationCaseById,
  listInvestigationReports,
  removeCaseEvidence,
  removeContractFromCase,
  removeFundFlowFromCase,
  removeRelationshipFromCase,
  removeTransactionFromCase,
  removeWalletFromCase,
  updateCaseNote,
  updateInvestigationCase,
  updateInvestigationCasePriority,
  updateInvestigationCaseStatus,
} from '@/services/investigationService';
import {
  CasePriority,
  CaseStatus,
  EvidenceType,
  InvestigationActivityItem,
  InvestigationCaseDetail,
  InvestigationReportRecord,
  NoteCategory,
  WalletInvestigationLabel,
} from '@/types/investigation';
import { BlockchainNetworkId } from '@/types/wallet';
import { toast } from 'sonner';

type WorkspaceTab =
  | 'overview'
  | 'wallets'
  | 'transactions'
  | 'fundFlow'
  | 'relationships'
  | 'contracts'
  | 'evidence'
  | 'notes'
  | 'activity'
  | 'reports';

const VALID_TABS: WorkspaceTab[] = [
  'overview',
  'wallets',
  'transactions',
  'fundFlow',
  'relationships',
  'contracts',
  'evidence',
  'notes',
  'activity',
  'reports',
];

export function InvestigationDetailsPage() {
  const { caseId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { useDemoMode } = useSettings();

  const tabParam = searchParams.get('tab') as WorkspaceTab | null;
  const initialTab: WorkspaceTab =
    tabParam && VALID_TABS.includes(tabParam) ? tabParam : 'overview';

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);

  useEffect(() => {
    if (tabParam && VALID_TABS.includes(tabParam)) {
      setActiveTab(tabParam);
    }
  }, [tabParam]);
  const [caseData, setCaseData] = useState<InvestigationCaseDetail | null>(null);
  const [activity, setActivity] = useState<InvestigationActivityItem[]>([]);
  const [reports, setReports] = useState<InvestigationReportRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [activityLoading, setActivityLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [downloadingReportId, setDownloadingReportId] = useState<string | null>(null);

  const loadWorkspace = async () => {
    if (!caseId) return;
    setLoading(true);
    setError(null);
    try {
      const [detail, actList, repList] = await Promise.all([
        getInvestigationCaseById(caseId, { useDemoMode }),
        getCaseActivityTimeline(caseId, { useDemoMode }),
        listInvestigationReports(caseId, { useDemoMode }),
      ]);
      setCaseData(detail);
      setActivity(actList);
      setReports(repList);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load investigation case workspace.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseId, useDemoMode]);

  const refreshActivity = async () => {
    if (!caseId) return;
    setActivityLoading(true);
    try {
      const actList = await getCaseActivityTimeline(caseId, { useDemoMode });
      setActivity(actList);
    } finally {
      setActivityLoading(false);
    }
  };

  const applyUpdatedCase = async (updated: InvestigationCaseDetail, successMsg?: string) => {
    setCaseData(updated);
    if (successMsg) toast.success(successMsg);
    await refreshActivity();
  };

  const handleGenerateReport = async () => {
    if (!caseData) return;
    setGeneratingReport(true);
    try {
      const report = await generateInvestigationReport(caseData.caseId, { useDemoMode });
      const repList = await listInvestigationReports(caseData.caseId, { useDemoMode });
      setReports(repList);
      await refreshActivity();
      toast.success(`Generated PDF report ${report.reportId}`);
      setActiveTab('reports');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Report generation failed.');
    } finally {
      setGeneratingReport(false);
    }
  };

  const handleDownloadReport = async (rep: InvestigationReportRecord) => {
    if (!caseData) return;
    setDownloadingReportId(rep.reportId);
    try {
      await downloadInvestigationReportPdf(caseData.caseId, rep.reportId, rep.fileName, {
        useDemoMode,
      });
      toast.success(`Downloaded ${rep.fileName}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Report download failed.');
    } finally {
      setDownloadingReportId(null);
    }
  };

  const tabs: Array<{
    id: WorkspaceTab;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'wallets', label: 'Wallets', icon: Wallet, count: caseData?.counts.wallets },
    {
      id: 'transactions',
      label: 'Transactions',
      icon: ArrowLeftRight,
      count: caseData?.counts.transactions,
    },
    { id: 'fundFlow', label: 'Fund Flow', icon: GitBranch, count: caseData?.counts.fundFlows },
    {
      id: 'relationships',
      label: 'Relationships',
      icon: Network,
      count: caseData?.counts.relationships,
    },
    {
      id: 'contracts',
      label: 'Smart Contracts',
      icon: FileCode2,
      count: caseData?.counts.contracts,
    },
    { id: 'evidence', label: 'Evidence', icon: FolderKanban, count: caseData?.counts.evidence },
    { id: 'notes', label: 'Notes', icon: NotebookPen, count: caseData?.counts.notes },
    { id: 'activity', label: 'Activity', icon: Activity, count: activity.length },
    { id: 'reports', label: 'Reports', icon: FileText, count: reports.length },
  ];

  return (
    <DashboardLayout
      title={caseData ? `${caseData.caseId} — ${caseData.title}` : 'Investigation Workspace'}
      subtitle="Centralized blockchain investigation workspace"
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/investigations"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Investigation Cases
          </Link>

          {caseData && (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/ai-investigation-assistant?caseId=${encodeURIComponent(caseData.caseId)}&source=investigation_case`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-amber-300"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Ask AI About Case
              </Link>
              <CaseStatusBadge status={caseData.status} />
              <CasePriorityBadge priority={caseData.priority} />
            </div>
          )}
        </div>

        {loading ? (
          <InvestigationDetailsSkeleton />
        ) : error || !caseData ? (
          <ErrorState
            title="Unable to Open Investigation Case"
            message={error || 'Investigation case could not be loaded.'}
            onRetry={() => void loadWorkspace()}
          />
        ) : (
          <>
            {/* Navigation Tabs */}
            <div className="wra-card overflow-x-auto p-1.5">
              <nav className="flex min-w-max items-center gap-1" aria-label="Case workspace tabs">
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                        active
                          ? 'bg-gradient-to-r from-pink-600 to-rose-500 text-white shadow-sm'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#0D1526] dark:hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{tab.label}</span>
                      {typeof tab.count === 'number' && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-100 text-slate-600 dark:bg-[#0D1526] dark:text-slate-400'
                          }`}
                        >
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Active Workspace Section */}
            {activeTab === 'overview' && (
              <CaseOverview
                caseData={caseData}
                generatingReport={generatingReport}
                onUpdateDetails={async (payload) => {
                  try {
                    const updated = await updateInvestigationCase(caseData.caseId, payload, {
                      useDemoMode,
                    });
                    await applyUpdatedCase(updated, 'Case details updated');
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Update failed.');
                    throw err;
                  }
                }}
                onChangeStatus={async (status: CaseStatus) => {
                  try {
                    const updated = await updateInvestigationCaseStatus(caseData.caseId, status, {
                      useDemoMode,
                    });
                    await applyUpdatedCase(updated, `Case status changed to ${status}`);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Status update failed.');
                  }
                }}
                onChangePriority={async (priority: CasePriority) => {
                  try {
                    const updated = await updateInvestigationCasePriority(
                      caseData.caseId,
                      priority,
                      { useDemoMode }
                    );
                    await applyUpdatedCase(updated, `Case priority changed to ${priority}`);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Priority update failed.');
                  }
                }}
                onGenerateReport={handleGenerateReport}
                onDeleteCase={async () => {
                  try {
                    await deleteInvestigationCase(caseData.caseId, { useDemoMode });
                    toast.success(`Deleted case ${caseData.caseId}`);
                    navigate('/investigations');
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Failed to delete case.');
                  }
                }}
              />
            )}

            {activeTab === 'wallets' && (
              <CaseWallets
                wallets={caseData.wallets}
                defaultChain={(caseData.blockchainNetworks[0] as BlockchainNetworkId) || 'ethereum'}
                onAddWallet={async (payload: {
                  walletAddress: string;
                  blockchain: BlockchainNetworkId;
                  investigationLabel: WalletInvestigationLabel;
                  description?: string;
                }) => {
                  try {
                    const updated = await addWalletToCase(caseData.caseId, payload, { useDemoMode });
                    await applyUpdatedCase(updated, 'Wallet attached to case');
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Failed to attach wallet.');
                    throw err;
                  }
                }}
                onRemoveWallet={async (walletId) => {
                  try {
                    const updated = await removeWalletFromCase(caseData.caseId, walletId, {
                      useDemoMode,
                    });
                    await applyUpdatedCase(updated, 'Wallet removed from case');
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Failed to remove wallet.');
                  }
                }}
              />
            )}

            {activeTab === 'transactions' && (
              <CaseTransactions
                transactions={caseData.transactions}
                wallets={caseData.wallets}
                defaultChain={(caseData.blockchainNetworks[0] as BlockchainNetworkId) || 'ethereum'}
                onAddTransaction={async (payload) => {
                  try {
                    const updated = await addTransactionToCase(caseData.caseId, payload, {
                      useDemoMode,
                    });
                    await applyUpdatedCase(updated, 'Transaction reference attached');
                  } catch (err) {
                    toast.error(
                      err instanceof Error ? err.message : 'Failed to attach transaction.'
                    );
                    throw err;
                  }
                }}
                onRemoveTransaction={async (transactionId) => {
                  try {
                    const updated = await removeTransactionFromCase(
                      caseData.caseId,
                      transactionId,
                      { useDemoMode }
                    );
                    await applyUpdatedCase(updated, 'Transaction reference removed');
                  } catch (err) {
                    toast.error(
                      err instanceof Error ? err.message : 'Failed to remove transaction.'
                    );
                  }
                }}
              />
            )}

            {activeTab === 'fundFlow' && (
              <CaseFundFlow
                references={caseData.fundFlowReferences}
                onAttachFundFlow={async (payload) => {
                  try {
                    const updated = await attachFundFlowToCase(caseData.caseId, payload, {
                      useDemoMode,
                    });
                    await applyUpdatedCase(updated, 'Fund flow trace linked');
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Failed to link fund flow.');
                    throw err;
                  }
                }}
                onRemoveFundFlow={async (refId) => {
                  try {
                    const updated = await removeFundFlowFromCase(caseData.caseId, refId, {
                      useDemoMode,
                    });
                    await applyUpdatedCase(updated, 'Fund flow reference removed');
                  } catch (err) {
                    toast.error(
                      err instanceof Error ? err.message : 'Failed to remove fund flow.'
                    );
                  }
                }}
              />
            )}

            {activeTab === 'relationships' && (
              <CaseRelationshipFindings
                references={caseData.relationshipAnalysisReferences}
                onAttachRelationship={async (payload) => {
                  try {
                    const updated = await attachRelationshipToCase(caseData.caseId, payload, {
                      useDemoMode,
                    });
                    await applyUpdatedCase(updated, 'Relationship analysis linked');
                  } catch (err) {
                    toast.error(
                      err instanceof Error ? err.message : 'Failed to link relationship analysis.'
                    );
                    throw err;
                  }
                }}
                onRemoveRelationship={async (refId) => {
                  try {
                    const updated = await removeRelationshipFromCase(caseData.caseId, refId, {
                      useDemoMode,
                    });
                    await applyUpdatedCase(updated, 'Relationship reference removed');
                  } catch (err) {
                    toast.error(
                      err instanceof Error ? err.message : 'Failed to remove relationship link.'
                    );
                  }
                }}
              />
            )}

            {activeTab === 'contracts' && (
              <CaseContracts
                references={caseData.contractAnalysisReferences}
                onAttachContract={async (payload) => {
                  try {
                    const updated = await attachContractToCase(caseData.caseId, payload, {
                      useDemoMode,
                    });
                    await applyUpdatedCase(updated, 'Smart contract analysis linked');
                  } catch (err) {
                    toast.error(
                      err instanceof Error ? err.message : 'Failed to link contract analysis.'
                    );
                    throw err;
                  }
                }}
                onRemoveContract={async (refId) => {
                  try {
                    const updated = await removeContractFromCase(caseData.caseId, refId, {
                      useDemoMode,
                    });
                    await applyUpdatedCase(updated, 'Contract reference removed');
                  } catch (err) {
                    toast.error(
                      err instanceof Error ? err.message : 'Failed to remove contract link.'
                    );
                  }
                }}
              />
            )}

            {activeTab === 'evidence' && (
              <CaseEvidence
                caseData={caseData}
                onAddEvidence={async (payload: {
                  evidenceType: EvidenceType;
                  referenceId: string;
                  title: string;
                  description?: string;
                  sourceModule: string;
                }) => {
                  try {
                    const updated = await addCaseEvidence(caseData.caseId, payload, {
                      useDemoMode,
                    });
                    await applyUpdatedCase(updated, 'Evidence linked to case');
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Failed to link evidence.');
                    throw err;
                  }
                }}
                onRemoveEvidence={async (evidenceId) => {
                  try {
                    const updated = await removeCaseEvidence(caseData.caseId, evidenceId, {
                      useDemoMode,
                    });
                    await applyUpdatedCase(updated, 'Evidence link removed');
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Failed to remove evidence.');
                  }
                }}
              />
            )}

            {activeTab === 'notes' && (
              <CaseNotes
                notes={caseData.notes}
                deletedNotesAudit={caseData.deletedNotesAudit}
                wallets={caseData.wallets}
                transactions={caseData.transactions}
                fundFlows={caseData.fundFlowReferences}
                currentUserId={user?.id}
                onAddNote={async (payload: {
                  content: string;
                  category: NoteCategory;
                  linkedWallets?: string[];
                  linkedTransactions?: string[];
                  linkedFundFlowIds?: string[];
                }) => {
                  try {
                    const updated = await addCaseNote(caseData.caseId, payload, { useDemoMode });
                    await applyUpdatedCase(updated, 'Investigation note added');
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Failed to add note.');
                    throw err;
                  }
                }}
                onUpdateNote={async (noteId, payload) => {
                  try {
                    const updated = await updateCaseNote(caseData.caseId, noteId, payload, {
                      useDemoMode,
                    });
                    await applyUpdatedCase(updated, 'Investigation note updated');
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Failed to update note.');
                    throw err;
                  }
                }}
                onDeleteNote={async (noteId) => {
                  try {
                    const updated = await deleteCaseNote(caseData.caseId, noteId, { useDemoMode });
                    await applyUpdatedCase(updated, 'Investigation note deleted');
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Failed to delete note.');
                  }
                }}
              />
            )}

            {activeTab === 'activity' && (
              <CaseActivityTimeline events={activity} loading={activityLoading} />
            )}

            {activeTab === 'reports' && (
              <CaseReportGenerator
                caseId={caseData.caseId}
                reports={reports}
                generating={generatingReport}
                downloadingId={downloadingReportId}
                onGenerateReport={handleGenerateReport}
                onDownloadReport={handleDownloadReport}
              />
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
