import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  Cpu,
  Database,
  FileDown,
  GitFork,
  Layers,
  Lightbulb,
  Network,
  Scale,
  SearchCheck,
  Server,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { WalletInput } from '@/components/wallet/WalletInput';
import { BlockchainSelector } from '@/components/wallet/BlockchainSelector';
import { BlockchainNetworkId } from '@/types/wallet';
import { validateWalletAddress } from '@/utils/validators';
import {
  LOW_RISK_DEMO_WALLET,
  PRIMARY_DEMO_WALLET,
  SECONDARY_DEMO_WALLET,
} from '@/data/demoData';

const FEATURES = [
  {
    icon: ShieldCheck,
    title: 'Behavioral Risk Scoring',
    description:
      'Compute an interpretable 0–100 risk score from transaction cadence, pass-through ratios, and counterparty concentration.',
    tag: '0–100 Scale',
  },
  {
    icon: BrainCircuit,
    title: 'ML & Anomaly Classification',
    description:
      'Pair FastAPI Random Forest & Isolation Forest models with transparent rule-based fallback baselines when models are unavailable.',
    tag: 'FastAPI + Scikit-Learn',
  },
  {
    icon: Activity,
    title: 'Temporal Flow Diagnostics',
    description:
      'Detect rapid fund forwarding windows, bursty UTC execution blocks, and asymmetric incoming vs. outgoing volume.',
    tag: 'Time-Series',
  },
  {
    icon: Lightbulb,
    title: 'Evidence-Backed Insights',
    description:
      'Inspect human-readable findings anchored to concrete transaction hashes, block numbers, and observed timestamps.',
    tag: 'Explainable AI',
  },
  {
    icon: Network,
    title: 'Interactive Counterparty Graph',
    description:
      'Explore directed fund flows with Cytoscape.js, inspect node volumes, and highlight verified flagged counterparties.',
    tag: 'Graph Topology',
  },
  {
    icon: FileDown,
    title: 'Audit-Ready PDF & CSV Exports',
    description:
      'Generate structured multi-section PDF assessments and raw CSV transfer logs with explicit research disclaimers.',
    tag: 'jsPDF + AutoTable',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Validate Public Address',
    description: 'Normalize EVM address format and select the target blockchain network.',
  },
  {
    step: '02',
    title: 'Retrieve Ledger History',
    description: 'Query Etherscan / Alchemy APIs (or isolated Demo Dataset) for normal transfers.',
  },
  {
    step: '03',
    title: 'Extract Features & Run ML',
    description: 'Compute flow symmetry, turnaround latency, and counterparty graph metrics.',
  },
  {
    step: '04',
    title: 'Inspect Score & Evidence',
    description: 'Review circular gauge, network graph, transaction explorer, and PDF report.',
  },
];

const ARCHITECTURE_LAYERS = [
  {
    icon: Layers,
    layer: 'Frontend Console',
    tech: 'React 18 · TypeScript · Tailwind · Cytoscape.js · Recharts',
    detail: 'Interactive analytics workspace with light/dark themes and explicit Demo vs Live badges.',
  },
  {
    icon: Server,
    layer: 'Orchestration API',
    tech: 'Node.js · Express · MongoDB · JWT Auth · PDFKit',
    detail: 'Validates addresses, fetches on-chain history, persists analyses, and generates reports.',
  },
  {
    icon: Cpu,
    layer: 'ML Inference Microservice',
    tech: 'Python · FastAPI · Scikit-Learn · NetworkX',
    detail: 'Serves Random Forest & Isolation Forest inference with strict schema & scope isolation.',
  },
];

const SAMPLE_WALLETS = [
  {
    label: 'High-Risk Sample',
    address: PRIMARY_DEMO_WALLET,
    tier: 'High (76)',
    tone: 'text-orange-500 border-orange-500/30 bg-orange-500/10',
  },
  {
    label: 'Medium-Risk Sample',
    address: SECONDARY_DEMO_WALLET,
    tier: 'Medium (44)',
    tone: 'text-amber-500 border-amber-500/30 bg-amber-500/10',
  },
  {
    label: 'Low-Risk Sample',
    address: LOW_RISK_DEMO_WALLET,
    tier: 'Low (14)',
    tone: 'text-emerald-500 border-emerald-500/30 bg-emerald-500/10',
  },
];

interface HeroNode {
  id: string;
  x: number;
  y: number;
  label: string;
  sub: string;
  role: 'analyzed' | 'ordinary' | 'flagged';
  flow: string;
}

const HERO_NODES: HeroNode[] = [
  {
    id: 'target',
    x: 210,
    y: 155,
    label: '0x7a3d...e28a',
    sub: 'Target Wallet',
    role: 'analyzed',
    flow: '12 observed txs · 46.45 ETH in / 45.85 ETH out',
  },
  {
    id: 'bridge',
    x: 84,
    y: 68,
    label: '0x3c91...3310',
    sub: 'Bridge Pool',
    role: 'ordinary',
    flow: '2 incoming txs · 19.65 ETH',
  },
  {
    id: 'relay',
    x: 336,
    y: 72,
    label: '0x88f2...5f66',
    sub: 'Flagged Relay',
    role: 'flagged',
    flow: '2 outgoing txs · 18.40 ETH (Labelled Counterparty)',
  },
  {
    id: 'dex',
    x: 70,
    y: 222,
    label: '0x6b22...e7f6',
    sub: 'DEX Router',
    role: 'ordinary',
    flow: '1 incoming tx · 21.00 ETH',
  },
  {
    id: 'fresh',
    x: 205,
    y: 268,
    label: '0xd411...ef01',
    sub: 'Fresh Wallet B',
    role: 'ordinary',
    flow: '2 outgoing txs · 14.55 ETH',
  },
  {
    id: 'mixer',
    x: 344,
    y: 222,
    label: '0xaa99...ccdd',
    sub: 'Mixer Contract',
    role: 'flagged',
    flow: '1 outgoing tx · 10.40 ETH (Labelled Counterparty)',
  },
  {
    id: 'peer',
    x: 210,
    y: 44,
    label: '0x5a12...b3c4',
    sub: 'Counterparty',
    role: 'ordinary',
    flow: '1 incoming tx · 8.20 ETH',
  },
];

export function HomePage() {
  const [address, setAddress] = useState('');
  const [chain, setChain] = useState<BlockchainNetworkId>('ethereum');
  const [error, setError] = useState<string | undefined>();
  const [hoveredNode, setHoveredNode] = useState<HeroNode>(HERO_NODES[0]);
  const navigate = useNavigate();

  const handleAnalyzeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateWalletAddress(address, chain);
    if (!res.valid) {
      setError(res.error);
      return;
    }
    setError(undefined);
    navigate(
      `/analyze?address=${encodeURIComponent(address.trim())}&chain=${chain}&autorun=1`
    );
  };

  const handleTryDemo = () => {
    navigate('/results/demo-anl-001');
  };

  return (
    <div
      id="top"
      className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-[#F8FAFC]"
    >
      <Navbar />

      {/* Hero Section */}
      <section className="relative border-b border-slate-200 dark:border-[#263449]">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-20">
          {/* Left Column */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="lg:col-span-7"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-3 py-1 text-xs font-medium text-[#0284C7] dark:text-[#38BDF8]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Blockchain Forensics &amp; Machine Learning Platform</span>
            </div>

            <h1 className="mt-5 text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-5xl sm:leading-[1.1]">
              Suspicious Wallet Investigation &amp; Risk Analytics
            </h1>

            <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-[#94A3B8]">
              Evaluate public EVM addresses with behavioral feature extraction, directional
              counterparty graphs, and explainable ML indicators built for transparent security
              research.
            </p>

            {/* Quick Analyze Form */}
            <form
              onSubmit={handleAnalyzeSubmit}
              className="mt-7 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#263449] dark:bg-[#172033] sm:p-5"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-8">
                  <WalletInput
                    value={address}
                    onChange={(val) => {
                      setAddress(val);
                      if (error) setError(undefined);
                    }}
                    error={error}
                    label="Public Wallet Address"
                    placeholder={`e.g. ${PRIMARY_DEMO_WALLET}`}
                  />
                </div>
                <div className="sm:col-span-4">
                  <BlockchainSelector
                    value={chain}
                    onChange={setChain}
                    label="Network"
                  />
                </div>
              </div>

              {/* Quick Sample Presets */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
                  Sample profiles:
                </span>
                {SAMPLE_WALLETS.map((sample) => (
                  <button
                    key={sample.address}
                    type="button"
                    onClick={() => {
                      setAddress(sample.address);
                      setChain('ethereum');
                      setError(undefined);
                    }}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition hover:opacity-85 ${sample.tone}`}
                  >
                    {sample.label} · {sample.tier}
                  </button>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 dark:border-[#263449]">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#38BDF8] px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                >
                  <SearchCheck className="h-4 w-4" />
                  Analyze Wallet
                </button>
                <button
                  type="button"
                  onClick={handleTryDemo}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC] dark:hover:bg-[#1e293b]"
                >
                  Open Sample Report
                  <ArrowRight className="h-4 w-4" />
                </button>
                <Link
                  to="/dashboard"
                  className="ml-auto text-xs font-semibold text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                >
                  Launch Workspace →
                </Link>
              </div>

              <p className="mt-3 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                Automated risk scores summarize statistical patterns in public ledger metadata and
                never constitute proof of wrongdoing.
              </p>
            </form>
          </motion.div>

          {/* Right Column — Animated Interactive Blockchain Connection Visualization */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08 }}
            className="lg:col-span-5"
          >
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#263449] dark:bg-[#111827]">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 text-xs dark:border-[#263449]">
                <div>
                  <span className="font-semibold text-slate-800 dark:text-[#F8FAFC]">
                    Interactive Counterparty Topology
                  </span>
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    Illustrative Demo Preview · Hover any node
                  </p>
                </div>
                <span className="rounded border border-[#14B8A6]/30 bg-[#14B8A6]/10 px-2 py-0.5 font-mono text-[10px] font-medium text-[#14B8A6]">
                  ETH Mainnet
                </span>
              </div>

              <svg
                viewBox="0 0 420 310"
                className="mt-3 w-full"
                role="img"
                aria-label="Animated blockchain wallet network connection diagram"
              >
                <defs>
                  <marker
                    id="arrow-teal"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="5"
                    markerHeight="5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#14B8A6" />
                  </marker>
                  <marker
                    id="arrow-sky"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="5"
                    markerHeight="5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#38BDF8" />
                  </marker>
                  <marker
                    id="arrow-red"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="5"
                    markerHeight="5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#EF4444" />
                  </marker>
                </defs>

                {/* Base Static Structural Edges */}
                <g className="stroke-slate-300/70 dark:stroke-[#263449]" strokeWidth="1.5">
                  <line x1="84" y1="68" x2="210" y2="155" />
                  <line x1="210" y1="44" x2="210" y2="155" />
                  <line x1="70" y1="222" x2="210" y2="155" />
                  <line x1="210" y1="155" x2="205" y2="268" />
                  <line x1="210" y1="155" x2="336" y2="72" />
                  <line x1="210" y1="155" x2="344" y2="222" />
                </g>

                {/* Animated Directional Flow Overlay */}
                <line
                  x1="102"
                  y1="80"
                  x2="184"
                  y2="137"
                  stroke="#38BDF8"
                  strokeWidth="2"
                  className="animate-flow-dash"
                  markerEnd="url(#arrow-sky)"
                />
                <line
                  x1="92"
                  y1="211"
                  x2="182"
                  y2="168"
                  stroke="#14B8A6"
                  strokeWidth="2"
                  className="animate-flow-dash"
                  markerEnd="url(#arrow-teal)"
                />
                <line
                  x1="210"
                  y1="66"
                  x2="210"
                  y2="124"
                  stroke="#14B8A6"
                  strokeWidth="1.75"
                  className="animate-flow-dash"
                  markerEnd="url(#arrow-teal)"
                />
                <line
                  x1="208"
                  y1="184"
                  x2="206"
                  y2="244"
                  stroke="#38BDF8"
                  strokeWidth="1.75"
                  className="animate-flow-dash"
                  markerEnd="url(#arrow-sky)"
                />
                <line
                  x1="234"
                  y1="139"
                  x2="314"
                  y2="87"
                  stroke="#EF4444"
                  strokeWidth="2"
                  className="animate-flow-dash"
                  markerEnd="url(#arrow-red)"
                />
                <line
                  x1="236"
                  y1="168"
                  x2="322"
                  y2="211"
                  stroke="#EF4444"
                  strokeWidth="2"
                  className="animate-flow-dash"
                  markerEnd="url(#arrow-red)"
                />

                {/* Connected Nodes */}
                {HERO_NODES.filter((n) => n.role !== 'analyzed').map((node) => {
                  const isSelected = hoveredNode.id === node.id;
                  return (
                    <g
                      key={node.id}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredNode(node)}
                      onClick={() => setHoveredNode(node)}
                    >
                      {node.role === 'flagged' ? (
                        <polygon
                          points={`${node.x},${node.y - 20} ${node.x + 20},${node.y} ${node.x},${node.y + 20} ${node.x - 20},${node.y}`}
                          className="fill-red-500/15 stroke-[#EF4444]"
                          strokeWidth={isSelected ? 3 : 2}
                        />
                      ) : (
                        <circle
                          cx={node.x}
                          cy={node.y}
                          r="17"
                          className="fill-slate-100 stroke-[#14B8A6] dark:fill-[#172033]"
                          strokeWidth={isSelected ? 3 : 2}
                        />
                      )}
                      <text
                        x={node.x}
                        y={node.y + 31}
                        textAnchor="middle"
                        className={`font-mono text-[9px] ${
                          node.role === 'flagged'
                            ? 'fill-red-500 font-semibold'
                            : 'fill-slate-600 dark:fill-[#94A3B8]'
                        }`}
                      >
                        {node.sub}
                      </text>
                    </g>
                  );
                })}

                {/* Central Target Wallet with subtle pulse ring */}
                <g
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredNode(HERO_NODES[0])}
                  onClick={() => setHoveredNode(HERO_NODES[0])}
                >
                  <circle
                    cx="210"
                    cy="155"
                    r="34"
                    fill="none"
                    className="stroke-[#38BDF8]/30 animate-pulse"
                    strokeWidth="1.5"
                  />
                  <circle
                    cx="210"
                    cy="155"
                    r="26"
                    className="fill-[#38BDF8]/15 stroke-[#38BDF8]"
                    strokeWidth="2.5"
                  />
                  <circle cx="210" cy="155" r="9" fill="#38BDF8" />
                  <text
                    x="210"
                    y="198"
                    textAnchor="middle"
                    className="fill-slate-900 font-mono text-[10px] font-bold dark:fill-[#F8FAFC]"
                  >
                    Target Wallet
                  </text>
                </g>
              </svg>

              {/* Live Hover Inspector */}
              <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs dark:border-[#263449] dark:bg-[#172033]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {hoveredNode.sub}
                  </span>
                  <span className="font-mono text-[11px] text-[#0284C7] dark:text-[#38BDF8]">
                    {hoveredNode.label}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  {hoveredNode.flow}
                </p>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-200 pt-3 text-center text-[11px] dark:border-[#263449]">
                <div>
                  <span className="block font-semibold text-[#38BDF8]">Target</span>
                  <span className="text-slate-500 dark:text-[#94A3B8]">Analyzed Address</span>
                </div>
                <div>
                  <span className="block font-semibold text-[#14B8A6]">Connected</span>
                  <span className="text-slate-500 dark:text-[#94A3B8]">Counterparty</span>
                </div>
                <div>
                  <span className="block font-semibold text-[#EF4444]">Flagged</span>
                  <span className="text-slate-500 dark:text-[#94A3B8]">Verified Label</span>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#38BDF8]">
              Platform Capabilities
            </span>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-3xl">
              Built for Transparent Blockchain Security Investigation
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
              Every risk assessment pairs quantitative ledger metrics with inspectable evidence and
              strict separation between live API responses and illustrative demo records.
            </p>
          </div>
          <Link
            to="/model-evaluation"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284C7] hover:underline dark:text-[#38BDF8]"
          >
            View ML Evaluation Methodology
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition hover:border-[#38BDF8]/50 dark:border-[#263449] dark:bg-[#172033]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#38BDF8]/10 text-[#38BDF8]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                      {feat.tag}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {feat.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                    {feat.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* How It Works Section */}
      <section
        id="how-it-works"
        className="border-y border-slate-200 bg-white dark:border-[#263449] dark:bg-[#111827]"
      >
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#14B8A6]">
              Investigation Pipeline
            </span>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-3xl">
              End-to-End Evaluation Workflow
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map((item) => (
              <div
                key={item.step}
                className="relative rounded-xl border border-slate-200 bg-slate-50 p-5 dark:border-[#263449] dark:bg-[#172033]"
              >
                <span className="font-mono text-xs font-bold text-[#38BDF8]">
                  STEP {item.step}
                </span>
                <h3 className="mt-2 text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Architecture & Technology Stack */}
      <section id="about" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033] lg:col-span-5">
            <div className="flex items-center gap-2 text-[#38BDF8]">
              <GitFork className="h-4 w-4" />
              <span className="text-xs font-semibold uppercase tracking-wider">
                Research Motivation
              </span>
            </div>
            <h3 className="mt-3 text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
              Why Behavioral &amp; Graph Analysis Matters
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
              Public ledgers record pseudonymous transfers across thousands of blocks. Manual
              auditing of multi-hop relays, rapid forwarding intervals, and counterparty clusters is
              slow and error-prone. Combining graph structure with temporal statistics provides
              reproducible investigative leads.
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
                <span>Side-by-side wallet behavioral comparison</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
                <span>Configurable Low / Medium / High / Critical thresholds</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
                <span>Strict model isolation between Bitcoin Elliptic &amp; Ethereum wallets</span>
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033] lg:col-span-7">
            <div className="flex items-center gap-2 text-[#14B8A6]">
              <Database className="h-4 w-4" />
              <span className="text-xs font-semibold uppercase tracking-wider">
                System Architecture
              </span>
            </div>
            <h3 className="mt-3 text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
              Modular Three-Tier Analytics Stack
            </h3>
            <div className="mt-5 space-y-3">
              {ARCHITECTURE_LAYERS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.layer}
                    className="flex items-start gap-3.5 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-[#263449] dark:bg-[#111827]"
                  >
                    <div className="mt-0.5 rounded-lg bg-[#38BDF8]/10 p-2 text-[#38BDF8]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                          {item.layer}
                        </p>
                        <span className="font-mono text-[11px] text-[#0284C7] dark:text-[#38BDF8]">
                          {item.tech}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                        {item.detail}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Limitations & Responsible Use */}
        <div className="mt-8 rounded-xl border border-amber-500/30 bg-amber-500/5 p-6">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-lg bg-amber-500/15 p-2 text-amber-500">
              <Scale className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Limitations &amp; Responsible Use Policy
              </h3>
              <div className="mt-2.5 grid grid-cols-1 gap-4 text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8] md:grid-cols-3">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <p>
                    <strong className="text-slate-900 dark:text-[#F8FAFC]">
                      Academic Evaluation Scope:
                    </strong>{' '}
                    Built for academic machine learning research and cybersecurity demonstrations,
                    not commercial compliance enforcement.
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <p>
                    <strong className="text-slate-900 dark:text-[#F8FAFC]">
                      Indicators Are Not Proof:
                    </strong>{' '}
                    Automated scores measure statistical similarity to anomalous transfer patterns
                    and never prove illicit intent or wrongdoing.
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  <Database className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <p>
                    <strong className="text-slate-900 dark:text-[#F8FAFC]">
                      Honest Data Labelling:
                    </strong>{' '}
                    Demo Mode datasets and unavailable ML metrics are always clearly marked rather
                    than presented as live blockchain telemetry.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
