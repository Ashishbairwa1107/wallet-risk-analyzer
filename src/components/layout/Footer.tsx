import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white dark:border-[#263449] dark:bg-[#0B1120]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#38BDF8]/15 text-[#38BDF8]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <span className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                Wallet Risk Analyzer
              </span>
            </div>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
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
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-[#F8FAFC]">
              Platform
            </h4>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-[#94A3B8]">
              <li>
                <Link to="/dashboard" className="hover:text-[#38BDF8]">
                  Analytics Dashboard
                </Link>
              </li>
              <li>
                <Link to="/analyze" className="hover:text-[#38BDF8]">
                  Analyze Wallet
                </Link>
              </li>
              <li>
                <Link to="/transactions" className="hover:text-[#38BDF8]">
                  Transaction Explorer
                </Link>
              </li>
              <li>
                <Link to="/compare" className="hover:text-[#38BDF8]">
                  Compare Wallets
                </Link>
              </li>
              <li>
                <Link to="/model-evaluation" className="hover:text-[#38BDF8]">
                  ML Model Evaluation
                </Link>
              </li>
              <li>
                <Link to="/reports" className="hover:text-[#38BDF8]">
                  PDF Reports
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-[#F8FAFC]">
              Account & Access
            </h4>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-[#94A3B8]">
              <li>
                <Link to="/login" className="hover:text-[#38BDF8]">
                  Login
                </Link>
              </li>
              <li>
                <Link to="/register" className="hover:text-[#38BDF8]">
                  Create Account
                </Link>
              </li>
              <li>
                <Link to="/history" className="hover:text-[#38BDF8]">
                  Analysis History
                </Link>
              </li>
              <li>
                <Link to="/settings" className="hover:text-[#38BDF8]">
                  Settings & Thresholds
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-slate-200 pt-6 text-xs text-slate-500 dark:border-[#263449] dark:text-[#94A3B8] sm:flex-row">
          <p>Wallet Risk Analyzer · Academic Blockchain ML Project</p>
          <p>Supports Ethereum Mainnet (Extensible Multi-Chain Architecture)</p>
        </div>
      </div>
    </footer>
  );
}
