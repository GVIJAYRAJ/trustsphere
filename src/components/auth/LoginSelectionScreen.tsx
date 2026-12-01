import React, { useState } from 'react';
import {
  ArrowRight,
  Bell,
  Bot,
  CheckCircle2,
  Compass,
  Flag,
  Handshake,
  Languages,
  Lock,
  MapPin,
  Moon,
  ShieldCheck,
  Siren,
  Sun,
  Users,
} from 'lucide-react';
import { TrustSphereLogo, TrustSphereShieldIcon } from '../TrustSphereLogo';
import { BrandFooter } from '../BrandFooter';
import type { LanguageCode } from '../../types/safecircle';

interface LoginSelectionScreenProps {
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSelectAdmin: () => void;
  onSelectUser: (initialTab?: 'login' | 'register') => void;
  sessionNotice?: string | null;
}

export const LoginSelectionScreen: React.FC<LoginSelectionScreenProps> = ({
  language,
  onLanguageChange,
  theme,
  onToggleTheme,
  onSelectAdmin,
  onSelectUser,
  sessionNotice,
}) => {
  const [legalTab, setLegalTab] = useState<'none' | 'terms' | 'privacy'>('none');
  const isTa = language === 'ta';

  const pillars = [
    {
      icon: <Flag className="w-4 h-4 text-[#00D4FF]" />,
      title: isTa ? 'பாதுகாப்புப் புகார்கள்' : 'Report Safety Issues',
      desc: isTa ? 'சாலை மற்றும் பகுதி எச்சரிக்கைகள்' : 'Neighborhood hazards & verified safe spots',
    },
    {
      icon: <Users className="w-4 h-4 text-[#38BDF8]" />,
      title: isTa ? 'சமூக இணைப்பு' : 'Connect Community',
      desc: isTa ? 'குடும்ப வட்டம் & நேரடி வரைபடம்' : 'Trusted family circles & live traffic map',
    },
    {
      icon: <Bell className="w-4 h-4 text-[#00D4FF]" />,
      title: isTa ? 'உடனடி எச்சரிக்கைகள்' : 'Get Real-Time Alerts',
      desc: isTa ? 'SOS, பயணம் & குறைந்த பேட்டரி' : 'SOS triggers, journeys & low-battery alerts',
    },
    {
      icon: <Handshake className="w-4 h-4 text-[#8B5CF6]" />,
      title: isTa ? 'நம்பிக்கை உருவாக்கம்' : 'Build Trust',
      desc: isTa ? 'அனுமதி அடிப்படையிலான தனியுரிமை' : 'Consent-first privacy & role isolation',
    },
  ];

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#F8FAFC] dark:bg-[#060B1E] sc-canvas-bg text-[#0F172A] dark:text-slate-100 flex flex-col">
      <div className="h-[3px] w-full sc-top-hairline" />

      {/* Top Bar (3-zone contract) */}
      <header className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-3 sm:gap-8">
        <div className="flex items-center min-w-0">
          <TrustSphereLogo variant="navbar" />
        </div>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#64748B] dark:text-slate-300">
          <a
            href="#features"
            className="hover:text-[#00D4FF] whitespace-nowrap shrink-0 transition-colors"
          >
            {isTa ? 'அம்சங்கள்' : 'Features'}
          </a>
          <a
            href="#portals"
            className="hover:text-[#00D4FF] whitespace-nowrap shrink-0 transition-colors"
          >
            {isTa ? 'போர்ட்டல்கள்' : 'Portals'}
          </a>
          <button
            type="button"
            onClick={() => setLegalTab('terms')}
            className="hover:text-[#00D4FF] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            {isTa ? 'விதிமுறைகள்' : 'Terms'}
          </button>
          <button
            type="button"
            onClick={() => setLegalTab('privacy')}
            className="hover:text-[#00D4FF] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            {isTa ? 'தனியுரிமை' : 'Privacy'}
          </button>
        </nav>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onLanguageChange(language === 'en' ? 'ta' : 'en')}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 dark:border-sky-900/60 bg-white dark:bg-[#0A0F2D] text-xs font-semibold hover:bg-slate-50 dark:hover:bg-[#111D42] cursor-pointer whitespace-nowrap transition-colors"
          >
            <Languages className="w-3.5 h-3.5 text-[#00D4FF]" />
            {language === 'en' ? 'தமிழ்' : 'English'}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="p-2 rounded-xl border border-slate-200 dark:border-sky-900/60 bg-white dark:bg-[#0A0F2D] hover:bg-slate-50 dark:hover:bg-[#111D42] cursor-pointer transition-colors"
            aria-label="Toggle color theme"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-[#F59E0B]" />
            ) : (
              <Moon className="w-4 h-4 text-slate-600" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onSelectUser('register')}
            className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-xl ts-btn-primary text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            {isTa ? 'பதிவு செய்க' : 'Register'}
          </button>
        </div>
      </header>

      {/* Main Selection Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 lg:py-12 flex flex-col justify-center gap-8 sm:gap-10">
        {/* Asymmetric Hero Showcase */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-6 min-w-0 space-y-6">
            <TrustSphereLogo variant="hero" />

            <div className="space-y-3">
              <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.1] text-balance text-[#0F172A] dark:text-white">
                {isTa ? (
                  'TrustSphere-க்கு வரவேற்கிறோம்'
                ) : (
                  <>
                    Your Safety.
                    <br />
                    Your Trust.
                    <br />
                    <span className="bg-gradient-to-r from-[#00D4FF] via-[#38BDF8] to-[#8B5CF6] bg-clip-text text-transparent">
                      Your Community.
                    </span>
                  </>
                )}
              </h1>
              <p className="text-sm sm:text-base text-[#475569] dark:text-slate-300 max-w-xl leading-relaxed">
                {isTa
                  ? 'குடும்ப வட்டம், பாதுகாப்பான பயணம் மற்றும் சமூக பாதுகாப்புக்காக TrustSphere மக்களை இணைக்கிறது.'
                  : 'TrustSphere connects people, builds safer communities, and protects your family circle with consent-first live location sharing, traffic maps, and instant SOS alerts.'}
              </p>
            </div>

            {/* Hero Primary & Secondary Actions */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onSelectUser('register')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl ts-btn-primary text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                <span>{isTa ? 'சமூகத்தில் சேரவும்' : 'Join Our Community'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onSelectUser('login')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-300 dark:border-sky-500/40 bg-white dark:bg-[#0A0F2D] hover:bg-slate-50 dark:hover:bg-[#111D42] text-[#0F172A] dark:text-white text-sm font-semibold cursor-pointer whitespace-nowrap transition-colors"
              >
                {isTa ? 'பயனர் உள்நுழைவு' : 'User Login'}
              </button>
            </div>

            {/* 3-Column Platform Capabilities Strip */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-4 pt-4 border-t border-slate-200/80 dark:border-sky-900/50">
              <div className="min-w-0">
                <p className="font-display text-xs sm:text-base font-bold text-[#0F172A] dark:text-[#00D4FF] break-words">
                  Circle Sync
                </p>
                <p className="text-[11px] text-[#64748B] dark:text-slate-400 break-words">
                  {isTa ? 'இணைந்தவுடன் GPS பகிர்வு' : 'Auto-Share on Join'}
                </p>
              </div>
              <div className="min-w-0 border-l border-slate-200/80 dark:border-sky-900/50 pl-2.5 sm:pl-4">
                <p className="font-display text-xs sm:text-base font-bold text-[#0F172A] dark:text-white break-words">
                  EN / தமிழ்
                </p>
                <p className="text-[11px] text-[#64748B] dark:text-slate-400 break-words">
                  {isTa ? 'இருமொழி AI வழிகாட்டி' : 'Bilingual Safety AI'}
                </p>
              </div>
              <div className="min-w-0 border-l border-slate-200/80 dark:border-sky-900/50 pl-2.5 sm:pl-4">
                <p className="font-display text-xs sm:text-base font-bold text-[#0F172A] dark:text-[#8B5CF6] break-words">
                  Live SOS
                </p>
                <p className="text-[11px] text-[#64748B] dark:text-slate-400 break-words">
                  {isTa ? 'போக்குவரத்து & மண்டலங்கள்' : 'Traffic & Safe Zones'}
                </p>
              </div>
            </div>
          </div>

          {/* Interactive Code-Built Cyber-Horizon Hero Card (No Static Collage Image) */}
          <div className="lg:col-span-6 min-w-0">
            <div className="relative rounded-3xl overflow-hidden border border-slate-200 dark:border-sky-500/35 bg-gradient-to-br from-[#0A1335] via-[#070E28] to-[#060B1E] text-white shadow-[0_24px_64px_-16px_rgba(0,212,255,0.3)]">
              <div className="h-[3px] w-full sc-top-hairline" />

              {/* Subtle radial cyber glow */}
              <div
                className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full bg-[#00D4FF]/15 blur-3xl"
                aria-hidden="true"
              />
              <div
                className="pointer-events-none absolute -bottom-24 -left-20 w-64 h-64 rounded-full bg-[#8B5CF6]/15 blur-3xl"
                aria-hidden="true"
              />

              <div className="relative p-5 sm:p-7 space-y-5">
                <div className="flex items-center justify-between gap-4 pb-4 border-b border-sky-800/40">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-2xl bg-[#0C1942] border border-cyan-400/35 flex items-center justify-center shrink-0 shadow-[0_0_24px_-4px_rgba(0,212,255,0.45)]">
                      <TrustSphereShieldIcon size={36} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-display text-base sm:text-lg font-bold text-white truncate">
                        {isTa ? 'TrustSphere பாதுகாப்பு வலை' : 'TrustSphere Safety Grid'}
                      </p>
                      <p className="text-xs text-cyan-300/90 truncate">
                        {isTa
                          ? 'குடும்ப இணைப்பு · நேரடி வரைபடம் · அவசர SOS'
                          : 'Verified Circles · Live Traffic · Emergency SOS'}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#00D4FF] shrink-0">
                    <Lock className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">RBAC</span>
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="p-4 rounded-2xl bg-[#0C163B]/90 border border-sky-700/45 flex items-start gap-3.5">
                    <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/30 text-[#00D4FF] flex items-center justify-center shrink-0">
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-white">
                        {isTa ? 'குடும்ப வட்டத்தில் உடனடி இருப்பிடப் பகிர்வு' : 'Family Circle Auto-Share'}
                      </p>
                      <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5 leading-relaxed">
                        {isTa
                          ? 'சரியான ஜாயினிங் ஐடியுடன் இணைந்தவுடன் குடும்பத்தினர் அனைவரும் ஒருவரின் இருப்பிடத்தை ஒருவர் காணலாம்.'
                          : 'Joining with a verified invite code automatically activates circle-scoped GPS visibility so every family member stays in view.'}
                      </p>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#0C163B]/90 border border-sky-700/45 flex items-start gap-3.5">
                    <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-400/30 text-[#38BDF8] flex items-center justify-center shrink-0">
                      <Compass className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-white">
                        {isTa ? 'பாதுகாப்பான பயணம் & நேரடி போக்குவரத்து' : 'Safe Journey & Live Traffic'}
                      </p>
                      <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5 leading-relaxed">
                        {isTa
                          ? 'Google Maps வழித்தட முன்னோட்டம், போக்குவரத்து நெரிசல் மற்றும் பாதுகாப்பு மண்டல எச்சரிக்கைகள்.'
                          : 'Preview Google Maps routes, inspect live road congestion, and trigger arrival/departure Safe Zone notifications.'}
                      </p>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#0C163B]/90 border border-sky-700/45 flex items-start gap-3.5">
                    <div className="w-9 h-9 rounded-xl bg-red-500/15 border border-red-400/35 text-red-400 flex items-center justify-center shrink-0">
                      <Siren className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs sm:text-sm font-bold text-white">
                          {isTa ? 'உடனடி SOS & EN/தமிழ் AI' : 'Instant SOS Pulse & EN/தமிழ் AI'}
                        </p>
                        <Bot className="w-3.5 h-3.5 text-[#8B5CF6] shrink-0" />
                      </div>
                      <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5 leading-relaxed">
                        {isTa
                          ? '5 வினாடி அவசர SOS எச்சரிக்கை, Gmail தொடர்பு அறிவிப்பு மற்றும் தமிழ்/ஆங்கில பாதுகாப்பு AI.'
                          : '5-second emergency SOS broadcast, Gmail contact alerts, and bilingual preparedness guidance on every device.'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-5 sm:px-7 py-3.5 bg-[#060B1E]/90 border-t border-sky-900/50 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#00D4FF]">
                  {isTa ? 'பாதுகாப்பான நாளைக்காக ஒன்றிணைவோம்' : 'Together for a Safer Tomorrow'}
                </span>
                <span className="text-slate-300">
                  EN / தமிழ் · Circle-Scoped GPS · Cross-Device
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 4 Core TrustSphere Pillars */}
        <div id="features" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {pillars.map((pillar) => (
            <div
              key={pillar.title}
              className="flex items-start gap-3 p-4 rounded-2xl bg-white/95 dark:bg-[#0A0F2D]/95 border border-slate-200/90 dark:border-sky-900/50 shadow-xs"
            >
              <div className="w-9 h-9 rounded-xl bg-[#DBEAFE]/70 dark:bg-[#060B1E] border border-sky-200/60 dark:border-sky-500/30 flex items-center justify-center shrink-0">
                {pillar.icon}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#0F172A] dark:text-white">
                  {pillar.title}
                </p>
                <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5 leading-snug">
                  {pillar.desc}
                </p>
              </div>
            </div>
          ))}
        </div>

        {sessionNotice && (
          <div className="w-full p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs font-medium text-amber-900 dark:text-amber-200 text-center">
            {sessionNotice}
          </div>
        )}

        <div id="portals" className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          {/* Card 1: Admin Login */}
          <div className="bg-white dark:bg-[#0A0F2D] border border-slate-200 dark:border-sky-900/50 rounded-2xl overflow-hidden transition-transform duration-150 hover:-translate-y-0.5 flex flex-col justify-between shadow-sm">
            <div className="h-[3px] w-full bg-gradient-to-r from-slate-700 via-sky-500 to-cyan-400" />
            <div className="p-7 sm:p-8 flex-1 flex flex-col justify-between gap-7">
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-[#060B1E] border border-slate-200 dark:border-sky-800/60 text-[#0F172A] dark:text-cyan-300 flex items-center justify-center">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div className="space-y-2">
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#0F172A] dark:text-white">
                    {isTa ? 'நிர்வாகி உள்நுழைவு' : 'Admin Login'}
                  </h2>
                  <p className="text-sm text-[#64748B] dark:text-slate-300 leading-relaxed">
                    {isTa
                      ? 'TrustSphere நிர்வாகக் கட்டுப்பாட்டுப் பலகையை அணுகவும்.'
                      : 'Access the TrustSphere administration dashboard.'}
                  </p>
                </div>
                <p className="text-xs text-[#64748B] dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-sky-900/40">
                  System oversight · User verification · Safety moderation & API monitoring
                </p>
              </div>

              <button
                type="button"
                onClick={onSelectAdmin}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-slate-300 dark:border-sky-800/70 bg-slate-50 dark:bg-[#060B1E] hover:bg-slate-100 dark:hover:bg-[#111D42] text-[#0F172A] dark:text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>{isTa ? 'நிர்வாகியாகத் தொடரவும்' : 'Continue as Admin'}</span>
                <ArrowRight className="w-4 h-4 text-[#00D4FF]" />
              </button>
            </div>
          </div>

          {/* Card 2: User Login */}
          <div className="bg-white dark:bg-[#0A0F2D] border border-[#2563EB]/30 dark:border-sky-500/40 rounded-2xl overflow-hidden transition-transform duration-150 hover:-translate-y-0.5 flex flex-col justify-between shadow-[0_12px_36px_-14px_rgba(0,212,255,0.28)]">
            <div className="h-[3px] w-full sc-top-hairline" />
            <div className="p-7 sm:p-8 flex-1 flex flex-col justify-between gap-7">
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#00D4FF] via-[#2563EB] to-[#8B5CF6] text-white flex items-center justify-center shadow-[0_6px_18px_-4px_rgba(0,212,255,0.45)]">
                  <Users className="w-6 h-6" />
                </div>
                <div className="space-y-2">
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#0F172A] dark:text-white">
                    {isTa ? 'பயனர் உள்நுழைவு' : 'User Login'}
                  </h2>
                  <p className="text-sm text-[#64748B] dark:text-slate-300 leading-relaxed">
                    {isTa
                      ? 'TrustSphere-ஐப் பயன்படுத்த உள்நுழையவும் அல்லது புதிய கணக்கை உருவாக்கவும்.'
                      : 'Sign in or create an account to use TrustSphere.'}
                  </p>
                </div>
                <p className="text-xs text-[#64748B] dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-sky-900/40">
                  Family circles · Live GPS & traffic · Community safety reports · SOS & AI guide
                </p>
              </div>

              <button
                type="button"
                onClick={() => onSelectUser('login')}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl ts-btn-primary text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                <span>{isTa ? 'பயனராகத் தொடரவும்' : 'Continue as User'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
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
                {legalTab === 'terms' ? 'Terms & Conditions' : 'Privacy & Role Isolation Policy'}
              </h3>
              <button
                type="button"
                onClick={() => setLegalTab('none')}
                className="text-xs font-semibold text-[#0EA5E9] hover:underline cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="text-xs text-[#64748B] dark:text-slate-300 space-y-2.5 leading-relaxed max-h-72 overflow-y-auto">
              {legalTab === 'terms' ? (
                <>
                  <p>
                    TrustSphere is a personal and family safety coordination network. Standard accounts receive the USER role; administrative access is strictly restricted to authorized administrators.
                  </p>
                  <p>
                    <strong>Emergency Limitation:</strong> TrustSphere does not replace police, ambulance, or emergency services. Always dial 112 / 911 / 100 in immediate physical danger.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    <strong>Circle-Scoped Privacy:</strong> Live GPS sharing automatically activates when you join or log into your verified family circle so members can see each other right away, and you can pause or stop sharing anytime.
                  </p>
                  <p>
                    <strong>Administrative Boundaries:</strong> Administrators cannot view private live GPS coordinates, private AI assistant conversations, or personal journey routes.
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
