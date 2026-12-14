import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Menu, ShieldCheck, X } from 'lucide-react';
import { ThemeToggle } from '@/components/common/ThemeToggle';

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const scrollToSection = (id: string) => {
    setMobileOpen(false);
    if (location.pathname !== '/') {
      navigate('/');
      setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
      }, 120);
      return;
    }
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl dark:border-[#1E2D47] dark:bg-[#070D19]/85">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 via-sky-500 to-cyan-400 text-white shadow-md shadow-blue-500/25">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
              Wallet Risk Analyzer
            </span>
            <span className="hidden text-[10px] font-semibold uppercase tracking-wider text-blue-600 dark:text-sky-400 sm:block">
              Blockchain Intelligence &amp; ML
            </span>
          </div>
        </Link>

        {/* Desktop Links */}
        <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300 md:flex">
          <button
            type="button"
            onClick={() => scrollToSection('top')}
            className="transition hover:text-blue-600 dark:hover:text-sky-400"
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('features')}
            className="transition hover:text-blue-600 dark:hover:text-sky-400"
          >
            Features
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('how-it-works')}
            className="transition hover:text-blue-600 dark:hover:text-sky-400"
          >
            How It Works
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('about')}
            className="transition hover:text-blue-600 dark:hover:text-sky-400"
          >
            Architecture
          </button>
          <Link
            to="/model-evaluation"
            className="transition hover:text-purple-600 dark:hover:text-purple-400"
          >
            ML Evaluation
          </Link>
        </nav>

        {/* Actions */}
        <div className="hidden items-center gap-2.5 md:flex">
          <ThemeToggle />
          <Link
            to="/login"
            className="rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#131E34] dark:hover:text-white"
          >
            Login
          </Link>
          <Link to="/dashboard" className="wra-btn-primary">
            Get Started
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* Mobile Menu Button */}
        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-300"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown */}
      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-4 dark:border-[#1E2D47] dark:bg-[#0D1526] md:hidden">
          <div className="flex flex-col gap-1.5 text-sm font-medium">
            <button
              type="button"
              onClick={() => scrollToSection('top')}
              className="rounded-xl px-3 py-2 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1A2640]"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('features')}
              className="rounded-xl px-3 py-2 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1A2640]"
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('how-it-works')}
              className="rounded-xl px-3 py-2 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1A2640]"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('about')}
              className="rounded-xl px-3 py-2 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1A2640]"
            >
              About
            </button>
            <div className="mt-2 flex flex-col gap-2 border-t border-slate-200 pt-3 dark:border-[#1E2D47]">
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="wra-btn-secondary justify-center"
              >
                Login
              </Link>
              <Link
                to="/dashboard"
                onClick={() => setMobileOpen(false)}
                className="wra-btn-primary justify-center"
              >
                Get Started
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
