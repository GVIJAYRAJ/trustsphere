import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldAlert,
} from 'lucide-react';
import { TrustSphereLogo, TrustSphereShieldIcon } from '../TrustSphereLogo';
import { BrandFooter } from '../BrandFooter';
import {
  confirmResetPassword,
  fetchAdminStatus,
  loginAdmin,
  requestForgotPassword,
  setupAdminPassword,
} from '../../lib/authSession';
import type { BackendAuthUser, LanguageCode } from '../../types/safecircle';

interface AdminLoginScreenProps {
  language: LanguageCode;
  onBack: () => void;
  onAdminAuthenticated: (user: BackendAuthUser) => void;
}

export const AdminLoginScreen: React.FC<AdminLoginScreenProps> = ({
  language,
  onBack,
  onAdminAuthenticated,
}) => {
  const isTa = language === 'ta';

  const [loadingStatus, setLoadingStatus] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [authorizedAdminEmail, setAuthorizedAdminEmail] = useState('gvijayraj2005@gmail.com');

  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const [email, setEmail] = useState('gvijayraj2005@gmail.com');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchAdminStatus()
      .then((status) => {
        if (!active) return;
        setConfigured(status.configured);
        if (status.adminEmail) {
          setAuthorizedAdminEmail(status.adminEmail);
          setEmail(status.adminEmail);
        }
      })
      .catch(() => {
        // Default to standard login view if status check fails
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const user = await setupAdminPassword({
        email: email.trim(),
        password,
        confirmPassword,
      });
      onAdminAuthenticated(user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to initialize administrator password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const user = await loginAdmin(email.trim(), password);
      onAdminAuthenticated(user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid administrator credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await requestForgotPassword(email.trim());
      setNotice(res.message);
      setMode('reset');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to request password recovery.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await confirmResetPassword({
        email: email.trim(),
        reset_code: resetCode.trim(),
        new_password: password,
        confirm_password: confirmPassword,
      });
      setNotice(res.message);
      setPassword('');
      setConfirmPassword('');
      setResetCode('');
      setMode('login');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reset administrator password.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] text-[#0F172A] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0EA5E9]';

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#F8FAFC] dark:bg-[#060B1E] sc-canvas-bg text-[#0F172A] dark:text-slate-100 flex flex-col">
      <header className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-semibold text-[#64748B] dark:text-slate-300 hover:text-[#0EA5E9] cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="sm:hidden">{isTa ? 'பின்செல்க' : 'Back'}</span>
          <span className="hidden sm:inline">{isTa ? 'பின்செல்க' : 'Back to Login Selection'}</span>
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <TrustSphereLogo variant="navbar" subtitle="Admin" />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-6 sm:py-8">
        <div className="max-w-md w-full bg-white dark:bg-[#0A0F2D]/95 border border-slate-200 dark:border-sky-500/35 rounded-3xl overflow-hidden shadow-[0_20px_50px_-14px_rgba(0,212,255,0.24)]">
          <div className="h-[3px] w-full sc-top-hairline" />
          <div className="p-5 sm:p-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="flex justify-center">
              <TrustSphereShieldIcon size={50} />
            </div>
            <h1 className="font-display text-2xl font-bold text-[#0F172A] dark:text-white">
              {!configured
                ? 'First-Run Admin Setup'
                : mode === 'login'
                ? 'Administrator Login'
                : 'Admin Password Recovery'}
            </h1>
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              Authorized console for TrustSphere system administration
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F8FAFC] dark:bg-[#081028] border border-slate-200/80 dark:border-sky-900/50 text-xs text-[#64748B] dark:text-slate-300 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[#0EA5E9] shrink-0 mt-0.5" />
            <span>
              Protected by backend role verification (ADMIN only), rate limiting, and audit logging. Public admin registration is disabled.
            </span>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-[#DC2626] dark:text-red-300 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-[#16A34A] dark:text-emerald-300 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {loadingStatus ? (
            <div className="py-8 text-center text-xs text-[#64748B] dark:text-slate-400">
              Verifying administrator portal status...
            </div>
          ) : !configured ? (
            <form onSubmit={(e) => void handleInitialSetup(e)} className="space-y-4">
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-sky-950/40 border border-blue-200 dark:border-sky-800 text-xs text-blue-900 dark:text-sky-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#0EA5E9]" />
                <span>
                  No <code className="font-mono">ADMIN_PASSWORD</code> secret is configured yet. Set the initial administrator password for <strong className="font-semibold">{authorizedAdminEmail}</strong> below. Once set, this setup locks automatically.
                </span>
              </div>

              <div>
                <label htmlFor="admin-setup-email" className="block text-xs font-semibold mb-1.5">
                  Authorized Admin Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="admin-setup-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={`${inputClass} pl-10`}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="admin-setup-pass" className="block text-xs font-semibold mb-1.5">
                  Create Admin Password (min 8 characters)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="admin-setup-pass"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter strong password"
                    className={`${inputClass} pl-10 pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-cyan-400 cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="admin-setup-confirm" className="block text-xs font-semibold mb-1.5">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="admin-setup-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className={`${inputClass} pl-10`}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl ts-btn-primary text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Claiming Admin Access...' : 'Set Password & Open Admin Dashboard'}
              </button>
            </form>
          ) : mode === 'login' ? (
            <form onSubmit={(e) => void handleAdminLogin(e)} className="space-y-4">
              <div>
                <label htmlFor="admin-email" className="block text-xs font-semibold mb-1.5">
                  Admin Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="admin-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="gvijayraj2005@gmail.com"
                    className={`${inputClass} pl-10`}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="admin-password" className="text-xs font-semibold">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setNotice(null);
                      setMode('forgot');
                    }}
                    className="text-xs font-semibold text-[#0EA5E9] hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter administrator password"
                    className={`${inputClass} pl-10 pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-cyan-400 cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl ts-btn-primary text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Verifying Credentials...' : 'Sign In as Administrator'}
              </button>
            </form>
          ) : mode === 'forgot' ? (
            <form onSubmit={(e) => void handleRequestReset(e)} className="space-y-4">
              <div>
                <label htmlFor="admin-rec-email" className="block text-xs font-semibold mb-1.5">
                  Administrator Email
                </label>
                <input
                  id="admin-rec-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl ts-btn-primary text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                <KeyRound className="w-4 h-4" />
                {submitting ? 'Issuing Recovery Code...' : 'Request Recovery Code'}
              </button>
              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full text-xs font-semibold text-[#64748B] hover:text-[#0EA5E9] cursor-pointer"
              >
                Return to Admin Login
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleCompleteReset(e)} className="space-y-4">
              <div>
                <label htmlFor="admin-reset-code" className="block text-xs font-semibold mb-1.5">
                  One-Time Recovery Code
                </label>
                <input
                  id="admin-reset-code"
                  type="text"
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder="8-character code"
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="admin-new-pass" className="block text-xs font-semibold mb-1.5">
                  New Password
                </label>
                <input
                  id="admin-new-pass"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="admin-new-confirm" className="block text-xs font-semibold mb-1.5">
                  Confirm New Password
                </label>
                <input
                  id="admin-new-confirm"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl ts-btn-primary text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Updating Password...' : 'Reset Administrator Password'}
              </button>
              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full text-xs font-semibold text-[#64748B] hover:text-[#0EA5E9] cursor-pointer"
              >
                Return to Admin Login
              </button>
            </form>
          )}
          </div>
        </div>
      </main>
      <BrandFooter language={language} isAdmin />
    </div>
  );
};
