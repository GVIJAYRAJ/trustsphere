import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Languages,
  Lock,
  Mail,
  MapPin,
  Navigation,
  Phone,
  ShieldCheck,
  Siren,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { TrustSphereLogo, TrustSphereShieldIcon } from '../TrustSphereLogo';
import { BrandFooter } from '../BrandFooter';
import { GoogleSignInButton } from '../GoogleSignInButton';
import {
  ApiRequestError,
  confirmResetPassword,
  getRememberedIdentifier,
  loginNormalUser,
  registerNormalUser,
  requestForgotPassword,
  setRememberedIdentifier,
} from '../../lib/authSession';
import {
  isGooglePopupBlockedMessage,
  isGoogleVerificationBlockedMessage,
} from '../../lib/firebase';
import type { BackendAuthUser, LanguageCode } from '../../types/safecircle';

interface UserLoginScreenProps {
  language: LanguageCode;
  initialTab?: 'login' | 'register';
  onLanguageChange: (lang: LanguageCode) => void;
  onBack: () => void;
  onSwitchToAdmin?: () => void;
  onUserAuthenticated: (user: BackendAuthUser) => void;
  onGoogleSignIn: () => Promise<void>;
  onClearGoogleError?: () => void;
  googleLoading: boolean;
  googleError: string | null;
}

export const UserLoginScreen: React.FC<UserLoginScreenProps> = ({
  language,
  initialTab = 'login',
  onLanguageChange,
  onBack,
  onSwitchToAdmin,
  onUserAuthenticated,
  onGoogleSignIn,
  onClearGoogleError,
  googleLoading,
  googleError,
}) => {
  const isTa = language === 'ta';
  const [tab, setTab] = useState<'login' | 'register' | 'forgot' | 'reset'>(initialTab);
  const [legalTab, setLegalTab] = useState<'none' | 'terms' | 'privacy'>('none');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Login form state
  const remembered = getRememberedIdentifier();
  const [identifier, setIdentifier] = useState(remembered);
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(Boolean(remembered));
  const [showPassword, setShowPassword] = useState(false);

  // Registration form state
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regLanguage, setRegLanguage] = useState<LanguageCode>(language);
  const [acceptedTerms, setAcceptedTerms] = useState(true);

  // Recovery form state
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetConfirmPass, setResetConfirmPass] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isAdminPortalError, setIsAdminPortalError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsAdminPortalError(false);
    setNotice(null);
    setSubmitting(true);
    try {
      const user = await loginNormalUser(identifier.trim(), loginPassword);
      setRememberedIdentifier(identifier.trim(), rememberMe);
      onUserAuthenticated(user);
    } catch (err: unknown) {
      if (
        err instanceof ApiRequestError &&
        (err.code === 'ADMIN_PORTAL_REQUIRED' || err.status === 403)
      ) {
        setIsAdminPortalError(true);
      }
      setError(err instanceof Error ? err.message : 'Invalid credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const user = await registerNormalUser({
        full_name: fullName.trim(),
        email: regEmail.trim(),
        phone_number: regPhone.trim(),
        password: regPassword,
        confirm_password: regConfirmPassword,
        preferred_language: regLanguage,
        accepted_terms: acceptedTerms,
      });
      onLanguageChange(regLanguage);
      onUserAuthenticated(user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await requestForgotPassword(recoveryEmail.trim());
      setNotice(res.message);
      setTab('reset');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to process recovery request.');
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
        email: recoveryEmail.trim(),
        reset_code: resetCode.trim(),
        new_password: resetNewPass,
        confirm_password: resetConfirmPass,
      });
      setNotice(res.message);
      setIdentifier(recoveryEmail.trim());
      setLoginPassword('');
      setTab('login');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = error || googleError;
  const showEmailPhoneFallback =
    !error &&
    Boolean(
      googleError &&
        (isGoogleVerificationBlockedMessage(googleError) ||
          isGooglePopupBlockedMessage(googleError))
    );

  const inputClass =
    'w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] text-[#0F172A] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0EA5E9]';

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#F8FAFC] dark:bg-[#060B1E] sc-canvas-bg text-[#0F172A] dark:text-slate-100 flex flex-col">
      <div className="h-[3px] w-full sc-top-hairline" />

      {/* Header */}
      <header className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-3 sm:gap-8">
        <div className="flex items-center gap-2 sm:gap-4 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] dark:text-slate-300 hover:text-[#0EA5E9] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">{isTa ? 'பின்செல்க' : 'Back'}</span>
          </button>
          <div className="flex items-center gap-2 border-l border-slate-200 dark:border-sky-900/50 pl-2.5 sm:pl-4 min-w-0">
            <TrustSphereLogo variant="navbar" />
          </div>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#64748B] dark:text-slate-300">
          <button
            type="button"
            onClick={() => setLegalTab('terms')}
            className="hover:text-[#0EA5E9] dark:hover:text-cyan-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isTa ? 'விதிமுறைகள்' : 'Terms'}
          </button>
          <button
            type="button"
            onClick={() => setLegalTab('privacy')}
            className="hover:text-[#0EA5E9] dark:hover:text-cyan-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isTa ? 'தனியுரிமை' : 'Privacy'}
          </button>
        </nav>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-[#0C1532] border border-transparent dark:border-sky-900/50 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => onLanguageChange('en')}
            className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              language === 'en'
                ? 'bg-white dark:bg-[#14224A] text-[#0F172A] dark:text-cyan-300 shadow-sm'
                : 'text-[#64748B] dark:text-slate-400'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => onLanguageChange('ta')}
            className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              language === 'ta'
                ? 'bg-white dark:bg-[#14224A] text-[#0F172A] dark:text-cyan-300 shadow-sm'
                : 'text-[#64748B] dark:text-slate-400'
            }`}
          >
            தமிழ்
          </button>
        </div>
      </header>

      {/* Main Hero + User Auth Card */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 lg:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        <div className="lg:col-span-6 min-w-0 space-y-6">
          <TrustSphereLogo variant="hero" />

          <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.1] text-balance text-[#0F172A] dark:text-white">
            {isTa ? (
              'இணைந்திருங்கள். தயாராக இருங்கள். பாதுகாப்பாக இருங்கள்.'
            ) : (
              <>
                Stay Connected.
                <br />
                Stay Prepared.
                <br />
                <span className="bg-gradient-to-r from-[#2563EB] via-[#0EA5E9] to-[#22D3EE] bg-clip-text text-transparent">
                  Stay Safe.
                </span>
              </>
            )}
          </h1>

          <p className="text-base text-[#64748B] dark:text-slate-300 max-w-xl leading-relaxed">
            {isTa
              ? 'குடும்பத்தினர், மாணவர்கள், பயணிகள் மற்றும் மூத்த குடிமக்களுக்காக உருவாக்கப்பட்டது.'
              : 'Built for families, students, solo travelers, and seniors. Share live GPS only when you choose, track daily journeys, set Safe Zones, and alert trusted contacts in emergencies.'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            {[
              {
                icon: <Users className="w-5 h-5" />,
                title: isTa ? 'நம்பகமான குடும்ப வட்டம்' : 'Trusted Family Circles',
                desc: 'Join with a verified Joining ID to automatically sync live locations across your family circle.',
                tone: 'bg-[#DBEAFE] dark:bg-sky-950/70 text-[#2563EB] dark:text-cyan-400',
              },
              {
                icon: <Navigation className="w-5 h-5" />,
                title: isTa ? 'பாதுகாப்பான பயணம்' : 'Safe Journey Tracker',
                desc: 'Preview routes on Google Maps and confirm safe arrival.',
                tone: 'bg-[#DBEAFE] dark:bg-sky-950/70 text-[#2563EB] dark:text-cyan-400',
              },
              {
                icon: <Siren className="w-5 h-5" />,
                title: isTa ? 'அவசர SOS எச்சரிக்கை' : 'Instant Emergency SOS',
                desc: 'One-tap countdown SOS with trusted contacts & Gmail alerts.',
                tone: 'bg-red-50 dark:bg-red-950/50 text-[#DC2626] dark:text-red-400',
              },
              {
                icon: <Languages className="w-5 h-5" />,
                title: isTa ? 'தமிழ் & ஆங்கில AI' : 'Tamil & English AI',
                desc: 'Bilingual safety preparedness assistant by text or voice.',
                tone: 'bg-[#DBEAFE] dark:bg-sky-950/70 text-[#2563EB] dark:text-cyan-400',
              },
            ].map((item, idx) => (
              <div
                key={idx}
                className="p-4 rounded-2xl bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/45 flex items-start gap-3"
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.tone}`}>
                  {item.icon}
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">{item.title}</h2>
                  <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* User Login / Registration Card */}
        <div className="lg:col-span-6 min-w-0">
          <div className="bg-white dark:bg-[#0A0F2D]/95 border border-slate-200 dark:border-sky-500/35 rounded-3xl overflow-hidden shadow-[0_20px_50px_-14px_rgba(0,212,255,0.24)]">
            <div className="h-[3px] w-full sc-top-hairline" />
            <div className="p-5 sm:p-8 space-y-5">
            {/* Centered Shield & Greeting matching Concept Sheet */}
            <div className="text-center space-y-2">
              <div className="flex justify-center">
                <TrustSphereShieldIcon size={46} />
              </div>
              <h2 className="font-display text-2xl font-bold text-[#0F172A] dark:text-white">
                {tab === 'login'
                  ? isTa
                    ? 'மீண்டும் வருக'
                    : 'Welcome Back'
                  : tab === 'register'
                  ? isTa
                    ? 'புதிய கணக்கு'
                    : 'Create Account'
                  : isTa
                  ? 'கடவுச்சொல் மீட்பு'
                  : 'Account Recovery'}
              </h2>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                {tab === 'login'
                  ? 'Sign in to continue to TrustSphere'
                  : tab === 'register'
                  ? 'Join TrustSphere today'
                  : 'Reset your TrustSphere account password'}
              </p>
            </div>

            {/* Tab Switcher */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#081028] border border-transparent dark:border-sky-900/50 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setNotice(null);
                  setTab('login');
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  tab === 'login'
                    ? 'bg-white dark:bg-[#14224A] text-[#0F172A] dark:text-cyan-300 shadow-sm'
                    : 'text-[#64748B] dark:text-slate-400'
                }`}
              >
                {isTa ? 'உள்நுழைக' : 'User Login'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setNotice(null);
                  setTab('register');
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  tab === 'register'
                    ? 'bg-white dark:bg-[#14224A] text-[#0F172A] dark:text-cyan-300 shadow-sm'
                    : 'text-[#64748B] dark:text-slate-400'
                }`}
              >
                {isTa ? 'புதிய கணக்கு உருவாக்கு' : 'Create New Account'}
              </button>
            </div>

            {displayError && (
              <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-[#DC2626] dark:text-red-300 space-y-2.5">
                <p className="leading-relaxed">{displayError}</p>
                {isAdminPortalError && onSwitchToAdmin && (
                  <button
                    type="button"
                    onClick={onSwitchToAdmin}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ts-btn-primary text-white text-xs font-semibold cursor-pointer"
                  >
                    Go to Admin Login Portal
                  </button>
                )}
                {showEmailPhoneFallback && (
                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClearGoogleError?.();
                        setError(null);
                        setTab('register');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ts-btn-primary text-white text-xs font-semibold cursor-pointer"
                    >
                      {isTa ? 'மின்னஞ்சல் / போன் மூலம் கணக்கு உருவாக்கு' : 'Register with Email / Phone Instead'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClearGoogleError?.();
                        setError(null);
                        setTab('login');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#081028] border border-red-200 dark:border-red-800 text-[#0F172A] dark:text-slate-100 text-xs font-semibold cursor-pointer"
                    >
                      {isTa ? 'மின்னஞ்சலில் உள்நுழைக' : 'Login with Password'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {notice && (
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-[#16A34A] dark:text-emerald-300">
                {notice}
              </div>
            )}

            {tab === 'login' && (
              <div className="space-y-4">
                <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
                  <div>
                    <label htmlFor="user-login-id" className="block text-xs font-semibold mb-1.5">
                      Email or Phone Number
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="user-login-id"
                        type="text"
                        autoComplete="username"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="name@example.com or +91 98765 43210"
                        className={`${inputClass} pl-10`}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="user-login-pass" className="text-xs font-semibold">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setNotice(null);
                          setTab('forgot');
                        }}
                        className="text-xs font-semibold text-[#0EA5E9] hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="user-login-pass"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter your password"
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

                  <label className="flex items-center gap-2 text-xs text-[#64748B] dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 accent-[#0EA5E9] rounded"
                    />
                    <span>Remember my email / phone on this device</span>
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="py-3 px-4 rounded-xl ts-btn-primary text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? 'Signing in...' : 'Login'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setNotice(null);
                        setTab('register');
                      }}
                      className="py-3 px-4 rounded-xl border border-slate-200 dark:border-sky-900/60 hover:bg-slate-50 dark:hover:bg-[#111D42] text-sm font-semibold cursor-pointer transition-colors"
                    >
                      Create New Account
                    </button>
                  </div>
                </form>

                <div className="relative py-1">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200 dark:border-sky-900/50" />
                  </div>
                  <div className="relative flex justify-center text-[11px] uppercase">
                    <span className="bg-white dark:bg-[#0C1532] px-3 text-[#64748B] dark:text-slate-400">
                      Or continue with Google
                    </span>
                  </div>
                </div>

                <GoogleSignInButton
                  onClick={() => void onGoogleSignIn()}
                  disabled={googleLoading}
                  label={googleLoading ? 'Signing in...' : 'Sign in with Google'}
                  className="w-full"
                />
                <p className="text-[11px] text-center text-[#64748B] dark:text-slate-400 leading-relaxed">
                  {isTa
                    ? 'Google உள்நுழைவில் Error 403 வந்தால், மேலே உள்ள "புதிய கணக்கு உருவாக்கு" மூலம் எல்லா மொபைல் மற்றும் லேப்டாப்பிலும் உடனே இணையலாம்.'
                    : 'Using another phone or email? Email & Phone accounts work immediately on every mobile & laptop and sync live locations with Google users.'}
                </p>
              </div>
            )}

            {tab === 'register' && (
              <form onSubmit={(e) => void handleRegister(e)} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="reg-name" className="block text-xs font-semibold mb-1">
                      Full Name
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-name"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Priya Ramesh"
                        className={`${inputClass} pl-9`}
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="reg-phone" className="block text-xs font-semibold mb-1">
                      Phone Number
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-phone"
                        type="tel"
                        required
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className={`${inputClass} pl-9`}
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="reg-email" className="block text-xs font-semibold mb-1">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-email"
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="priya@example.com"
                        className={`${inputClass} pl-9`}
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="reg-lang" className="block text-xs font-semibold mb-1">
                      Preferred Language
                    </label>
                    <select
                      id="reg-lang"
                      value={regLanguage}
                      onChange={(e) => setRegLanguage(e.target.value === 'ta' ? 'ta' : 'en')}
                      className={inputClass}
                    >
                      <option value="en">English</option>
                      <option value="ta">தமிழ் (Tamil)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="reg-pass" className="block text-xs font-semibold mb-1">
                      Password (min 8 chars)
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-pass"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        className={`${inputClass} pl-9 pr-9`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-cyan-400 cursor-pointer"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="reg-confirm" className="block text-xs font-semibold mb-1">
                      Confirm Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-confirm"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={regConfirmPassword}
                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                        className={`${inputClass} pl-9`}
                      />
                    </div>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-[#64748B] dark:text-slate-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#0EA5E9] rounded"
                  />
                  <span>
                    I accept the{' '}
                    <button
                      type="button"
                      onClick={() => setLegalTab('terms')}
                      className="text-[#0EA5E9] underline font-medium cursor-pointer"
                    >
                      Terms & Conditions
                    </button>{' '}
                    and{' '}
                    <button
                      type="button"
                      onClick={() => setLegalTab('privacy')}
                      className="text-[#0EA5E9] underline font-medium cursor-pointer"
                    >
                      Privacy Policy
                    </button>
                    .
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting || !acceptedTerms}
                  className="w-full py-3 rounded-xl ts-btn-primary text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Creating Account...' : 'Create TrustSphere Account'}
                </button>
              </form>
            )}

            {tab === 'forgot' && (
              <form onSubmit={(e) => void handleRequestForgot(e)} className="space-y-4">
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  Enter your registered email address to generate a one-time password recovery code.
                </p>
                <div>
                  <label htmlFor="rec-email" className="block text-xs font-semibold mb-1.5">
                    Registered Email
                  </label>
                  <input
                    id="rec-email"
                    type="email"
                    required
                    value={recoveryEmail}
                    onChange={(e) => setRecoveryEmail(e.target.value)}
                    placeholder="name@example.com"
                    className={inputClass}
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl ts-btn-primary text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  <KeyRound className="w-4 h-4" />
                  {submitting ? 'Generating Code...' : 'Request Recovery Code'}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('login')}
                  className="w-full text-xs font-semibold text-[#64748B] hover:text-[#0EA5E9] cursor-pointer"
                >
                  Back to Login
                </button>
              </form>
            )}

            {tab === 'reset' && (
              <form onSubmit={(e) => void handleCompleteReset(e)} className="space-y-4">
                <div>
                  <label htmlFor="rst-code" className="block text-xs font-semibold mb-1.5">
                    Recovery Code
                  </label>
                  <input
                    id="rst-code"
                    type="text"
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label htmlFor="rst-pass" className="block text-xs font-semibold mb-1.5">
                    New Password
                  </label>
                  <input
                    id="rst-pass"
                    type="password"
                    required
                    minLength={8}
                    value={resetNewPass}
                    onChange={(e) => setResetNewPass(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="rst-confirm" className="block text-xs font-semibold mb-1.5">
                    Confirm New Password
                  </label>
                  <input
                    id="rst-confirm"
                    type="password"
                    required
                    minLength={8}
                    value={resetConfirmPass}
                    onChange={(e) => setResetConfirmPass(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl ts-btn-primary text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Resetting Password...' : 'Reset Password'}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('login')}
                  className="w-full text-xs font-semibold text-[#64748B] hover:text-[#0EA5E9] cursor-pointer"
                >
                  Back to Login
                </button>
              </form>
            )}

            <div className="pt-2 border-t border-slate-100 dark:border-sky-900/40 space-y-1.5 text-[11px] text-[#64748B] dark:text-slate-400">
              <div className="flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-[#0EA5E9] shrink-0" />
                <span>Live GPS shares automatically within your verified Family Circle on login and can be paused anytime.</span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#0EA5E9] shrink-0" />
                <span>Powered by Google Maps Platform for Safe Zones and Journey routes.</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                <span>Normal registrations receive the standard USER role only.</span>
              </div>
            </div>
            </div>
          </div>
        </div>
      </main>

      {/* Terms & Privacy Modal */}
      {legalTab !== 'none' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-lg w-full bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/60 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
                {legalTab === 'terms' ? 'Terms & Conditions' : 'Privacy & Consent Policy'}
              </h3>
              <button
                type="button"
                onClick={() => setLegalTab('none')}
                className="text-xs font-semibold text-[#0EA5E9] cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="text-xs text-[#64748B] dark:text-slate-300 space-y-2.5 leading-relaxed max-h-72 overflow-y-auto">
              {legalTab === 'terms' ? (
                <>
                  <p>
                    TrustSphere is a personal and family safety coordination network. You are responsible for verifying who you invite to your family circle and maintaining accurate emergency contacts.
                  </p>
                  <p>
                    <strong>Emergency Limitation:</strong> TrustSphere does not guarantee physical safety or dispatch emergency responders. Call 112 / 911 / 100 in immediate danger.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    <strong>Circle-Scoped Location Sharing:</strong> Coordinates automatically activate within your verified family circle upon sign-in or joining and can be paused or stopped at any time.
                  </p>
                  <p>
                    <strong>Privacy Isolation:</strong> Administrators cannot view private live GPS locations, private AI assistant chats, or personal journey routes.
                  </p>
                </>
              )}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setLegalTab('none')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl ts-btn-primary text-white text-xs font-semibold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Understood
              </button>
            </div>
          </div>
        </div>
      )}

      <BrandFooter
        language={language}
        onOpenTerms={() => setLegalTab('terms')}
        onOpenPrivacy={() => setLegalTab('privacy')}
      />
    </div>
  );
};
