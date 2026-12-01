import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Contact,
  Mail,
  Phone,
  Plus,
  ShieldAlert,
  Siren,
  Trash2,
  UserCheck,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  EmergencyContact,
  FamilyGroup,
  FamilyMember,
  GoogleContactCandidate,
  LanguageCode,
  SosAlert,
  UserProfile,
} from '../../types/safecircle';
import {
  acknowledgeSosAlert,
  activateSosAlert,
  addEmergencyContact,
  deleteEmergencyContact,
  markSosEmailDispatched,
  resolveOrCancelSosAlert,
} from '../../lib/firestoreService';
import { fetchGoogleContacts, sendGmailMessage } from '../../lib/workspace';
import { formatCoords, formatRelativeTime } from '../../lib/geo';
import { UI_COPY } from '../../lib/i18n';
import { ConfirmDialog } from '../ConfirmDialog';

interface SosViewProps {
  profile: UserProfile;
  language: LanguageCode;
  activeGroup: FamilyGroup | null;
  members: FamilyMember[];
  emergencyContacts: EmergencyContact[];
  sosAlerts: SosAlert[];
  currentCoords: { lat: number; lng: number; accuracy?: number } | null;
  onRequestGps?: () => void;
  workspaceToken: string | null;
  onReconnectWorkspace: () => Promise<string | null>;
}

export const SosView: React.FC<SosViewProps> = ({
  profile,
  language,
  activeGroup,
  members,
  emergencyContacts,
  sosAlerts,
  currentCoords,
  onRequestGps,
  workspaceToken,
  onReconnectWorkspace,
}) => {
  const isTa = language === 'ta';
  const copy = UI_COPY[language];

  const [sosMessage, setSosMessage] = useState(
    isTa
      ? 'அவசர உதவி தேவை. தயவுசெய்து உடனே தொடர்பு கொள்ளவும்.'
      : 'Urgent help needed. Please check my coordinates and contact me immediately.'
  );
  const [countdown, setCountdown] = useState<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);

  // Manual emergency contact form
  const [contactName, setContactName] = useState('');
  const [contactRelation, setContactRelation] = useState('Parent');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  // Google Contacts picker state
  const [contactsModalOpen, setContactsModalOpen] = useState(false);
  const [googleContacts, setGoogleContacts] = useState<GoogleContactCandidate[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);

  // Confirm dialogs
  const [pendingDeleteContact, setPendingDeleteContact] = useState<EmergencyContact | null>(null);
  const [pendingGmailSos, setPendingGmailSos] = useState<SosAlert | null>(null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const activeSosList = sosAlerts.filter(
    (a) => a.status === 'active' || a.status === 'acknowledged'
  );
  const myActiveSos = activeSosList.find((a) => a.userId === profile.uid);
  const hasAnyActiveSos = activeSosList.length > 0;
  const externalActiveAlerts = activeSosList.filter((a) => a.userId !== profile.uid);

  const clearCountdown = () => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
  };

  useEffect(() => {
    return () => {
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
      }
    };
  }, []);

  const triggerSosNow = async () => {
    clearCountdown();
    setBusy(true);
    setFeedback(null);
    try {
      const viewerUids = activeGroup
        ? activeGroup.memberUids
        : members.map((m) => m.uid);
      await activateSosAlert({
        userId: profile.uid,
        userName: profile.fullName,
        groupId: activeGroup?.id || '',
        viewerUids,
        latitude: currentCoords?.lat,
        longitude: currentCoords?.lng,
        accuracy: currentCoords?.accuracy,
        message:
          sosMessage.trim() ||
          'Emergency SOS triggered via TrustSphere.',
      });
      setFeedback({
        type: 'ok',
        text: isTa
          ? 'அவசர SOS எச்சரிக்கை குடும்ப வட்டத்திற்கு அனுப்பப்பட்டது.'
          : 'Emergency SOS alert activated and broadcast to your family circle.',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not activate SOS alert.',
      });
    } finally {
      setBusy(false);
    }
  };

  const startSosCountdown = () => {
    if (myActiveSos || countdown !== null || busy) return;
    setFeedback(null);
    let remaining = 5;
    setCountdown(remaining);
    countdownTimerRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearCountdown();
        void triggerSosNow();
      } else {
        setCountdown(remaining);
      }
    }, 1000);
  };

  const handleAddManualContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim()) {
      setFeedback({ type: 'err', text: 'Please enter a contact name.' });
      return;
    }
    if (!contactEmail.trim() && !contactPhone.trim()) {
      setFeedback({ type: 'err', text: 'Provide at least an email address or phone number.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await addEmergencyContact({
        userId: profile.uid,
        name: contactName,
        email: contactEmail,
        phone: contactPhone,
        relationship: contactRelation,
        source: 'manual',
      });
      setContactName('');
      setContactEmail('');
      setContactPhone('');
      setFeedback({ type: 'ok', text: 'Emergency contact saved.' });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save emergency contact.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleOpenGoogleContacts = async () => {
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
      setGoogleContacts(list);
    } catch (err: unknown) {
      setContactsModalOpen(false);
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not load Google Contacts.',
      });
    } finally {
      setContactsLoading(false);
    }
  };

  const handleImportGoogleContact = async (candidate: GoogleContactCandidate) => {
    setBusy(true);
    try {
      await addEmergencyContact({
        userId: profile.uid,
        name: candidate.name,
        email: candidate.email || undefined,
        phone: candidate.phone || undefined,
        relationship: 'Trusted Contact',
        source: 'google_contacts',
      });
      setContactsModalOpen(false);
      setFeedback({ type: 'ok', text: `Imported ${candidate.name} from Google Contacts.` });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to import contact.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePrepareSosGmail = async (alert: SosAlert) => {
    const emailRecipients = emergencyContacts
      .map((c) => c.email?.trim() || '')
      .filter(Boolean);
    if (emailRecipients.length === 0) {
      setFeedback({
        type: 'err',
        text: 'Add at least one emergency contact with an email address before sending a Gmail SOS alert.',
      });
      return;
    }
    setFeedback(null);
    try {
      const token = workspaceToken || (await onReconnectWorkspace());
      if (!token) return;
      setPendingGmailSos(alert);
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not connect Gmail.',
      });
    }
  };

  const handleConfirmSendSosGmail = async () => {
    if (!pendingGmailSos || !workspaceToken) return;
    const recipients = Array.from(
      new Set(emergencyContacts.map((c) => c.email?.trim() || '').filter(Boolean))
    );
    setBusy(true);
    setFeedback(null);
    try {
      const hasCoords =
        typeof pendingGmailSos.latitude === 'number' &&
        typeof pendingGmailSos.longitude === 'number';
      const mapsLink = hasCoords
        ? `https://www.google.com/maps/search/?api=1&query=${pendingGmailSos.latitude},${pendingGmailSos.longitude}`
        : 'GPS coordinates were unavailable when the alert fired.';

      await sendGmailMessage(workspaceToken, {
        to: recipients,
        subject: `URGENT TrustSphere SOS Alert from ${pendingGmailSos.userName}`,
        bodyText: [
          `EMERGENCY SOS ALERT — TrustSphere`,
          ``,
          `Sender: ${pendingGmailSos.userName} (${profile.email})`,
          `Message: ${pendingGmailSos.message}`,
          `Coordinates: ${formatCoords(pendingGmailSos.latitude, pendingGmailSos.longitude)}`,
          `Location Link: ${mapsLink}`,
          ``,
          `Note: TrustSphere notifies trusted contacts only and does not contact police or ambulance services automatically.`,
        ].join('\n'),
      });

      await markSosEmailDispatched(pendingGmailSos.id).catch(() => {});
      setPendingGmailSos(null);
      setFeedback({
        type: 'ok',
        text: `SOS email sent via Gmail to ${recipients.length} emergency contact(s).`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to dispatch SOS Gmail message.',
      });
    } finally {
      setBusy(false);
    }
  };

  const emailRecipientList = emergencyContacts
    .map((c) => c.email?.trim() || '')
    .filter(Boolean);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A] dark:text-white">
            {isTa ? 'அவசர SOS மற்றும் நம்பகமான தொடர்புகள்' : 'Emergency SOS & Trusted Contacts'}
          </h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400">
            {isTa
              ? 'அவசர நிலையில் உங்கள் குடும்ப வட்டத்திற்கும் நம்பகமான தொடர்புகளுக்கும் உடனடி தகவல் அனுப்பவும்.'
              : 'Send immediate high-priority alerts with GPS coordinates to your family circle and emergency contacts.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="tel:112"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-[#DC2626] dark:text-red-300 text-xs font-bold hover:bg-red-100"
          >
            <Phone className="w-3.5 h-3.5" />
            Call 112
          </a>
          <a
            href="tel:911"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#0C1532] text-xs font-semibold hover:bg-slate-50 dark:hover:bg-[#111D42]"
          >
            <Phone className="w-3.5 h-3.5" />
            Call 911
          </a>
        </div>
      </div>

      {/* Urgent Active External Family SOS Banner with Pulse Animation */}
      {externalActiveAlerts.length > 0 && (
        <div className="rounded-2xl bg-red-50 dark:bg-red-950/45 border border-red-300 dark:border-red-800 p-5 flex flex-wrap items-center justify-between gap-4 shadow-[0_12px_32px_-10px_rgba(220,38,38,0.4)]">
          <div className="flex items-center gap-4 min-w-0">
            <div className="ts-sos-pulse-wrap rounded-xl shrink-0">
              <span className="ts-sos-ring rounded-xl" aria-hidden="true" />
              <span className="ts-sos-ring ts-sos-ring-delayed rounded-xl" aria-hidden="true" />
              <div className="relative w-11 h-11 rounded-xl bg-[#DC2626] text-white flex items-center justify-center ts-sos-core-active">
                <Siren className="w-5 h-5" />
              </div>
            </div>
            <div className="min-w-0">
              <p className="font-display text-base font-bold text-[#DC2626] dark:text-red-300">
                {isTa
                  ? `குடும்ப வட்டத்தில் ${externalActiveAlerts.length} அவசர SOS செயலில் உள்ளது`
                  : `${externalActiveAlerts.length} Active Family SOS ${
                      externalActiveAlerts.length === 1 ? 'Alert' : 'Alerts'
                    }`}
              </p>
              <p className="text-xs text-red-800 dark:text-red-200 mt-0.5 truncate">
                {externalActiveAlerts[0].userName}: {externalActiveAlerts[0].message}
              </p>
            </div>
          </div>

          {!externalActiveAlerts[0].acknowledgedBy.includes(profile.uid) && (
            <button
              type="button"
              onClick={() => void acknowledgeSosAlert(externalActiveAlerts[0], profile.uid)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white text-xs font-bold cursor-pointer shrink-0"
            >
              <UserCheck className="w-4 h-4" />
              Acknowledge Alert
            </button>
          )}
        </div>
      )}

      {/* Explicit non-dispatch disclosure */}
      <div className="rounded-2xl bg-red-50/90 dark:bg-red-950/30 border border-red-200 dark:border-red-900 p-4 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
        <div className="text-xs text-red-900 dark:text-red-200 space-y-1 leading-relaxed">
          <p className="font-semibold">{copy.disclosures.sosDisclaimer}</p>
          <p className="flex items-center gap-1.5 text-red-800/90 dark:text-red-300">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            {isTa
              ? 'இணையம் இல்லாவிட்டால் மேலே உள்ள Call 112 பொத்தான் மூலம் நேரடியாக தொலைபேசியில் அழைக்கவும்.'
              : 'If mobile data or Wi-Fi is unavailable, use the direct phone call buttons above or native device SOS.'}
          </p>
        </div>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: SOS Trigger & Active Alert Controls */}
        <div className="lg:col-span-6 min-w-0 space-y-6">
          <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className={hasAnyActiveSos ? 'ts-sos-pulse-wrap rounded-lg' : ''}>
                  {hasAnyActiveSos && <span className="ts-sos-ring rounded-lg" aria-hidden="true" />}
                  <Siren className="relative w-5 h-5 text-[#DC2626]" />
                </div>
                <h2 className="font-display text-lg font-bold">
                  {isTa ? 'அவசர SOS பொத்தான்' : 'Emergency SOS Trigger'}
                </h2>
              </div>
              {currentCoords ? (
                <span className="text-xs font-mono tabular-nums text-[#64748B] dark:text-slate-400">
                  {formatCoords(currentCoords.lat, currentCoords.lng)}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onRequestGps?.()}
                  className="text-xs font-semibold text-[#0EA5E9] hover:underline cursor-pointer"
                >
                  Acquire GPS
                </button>
              )}
            </div>

            {!activeGroup && (
              <p className="text-xs text-[#F59E0B] bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl p-3">
                You are not currently in a Family Circle. SOS will still log your alert and prepare Gmail alerts for your Emergency Contacts below.
              </p>
            )}

            <div>
              <label
                htmlFor="sos-msg"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {isTa ? 'அவசர செய்தி' : 'Emergency Message'}
              </label>
              <textarea
                id="sos-msg"
                rows={2}
                maxLength={400}
                value={sosMessage}
                onChange={(e) => setSosMessage(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] focus:outline-none focus:border-[#0EA5E9]"
              />
            </div>

            {myActiveSos ? (
              <div className="rounded-2xl bg-red-50 dark:bg-red-950/45 border border-red-300 dark:border-red-800 p-5 space-y-4 shadow-[0_0_24px_rgba(220,38,38,0.2)]">
                <div className="flex items-center gap-3.5">
                  <div className="ts-sos-pulse-wrap rounded-xl shrink-0">
                    <span className="ts-sos-ring rounded-xl" aria-hidden="true" />
                    <span className="ts-sos-ring ts-sos-ring-delayed rounded-xl" aria-hidden="true" />
                    <div className="relative w-11 h-11 rounded-xl bg-[#DC2626] text-white flex items-center justify-center ts-sos-core-active">
                      <Siren className="w-5 h-5" />
                    </div>
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#DC2626] dark:text-red-300">
                      {isTa ? 'உங்கள் SOS எச்சரிக்கை செயலில் உள்ளது' : 'Your SOS Alert Is Active'}
                    </p>
                    <p className="text-xs text-red-700 dark:text-red-200 mt-0.5 tabular-nums">
                      Status: {myActiveSos.status.toUpperCase()} · Acknowledged by{' '}
                      {myActiveSos.acknowledgedBy.length} member(s)
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePrepareSosGmail(myActiveSos)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl ts-btn-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    {myActiveSos.emailDispatched
                      ? 'Resend Gmail SOS Alert'
                      : workspaceToken
                      ? 'Email Contacts via Gmail'
                      : 'Connect Gmail to Email Contacts'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void resolveOrCancelSosAlert(myActiveSos, 'resolved')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#16A34A] hover:bg-green-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Mark Safe / Resolved
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void resolveOrCancelSosAlert(myActiveSos, 'cancelled')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-sky-900/60 bg-white dark:bg-[#081028] text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancel False Alarm
                  </button>
                </div>
              </div>
            ) : countdown !== null ? (
              <div className="rounded-2xl bg-red-600 text-white p-6 text-center space-y-4 ts-sos-core-active">
                <p className="text-xs font-semibold uppercase tracking-wider opacity-90">
                  {isTa ? 'அவசர எச்சரிக்கை அனுப்பப்படுகிறது...' : 'Activating Emergency SOS in'}
                </p>
                <div className="flex justify-center">
                  <div className="ts-sos-pulse-wrap rounded-full">
                    <span className="ts-sos-ring rounded-full" aria-hidden="true" />
                    <span className="ts-sos-ring ts-sos-ring-delayed rounded-full" aria-hidden="true" />
                    <div className="relative w-24 h-24 rounded-full bg-white/15 border border-white/40 flex items-center justify-center text-4xl font-display font-bold tabular-nums">
                      {countdown}s
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={clearCountdown}
                    className="px-5 py-2.5 rounded-xl bg-white text-[#DC2626] text-sm font-bold hover:bg-red-50 cursor-pointer"
                  >
                    Cancel SOS
                  </button>
                  <button
                    type="button"
                    onClick={() => void triggerSosNow()}
                    className="px-5 py-2.5 rounded-xl bg-red-800 hover:bg-red-900 text-white text-sm font-semibold cursor-pointer"
                  >
                    Send Immediately
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center py-4 space-y-4">
                <div className={hasAnyActiveSos ? 'ts-sos-pulse-wrap rounded-full' : 'relative inline-flex'}>
                  {hasAnyActiveSos && (
                    <>
                      <span className="ts-sos-ring rounded-full" aria-hidden="true" />
                      <span className="ts-sos-ring ts-sos-ring-delayed rounded-full" aria-hidden="true" />
                    </>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={startSosCountdown}
                    className={`relative w-36 h-36 sm:w-44 sm:h-44 rounded-full bg-[#DC2626] hover:bg-red-700 active:scale-95 text-white shadow-lg shadow-red-600/30 flex flex-col items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer disabled:opacity-60 ${
                      hasAnyActiveSos ? 'ts-sos-core-active' : ''
                    }`}
                  >
                    <ShieldAlert className="w-8 h-8 sm:w-10 sm:h-10" />
                    <span className="font-display text-base sm:text-lg font-bold tracking-wide">
                      {isTa ? 'SOS அழுத்தவும்' : 'PRESS SOS'}
                    </span>
                    <span className="text-[11px] opacity-90">5s safety countdown</span>
                  </button>
                </div>
                <p className="text-xs text-[#64748B] dark:text-slate-400 text-center max-w-xs">
                  Starts a 5-second countdown before alerting your family circle so accidental taps can be cancelled.
                </p>
              </div>
            )}
          </section>

          {/* Circle SOS History & Acknowledgements */}
          <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-bold">
              {isTa ? 'குடும்ப SOS வரலாறு' : 'Family SOS Log & Acknowledgements'}
            </h2>
            {sosAlerts.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-slate-400 py-2">
                No SOS alerts have been triggered in your circle.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-sky-900/40">
                {sosAlerts.slice(0, 8).map((alert) => {
                  const isOpen = alert.status === 'active' || alert.status === 'acknowledged';
                  const hasAcked = alert.acknowledgedBy.includes(profile.uid);
                  const activatedMs = alert.activatedAt?.toMillis?.() ?? null;
                  return (
                    <div key={alert.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">
                            {alert.userName} ·{' '}
                            <span
                              className={
                                isOpen ? 'text-[#DC2626]' : 'text-[#64748B] dark:text-slate-400'
                              }
                            >
                              {alert.status.toUpperCase()}
                            </span>
                          </p>
                          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                            {alert.message}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-[#64748B] dark:text-slate-400 mt-1">
                            {formatCoords(alert.latitude, alert.longitude)} ·{' '}
                            {activatedMs ? formatRelativeTime(activatedMs) : 'Just now'} ·{' '}
                            {alert.acknowledgedBy.length} ack
                          </p>
                        </div>
                        {isOpen && alert.userId !== profile.uid && !hasAcked && (
                          <button
                            type="button"
                            onClick={() => void acknowledgeSosAlert(alert, profile.uid)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            Acknowledge
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right: Emergency Contacts Manager + Google Contacts Import */}
        <div className="lg:col-span-6 min-w-0 space-y-6">
          <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold">
                  {isTa ? 'அவசரத் தொடர்புகள்' : 'Emergency Contacts'}
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  Import from Google Contacts or add trusted people for SOS email alerts.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleOpenGoogleContacts()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#DBEAFE] dark:bg-sky-950/70 text-[#2563EB] dark:text-cyan-300 text-xs font-semibold hover:bg-blue-200/70 dark:hover:bg-sky-900/70 cursor-pointer whitespace-nowrap"
              >
                <Contact className="w-3.5 h-3.5" />
                {workspaceToken ? 'Import Google Contacts' : 'Connect Google Contacts'}
              </button>
            </div>

            <form onSubmit={(e) => void handleAddManualContact(e)} className="space-y-3 pt-2 border-t border-slate-100 dark:border-sky-900/40">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Full name *"
                  maxLength={100}
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                />
                <input
                  type="text"
                  value={contactRelation}
                  onChange={(e) => setContactRelation(e.target.value)}
                  placeholder="Relationship (e.g. Mother)"
                  maxLength={60}
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="Email (for Gmail SOS)"
                  maxLength={150}
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                />
                <input
                  type="tel"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="Phone number"
                  maxLength={32}
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl ts-btn-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Emergency Contact
              </button>
            </form>

            <div className="divide-y divide-slate-100 dark:divide-sky-900/40 pt-2">
              {emergencyContacts.length === 0 ? (
                <p className="text-xs text-[#64748B] dark:text-slate-400 py-4">
                  No emergency contacts added yet.
                </p>
              ) : (
                emergencyContacts.map((c) => (
                  <div
                    key={c.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        {c.name} ·{' '}
                        <span className="text-xs font-normal text-[#64748B] dark:text-slate-400">
                          {c.relationship}
                        </span>
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-slate-400 truncate tabular-nums">
                        {[c.email, c.phone].filter(Boolean).join(' · ')}
                        {c.source === 'google_contacts' ? ' · Google Contacts' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {c.phone && (
                        <a
                          href={`tel:${c.phone}`}
                          className="p-2 rounded-lg text-[#0EA5E9] hover:bg-blue-50 dark:hover:bg-sky-950/50"
                          aria-label={`Call ${c.name}`}
                        >
                          <Phone className="w-4 h-4" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setPendingDeleteContact(c)}
                        className="p-2 rounded-lg text-slate-400 hover:text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                        aria-label={`Delete ${c.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Google Contacts Picker Modal */}
      {contactsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-md w-full bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/60 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Import from Google Contacts</h3>
              <button
                type="button"
                onClick={() => setContactsModalOpen(false)}
                className="text-xs font-semibold text-[#2563EB] cursor-pointer"
              >
                Close
              </button>
            </div>
            {contactsLoading ? (
              <p className="text-xs text-[#64748B] py-6 text-center">Loading Google Contacts...</p>
            ) : googleContacts.length === 0 ? (
              <p className="text-xs text-[#64748B] py-6 text-center">
                No contacts returned from Google Contacts.
              </p>
            ) : (
              <ul className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-sky-900/40">
                {googleContacts.map((cand) => (
                  <li key={cand.resourceName}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleImportGoogleContact(cand)}
                      className="w-full text-left py-2.5 px-2 hover:bg-slate-50 dark:hover:bg-sky-950/40 rounded-lg flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{cand.name}</p>
                        <p className="text-xs text-[#64748B] truncate">
                          {[cand.email, cand.phone].filter(Boolean).join(' · ') || 'No email/phone'}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-[#2563EB] shrink-0">Import</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Confirm Delete Contact */}
      <ConfirmDialog
        open={Boolean(pendingDeleteContact)}
        title="Remove Emergency Contact?"
        description={`Remove ${pendingDeleteContact?.name} from your saved emergency contacts list?`}
        confirmLabel="Remove"
        tone="danger"
        busy={busy}
        onConfirm={() => {
          if (!pendingDeleteContact) return;
          setBusy(true);
          void deleteEmergencyContact(pendingDeleteContact.id)
            .then(() => {
              setPendingDeleteContact(null);
              setFeedback({ type: 'ok', text: 'Emergency contact removed.' });
            })
            .finally(() => setBusy(false));
        }}
        onCancel={() => setPendingDeleteContact(null)}
      />

      {/* Confirm Gmail SOS Dispatch */}
      <ConfirmDialog
        open={Boolean(pendingGmailSos)}
        title="Send SOS Email via Gmail?"
        description="TrustSphere will send an urgent email from your connected Gmail account with your coordinates and emergency message to the listed contacts."
        details={emailRecipientList.map((e) => `Recipient: ${e}`)}
        confirmLabel="Send Urgent Email"
        tone="danger"
        busy={busy}
        onConfirm={() => void handleConfirmSendSosGmail()}
        onCancel={() => setPendingGmailSos(null)}
      />
    </div>
  );
};
