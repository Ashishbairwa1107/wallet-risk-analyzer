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
    accent: 'border-blue-200/80 dark:border-blue-500/25 hover:border-blue-400',
    iconCls: 'bg-blue-500/12 text-blue-600 dark:text-sky-400',
  },
  {
    icon: BrainCircuit,
    title: 'ML & Anomaly Classification',
    description:
      'Pair FastAPI Random Forest & Isolation Forest models with transparent rule-based fallback baselines when models are unavailable.',
    tag: 'FastAPI + Scikit-Learn',
    accent: 'border-purple-200/80 dark:border-purple-500/25 hover:border-purple-400',
    iconCls: 'bg-purple-500/12 text-purple-600 dark:text-purple-400',
  },
  {
    icon: Activity,
    title: 'Temporal Flow Diagnostics',
    description:
      'Detect rapid fund forwarding windows, bursty UTC execution blocks, and asymmetric incoming vs. outgoing volume.',
    tag: 'Time-Series',
    accent: 'border-cyan-200/80 dark:border-cyan-500/25 hover:border-cyan-400',
    iconCls: 'bg-cyan-500/12 text-cyan-600 dark:text-cyan-400',
  },
  {
    icon: Lightbulb,
    title: 'Evidence-Backed Insights',
    description:
      'Inspect human-readable findings anchored to concrete transaction hashes, block numbers, and observed timestamps.',
    tag: 'Explainable AI',
    accent: 'border-amber-200/80 dark:border-amber-500/25 hover:border-amber-400',
    iconCls: 'bg-amber-500/12 text-amber-600 dark:text-amber-400',
  },
  {
    icon: Network,
    title: 'Interactive Counterparty Graph',
    description:
      'Explore directed fund flows with Cytoscape.js, inspect node volumes, and highlight verified flagged counterparties.',
    tag: 'Graph Topology',
    accent: 'border-pink-200/80 dark:border-pink-500/25 hover:border-pink-400',
    iconCls: 'bg-pink-500/12 text-pink-600 dark:text-pink-400',
  },
  {
    icon: FileDown,
    title: 'Audit-Ready PDF & CSV Exports',
    description:
      'Generate structured multi-section PDF assessments and raw CSV transfer logs with explicit research disclaimers.',
    tag: 'jsPDF + AutoTable',
    accent: 'border-emerald-200/80 dark:border-emerald-500/25 hover:border-emerald-400',
    iconCls: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Validate Public Address',
    description: 'Normalize EVM address format and select the target blockchain network.',
    color: 'text-blue-600 dark:text-sky-400 border-blue-200/80 dark:border-blue-500/25',
  },
  {
    step: '02',
    title: 'Retrieve Ledger History',
    description: 'Query Etherscan / Alchemy APIs (or isolated Demo Dataset) for normal transfers.',
    color: 'text-cyan-600 dark:text-cyan-400 border-cyan-200/80 dark:border-cyan-500/25',
  },
  {
    step: '03',
    title: 'Extract Features & Run ML',
    description: 'Compute flow symmetry, turnaround latency, and counterparty graph metrics.',
    color: 'text-purple-600 dark:text-purple-400 border-purple-200/80 dark:border-purple-500/25',
  },
  {
    step: '04',
    title: 'Inspect Score & Evidence',
    description: 'Review circular gauge, network graph, transaction explorer, and PDF report.',
    color: 'text-emerald-600 dark:text-emerald-400 border-emerald-200/80 dark:border-emerald-500/25',
  },
];

const ARCHITECTURE_LAYERS = [
  {
    icon: Layers,
    layer: 'Frontend Console',
    tech: 'React 18 · TypeScript · Tailwind · Cytoscape.js · Recharts',
    detail: 'Interactive analytics workspace with light/dark themes and explicit Demo vs Live badges.',
    iconCls: 'bg-blue-500/12 text-blue-600 dark:text-sky-400',
  },
  {
    icon: Server,
    layer: 'Orchestration API',
    tech: 'Node.js · Express · MongoDB · JWT Auth · PDFKit',
    detail: 'Validates addresses, fetches on-chain history, persists analyses, and generates reports.',
    iconCls: 'bg-cyan-500/12 text-cyan-600 dark:text-cyan-400',
  },
  {
    icon: Cpu,
    layer: 'ML Inference Microservice',
    tech: 'Python · FastAPI · Scikit-Learn · NetworkX',
    detail: 'Serves Random Forest & Isolation Forest inference with strict schema & scope isolation.',
    iconCls: 'bg-purple-500/12 text-purple-600 dark:text-purple-400',
  },
];

const SAMPLE_WALLETS = [
  {
    label: 'High-Risk Sample',
    address: PRIMARY_DEMO_WALLET,
    tier: 'High (76)',
    tone: 'text-orange-700 border-orange-300 bg-orange-50 dark:text-orange-300 dark:border-orange-500/30 dark:bg-orange-500/15',
  },
  {
    label: 'Medium-Risk Sample',
    address: SECONDARY_DEMO_WALLET,
    tier: 'Medium (44)',
    tone: 'text-amber-800 border-amber-300 bg-amber-50 dark:text-amber-300 dark:border-amber-500/30 dark:bg-amber-500/15',
  },
  {
    label: 'Low-Risk Sample',
    address: LOW_RISK_DEMO_WALLET,
    tier: 'Low (14)',
    tone: 'text-emerald-700 border-emerald-300 bg-emerald-50 dark:text-emerald-300 dark:border-emerald-500/30 dark:bg-emerald-500/15',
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
    <div id="top" className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Navbar />

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200/80 dark:border-[#1E2D47]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 left-1/3 h-96 w-96 rounded-full bg-blue-500/10 blur-3xl dark:bg-sky-500/12"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-1/4 h-80 w-80 rounded-full bg-purple-500/10 blur-3xl dark:bg-purple-500/12"
        />

        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-20">
          {/* Left Column */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="lg:col-span-7"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1 text-xs font-semibold text-blue-700 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Blockchain Forensics &amp; Machine Learning Platform</span>
            </div>

            <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-5xl sm:leading-[1.1]">
              Suspicious Wallet Investigation &amp;{' '}
              <span className="bg-gradient-to-r from-blue-600 via-cyan-500 to-purple-600 bg-clip-text text-transparent dark:from-sky-400 dark:via-cyan-300 dark:to-purple-400">
                Risk Analytics
              </span>
            </h1>

            <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
              Evaluate public EVM addresses with behavioral feature extraction, directional
              counterparty graphs, and explainable ML indicators built for transparent security
              research.
            </p>

            {/* Quick Analyze Form */}
            <form onSubmit={handleAnalyzeSubmit} className="wra-card mt-7 p-4 sm:p-5">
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
                  <BlockchainSelector value={chain} onChange={setChain} label="Network" />
                </div>
              </div>

              {/* Quick Sample Presets */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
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
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition hover:opacity-85 ${sample.tone}`}
                  >
                    {sample.label} · {sample.tier}
                  </button>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-200/80 pt-4 dark:border-[#1E2D47]">
                <button type="submit" className="wra-btn-primary px-5 py-2.5 text-sm">
                  <SearchCheck className="h-4 w-4" />
                  Analyze Wallet
                </button>
                <button
                  type="button"
                  onClick={handleTryDemo}
                  className="wra-btn-secondary px-4 py-2.5 text-sm"
                >
                  Open Sample Report
                  <ArrowRight className="h-4 w-4" />
                </button>
                <Link
                  to="/dashboard"
                  className="ml-auto text-xs font-semibold text-blue-600 hover:underline dark:text-sky-400"
                >
                  Launch Workspace →
                </Link>
              </div>

              <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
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
            <div className="wra-card p-5">
              <div className="flex items-center justify-between border-b border-slate-200/80 pb-3 text-xs dark:border-[#1E2D47]">
                <div>
                  <span className="font-bold text-slate-900 dark:text-white">
                    Interactive Counterparty Topology
                  </span>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Illustrative Demo Preview · Hover any node
                  </p>
                </div>
                <span className="rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300">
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
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#06B6D4" />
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
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#3B82F6" />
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
                <g className="stroke-slate-300/70 dark:stroke-[#263654]" strokeWidth="1.5">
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
                  stroke="#3B82F6"
                  strokeWidth="2"
                  className="animate-flow-dash"
                  markerEnd="url(#arrow-sky)"
                />
                <line
                  x1="92"
                  y1="211"
                  x2="182"
                  y2="168"
                  stroke="#06B6D4"
                  strokeWidth="2"
                  className="animate-flow-dash"
                  markerEnd="url(#arrow-teal)"
                />
                <line
                  x1="210"
                  y1="66"
                  x2="210"
                  y2="124"
                  stroke="#06B6D4"
                  strokeWidth="1.75"
                  className="animate-flow-dash"
                  markerEnd="url(#arrow-teal)"
                />
                <line
                  x1="208"
                  y1="184"
                  x2="206"
                  y2="244"
                  stroke="#3B82F6"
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
                          className="fill-cyan-50 stroke-[#06B6D4] dark:fill-[#131E34]"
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
                            : 'fill-slate-600 dark:fill-slate-400'
                        }`}
                      >
                        {node.sub}
                      </text>
                    </g>
                  );
                })}

                {/* Central Target Wallet */}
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
                    className="animate-pulse stroke-blue-500/35 dark:stroke-sky-400/35"
                    strokeWidth="1.5"
                  />
                  <circle
                    cx="210"
                    cy="155"
                    r="26"
                    className="fill-blue-500/15 stroke-blue-500 dark:stroke-sky-400"
                    strokeWidth="2.5"
                  />
                  <circle cx="210" cy="155" r="9" fill="#3B82F6" />
                  <text
                    x="210"
                    y="198"
                    textAnchor="middle"
                    className="fill-slate-900 font-mono text-[10px] font-bold dark:fill-white"
                  >
                    Target Wallet
                  </text>
                </g>
              </svg>

              {/* Live Hover Inspector */}
              <div className="wra-surface-muted mt-2 px-3.5 py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {hoveredNode.sub}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-sky-400">
                    {hoveredNode.label}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {hoveredNode.flow}
                </p>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-200/80 pt-3 text-center text-[11px] dark:border-[#1E2D47]">
                <div>
                  <span className="block font-bold text-blue-600 dark:text-sky-400">Target</span>
                  <span className="text-slate-500 dark:text-slate-400">Analyzed Address</span>
                </div>
                <div>
                  <span className="block font-bold text-cyan-600 dark:text-cyan-400">Connected</span>
                  <span className="text-slate-500 dark:text-slate-400">Counterparty</span>
                </div>
                <div>
                  <span className="block font-bold text-red-600 dark:text-red-400">Flagged</span>
                  <span className="text-slate-500 dark:text-slate-400">Verified Label</span>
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
            <span className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-sky-400">
              Platform Capabilities
            </span>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              Built for Transparent Blockchain Security Investigation
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Every risk assessment pairs quantitative ledger metrics with inspectable evidence and
              strict separation between live API responses and illustrative demo records.
            </p>
          </div>
          <Link
            to="/model-evaluation"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-600 hover:underline dark:text-purple-400"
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
                className={`wra-card-hover flex flex-col justify-between p-5 ${feat.accent}`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${feat.iconCls}`}>
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300">
                      {feat.tag}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
                    {feat.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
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
        className="border-y border-slate-200/80 bg-white dark:border-[#1E2D47] dark:bg-[#0D1526]"
      >
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
              Investigation Pipeline
            </span>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              End-to-End Evaluation Workflow
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map((item) => (
              <div
                key={item.step}
                className={`wra-card-hover relative p-5 ${item.color}`}
              >
                <span className="font-mono text-xs font-extrabold">STEP {item.step}</span>
                <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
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
          <div className="wra-card p-6 lg:col-span-5">
            <div className="flex items-center gap-2 text-blue-600 dark:text-sky-400">
              <GitFork className="h-4 w-4" />
              <span className="text-xs font-bold uppercase tracking-wider">
                Research Motivation
              </span>
            </div>
            <h3 className="mt-3 text-xl font-extrabold text-slate-900 dark:text-white">
              Why Behavioral &amp; Graph Analysis Matters
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Public ledgers record pseudonymous transfers across thousands of blocks. Manual
              auditing of multi-hop relays, rapid forwarding intervals, and counterparty clusters is
              slow and error-prone. Combining graph structure with temporal statistics provides
              reproducible investigative leads.
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                <span>Side-by-side wallet behavioral comparison</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                <span>Configurable Low / Medium / High / Critical thresholds</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                <span>Strict model isolation between Bitcoin Elliptic &amp; Ethereum wallets</span>
              </li>
            </ul>
          </div>

          <div className="wra-card p-6 lg:col-span-7">
            <div className="flex items-center gap-2 text-purple-600 dark:text-purple-400">
              <Database className="h-4 w-4" />
              <span className="text-xs font-bold uppercase tracking-wider">
                System Architecture
              </span>
            </div>
            <h3 className="mt-3 text-xl font-extrabold text-slate-900 dark:text-white">
              Modular Three-Tier Analytics Stack
            </h3>
            <div className="mt-5 space-y-3">
              {ARCHITECTURE_LAYERS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.layer}
                    className="wra-surface-muted flex items-start gap-3.5 p-4"
                  >
                    <div className={`mt-0.5 rounded-xl p-2.5 ${item.iconCls}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {item.layer}
                        </p>
                        <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-sky-400">
                          {item.tech}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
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
        <div className="mt-8 rounded-2xl border border-amber-300/80 bg-gradient-to-r from-amber-50/90 via-white to-yellow-50/70 p-6 shadow-card dark:border-amber-500/25 dark:from-amber-950/30 dark:via-[#131E34] dark:to-yellow-950/20">
          <div className="flex items-start gap-3.5">
            <div className="mt-0.5 rounded-xl bg-amber-500/15 p-2.5 text-amber-600 dark:text-amber-400">
              <Scale className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Limitations &amp; Responsible Use Policy
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300 md:grid-cols-3">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <p>
                    <strong className="text-slate-900 dark:text-white">
                      Academic Evaluation Scope:
                    </strong>{' '}
                    Built for academic machine learning research and cybersecurity demonstrations,
                    not commercial compliance enforcement.
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <p>
                    <strong className="text-slate-900 dark:text-white">
                      Indicators Are Not Proof:
                    </strong>{' '}
                    Automated scores measure statistical similarity to anomalous transfer patterns
                    and never prove illicit intent or wrongdoing.
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  <Database className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <p>
                    <strong className="text-slate-900 dark:text-white">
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
