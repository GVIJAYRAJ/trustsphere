import React, { useState } from 'react';
import {
  CheckCircle2,
  Languages,
  Lock,
  MapPin,
  Navigation,
  ShieldCheck,
  Siren,
  Users,
} from 'lucide-react';
import { TrustSphereLogo } from '../TrustSphereLogo';
import { BrandFooter } from '../BrandFooter';
import { GoogleSignInButton } from '../GoogleSignInButton';
import type { LanguageCode } from '../../types/safecircle';

interface AuthScreenProps {
  onGoogleSignIn: () => Promise<void>;
  isLoading: boolean;
  error: string | null;
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onGoogleSignIn,
  isLoading,
  error,
  language,
  onLanguageChange,
}) => {
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [legalTab, setLegalTab] = useState<'none' | 'terms' | 'privacy'>('none');

  const isTa = language === 'ta';

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-[#0F172A] dark:text-slate-100 flex flex-col">
      {/* Minimal 3-zone header */}
      <header className="max-w-7xl w-full mx-auto px-6 py-5 flex items-center justify-between gap-8">
        <div className="flex items-center gap-2.5 shrink-0">
          <TrustSphereLogo variant="navbar" />
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#64748B] dark:text-slate-400">
          <a href="#features" className="hover:text-[#0F172A] dark:hover:text-white whitespace-nowrap shrink-0">
            {isTa ? 'அம்சங்கள்' : 'Features'}
          </a>
          <button
            type="button"
            onClick={() => setLegalTab('terms')}
            className="hover:text-[#0F172A] dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isTa ? 'விதிமுறைகள்' : 'Terms'}
          </button>
          <button
            type="button"
            onClick={() => setLegalTab('privacy')}
            className="hover:text-[#0F172A] dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isTa ? 'தனியுரிமை' : 'Privacy'}
          </button>
        </nav>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => onLanguageChange('en')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              language === 'en'
                ? 'bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white shadow-sm'
                : 'text-[#64748B] dark:text-slate-400'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => onLanguageChange('ta')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              language === 'ta'
                ? 'bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white shadow-sm'
                : 'text-[#64748B] dark:text-slate-400'
            }`}
          >
            தமிழ்
          </button>
        </div>
      </header>

      {/* Main Hero Split */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-7 space-y-6">
          <TrustSphereLogo variant="hero" />
          <p className="text-sm font-semibold text-[#2563EB] tracking-tight">
            {isTa
              ? 'உங்கள் பாதுகாப்பு. உங்கள் நம்பிக்கை. உங்கள் சமூகம்.'
              : 'Your Safety. Your Trust. Your Community.'}
          </p>

          <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.12] text-balance text-[#0F172A] dark:text-white">
            {isTa
              ? 'இணைந்திருங்கள். தயாராக இருங்கள். பாதுகாப்பாக இருங்கள்.'
              : 'Stay Connected. Stay Prepared. Stay Safe.'}
          </h1>

          <p className="text-base sm:text-lg text-[#64748B] dark:text-slate-300 max-w-2xl leading-relaxed">
            {isTa
              ? 'குடும்பத்தினர், மாணவர்கள், பயணிகள் மற்றும் மூத்த குடிமக்களுக்காக உருவாக்கப்பட்டது — நேரடி இருப்பிடப் பகிர்வு, பயணக் கண்காணிப்பு, பாதுகாப்பு மண்டலங்கள், SOS எச்சரிக்கை மற்றும் தமிழ்/ஆங்கில AI வழிகாட்டி.'
              : 'Built for families, students, solo travelers, and seniors. Share live GPS only when you choose, track daily journeys with safe arrival check-ins, set geofenced safe zones, and trigger instant SOS alerts to trusted contacts.'}
          </p>

          <div id="features" className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#DBEAFE] dark:bg-blue-950/60 text-[#2563EB] flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold">
                  {isTa ? 'நம்பகமான குடும்ப வட்டம்' : 'Trusted Family Circles'}
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                  {isTa
                    ? 'QR குறியீடு அல்லது Gmail அழைப்பு மூலம் குடும்பத்தினரைச் சேர்க்கவும்.'
                    : 'Invite family via QR code or Gmail. Nobody can enable tracking without your consent.'}
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#DBEAFE] dark:bg-blue-950/60 text-[#2563EB] flex items-center justify-center shrink-0">
                <Navigation className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold">
                  {isTa ? 'பாதுகாப்பான பயணக் கண்காணிப்பு' : 'Safe Journey Tracker'}
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                  {isTa
                    ? 'வழித்தடம், எதிர்பார்க்கப்படும் நேரம் மற்றும் பாதுகாப்பான வருகை உறுதிப்படுத்தல்.'
                    : 'Preview routes on Google Maps, set arrival timers, and confirm safe arrival in one tap.'}
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/40 text-[#DC2626] flex items-center justify-center shrink-0">
                <Siren className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold">
                  {isTa ? 'அவசர SOS எச்சரிக்கை' : 'Instant Emergency SOS'}
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                  {isTa
                    ? 'குடும்பத்தினருக்கும் அவசர தொடர்புகளுக்கும் நேரடி எச்சரிக்கை & Gmail தகவல்.'
                    : 'Press-and-hold SOS with countdown, live coordinates, contact acknowledgements, and Gmail alerts.'}
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#DBEAFE] dark:bg-blue-950/60 text-[#2563EB] flex items-center justify-center shrink-0">
                <Languages className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold">
                  {isTa ? 'தமிழ் & ஆங்கில AI உதவியாளர்' : 'Tamil & English AI Assistant'}
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                  {isTa
                    ? 'குரல் மற்றும் உரை வழியாகப் பாதுகாப்பு வழிகாட்டுதலைப் பெறுங்கள்.'
                    : 'Ask practical safety and preparedness questions via text or voice in Tamil or English.'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Sign-in Card */}
        <div className="lg:col-span-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-7 sm:p-8 shadow-sm space-y-6">
            <div className="flex items-center gap-3">
              <div>
                <h2 className="font-display text-xl font-bold">
                  {isTa ? 'TrustSphere-இல் உள்நுழையவும்' : 'Get Started with TrustSphere'}
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  {isTa
                    ? 'Google கணக்கு மூலம் பாதுகாப்பான உள்நுழைவு'
                    : 'Verified Google Sign-In · Contacts & Gmail alert support'}
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs text-[#64748B] dark:text-slate-300 bg-[#F8FAFC] dark:bg-slate-800/60 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700/70">
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                <span>
                  {isTa
                    ? 'உங்கள் இருப்பிடம் உங்கள் அனுமதியுடன் மட்டுமே பகிரப்படும். எப்போது வேண்டுமானாலும் நிறுத்தலாம்.'
                    : 'Consent-first privacy: Location sharing starts OFF and requires your explicit duration choice.'}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                <span>
                  {isTa
                    ? 'Google Maps மூலம் பாதுகாப்பான மண்டலங்கள் மற்றும் பயணப் பாதை.'
                    : 'Powered by Google Maps Platform for live family pins, route previews, and Safe Zones.'}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                <span>
                  {isTa
                    ? 'அவசர காலங்களில் Google Contacts & Gmail வழியாக உடனடி எச்சரிக்கை.'
                    : 'Import trusted contacts from Google Contacts and dispatch SOS emails via Gmail with confirmation.'}
                </span>
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#64748B] dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
              />
              <span>
                {isTa ? 'நான் ' : 'I agree to the '}
                <button
                  type="button"
                  onClick={() => setLegalTab('terms')}
                  className="text-[#2563EB] underline font-medium cursor-pointer"
                >
                  {isTa ? 'பயன்பாட்டு விதிமுறைகள்' : 'Terms & Conditions'}
                </button>
                {isTa ? ' மற்றும் ' : ' and '}
                <button
                  type="button"
                  onClick={() => setLegalTab('privacy')}
                  className="text-[#2563EB] underline font-medium cursor-pointer"
                >
                  {isTa ? 'தனியுரிமைக் கொள்கை' : 'Privacy Policy'}
                </button>
                {isTa ? ' ஆகியவற்றை ஏற்கிறேன்.' : ', including Google Maps End User Terms.'}
              </span>
            </label>

            {error && (
              <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-[#DC2626] dark:text-red-300">
                {error}
              </div>
            )}

            <GoogleSignInButton
              onClick={() => void onGoogleSignIn()}
              disabled={isLoading || !acceptedTerms}
              label={
                isLoading
                  ? isTa
                    ? 'உள்நுழைகிறது...'
                    : 'Signing in...'
                  : isTa
                  ? 'Google மூலம் தொடரவும்'
                  : 'Sign in with Google'
              }
              className="w-full"
            />

            <p className="text-[11px] text-[#64748B] dark:text-slate-400 leading-relaxed">
              {isTa
                ? 'குறிப்பு: TrustSphere உங்கள் குடும்பத்தினருக்கு மட்டுமே தகவல் அனுப்பும்; காவல்துறை அல்லது மருத்துவ அவசர சேவைகளுக்கு மாற்றாகாது.'
                : 'Safety notice: TrustSphere notifies your family and trusted contacts. It does not automatically contact police or medical services.'}
            </p>
          </div>
        </div>
      </main>

      {/* Terms & Privacy Modal */}
      {legalTab !== 'none' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">
                {legalTab === 'terms' ? 'Terms & Conditions' : 'Privacy & Consent Policy'}
              </h3>
              <button
                type="button"
                onClick={() => setLegalTab('none')}
                className="text-xs font-semibold text-[#2563EB] cursor-pointer"
              >
                Close
              </button>
            </div>
            {legalTab === 'terms' ? (
              <div className="text-xs text-[#64748B] dark:text-slate-300 space-y-2.5 leading-relaxed max-h-72 overflow-y-auto">
                <p>
                  TrustSphere is a personal and family safety coordination network. You are solely responsible for verifying who you invite to your family circle and maintaining accurate emergency contacts.
                </p>
                <p>
                  <strong>Emergency Limitation:</strong> TrustSphere does not guarantee physical safety, prevent crime, or dispatch police, ambulance, or fire services. Always call local emergency numbers (112 / 911 / 100) in urgent danger.
                </p>
                <p>
                  <strong>Technical Limitations:</strong> GPS coordinates, geofence alerts, and journey timers rely on browser permissions, GPS signal availability, device battery, and internet connectivity.
                </p>
                <p>
                  This application integrates Google Maps Platform features and is subject to the Google Maps End User Additional Terms of Service and Google Privacy Policy.
                </p>
              </div>
            ) : (
              <div className="text-xs text-[#64748B] dark:text-slate-300 space-y-2.5 leading-relaxed max-h-72 overflow-y-auto">
                <p>
                  <strong>Consent-First Location Sharing:</strong> Your coordinates are never shared secretly. Location sharing is off by default and only active during the duration you select (15m, 1h, 4h, or manual) and can be stopped immediately at any time.
                </p>
                <p>
                  <strong>Workspace Data:</strong> Google Contacts and Gmail access are used strictly when you click to import contacts or confirm sending an SOS/invitation email. OAuth tokens are kept in memory only and cleared on sign-out.
                </p>
                <p>
                  <strong>Data Isolation:</strong> Your personal profile, emergency contacts, safe zones, and AI chat history are scoped to your authenticated account.
                </p>
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setLegalTab('none')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] text-white text-xs font-semibold cursor-pointer"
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
