import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Info, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { validateEmail, validatePassword } from '@/utils/validators';
import { isApiConfigured } from '@/services/api';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { toast } from 'sonner';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const [forgotNotice, setForgotNotice] = useState(false);

  const { login, enterDemoWorkspace } = useAuth();
  const navigate = useNavigate();
  const apiReady = isApiConfigured();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailRes = validateEmail(email);
    const passRes = validatePassword(password);

    if (!emailRes.valid || !passRes.valid) {
      setErrors({
        email: emailRes.error,
        password: passRes.error,
      });
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      await login({ email: email.trim(), password, rememberMe });
      toast.success('Signed in successfully');
      navigate('/dashboard');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in.';
      setErrors({ form: msg });
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoAccess = () => {
    enterDemoWorkspace();
    toast.info('Entered Demo Workspace Preview');
    navigate('/dashboard');
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-slate-50 px-4 py-8 dark:bg-[#0B1120]">
      <div className="mx-auto flex w-full max-w-md items-center justify-between">
        <Link to="/" className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
          <ShieldCheck className="h-5 w-5 text-[#38BDF8]" />
          Wallet Risk Analyzer
        </Link>
        <ThemeToggle />
      </div>

      <div className="mx-auto my-8 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm dark:border-[#263449] dark:bg-[#172033]">
        <h1 className="text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">Sign in to Workspace</h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
          Access saved wallet analyses, comparisons, and PDF risk reports.
        </p>

        {!apiReady && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <div>
              <p className="font-semibold">Backend Authentication Not Connected</p>
              <p className="mt-0.5">
                VITE_API_BASE_URL is unset. Login validates inputs and prepares the API call, or
                you can explore using the Demo Workspace below.
              </p>
            </div>
          </div>
        )}

        {errors.form && (
          <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-400">
            {errors.form}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="researcher@university.edu"
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              />
            </div>
            {errors.email && <p className="mt-1 text-xs text-red-500">{errors.email}</p>}
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-10 text-sm text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && <p className="mt-1 text-xs text-red-500">{errors.password}</p>}
          </div>

          <div className="flex items-center justify-between text-xs">
            <label className="flex items-center gap-2 text-slate-600 dark:text-[#94A3B8]">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded border-slate-300 text-[#38BDF8] focus:ring-[#38BDF8]"
              />
              Remember me
            </label>

            <button
              type="button"
              onClick={() => setForgotNotice((v) => !v)}
              className="font-medium text-[#38BDF8] hover:underline"
            >
              Forgot Password?
            </button>
          </div>

          {forgotNotice && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
              Password recovery emails are handled by the backend auth service once{' '}
              <code>VITE_API_BASE_URL</code> is connected.
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[#38BDF8] py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-60"
          >
            {submitting ? 'Signing in...' : 'Login'}
          </button>
        </form>

        <div className="mt-4 border-t border-slate-200 pt-4 dark:border-[#263449]">
          <button
            type="button"
            onClick={handleDemoAccess}
            className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-[#1e293b]"
          >
            Continue in Demo Workspace Preview
          </button>
        </div>

        <p className="mt-5 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
          Need an account?{' '}
          <Link to="/register" className="font-semibold text-[#38BDF8] hover:underline">
            Create Account
          </Link>
        </p>
      </div>

      <p className="text-center text-xs text-slate-500 dark:text-[#94A3B8]">
        Academic Machine Learning Research Platform
      </p>
    </div>
  );
}
