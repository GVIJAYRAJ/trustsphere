import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Languages,
  LogOut,
  Moon,
  Shield,
  Sun,
  UserCheck,
} from 'lucide-react';
import type { BatteryHistorySample, LanguageCode, UserProfile } from '../../types/safecircle';
import { updateUserProfile } from '../../lib/firestoreService';
import { signOutSafeCircle } from '../../lib/firebase';
import { UI_COPY } from '../../lib/i18n';
import { BatteryUsageHistoryChart } from '../profile/BatteryUsageHistoryChart';

interface ProfileViewProps {
  profile: UserProfile;
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  workspaceToken: string | null;
  onReconnectWorkspace: () => Promise<string | null>;
  onSignOut?: () => Promise<void>;
  deviceBattery?: { level: number; charging: boolean } | null;
  batteryHistory?: BatteryHistorySample[];
  onCaptureBatterySnapshot?: () => Promise<void>;
  onClearBatteryHistory?: () => Promise<void>;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  language,
  onLanguageChange,
  theme,
  onToggleTheme,
  workspaceToken,
  onReconnectWorkspace,
  onSignOut,
  deviceBattery = null,
  batteryHistory = [],
  onCaptureBatterySnapshot,
  onClearBatteryHistory,
}) => {
  const isTa = language === 'ta';
  const copy = UI_COPY[language];

  const [fullName, setFullName] = useState(profile.fullName);
  const [phoneNumber, setPhoneNumber] = useState(profile.phoneNumber || '');
  const [notifySafeZones, setNotifySafeZones] = useState(profile.notifySafeZones ?? true);
  const [notifyJourneys, setNotifyJourneys] = useState(profile.notifyJourneys ?? true);
  const [notifySos, setNotifySos] = useState(profile.notifySos ?? true);
  const [notifyLowBattery, setNotifyLowBattery] = useState(profile.notifyLowBattery ?? true);
  const [hideAddressOnLockScreen, setHideAddressOnLockScreen] = useState(
    profile.hideAddressOnLockScreen ?? true
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [workspaceConnecting, setWorkspaceConnecting] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  useEffect(() => {
    setNotifyLowBattery(profile.notifyLowBattery ?? true);
  }, [profile.notifyLowBattery]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;
    setSaving(true);
    setSavedNotice(null);
    try {
      await updateUserProfile(profile.uid, {
        fullName: fullName.trim(),
        phoneNumber: phoneNumber.trim(),
        preferredLanguage: language,
        notifySafeZones,
        notifyJourneys,
        notifySos,
        notifyLowBattery,
        hideAddressOnLockScreen,
      });
      setSavedNotice('Profile and privacy settings saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A] dark:text-white">
            {isTa ? 'சுயவிவரம் மற்றும் தனியுரிமை அமைப்புகள்' : 'Profile, Privacy & Preferences'}
          </h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400">
            {profile.email}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void (onSignOut ? onSignOut() : signOutSafeCircle())}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-red-200 dark:border-red-900 text-[#DC2626] dark:text-red-300 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer self-start"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>

      {savedNotice && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs font-medium text-[#16A34A] dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {savedNotice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Account & Notification Settings */}
        <form
          onSubmit={(e) => void handleSave(e)}
          className="lg:col-span-7 min-w-0 bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-5"
        >
          <h2 className="font-display text-lg font-bold">Account Details</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Full Name
              </label>
              <input
                id="prof-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                maxLength={100}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
              />
            </div>
            <div>
              <label htmlFor="prof-phone" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Phone Number (Optional)
              </label>
              <input
                id="prof-phone"
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+91 98765 43210"
                maxLength={32}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-sky-900/40 space-y-3">
            <h3 className="text-sm font-bold">Notification & Lock-Screen Privacy</h3>
            {[
              {
                label: 'Safe Zone Arrival & Departure Alerts',
                checked: notifySafeZones,
                onChange: setNotifySafeZones,
              },
              {
                label: 'Safe Journey Start & Overdue Check-In Alerts',
                checked: notifyJourneys,
                onChange: setNotifyJourneys,
              },
              {
                label: 'Family Circle SOS Emergency Alerts',
                checked: notifySos,
                onChange: setNotifySos,
              },
              {
                label: 'Low Battery Warning Alerts (below 15%)',
                checked: notifyLowBattery,
                onChange: setNotifyLowBattery,
              },
              {
                label: 'Hide exact street address on lock-screen previews',
                checked: hideAddressOnLockScreen,
                onChange: setHideAddressOnLockScreen,
              },
            ].map((item, idx) => (
              <label key={idx} className="flex items-center justify-between gap-4 py-1 cursor-pointer">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {item.label}
                </span>
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => item.onChange(e.target.checked)}
                  className="w-4 h-4 accent-[#0EA5E9] rounded"
                />
              </label>
            ))}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl ts-btn-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </form>

        {/* Right: Appearance, Language, Google Workspace Status, Disclosures */}
        <div className="lg:col-span-5 min-w-0 space-y-6">
          <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold">Display & Language</h2>

            <div className="flex flex-wrap items-center justify-between gap-3 py-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                {theme === 'dark' ? <Moon className="w-4 h-4 text-[#0EA5E9]" /> : <Sun className="w-4 h-4 text-[#F59E0B]" />}
                <span>Color Theme</span>
              </div>
              <button
                type="button"
                onClick={onToggleTheme}
                className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-sky-900/50 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-sky-950/40 cursor-pointer"
              >
                {theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 py-2 border-t border-slate-100 dark:border-sky-900/40">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Languages className="w-4 h-4 text-[#0EA5E9]" />
                <span>App Language</span>
              </div>
              <div className="inline-flex rounded-xl border border-slate-200 dark:border-sky-900/50 p-1 bg-slate-50 dark:bg-[#081028]">
                <button
                  type="button"
                  onClick={() => onLanguageChange('en')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    language === 'en' ? 'ts-btn-primary text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => onLanguageChange('ta')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    language === 'ta' ? 'ts-btn-primary text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  தமிழ்
                </button>
              </div>
            </div>

            <div className="space-y-2 py-2 border-t border-slate-100 dark:border-sky-900/40">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <UserCheck className="w-4 h-4 text-[#16A34A]" />
                  <span>Gmail & Contacts (Optional)</span>
                </div>
                {workspaceToken ? (
                  <span className="text-xs font-semibold text-[#16A34A]">Connected</span>
                ) : (
                  <button
                    type="button"
                    disabled={workspaceConnecting}
                    onClick={() => {
                      setWorkspaceError(null);
                      setWorkspaceConnecting(true);
                      void onReconnectWorkspace()
                        .catch((err: unknown) => {
                          setWorkspaceError(
                            err instanceof Error
                              ? err.message
                              : 'Unable to connect Gmail & Contacts.'
                          );
                        })
                        .finally(() => setWorkspaceConnecting(false));
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#DBEAFE] dark:bg-sky-950/60 dark:border dark:border-sky-800/50 text-[#2563EB] dark:text-[#38BDF8] text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {workspaceConnecting ? 'Connecting...' : 'Connect Gmail & Contacts'}
                  </button>
                )}
              </div>
              {workspaceError && (
                <p className="text-[11px] text-[#DC2626] dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl p-2.5 leading-relaxed">
                  {workspaceError}
                </p>
              )}
            </div>
          </section>

          <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#0EA5E9]" />
              <h2 className="font-display text-sm font-bold">Technical Limitations & Safety Terms</h2>
            </div>
            <p className="text-xs text-[#64748B] dark:text-slate-400 leading-relaxed">
              {copy.disclosures.technicalLimits}
            </p>
            <p className="text-xs text-[#64748B] dark:text-slate-400 leading-relaxed">
              {copy.disclosures.sosDisclaimer}
            </p>
          </section>
        </div>
      </div>

      {/* 24-Hour Device Battery Usage History (Recharts) */}
      <BatteryUsageHistoryChart
        samples={batteryHistory}
        deviceBattery={deviceBattery}
        lowBatteryThreshold={15}
        language={language}
        onCaptureSnapshot={onCaptureBatterySnapshot}
        onClearHistory={onClearBatteryHistory || (async () => {})}
      />
    </div>
  );
};
