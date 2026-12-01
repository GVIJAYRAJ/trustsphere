import React, { useState } from 'react';
import {
  BatteryWarning,
  Bell,
  CheckCheck,
  Mail,
  RefreshCw,
} from 'lucide-react';
import type {
  GmailMessagePreview,
  LanguageCode,
  NotificationItem,
  UserProfile,
} from '../../types/safecircle';
import { markNotificationRead, updateUserProfile } from '../../lib/firestoreService';
import { fetchRecentSafeCircleEmails } from '../../lib/workspace';
import { formatRelativeTime } from '../../lib/geo';

interface NotificationsViewProps {
  profile: UserProfile;
  language: LanguageCode;
  notifications: NotificationItem[];
  workspaceToken: string | null;
  onReconnectWorkspace: () => Promise<string | null>;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  profile,
  language,
  notifications,
  workspaceToken,
  onReconnectWorkspace,
}) => {
  const isTa = language === 'ta';
  const [gmailList, setGmailList] = useState<GmailMessagePreview[]>([]);
  const [gmailLoading, setGmailLoading] = useState(false);
  const [gmailLoadedOnce, setGmailLoadedOnce] = useState(false);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [togglingLowBattery, setTogglingLowBattery] = useState(false);

  const lowBatteryAlertsEnabled = profile.notifyLowBattery !== false;

  const handleToggleLowBatteryAlerts = async (enabled: boolean) => {
    setTogglingLowBattery(true);
    try {
      await updateUserProfile(profile.uid, { notifyLowBattery: enabled });
    } finally {
      setTogglingLowBattery(false);
    }
  };

  const handleLoadEmails = async () => {
    setGmailError(null);
    setGmailLoading(true);
    try {
      const token = workspaceToken || (await onReconnectWorkspace());
      if (!token) return;
      const items = await fetchRecentSafeCircleEmails(token);
      setGmailList(items);
      setGmailLoadedOnce(true);
    } catch (err: unknown) {
      setGmailError(
        err instanceof Error ? err.message : 'Unable to fetch recent TrustSphere Gmail alerts.'
      );
    } finally {
      setGmailLoading(false);
    }
  };

  const unread = notifications.filter((n) => !n.isRead);

  const handleMarkAllRead = async () => {
    await Promise.all(unread.map((n) => markNotificationRead(n.id)));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A] dark:text-white">
            {isTa ? 'அறிவிப்புகள் மற்றும் Gmail பதிவுகள்' : 'Notifications & Email Log'}
          </h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400">
            {isTa
              ? 'பாதுகாப்பு மண்டலங்கள், பயண புதுப்பிப்புகள் மற்றும் SOS எச்சரிக்கைகளின் நேரடிப் பட்டியல்.'
              : 'Live family circle events, Safe Zone alerts, low battery warnings, journey check-ins, and recent TrustSphere Gmail messages.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#0C1532] text-xs font-semibold cursor-pointer">
            <BatteryWarning
              className={`w-4 h-4 ${
                lowBatteryAlertsEnabled ? 'text-[#DC2626]' : 'text-slate-400'
              }`}
            />
            <span className="text-slate-700 dark:text-slate-200">
              {isTa ? 'குறைந்த பேட்டரி எச்சரிக்கை (<15%)' : 'Low Battery Alerts (<15%)'}
            </span>
            <input
              type="checkbox"
              checked={lowBatteryAlertsEnabled}
              disabled={togglingLowBattery}
              onChange={(e) => void handleToggleLowBatteryAlerts(e.target.checked)}
              className="w-4 h-4 accent-[#0EA5E9] rounded cursor-pointer disabled:opacity-50"
            />
          </label>

          {unread.length > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#0C1532] text-xs font-semibold hover:bg-slate-50 dark:hover:bg-sky-950/40 cursor-pointer"
            >
              <CheckCheck className="w-4 h-4 text-[#0EA5E9]" />
              Mark all read ({unread.length})
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* In-App Notifications */}
        <section className="lg:col-span-7 min-w-0 bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-[#0EA5E9]" />
            <h2 className="font-display text-lg font-bold">
              {isTa ? 'குடும்ப பாதுகாப்பு அறிவிப்புகள்' : 'Circle Activity Feed'}
            </h2>
          </div>

          {notifications.length === 0 ? (
            <p className="text-xs text-[#64748B] dark:text-slate-400 py-6 text-center">
              No notifications recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-sky-900/40">
              {notifications.map((n) => {
                const createdMs = n.createdAt?.toMillis?.() ?? null;
                const isLowBatteryAlert = n.type === 'low_battery';
                return (
                  <div
                    key={n.id}
                    className={`py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3 ${
                      n.isRead ? 'opacity-75' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0F172A] dark:text-white flex items-center gap-2">
                        {!n.isRead && (
                          <span
                            className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                              isLowBatteryAlert ? 'bg-[#DC2626]' : 'bg-[#0EA5E9]'
                            }`}
                          />
                        )}
                        {isLowBatteryAlert && (
                          <BatteryWarning className="w-4 h-4 text-[#DC2626] shrink-0" />
                        )}
                        <span>{n.title}</span>
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                        {n.message}
                      </p>
                      <p className="text-[11px] text-[#64748B] dark:text-slate-500 mt-1 tabular-nums">
                        {isLowBatteryAlert ? 'low battery' : n.type.replace('_', ' ')} ·{' '}
                        {createdMs ? formatRelativeTime(createdMs) : 'Just now'}
                      </p>
                    </div>
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => void markNotificationRead(n.id)}
                        className="text-xs font-semibold text-[#0EA5E9] hover:underline shrink-0 cursor-pointer"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent SafeCircle Gmail Alerts */}
        <section className="lg:col-span-5 min-w-0 bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mail className="w-5 h-5 text-[#0EA5E9]" />
              <h2 className="font-display text-lg font-bold">Recent TrustSphere Emails</h2>
            </div>
            <button
              type="button"
              onClick={() => void handleLoadEmails()}
              disabled={gmailLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#DBEAFE] dark:bg-sky-950/60 dark:border dark:border-sky-800/50 text-[#2563EB] dark:text-[#38BDF8] text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${gmailLoading ? 'animate-spin' : ''}`} />
              {workspaceToken ? (gmailLoadedOnce ? 'Refresh' : 'Load Gmail') : 'Connect Gmail'}
            </button>
          </div>

          {gmailError && (
            <p className="text-xs text-[#DC2626] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl p-3">
              {gmailError}
            </p>
          )}

          {!gmailLoadedOnce ? (
            <p className="text-xs text-[#64748B] dark:text-slate-400 py-4">
              Click "{workspaceToken ? 'Load Gmail' : 'Connect Gmail'}" to view recent TrustSphere invitations and SOS emails in your Gmail mailbox.
            </p>
          ) : gmailList.length === 0 ? (
            <p className="text-xs text-[#64748B] dark:text-slate-400 py-4">
              No TrustSphere-tagged emails found in your recent Gmail history.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-sky-900/40">
              {gmailList.map((mail) => (
                <div key={mail.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100 truncate">
                    {mail.subject}
                  </p>
                  <p className="text-[11px] text-[#64748B] dark:text-slate-400 truncate">
                    To: {mail.to || 'Unknown'} · {mail.date}
                  </p>
                  <p className="text-xs text-[#64748B] dark:text-slate-400 line-clamp-2">
                    {mail.snippet}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
