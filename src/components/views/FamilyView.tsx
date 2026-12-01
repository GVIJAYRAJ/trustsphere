import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Battery,
  BatteryCharging,
  BatteryWarning,
  Copy,
  Check,
  Mail,
  QrCode,
  Shield,
  Trash2,
  UserPlus,
  Users,
  LogOut,
  Contact,
  Flag,
} from 'lucide-react';
import type {
  FamilyGroup,
  FamilyMember,
  GoogleContactCandidate,
  LanguageCode,
  UserProfile,
} from '../../types/safecircle';
import {
  classifyLocationFreshness,
  formatBatteryStatus,
  formatRelativeTime,
  isLowBattery,
} from '../../lib/geo';
import {
  createFamilyGroup,
  createFamilyInvitation,
  joinFamilyGroupByCode,
  removeOrLeaveFamilyMember,
  updateMemberRole,
  updateUserProfile,
} from '../../lib/firestoreService';
import { fetchGoogleContacts, sendGmailMessage } from '../../lib/workspace';
import { submitUserAbuseReport } from '../../lib/authSession';
import { ConfirmDialog } from '../ConfirmDialog';

interface FamilyViewProps {
  profile: UserProfile;
  language: LanguageCode;
  groups: FamilyGroup[];
  activeGroup: FamilyGroup | null;
  members: FamilyMember[];
  workspaceToken: string | null;
  onReconnectWorkspace: () => Promise<string | null>;
  initialInviteCode?: string;
  currentCoords?: { lat: number; lng: number; accuracy?: number } | null;
  deviceBattery?: { level: number; charging: boolean } | null;
  onRequestGps?: () => void;
  onCircleJoinedOrCreated?: () => void;
}

export const FamilyView: React.FC<FamilyViewProps> = ({
  profile,
  language,
  groups,
  activeGroup,
  members,
  workspaceToken,
  onReconnectWorkspace,
  initialInviteCode = '',
  currentCoords = null,
  deviceBattery = null,
  onRequestGps,
  onCircleJoinedOrCreated,
}) => {
  const isTa = language === 'ta';
  const [newGroupName, setNewGroupName] = useState('');
  const [joinCode, setJoinCode] = useState(initialInviteCode);
  const [inviteEmail, setInviteEmail] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Google Contacts picker state
  const [contactsModalOpen, setContactsModalOpen] = useState(false);
  const [googleContacts, setGoogleContacts] = useState<GoogleContactCandidate[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);

  // Confirmation dialogs
  const [pendingEmailConfirm, setPendingEmailConfirm] = useState<{
    email: string;
    inviteCode: string;
  } | null>(null);
  const [pendingRemoveMember, setPendingRemoveMember] = useState<FamilyMember | null>(null);
  const [abuseModalOpen, setAbuseModalOpen] = useState(false);
  const [abuseTargetEmail, setAbuseTargetEmail] = useState('');
  const [abuseReason, setAbuseReason] = useState('');

  const myMember = members.find((m) => m.uid === profile.uid) || null;
  const isAdmin = myMember?.role === 'admin' || activeGroup?.createdBy === profile.uid;

  useEffect(() => {
    if (initialInviteCode) {
      setJoinCode(initialInviteCode);
    }
  }, [initialInviteCode]);

  useEffect(() => {
    if (!activeGroup?.inviteCode) {
      setQrDataUrl('');
      return;
    }
    const shareUrl = `${window.location.origin}/?invite=${encodeURIComponent(activeGroup.inviteCode)}`;
    QRCode.toDataURL(shareUrl, {
      width: 200,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [activeGroup?.inviteCode]);

  const getQuickDeviceCoords = async (): Promise<{
    lat: number;
    lng: number;
    accuracy?: number;
  } | null> => {
    onRequestGps?.();
    if (currentCoords) return currentCoords;
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      return null;
    }
    return new Promise((resolve) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      }, 2500);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          });
        },
        () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 2400, maximumAge: 15000 }
      );
    });
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const coords = await getQuickDeviceCoords();
      await createFamilyGroup({
        uid: profile.uid,
        displayName: profile.fullName,
        photoURL: profile.photoURL,
        groupName: newGroupName,
        latitude: coords?.lat,
        longitude: coords?.lng,
        accuracy: coords?.accuracy,
        batteryLevel: deviceBattery?.level,
        batteryCharging: deviceBattery?.charging,
      });
      onCircleJoinedOrCreated?.();
      setNewGroupName('');
      setFeedback({
        type: 'ok',
        text: isTa
          ? 'குடும்ப வட்டம் உருவாக்கப்பட்டு நேரடி இருப்பிடப் பகிர்வு இயக்கப்பட்டது.'
          : 'Family Circle created and live location sharing is now active.',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to create family circle.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleJoinGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const coords = await getQuickDeviceCoords();
      const joined = await joinFamilyGroupByCode({
        uid: profile.uid,
        displayName: profile.fullName,
        photoURL: profile.photoURL,
        inviteCode: joinCode,
        latitude: coords?.lat,
        longitude: coords?.lng,
        accuracy: coords?.accuracy,
        batteryLevel: deviceBattery?.level,
        batteryCharging: deviceBattery?.charging,
      });
      onCircleJoinedOrCreated?.();
      setJoinCode('');
      setFeedback({
        type: 'ok',
        text: isTa
          ? `"${joined.groupName}" வட்டத்தில் இணைந்துவிட்டீர்கள். அனைவரின் நேரடி இருப்பிடமும் இப்போது பகிரப்படுகிறது.`
          : `Joined "${joined.groupName}" circle. Live location sharing is active across all family members.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Invalid Joining ID. Please enter the exact active code.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!activeGroup) return;
    const text = `Join my TrustSphere family group "${activeGroup.groupName}" using invite code ${activeGroup.inviteCode}: ${window.location.origin}/?invite=${activeGroup.inviteCode}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback({ type: 'err', text: 'Could not copy to clipboard.' });
    }
  };

  const handleOpenContactsPicker = async () => {
    setFeedback(null);
    setContactsModalOpen(true);
    setContactsLoading(true);
    try {
      const token = workspaceToken || (await onReconnectWorkspace());
      if (!token) {
        setContactsModalOpen(false);
        return;
      }
      const list = await fetchGoogleContacts(token);
      setGoogleContacts(list.filter((c) => Boolean(c.email)));
    } catch (err: unknown) {
      setContactsModalOpen(false);
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not fetch Google Contacts.',
      });
    } finally {
      setContactsLoading(false);
    }
  };

  const handlePrepareEmailInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !inviteEmail.trim()) return;
    setFeedback(null);
    try {
      const token = workspaceToken || (await onReconnectWorkspace());
      if (!token) return;
      setPendingEmailConfirm({
        email: inviteEmail.trim(),
        inviteCode: activeGroup.inviteCode,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not connect Gmail.',
      });
    }
  };

  const handleConfirmSendInviteEmail = async () => {
    if (!pendingEmailConfirm || !activeGroup || !workspaceToken) return;
    setBusy(true);
    setFeedback(null);
    try {
      const createdInvite = await createFamilyInvitation({
        uid: profile.uid,
        displayName: profile.fullName,
        groupId: activeGroup.id,
        groupName: activeGroup.groupName,
        invitedEmail: pendingEmailConfirm.email,
      });

      const codeToSend = createdInvite.inviteCode || activeGroup.inviteCode;
      const joinLink = `${window.location.origin}/?invite=${encodeURIComponent(codeToSend)}`;
      await sendGmailMessage(workspaceToken, {
        to: [pendingEmailConfirm.email],
        subject: `TrustSphere Family Invitation: Join "${activeGroup.groupName}"`,
        bodyText: [
          `Hello,`,
          ``,
          `${profile.fullName} has invited you to join the "${activeGroup.groupName}" trusted family circle on TrustSphere ("Your Safety. Your Trust. Your Community.").`,
          ``,
          `Invitation Code: ${codeToSend}`,
          `Join Link: ${joinLink}`,
          ``,
          `Privacy note: Location sharing in TrustSphere is strictly scoped to your verified Family Circle and activates automatically when you join.`,
        ].join('\n'),
      });

      setFeedback({
        type: 'ok',
        text: `Invitation email sent via Gmail to ${pendingEmailConfirm.email}.`,
      });
      setInviteEmail('');
      setPendingEmailConfirm(null);
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to send invitation email.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!pendingRemoveMember || !activeGroup) return;
    setBusy(true);
    try {
      await removeOrLeaveFamilyMember({
        group: activeGroup,
        targetUid: pendingRemoveMember.uid,
        isSelfLeaving: pendingRemoveMember.uid === profile.uid,
      });
      setPendingRemoveMember(null);
      setFeedback({ type: 'ok', text: 'Family circle membership updated.' });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update member.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">
            {isTa ? 'குடும்ப வட்ட மேலாண்மை' : 'Family Circles & Invitations'}
          </h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400">
            {isTa
              ? 'நம்பகமான குடும்பத்தினரைச் சேர்க்கவும். யாருடைய இருப்பிடத்தையும் நிர்வாகிகள் கட்டாயமாகப் பார்க்க முடியாது.'
              : 'Create trusted circles, invite via QR code or Gmail, and manage member roles with strict consent privacy.'}
          </p>
        </div>

        {groups.length > 1 && (
          <div className="flex items-center gap-2">
            <label htmlFor="circle-select" className="text-xs font-semibold text-[#64748B]">
              Active Circle:
            </label>
            <select
              id="circle-select"
              value={activeGroup?.id || ''}
              onChange={(e) => void updateUserProfile(profile.uid, { activeGroupId: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] text-sm font-medium"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.groupName}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl text-xs font-medium border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-[#16A34A] dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-[#DC2626] dark:text-red-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Create or Join Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <form
          onSubmit={(e) => void handleCreateGroup(e)}
          className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4 min-w-0"
        >
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-[#0EA5E9]" />
            <h2 className="font-display text-base font-bold">
              {isTa ? 'புதிய குடும்ப வட்டம் உருவாக்கு' : 'Create a Family Group'}
            </h2>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="e.g., Home & Parents Circle"
              maxLength={80}
              className="flex-1 min-w-0 px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
            />
            <button
              type="submit"
              disabled={busy || !newGroupName.trim()}
              className="px-4 py-2.5 rounded-xl ts-btn-primary text-white text-sm font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              Create
            </button>
          </div>
        </form>

        <form
          onSubmit={(e) => void handleJoinGroup(e)}
          className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4 min-w-0"
        >
          <div className="flex items-center gap-2.5">
            <UserPlus className="w-5 h-5 text-[#0EA5E9]" />
            <h2 className="font-display text-base font-bold">
              {isTa ? 'அழைப்பு குறியீட்டால் சேரவும்' : 'Accept Invitation Code'}
            </h2>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Enter code (e.g. SC-7K4M2P)"
              maxLength={32}
              className="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
            />
            <button
              type="submit"
              disabled={busy || !joinCode.trim()}
              className="px-4 py-2.5 rounded-xl bg-[#0F172A] dark:bg-sky-950/70 dark:border dark:border-sky-700/60 hover:bg-slate-800 dark:hover:bg-sky-900/70 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              Join Circle
            </button>
          </div>
        </form>
      </div>

      {/* Active Group Details: Members + QR & Gmail Invite */}
      {activeGroup && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Members List */}
          <div className="lg:col-span-7 min-w-0 bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold truncate">{activeGroup.groupName}</h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  {members.length} members · Invite Code{' '}
                  <span className="font-mono font-semibold text-[#0F172A] dark:text-sky-300">
                    {activeGroup.inviteCode}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAbuseModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-sky-900/50 text-xs font-semibold text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" />
                  Report Abuse
                </button>
                {myMember && activeGroup.createdBy !== profile.uid && (
                  <button
                    type="button"
                    onClick={() => setPendingRemoveMember(myMember)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-[#DC2626] text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Leave Circle
                  </button>
                )}
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-sky-900/40">
              {members.map((m) => {
                const freshness = classifyLocationFreshness(m.locationUpdatedAt, m.sharingEnabled);
                const battLabel = formatBatteryStatus(m.batteryLevel, m.batteryCharging);
                const lowBatt = isLowBattery(m.batteryLevel, m.batteryCharging);
                return (
                  <div
                    key={m.uid}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-[#DBEAFE] dark:bg-sky-950/70 text-[#2563EB] dark:text-[#38BDF8] font-bold text-xs flex items-center justify-center shrink-0">
                        {m.displayName.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {m.displayName} {m.uid === profile.uid ? '(You)' : ''}
                        </p>
                        <p className="text-xs text-[#64748B] dark:text-slate-400 flex flex-wrap items-center gap-1 tabular-nums">
                          <span>
                            {m.role === 'admin' ? 'Administrator' : 'Member'} ·{' '}
                            {m.sharingEnabled
                              ? `Sharing (${freshness}, updated ${formatRelativeTime(m.locationUpdatedAt)})`
                              : 'Location sharing off'}
                          </span>
                          {battLabel && (
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                lowBatt
                                  ? 'text-[#DC2626]'
                                  : m.batteryCharging
                                  ? 'text-[#16A34A]'
                                  : ''
                              }`}
                            >
                              {' · '}
                              {lowBatt ? (
                                <BatteryWarning className="w-3.5 h-3.5" />
                              ) : m.batteryCharging ? (
                                <BatteryCharging className="w-3.5 h-3.5" />
                              ) : (
                                <Battery className="w-3.5 h-3.5" />
                              )}
                              {battLabel}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isAdmin && m.uid !== activeGroup.createdBy && m.uid !== profile.uid && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void updateMemberRole({
                                groupId: activeGroup.id,
                                memberUid: m.uid,
                                role: m.role === 'admin' ? 'member' : 'admin',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-sky-900/50 text-xs font-medium hover:bg-slate-50 dark:hover:bg-sky-950/40 cursor-pointer"
                          >
                            <Shield className="w-3.5 h-3.5 text-[#0EA5E9]" />
                            {m.role === 'admin' ? 'Make Member' : 'Make Admin'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingRemoveMember(m)}
                            className="p-2 rounded-lg text-slate-400 hover:text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                            aria-label={`Remove ${m.displayName}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="text-[11px] text-[#64748B] dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-sky-900/40">
              Circle privacy: Live locations share automatically among verified circle members upon joining, and every member can pause or stop their own GPS sharing anytime.
            </p>
          </div>

          {/* QR Code + Gmail Invitation Card */}
          <div className="lg:col-span-5 min-w-0 bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <QrCode className="w-5 h-5 text-[#0EA5E9]" />
              <h2 className="font-display text-lg font-bold">Invite Family Member</h2>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl bg-[#F8FAFC] dark:bg-[#081028] border border-slate-200 dark:border-sky-900/50">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR Code to join ${activeGroup.groupName}`}
                  className="w-32 h-32 rounded-xl border border-slate-200 bg-white p-1.5 shrink-0"
                />
              ) : (
                <div className="w-32 h-32 rounded-xl bg-slate-200 dark:bg-sky-950/50 shrink-0" />
              )}
              <div className="space-y-2.5 text-center sm:text-left">
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  Scan QR code or share this code:
                </p>
                <p className="text-xl font-mono font-bold tracking-wider text-[#0EA5E9]">
                  {activeGroup.inviteCode}
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyInvite()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-sky-950/40 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied Invite Link' : 'Copy Invite Link'}
                </button>
              </div>
            </div>

            {/* Invite via Gmail & Google Contacts */}
            <form onSubmit={(e) => void handlePrepareEmailInvite(e)} className="space-y-3">
              <div className="flex items-center justify-between">
                <label htmlFor="invite-email" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Send Invitation via Gmail
                </label>
                <button
                  type="button"
                  onClick={() => void handleOpenContactsPicker()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0EA5E9] hover:underline cursor-pointer"
                >
                  <Contact className="w-3.5 h-3.5" />
                  Pick from Google Contacts
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="invite-email"
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="family.member@gmail.com"
                  className="flex-1 min-w-0 px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                />
                <button
                  type="submit"
                  disabled={!inviteEmail.trim() || busy}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl ts-btn-primary text-white text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5" />
                  {workspaceToken ? 'Send Gmail' : 'Connect Gmail'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Google Contacts Picker Modal */}
      {contactsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-md w-full bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/60 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Select from Google Contacts</h3>
              <button
                type="button"
                onClick={() => setContactsModalOpen(false)}
                className="text-xs font-semibold text-[#0EA5E9] cursor-pointer"
              >
                Close
              </button>
            </div>
            {contactsLoading ? (
              <p className="text-xs text-[#64748B] py-6 text-center">Loading Google Contacts...</p>
            ) : googleContacts.length === 0 ? (
              <p className="text-xs text-[#64748B] py-6 text-center">
                No Google Contacts with email addresses found.
              </p>
            ) : (
              <ul className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-sky-900/40">
                {googleContacts.map((c) => (
                  <li key={c.resourceName}>
                    <button
                      type="button"
                      onClick={() => {
                        setInviteEmail(c.email);
                        setContactsModalOpen(false);
                      }}
                      className="w-full text-left py-2.5 px-2 hover:bg-slate-50 dark:hover:bg-sky-950/40 rounded-lg flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{c.name}</p>
                        <p className="text-xs text-[#64748B] truncate">{c.email}</p>
                      </div>
                      <span className="text-xs font-semibold text-[#0EA5E9] shrink-0">Select</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Confirm Gmail Send */}
      <ConfirmDialog
        open={Boolean(pendingEmailConfirm)}
        title="Send Family Invitation via Gmail?"
        description="TrustSphere will send an email from your connected Gmail account with the circle invite code and join link."
        details={
          pendingEmailConfirm
            ? [
                `Recipient: ${pendingEmailConfirm.email}`,
                `Family Circle: ${activeGroup?.groupName || ''}`,
                `Invite Code: ${pendingEmailConfirm.inviteCode}`,
              ]
            : undefined
        }
        confirmLabel="Send Email"
        busy={busy}
        onConfirm={() => void handleConfirmSendInviteEmail()}
        onCancel={() => setPendingEmailConfirm(null)}
      />

      {/* Confirm Remove/Leave Member */}
      <ConfirmDialog
        open={Boolean(pendingRemoveMember)}
        title={
          pendingRemoveMember?.uid === profile.uid
            ? 'Leave Family Circle?'
            : 'Remove Family Member?'
        }
        description={
          pendingRemoveMember?.uid === profile.uid
            ? 'You will immediately stop sharing your location and lose access to this circle.'
            : `Remove ${pendingRemoveMember?.displayName} from ${activeGroup?.groupName}? They will no longer see family locations.`
        }
        confirmLabel={pendingRemoveMember?.uid === profile.uid ? 'Leave Circle' : 'Remove Member'}
        tone="danger"
        busy={busy}
        onConfirm={() => void handleConfirmRemoveMember()}
        onCancel={() => setPendingRemoveMember(null)}
      />
      {/* Report Account Abuse Modal */}
      {abuseModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!abuseReason.trim()) return;
              setBusy(true);
              void submitUserAbuseReport({
                reportedEmail: abuseTargetEmail.trim() || undefined,
                groupId: activeGroup?.id,
                groupName: activeGroup?.groupName,
                reason: abuseReason.trim(),
              })
                .then(() => {
                  setFeedback({
                    type: 'ok',
                    text: 'Safety & abuse report submitted for administrator review.',
                  });
                  setAbuseTargetEmail('');
                  setAbuseReason('');
                  setAbuseModalOpen(false);
                })
                .catch((err: unknown) => {
                  setFeedback({
                    type: 'err',
                    text: err instanceof Error ? err.message : 'Unable to submit report.',
                  });
                })
                .finally(() => setBusy(false));
            }}
            className="max-w-md w-full bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/60 rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Report Account Abuse</h3>
              <button
                type="button"
                onClick={() => setAbuseModalOpen(false)}
                className="text-xs font-semibold text-[#0EA5E9] cursor-pointer"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              Submit suspicious or abusive account activity to the TrustSphere administrator for review.
            </p>
            <div>
              <label htmlFor="abuse-email" className="block text-xs font-semibold mb-1">
                Account Email (Optional)
              </label>
              <input
                id="abuse-email"
                type="email"
                value={abuseTargetEmail}
                onChange={(e) => setAbuseTargetEmail(e.target.value)}
                placeholder="member@example.com"
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
              />
            </div>
            <div>
              <label htmlFor="abuse-reason" className="block text-xs font-semibold mb-1">
                Description
              </label>
              <textarea
                id="abuse-reason"
                required
                rows={3}
                value={abuseReason}
                onChange={(e) => setAbuseReason(e.target.value)}
                placeholder="Describe the account misuse or harassment..."
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAbuseModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-sky-900/50 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-[#DC2626] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
