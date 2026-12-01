import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Flag,
  MapPin,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  ThumbsUp,
  Users,
} from 'lucide-react';
import {
  createCommunitySafetyReport,
  fetchCommunitySafetyReports,
  resolveOwnSafetyReport,
  toggleConfirmSafetyReport,
} from '../../lib/authSession';
import { formatCoords, formatRelativeTime } from '../../lib/geo';
import type {
  CommunitySafetyReport,
  FamilyGroup,
  LanguageCode,
  SafetyReportCategory,
  SafetyReportSeverity,
  UserProfile,
} from '../../types/safecircle';

interface CommunityViewProps {
  profile: UserProfile;
  language: LanguageCode;
  activeGroup: FamilyGroup | null;
  currentCoords: { lat: number; lng: number; accuracy?: number } | null;
  onRequestGps?: () => void;
}

const CATEGORY_LABELS: Record<SafetyReportCategory, { en: string; ta: string }> = {
  suspicious_activity: { en: 'Suspicious Activity', ta: 'சந்தேகத்திற்கிடமான செயல்' },
  road_hazard: { en: 'Road / Lighting Hazard', ta: 'சாலை / விளக்கு ஆபத்து' },
  harassment: { en: 'Unsafe Area / Harassment', ta: 'பாதுகாப்பற்ற பகுதி' },
  scam_alert: { en: 'Scam / Fake Profile', ta: 'மோசடி எச்சரிக்கை' },
  safe_spot: { en: 'Verified Safe Point', ta: 'பாதுகாப்பான இடம்' },
};

const SEVERITY_LABELS: Record<SafetyReportSeverity, { en: string; ta: string }> = {
  low: { en: 'Low', ta: 'குறைவு' },
  moderate: { en: 'Moderate', ta: 'நடுத்தரம்' },
  urgent: { en: 'Urgent', ta: 'அவசரம்' },
};

export const CommunityView: React.FC<CommunityViewProps> = ({
  profile,
  language,
  activeGroup,
  currentCoords,
  onRequestGps,
}) => {
  const isTa = language === 'ta';
  const [reports, setReports] = useState<CommunitySafetyReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Form state
  const [category, setCategory] = useState<SafetyReportCategory>('suspicious_activity');
  const [severity, setSeverity] = useState<SafetyReportSeverity>('moderate');
  const [scope, setScope] = useState<'community' | 'family'>('community');
  const [title, setTitle] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [description, setDescription] = useState('');

  // Feed filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'resolved'>('all');

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchCommunitySafetyReports();
      setReports(res.reports);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load community safety reports right now.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const handleUseCurrentGps = () => {
    onRequestGps?.();
    if (currentCoords) {
      setLocationLabel(`Near ${formatCoords(currentCoords.lat, currentCoords.lng)}`);
      return;
    }
    if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLocationLabel(`Near ${formatCoords(pos.coords.latitude, pos.coords.longitude)}`);
        },
        () => {
          setError('Unable to read device GPS. Check browser location permissions.');
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await createCommunitySafetyReport({
        title: title.trim(),
        description: description.trim(),
        category,
        severity: category === 'safe_spot' ? 'low' : severity,
        locationLabel: locationLabel.trim(),
        scope: scope === 'family' && activeGroup ? 'family' : 'community',
        groupId: scope === 'family' && activeGroup ? activeGroup.id : undefined,
      });
      setReports((prev) => [res.report, ...prev]);
      setTitle('');
      setLocationLabel('');
      setDescription('');
      setNotice(
        isTa
          ? 'உங்கள் பாதுகாப்பு அறிக்கை வெற்றிகரமாக வெளியிடப்பட்டது.'
          : 'Your safety report has been published.'
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to publish safety report.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmToggle = async (reportId: string) => {
    try {
      const res = await toggleConfirmSafetyReport(reportId);
      setReports((prev) => prev.map((r) => (r.id === reportId ? res.report : r)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to confirm report.');
    }
  };

  const handleResolveToggle = async (reportId: string) => {
    try {
      const res = await resolveOwnSafetyReport(reportId);
      setReports((prev) => prev.map((r) => (r.id === reportId ? res.report : r)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update report status.');
    }
  };

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (statusFilter === 'active' && r.status !== 'active' && r.status !== 'reviewing') {
        return false;
      }
      if (statusFilter === 'resolved' && r.status !== 'resolved') {
        return false;
      }
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.locationLabel.toLowerCase().includes(q) ||
        r.authorName.toLowerCase().includes(q)
      );
    });
  }, [reports, searchQuery, statusFilter]);

  const stats = useMemo(() => {
    const activeAlerts = reports.filter(
      (r) => (r.status === 'active' || r.status === 'reviewing') && r.category !== 'safe_spot'
    ).length;
    const safeSpots = reports.filter((r) => r.category === 'safe_spot' && r.status !== 'dismissed').length;
    const familyOnly = reports.filter((r) => r.scope === 'family').length;
    const resolvedCount = reports.filter((r) => r.status === 'resolved').length;
    return { activeAlerts, safeSpots, familyOnly, resolvedCount };
  }, [reports]);

  return (
    <div className="space-y-6">
      {/* Header & Real Summary Strip */}
      <div className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl overflow-hidden">
        <div className="h-[3px] w-full sc-top-hairline" />
        <div className="p-4 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight">
                {isTa ? 'சமூகப் பாதுகாப்பு அறிக்கைகள்' : 'Community Safety Network'}
              </h1>
              <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
                {isTa
                  ? 'ஆபத்தான பகுதிகள், தெரு விளக்குப் பிரச்சினைகள் அல்லது பாதுகாப்பான இடங்களைப் பகிருங்கள்.'
                  : 'Report neighborhood safety hazards, suspicious activity, or verified safe points with your circle and community.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadReports()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-sky-900/50 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-sky-950/40 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{isTa ? 'புதுப்பி' : 'Refresh Feed'}</span>
            </button>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-sky-900/40 grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-0 lg:divide-x lg:divide-slate-100 dark:lg:divide-sky-900/40">
            <div className="lg:pr-5">
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                {isTa ? 'செயலில் உள்ள புகார்கள்' : 'Active Safety Reports'}
              </p>
              <p className="text-xl font-bold tabular-nums mt-0.5 text-[#0F172A] dark:text-white">
                {stats.activeAlerts}
              </p>
            </div>
            <div className="lg:px-5">
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                {isTa ? 'பாதுகாப்பான இடங்கள்' : 'Verified Safe Points'}
              </p>
              <p className="text-xl font-bold tabular-nums mt-0.5 text-[#16A34A]">
                {stats.safeSpots}
              </p>
            </div>
            <div className="lg:px-5">
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                {isTa ? 'குடும்ப வட்ட அறிக்கைகள்' : 'Family Circle Alerts'}
              </p>
              <p className="text-xl font-bold tabular-nums mt-0.5 text-[#0EA5E9]">
                {stats.familyOnly}
              </p>
            </div>
            <div className="lg:pl-5">
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                {isTa ? 'தீர்க்கப்பட்டவை' : 'Resolved Reports'}
              </p>
              <p className="text-xl font-bold tabular-nums mt-0.5 text-[#64748B] dark:text-slate-300">
                {stats.resolvedCount}
              </p>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-[#DC2626] dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-[#16A34A] dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Report Safety Issue Form */}
        <div className="lg:col-span-5 min-w-0 space-y-6">
          <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#DBEAFE] dark:bg-sky-950/70 text-[#2563EB] dark:text-[#38BDF8] flex items-center justify-center shrink-0">
                <Flag className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold">
                  {isTa ? 'புதிய பாதுகாப்பு அறிக்கை' : 'Report a Safety Issue'}
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  {isTa
                    ? 'மற்றவர்கள் எச்சரிக்கையாக இருக்க உதவுங்கள்.'
                    : 'Share verified observations to keep travelers informed.'}
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="rep-category" className="block text-xs font-semibold mb-1.5">
                    {isTa ? 'வகை' : 'Category'}
                  </label>
                  <select
                    id="rep-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SafetyReportCategory)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                  >
                    {(Object.keys(CATEGORY_LABELS) as SafetyReportCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {isTa ? CATEGORY_LABELS[cat].ta : CATEGORY_LABELS[cat].en}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="rep-severity" className="block text-xs font-semibold mb-1.5">
                    {isTa ? 'தீவிரம்' : 'Severity'}
                  </label>
                  <select
                    id="rep-severity"
                    value={category === 'safe_spot' ? 'low' : severity}
                    disabled={category === 'safe_spot'}
                    onChange={(e) => setSeverity(e.target.value as SafetyReportSeverity)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] disabled:opacity-60"
                  >
                    {(Object.keys(SEVERITY_LABELS) as SafetyReportSeverity[]).map((sev) => (
                      <option key={sev} value={sev}>
                        {isTa ? SEVERITY_LABELS[sev].ta : SEVERITY_LABELS[sev].en}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="rep-title" className="block text-xs font-semibold mb-1.5">
                  {isTa ? 'தலைப்பு' : 'Short Summary Title'}
                </label>
                <input
                  id="rep-title"
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    isTa
                      ? 'எ.கா: ரயில் நிலைய சாலையில் தெரு விளக்கு இல்லை'
                      : 'e.g., Streetlights out near North Station underpass'
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="rep-location" className="block text-xs font-semibold">
                    {isTa ? 'பகுதி / அடையாளம்' : 'Area or Landmark'}
                  </label>
                  <button
                    type="button"
                    onClick={handleUseCurrentGps}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0EA5E9] hover:underline cursor-pointer"
                  >
                    <MapPin className="w-3 h-3" />
                    <span>Use current GPS area</span>
                  </button>
                </div>
                <input
                  id="rep-location"
                  type="text"
                  maxLength={140}
                  value={locationLabel}
                  onChange={(e) => setLocationLabel(e.target.value)}
                  placeholder={
                    isTa ? 'தெரு பெயர் அல்லது முக்கிய இடம்' : 'Street, transit stop, or neighborhood'
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                />
              </div>

              <div>
                <label htmlFor="rep-desc" className="block text-xs font-semibold mb-1.5">
                  {isTa ? 'விவரங்கள்' : 'Details'}
                </label>
                <textarea
                  id="rep-desc"
                  required
                  minLength={8}
                  maxLength={600}
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    isTa
                      ? 'என்ன நடந்தது அல்லது பயணிகள் என்ன கவனிக்க வேண்டும் என்பதைக் குறிப்பிடவும்...'
                      : 'Describe what happened or what commuters should watch out for...'
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] resize-none"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold mb-1.5">
                  {isTa ? 'யார் பார்க்கலாம்' : 'Visibility Scope'}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setScope('community')}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      scope === 'community'
                        ? 'ts-btn-primary border-transparent text-white'
                        : 'border-slate-200 dark:border-sky-900/50 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isTa ? 'TrustSphere சமூகம்' : 'TrustSphere Community'}
                  </button>
                  <button
                    type="button"
                    disabled={!activeGroup}
                    onClick={() => setScope('family')}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                      scope === 'family' && activeGroup
                        ? 'ts-btn-primary border-transparent text-white'
                        : 'border-slate-200 dark:border-sky-900/50 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {activeGroup
                      ? isTa
                        ? `${activeGroup.groupName} மட்டும்`
                        : 'Family Circle Only'
                      : isTa
                      ? 'குடும்ப வட்டம் இல்லை'
                      : 'No Family Circle'}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl ts-btn-primary text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>
                  {submitting
                    ? isTa
                      ? 'வெளியிடப்படுகிறது...'
                      : 'Publishing Report...'
                    : isTa
                    ? 'அறிக்கையை வெளியிடு'
                    : 'Publish Safety Report'}
                </span>
              </button>
            </form>
          </section>

          {/* Community Guidelines */}
          <section className="bg-slate-100/80 dark:bg-[#0C1532]/70 border border-slate-200 dark:border-sky-900/50 rounded-2xl p-5 space-y-2.5 text-xs text-[#64748B] dark:text-slate-400 leading-relaxed">
            <div className="flex items-center gap-2 font-semibold text-[#0F172A] dark:text-slate-200">
              <ShieldCheck className="w-4 h-4 text-[#0EA5E9]" />
              <span>{isTa ? 'பொறுப்பான பகிர்வு வழிகாட்டி' : 'Responsible Reporting Standard'}</span>
            </div>
            <p>
              {isTa
                ? 'தனிப்பட்ட முகவரிகள், தொலைபேசி எண்கள் அல்லது ஆதாரமற்ற குற்றச்சாட்டுகளைப் பகிர வேண்டாம். அவசர நிலைகளில் முதலில் 112 / 100 ஐ அழைக்கவும்.'
                : 'Avoid posting private home addresses, phone numbers, or unverified accusations. In active emergencies, trigger SOS and call 112 / 911 / 100 directly.'}
            </p>
          </section>
        </div>

        {/* Right: Community Safety Feed */}
        <div className="lg:col-span-7 min-w-0">
          <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold">
                {isTa ? 'அருகிலுள்ள மற்றும் குடும்ப அறிக்கைகள்' : 'Live Community Feed'}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-auto">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={isTa ? 'தேடு...' : 'Search area or issue...'}
                    className="w-full sm:w-auto pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                  />
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#081028] border border-transparent dark:border-sky-900/40 rounded-xl">
                  {(['all', 'active', 'resolved'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setStatusFilter(f)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-lg capitalize cursor-pointer ${
                        statusFilter === f
                          ? 'bg-white dark:bg-[#0C1532] text-[#0F172A] dark:text-sky-300 shadow-sm'
                          : 'text-[#64748B] dark:text-slate-400'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {loading ? (
              <p className="text-xs text-[#64748B] dark:text-slate-400 py-8 text-center">
                Loading community safety reports...
              </p>
            ) : filteredReports.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <Users className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-sm font-semibold text-[#0F172A] dark:text-slate-200">
                  {reports.length === 0
                    ? isTa
                      ? 'இதுவரை பாதுகாப்பு அறிக்கைகள் இல்லை'
                      : 'No community safety reports yet'
                    : isTa
                    ? 'பொருந்தும் அறிக்கைகள் இல்லை'
                    : 'No reports match your filter'}
                </p>
                <p className="text-xs text-[#64748B] dark:text-slate-400 max-w-sm mx-auto">
                  {isTa
                    ? 'இடதுபுற படிவத்தைப் பயன்படுத்தி முதல் பாதுகாப்பு தகவலைப் பகிரலாம்.'
                    : 'Use the form to share a road hazard, suspicious observation, or verified safe landmark with TrustSphere.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-sky-900/40">
                {filteredReports.map((rep) => {
                  const isConfirmedByMe = rep.confirmedBy.includes(profile.uid);
                  const isAuthor = rep.userId === profile.uid;
                  const catLabel = isTa
                    ? CATEGORY_LABELS[rep.category].ta
                    : CATEGORY_LABELS[rep.category].en;
                  const sevLabel = isTa
                    ? SEVERITY_LABELS[rep.severity].ta
                    : SEVERITY_LABELS[rep.severity].en;

                  return (
                    <article key={rep.id} className="py-4 first:pt-1 last:pb-1 space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
                            <span
                              className={`font-semibold ${
                                rep.category === 'safe_spot'
                                  ? 'text-[#16A34A]'
                                  : rep.severity === 'urgent'
                                  ? 'text-[#DC2626]'
                                  : 'text-[#0EA5E9]'
                              }`}
                            >
                              {catLabel}
                            </span>
                            {' · '}
                            <span>{sevLabel}</span>
                            {' · '}
                            <span>
                              {rep.scope === 'family' ? 'Family Circle' : 'Community'}
                            </span>
                          </p>
                          <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
                            {rep.title}
                          </h3>
                        </div>

                        <span
                          className={`text-xs font-semibold capitalize shrink-0 ${
                            rep.status === 'resolved'
                              ? 'text-[#16A34A]'
                              : rep.status === 'reviewing'
                              ? 'text-[#F59E0B]'
                              : 'text-[#0EA5E9]'
                          }`}
                        >
                          {rep.status}
                        </span>
                      </div>

                      <p className="text-xs text-[#475569] dark:text-slate-300 leading-relaxed">
                        {rep.description}
                      </p>

                      {rep.adminNote && (
                        <p className="text-xs text-[#0EA5E9] font-medium">
                          Moderator note: {rep.adminNote}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <p className="text-[11px] text-[#64748B] dark:text-slate-400 tabular-nums">
                          {rep.locationLabel ? `${rep.locationLabel} · ` : ''}
                          {rep.authorName} · {formatRelativeTime(new Date(rep.createdAt).getTime())}
                        </p>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleConfirmToggle(rep.id)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                              isConfirmedByMe
                                ? 'bg-[#DBEAFE] dark:bg-sky-950/60 border-[#0EA5E9]/40 text-[#2563EB] dark:text-sky-300'
                                : 'border-slate-200 dark:border-sky-900/50 text-[#64748B] dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-sky-950/40'
                            }`}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                            <span className="tabular-nums">{rep.confirmedBy.length}</span>
                            <span>{isTa ? 'உறுதி' : 'Confirm'}</span>
                          </button>

                          {isAuthor && (
                            <button
                              type="button"
                              onClick={() => void handleResolveToggle(rep.id)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-sky-900/50 text-xs font-semibold text-[#16A34A] hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer"
                            >
                              {rep.status === 'resolved'
                                ? isTa
                                  ? 'மீண்டும் திற'
                                  : 'Reopen'
                                : isTa
                                ? 'தீர்க்கப்பட்டது'
                                : 'Mark Resolved'}
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
