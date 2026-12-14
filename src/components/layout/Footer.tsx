import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t border-slate-200/80 bg-white dark:border-[#1E2D47] dark:bg-[#070D19]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 via-sky-500 to-cyan-400 text-white shadow-md shadow-blue-500/20">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <span className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                Wallet Risk Analyzer
              </span>
            </div>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Blockchain-Based Suspicious Wallet Detection Using Machine Learning. Analyze. Detect.
              Understand Blockchain Wallet Risks through explainable transaction features and
              network analysis.
            </p>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-500">
              Academic ML Research Project — Automated risk assessments indicate statistical
              patterns and are not proof of wrongdoing.
            </p>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
              Platform
            </h4>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
              <li>
                <Link to="/dashboard" className="transition hover:text-blue-600 dark:hover:text-sky-400">
                  Analytics Dashboard
                </Link>
              </li>
              <li>
                <Link to="/analyze" className="transition hover:text-blue-600 dark:hover:text-sky-400">
                  Analyze Wallet
                </Link>
              </li>
              <li>
                <Link to="/transactions" className="transition hover:text-cyan-600 dark:hover:text-cyan-400">
                  Transaction Explorer
                </Link>
              </li>
              <li>
                <Link to="/compare" className="transition hover:text-purple-600 dark:hover:text-purple-400">
                  Compare Wallets
                </Link>
              </li>
              <li>
                <Link to="/model-evaluation" className="transition hover:text-purple-600 dark:hover:text-purple-400">
                  ML Model Evaluation
                </Link>
              </li>
              <li>
                <Link to="/reports" className="transition hover:text-cyan-600 dark:hover:text-cyan-400">
                  PDF Reports
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
              Account &amp; Access
            </h4>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
              <li>
                <Link to="/login" className="transition hover:text-blue-600 dark:hover:text-sky-400">
                  Login
                </Link>
              </li>
              <li>
                <Link to="/register" className="transition hover:text-blue-600 dark:hover:text-sky-400">
                  Create Account
                </Link>
              </li>
              <li>
                <Link to="/history" className="transition hover:text-blue-600 dark:hover:text-sky-400">
                  Analysis History
                </Link>
              </li>
              <li>
                <Link to="/settings" className="transition hover:text-blue-600 dark:hover:text-sky-400">
                  Settings &amp; Thresholds
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-slate-200/80 pt-6 text-xs text-slate-500 dark:border-[#1E2D47] dark:text-slate-400 sm:flex-row">
          <p>Wallet Risk Analyzer · Academic Blockchain ML Project</p>
          <p>Supports Ethereum Mainnet (Extensible Multi-Chain Architecture)</p>
        </div>
      </div>
    </footer>
  );
}
