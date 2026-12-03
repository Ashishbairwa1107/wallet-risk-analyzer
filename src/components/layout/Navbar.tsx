import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, ShieldCheck, X } from 'lucide-react';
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
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur-md dark:border-[#263449] dark:bg-[#0B1120]/90">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#38BDF8]/15 text-[#38BDF8] ring-1 ring-[#38BDF8]/30">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
              Wallet Risk Analyzer
            </span>
            <span className="hidden text-[10px] font-medium text-slate-500 dark:text-[#94A3B8] sm:block">
              ML Blockchain Analytics
            </span>
          </div>
        </Link>

        {/* Desktop Links */}
        <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 dark:text-[#94A3B8] md:flex">
          <button
            type="button"
            onClick={() => scrollToSection('top')}
            className="transition hover:text-slate-900 dark:hover:text-[#F8FAFC]"
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('features')}
            className="transition hover:text-slate-900 dark:hover:text-[#F8FAFC]"
          >
            Features
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('how-it-works')}
            className="transition hover:text-slate-900 dark:hover:text-[#F8FAFC]"
          >
            How It Works
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('about')}
            className="transition hover:text-slate-900 dark:hover:text-[#F8FAFC]"
          >
            Architecture
          </button>
          <Link
            to="/model-evaluation"
            className="transition hover:text-slate-900 dark:hover:text-[#F8FAFC]"
          >
            ML Evaluation
          </Link>
        </nav>

        {/* Actions */}
        <div className="hidden items-center gap-3 md:flex">
          <ThemeToggle />
          <Link
            to="/login"
            className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#172033] dark:hover:text-[#F8FAFC]"
          >
            Login
          </Link>
          <Link
            to="/dashboard"
            className="rounded-lg bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-300"
          >
            Get Started
          </Link>
        </div>

        {/* Mobile Menu Button */}
        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="rounded-lg border border-slate-200 p-2 text-slate-600 dark:border-[#263449] dark:text-[#94A3B8]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown */}
      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-4 dark:border-[#263449] dark:bg-[#0B1120] md:hidden">
          <div className="flex flex-col gap-2 text-sm font-medium">
            <button
              type="button"
              onClick={() => scrollToSection('top')}
              className="rounded-lg px-3 py-2 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#172033]"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('features')}
              className="rounded-lg px-3 py-2 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#172033]"
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('how-it-works')}
              className="rounded-lg px-3 py-2 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#172033]"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('about')}
              className="rounded-lg px-3 py-2 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#172033]"
            >
              About
            </button>
            <div className="mt-2 flex flex-col gap-2 border-t border-slate-200 pt-3 dark:border-[#263449]">
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-center text-slate-700 dark:border-[#263449] dark:text-slate-200"
              >
                Login
              </Link>
              <Link
                to="/dashboard"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg bg-[#38BDF8] px-4 py-2 text-center font-semibold text-slate-950"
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
