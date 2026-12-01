import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Moon,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Siren,
  Sun,
  UserCheck,
  UserX,
  Users,
  XCircle,
} from 'lucide-react';
import { TrustSphereLogo } from '../TrustSphereLogo';
import { BrandFooter } from '../BrandFooter';
import {
  changeAdminPassword,
  fetchAdminDashboard,
  fetchAdminFamilyGroups,
  fetchAdminSafetyReports,
  fetchAdminSosAlerts,
  fetchAdminSystemHealth,
  fetchAdminUserDetail,
  fetchAdminUsers,
  moderateAdminSafetyReport,
  updateAdminAbuseReport,
  updateAdminUserStatus,
} from '../../lib/authSession';
import type {
  AbuseReportItem,
  AdminDashboardResponse,
  AdminFamilyGroupSummary,
  AdminModuleTab,
  AdminSosAlertRecord,
  AdminSystemHealthResponse,
  BackendAuthUser,
  CommunitySafetyReport,
  SafetyReportStatus,
} from '../../types/safecircle';

interface AdminDashboardShellProps {
  adminUser: BackendAuthUser;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onLogout: () => Promise<void>;
}

export const AdminDashboardShell: React.FC<AdminDashboardShellProps> = ({
  adminUser,
  theme,
  onToggleTheme,
  onLogout,
}) => {
  const [tab, setTab] = useState<AdminModuleTab>('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Overview state
  const [dashboardData, setDashboardData] = useState<AdminDashboardResponse | null>(null);

  // User management state
  const [usersList, setUsersList] = useState<BackendAuthUser[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active' | 'inactive' | 'verified'>('all');
  const [selectedUserDetail, setSelectedUserDetail] = useState<{
    user: BackendAuthUser;
    summary: { familyGroupCount: number; sosAlertCount: number; abuseReportsCount: number };
  } | null>(null);

  // Family, Abuse & Community Safety Reports state
  const [familyGroups, setFamilyGroups] = useState<AdminFamilyGroupSummary[]>([]);
  const [abuseReports, setAbuseReports] = useState<AbuseReportItem[]>([]);
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [safetyReports, setSafetyReports] = useState<CommunitySafetyReport[]>([]);
  const [safetyModNotes, setSafetyModNotes] = useState<Record<string, string>>({});

  // SOS management state
  const [sosRecords, setSosRecords] = useState<AdminSosAlertRecord[]>([]);

  // System monitoring state
  const [systemHealth, setSystemHealth] = useState<AdminSystemHealthResponse | null>(null);

  // Admin Profile change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [changingPass, setChangingPass] = useState(false);

  const loadTabData = useCallback(
    async (activeTab: AdminModuleTab) => {
      setLoading(true);
      setError(null);
      try {
        if (activeTab === 'overview') {
          const data = await fetchAdminDashboard();
          setDashboardData(data);
        } else if (activeTab === 'users') {
          const data = await fetchAdminUsers({ q: userSearch, status: userStatusFilter });
          setUsersList(data.users);
        } else if (activeTab === 'family') {
          const [famData, safetyData] = await Promise.all([
            fetchAdminFamilyGroups(),
            fetchAdminSafetyReports(),
          ]);
          setFamilyGroups(famData.groups);
          setAbuseReports(famData.abuseReports);
          setSafetyReports(safetyData.reports);
        } else if (activeTab === 'sos') {
          const data = await fetchAdminSosAlerts();
          setSosRecords(data.alerts);
        } else if (activeTab === 'monitoring') {
          const data = await fetchAdminSystemHealth();
          setSystemHealth(data);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Unable to load administrator data.');
      } finally {
        setLoading(false);
      }
    },
    [userSearch, userStatusFilter]
  );

  useEffect(() => {
    void loadTabData(tab);
  }, [tab, loadTabData]);

  const handleInspectUser = async (id: string) => {
    try {
      const detail = await fetchAdminUserDetail(id);
      setSelectedUserDetail(detail);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load user details.');
    }
  };

  const handleToggleUserFlag = async (
    target: BackendAuthUser,
    updates: { is_active?: boolean; is_verified?: boolean }
  ) => {
    try {
      const res = await updateAdminUserStatus(target.id, updates);
      setUsersList((prev) => prev.map((u) => (u.id === target.id ? res.user : u)));
      if (selectedUserDetail?.user.id === target.id) {
        setSelectedUserDetail((prev) => (prev ? { ...prev, user: res.user } : null));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update user status.');
    }
  };

  const handleUpdateAbuse = async (
    report: AbuseReportItem,
    status: 'reviewing' | 'resolved' | 'dismissed',
    deactivateReportedUser = false
  ) => {
    try {
      const res = await updateAdminAbuseReport(report.id, {
        status,
        resolutionNote: resolutionNotes[report.id] || '',
        deactivateReportedUser,
      });
      setAbuseReports((prev) => prev.map((r) => (r.id === report.id ? res.report : r)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update abuse report.');
    }
  };

  const handleModerateSafetyReport = async (
    report: CommunitySafetyReport,
    status: SafetyReportStatus
  ) => {
    try {
      const res = await moderateAdminSafetyReport(report.id, {
        status,
        adminNote: safetyModNotes[report.id] ?? report.adminNote ?? '',
      });
      setSafetyReports((prev) => prev.map((r) => (r.id === report.id ? res.report : r)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to moderate safety report.');
    }
  };

  const handleChangeAdminPass = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileNotice(null);
    setChangingPass(true);
    try {
      const res = await changeAdminPassword({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmNewPassword,
      });
      setProfileNotice(res.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err: unknown) {
      setProfileError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setChangingPass(false);
    }
  };

  const navItems: Array<{ id: AdminModuleTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'users', label: 'User Management', icon: <Users className="w-4 h-4" /> },
    { id: 'family', label: 'Family & Abuse', icon: <Shield className="w-4 h-4" /> },
    { id: 'sos', label: 'SOS Management', icon: <Siren className="w-4 h-4" /> },
    { id: 'monitoring', label: 'Monitoring & Audit', icon: <Activity className="w-4 h-4" /> },
    { id: 'profile', label: 'Admin Profile', icon: <ShieldCheck className="w-4 h-4" /> },
  ];

  const activeTitle = navItems.find((n) => n.id === tab)?.label || 'Admin Dashboard';

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#F8FAFC] dark:bg-[#060B1E] text-[#0F172A] dark:text-slate-100 flex flex-col">
      {/* Top 3-zone header */}
      <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-[#0C1532]/95 backdrop-blur border-b border-slate-200 dark:border-sky-900/50 px-2.5 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
          <TrustSphereLogo variant="navbar" subtitle="Admin" />
          <span className="hidden md:inline text-xs font-medium text-[#64748B] dark:text-slate-300 border-l border-slate-200 dark:border-sky-900/60 pl-3 whitespace-nowrap">
            {activeTitle}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadTabData(tab)}
            aria-label="Refresh admin data"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 dark:border-sky-900/60 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-[#111D42] cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#0EA5E9] ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="p-2 rounded-xl border border-slate-200 dark:border-sky-900/60 hover:bg-slate-50 dark:hover:bg-[#111D42] cursor-pointer"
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
            onClick={() => void onLogout()}
            aria-label="Logout"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl ts-btn-primary text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex max-w-[1440px] w-full mx-auto">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-slate-200 dark:border-sky-900/45 bg-white dark:bg-[#0C1532] p-4 gap-1">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#2563EB] to-[#0EA5E9] text-white font-semibold shadow-[0_6px_18px_-6px_rgba(14,165,233,0.55)]'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#111D42]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="mt-auto pt-4 border-t border-slate-100 dark:border-sky-900/40 px-2 space-y-1.5">
            <p className="text-[11px] font-semibold text-[#0EA5E9]">TrustSphere Admin · ADMIN</p>
            <p className="text-xs text-[#64748B] dark:text-slate-400 truncate">{adminUser.email}</p>
          </div>
        </aside>

        {/* Main Admin Content */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 space-y-6">
          {/* Mobile Tab Strip */}
          <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === item.id
                    ? 'ts-btn-primary text-white'
                    : 'bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 text-slate-600 dark:text-slate-300'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          {/* Privacy Restriction Banner */}
          <div className="p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
            <span>
              <strong>Admin Privacy Boundary Enforced:</strong> Private live GPS coordinates, personal journey routes, and AI safety chat conversations are strictly excluded from all administrator APIs and views.
            </span>
          </div>

          {error && (
            <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-[#DC2626] dark:text-red-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* 1. OVERVIEW */}
          {tab === 'overview' && dashboardData && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold">Administration Overview</h1>
                <p className="text-sm text-[#64748B] dark:text-slate-400">
                  Real-time operational counts queried from the TrustSphere backend database.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  { label: 'Total Registered Users', value: dashboardData.stats.totalRegisteredUsers },
                  { label: 'Verified Users', value: dashboardData.stats.verifiedUsers },
                  { label: 'Total Family Groups', value: dashboardData.stats.totalFamilyGroups },
                  { label: 'Active Sharing Sessions', value: dashboardData.stats.activeSharingSessions },
                  { label: 'Active Journeys', value: dashboardData.stats.activeJourneys },
                  {
                    label: 'Active SOS Alerts',
                    value: dashboardData.stats.activeSosAlerts,
                    alert: dashboardData.stats.activeSosAlerts > 0,
                  },
                  { label: 'Total Notifications', value: dashboardData.stats.totalNotifications },
                  {
                    label: 'Open Safety Reports',
                    value: dashboardData.stats.openSafetyReports,
                    alert: dashboardData.stats.openSafetyReports > 0,
                  },
                  {
                    label: 'Open Abuse Reports',
                    value: dashboardData.stats.openAbuseReports,
                    alert: dashboardData.stats.openAbuseReports > 0,
                  },
                ].map((kpi, idx) => (
                  <div
                    key={idx}
                    className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-5 space-y-1.5"
                  >
                    <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
                      {kpi.label}
                    </p>
                    <p
                      className={`text-2xl font-bold tabular-nums ${
                        kpi.alert ? 'text-[#DC2626]' : 'text-[#0F172A] dark:text-white'
                      }`}
                    >
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Real 7-Day Registration & Safety Reports Trend (Area + Line SVG Chart) */}
              <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold">
                      7-Day Registrations & Safety Reports
                    </h2>
                    <p className="text-xs text-[#64748B] dark:text-slate-400">
                      Daily UTC totals directly from stored account & community report records.
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-medium">
                    <span className="inline-flex items-center gap-1.5 text-[#2563EB] dark:text-sky-400">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#38BDF8] inline-block" />
                      New Users
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[#0EA5E9] dark:text-cyan-300">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#22D3EE] inline-block" />
                      Safety Reports
                    </span>
                  </div>
                </div>

                {(() => {
                  const series = dashboardData.registrationSeries || [];
                  const maxVal = Math.max(
                    1,
                    ...series.map((d) => Math.max(d.users, d.reports))
                  );
                  const W = 680;
                  const H = 180;
                  const padX = 34;
                  const padTop = 18;
                  const padBot = 16;
                  const usableW = W - padX * 2;
                  const usableH = H - padTop - padBot;
                  const step = series.length > 1 ? usableW / (series.length - 1) : 0;

                  const userPts = series.map((d, i) => ({
                    x: padX + i * step,
                    y: padTop + usableH - (d.users / maxVal) * usableH,
                    val: d.users,
                    label: d.label,
                  }));
                  const reportPts = series.map((d, i) => ({
                    x: padX + i * step,
                    y: padTop + usableH - (d.reports / maxVal) * usableH,
                    val: d.reports,
                    label: d.label,
                  }));

                  const toPath = (pts: Array<{ x: number; y: number }>) =>
                    pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
                  const toArea = (pts: Array<{ x: number; y: number }>) =>
                    pts.length === 0
                      ? ''
                      : `${toPath(pts)} L ${pts[pts.length - 1].x.toFixed(1)} ${(H - padBot).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(H - padBot).toFixed(1)} Z`;

                  return (
                    <div className="space-y-3">
                      <div className="w-full overflow-x-auto">
                        <svg
                          viewBox={`0 0 ${W} ${H}`}
                          className="w-full h-44 min-w-[460px]"
                          role="img"
                          aria-label="7-Day User Registrations and Safety Reports Line Chart"
                        >
                          <defs>
                            <linearGradient id="tsAreaUsers" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#2563EB" stopOpacity="0.34" />
                              <stop offset="100%" stopColor="#2563EB" stopOpacity="0.02" />
                            </linearGradient>
                            <linearGradient id="tsAreaReports" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.32" />
                              <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.02" />
                            </linearGradient>
                          </defs>

                          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                            const gy = padTop + usableH * t;
                            return (
                              <line
                                key={t}
                                x1={padX}
                                y1={gy}
                                x2={W - padX}
                                y2={gy}
                                stroke="currentColor"
                                strokeDasharray="3 4"
                                className="text-slate-200 dark:text-sky-900/50"
                              />
                            );
                          })}

                          {userPts.length > 0 && (
                            <>
                              <path d={toArea(userPts)} fill="url(#tsAreaUsers)" />
                              <path
                                d={toPath(userPts)}
                                fill="none"
                                stroke="#38BDF8"
                                strokeWidth="2.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </>
                          )}

                          {reportPts.length > 0 && (
                            <>
                              <path d={toArea(reportPts)} fill="url(#tsAreaReports)" />
                              <path
                                d={toPath(reportPts)}
                                fill="none"
                                stroke="#22D3EE"
                                strokeWidth="2.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </>
                          )}

                          {userPts.map((p) => (
                            <circle
                              key={`u-${p.label}`}
                              cx={p.x}
                              cy={p.y}
                              r="4"
                              fill="#0C1532"
                              stroke="#38BDF8"
                              strokeWidth="2.2"
                            >
                              <title>{`${p.label}: ${p.val} new users`}</title>
                            </circle>
                          ))}
                          {reportPts.map((p) => (
                            <circle
                              key={`r-${p.label}`}
                              cx={p.x}
                              cy={p.y}
                              r="4"
                              fill="#0C1532"
                              stroke="#22D3EE"
                              strokeWidth="2.2"
                            >
                              <title>{`${p.label}: ${p.val} safety reports`}</title>
                            </circle>
                          ))}
                        </svg>
                      </div>

                      <div className="grid grid-cols-7 gap-2 pt-1 border-t border-slate-100 dark:border-sky-900/40">
                        {series.map((day) => (
                          <div key={day.date} className="text-center">
                            <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                              {day.label}
                            </p>
                            <p className="text-[11px] font-mono tabular-nums text-[#0F172A] dark:text-slate-200">
                              {day.users}u · {day.reports}r
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </section>

              <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold">Recent User Registrations</h2>
                  <button
                    type="button"
                    onClick={() => setTab('users')}
                    className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    Manage All Users
                  </button>
                </div>

                {dashboardData.recentRegistrations.length === 0 ? (
                  <p className="text-xs text-[#64748B] dark:text-slate-400 py-4">
                    No normal user registrations recorded yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 dark:border-sky-900/50 text-[#64748B] dark:text-slate-400">
                        <tr>
                          <th className="py-2.5 pr-4 font-semibold">Full Name</th>
                          <th className="py-2.5 pr-4 font-semibold">Email</th>
                          <th className="py-2.5 pr-4 font-semibold">Provider</th>
                          <th className="py-2.5 pr-4 font-semibold">Status</th>
                          <th className="py-2.5 font-semibold text-right">Registered</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-sky-900/40">
                        {dashboardData.recentRegistrations.map((u) => (
                          <tr key={u.id}>
                            <td className="py-3 pr-4 font-semibold text-[#0F172A] dark:text-slate-100">
                              {u.full_name}
                            </td>
                            <td className="py-3 pr-4 text-[#64748B] dark:text-slate-400">{u.email}</td>
                            <td className="py-3 pr-4 capitalize">{u.auth_provider}</td>
                            <td className="py-3 pr-4">
                              <span className={u.is_active ? 'text-[#16A34A] font-semibold' : 'text-[#DC2626] font-semibold'}>
                                {u.is_active ? 'Active' : 'Deactivated'}
                              </span>
                              {' · '}
                              <span className="text-[#64748B]">
                                {u.is_verified ? 'Verified' : 'Unverified'}
                              </span>
                            </td>
                            <td className="py-3 text-right tabular-nums text-[#64748B] dark:text-slate-400">
                              {new Date(u.created_at).toLocaleDateString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 2. USER MANAGEMENT */}
          {tab === 'users' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold">User Management</h1>
                  <p className="text-sm text-[#64748B] dark:text-slate-400">
                    Search accounts, inspect details, toggle verification, and activate or deactivate users.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 sm:flex-initial min-w-0">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search name, email, phone..."
                      className="w-full sm:w-56 pl-9 pr-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-[#081028] border border-transparent dark:border-sky-900/40 rounded-xl">
                    {(['all', 'active', 'inactive', 'verified'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setUserStatusFilter(f)}
                        className={`px-3 py-1 text-xs font-semibold rounded-lg capitalize cursor-pointer ${
                          userStatusFilter === f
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

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-8 min-w-0 bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 overflow-x-auto">
                  {usersList.length === 0 ? (
                    <p className="text-xs text-[#64748B] py-8 text-center">
                      No accounts match your filter.
                    </p>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 dark:border-sky-900/50 text-[#64748B]">
                        <tr>
                          <th className="py-2.5 pr-3 font-semibold">User</th>
                          <th className="py-2.5 pr-3 font-semibold">Role</th>
                          <th className="py-2.5 pr-3 font-semibold">Account State</th>
                          <th className="py-2.5 pr-3 font-semibold">Registered</th>
                          <th className="py-2.5 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-sky-900/40">
                        {usersList.map((u) => {
                          const isSelfAdmin = u.role === 'ADMIN';
                          return (
                            <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-sky-950/30">
                              <td className="py-3 pr-3">
                                <button
                                  type="button"
                                  onClick={() => void handleInspectUser(u.id)}
                                  className="text-left cursor-pointer hover:text-[#2563EB]"
                                >
                                  <p className="font-semibold text-[#0F172A] dark:text-slate-100">
                                    {u.full_name}
                                  </p>
                                  <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                                    {u.email}
                                    {u.phone_number ? ` · ${u.phone_number}` : ''}
                                  </p>
                                </button>
                              </td>
                              <td className="py-3 pr-3 font-mono font-semibold text-[#2563EB]">
                                {u.role}
                              </td>
                              <td className="py-3 pr-3">
                                <span className={u.is_active ? 'text-[#16A34A] font-semibold' : 'text-[#DC2626] font-semibold'}>
                                  {u.is_active ? 'Active' : 'Deactivated'}
                                </span>
                                {' · '}
                                <span className="text-[#64748B]">
                                  {u.is_verified ? 'Verified' : 'Unverified'}
                                </span>
                              </td>
                              <td className="py-3 pr-3 tabular-nums text-[#64748B]">
                                {new Date(u.created_at).toLocaleDateString()}
                              </td>
                              <td className="py-3 text-right whitespace-nowrap space-x-2">
                                {!isSelfAdmin && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleToggleUserFlag(u, { is_verified: !u.is_verified })
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-sky-900/50 hover:bg-slate-100 dark:hover:bg-sky-950/50 font-semibold cursor-pointer"
                                    >
                                      <UserCheck className="w-3.5 h-3.5 text-[#0EA5E9]" />
                                      {u.is_verified ? 'Unverify' : 'Verify'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleToggleUserFlag(u, { is_active: !u.is_active })
                                      }
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                                        u.is_active
                                          ? 'bg-red-50 dark:bg-red-950/40 text-[#DC2626]'
                                          : 'bg-emerald-50 dark:bg-emerald-950/40 text-[#16A34A]'
                                      }`}
                                    >
                                      {u.is_active ? (
                                        <>
                                          <UserX className="w-3.5 h-3.5" />
                                          Deactivate
                                        </>
                                      ) : (
                                        <>
                                          <CheckCircle2 className="w-3.5 h-3.5" />
                                          Activate
                                        </>
                                      )}
                                    </button>
                                  </>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </section>

                {/* User Details Drawer */}
                <section className="lg:col-span-4 min-w-0 bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
                  <h2 className="font-display text-lg font-bold">Account Details</h2>
                  {!selectedUserDetail ? (
                    <p className="text-xs text-[#64748B] dark:text-slate-400">
                      Select any user row to view registration metadata and administrative flags.
                    </p>
                  ) : (
                    <div className="space-y-3 text-xs">
                      <div>
                        <p className="text-[#64748B]">Full Name</p>
                        <p className="font-semibold text-sm">{selectedUserDetail.user.full_name}</p>
                      </div>
                      <div>
                        <p className="text-[#64748B]">Email</p>
                        <p className="font-medium">{selectedUserDetail.user.email}</p>
                      </div>
                      <div>
                        <p className="text-[#64748B]">Phone</p>
                        <p className="font-medium tabular-nums">
                          {selectedUserDetail.user.phone_number || 'Not provided'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#64748B]">Role & Provider</p>
                        <p className="font-mono font-semibold text-[#0EA5E9]">
                          {selectedUserDetail.user.role} · {selectedUserDetail.user.auth_provider}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#64748B]">Registered At</p>
                        <p className="tabular-nums">
                          {new Date(selectedUserDetail.user.created_at).toLocaleString()}
                        </p>
                      </div>
                      <div className="pt-3 border-t border-slate-100 dark:border-sky-900/40 grid grid-cols-3 gap-2 text-center">
                        <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#081028] border border-transparent dark:border-sky-900/40">
                          <p className="text-base font-bold tabular-nums">
                            {selectedUserDetail.summary.familyGroupCount}
                          </p>
                          <p className="text-[11px] text-[#64748B]">Groups</p>
                        </div>
                        <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#081028] border border-transparent dark:border-sky-900/40">
                          <p className="text-base font-bold tabular-nums">
                            {selectedUserDetail.summary.sosAlertCount}
                          </p>
                          <p className="text-[11px] text-[#64748B]">SOS</p>
                        </div>
                        <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#081028] border border-transparent dark:border-sky-900/40">
                          <p className="text-base font-bold tabular-nums">
                            {selectedUserDetail.summary.abuseReportsCount}
                          </p>
                          <p className="text-[11px] text-[#64748B]">Reports</p>
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* 3. FAMILY MANAGEMENT & ABUSE REPORTS */}
          {tab === 'family' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold">Family Circles & Abuse Moderation</h1>
                <p className="text-sm text-[#64748B] dark:text-slate-400">
                  Review family groups (member counts and roles without live GPS) and resolve reported account abuse.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-6 min-w-0 bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
                  <h2 className="font-display text-lg font-bold">Family Groups ({familyGroups.length})</h2>
                  {familyGroups.length === 0 ? (
                    <p className="text-xs text-[#64748B] py-4">
                      No backend-tracked family circles created yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-sky-900/40">
                      {familyGroups.map((grp) => (
                        <div key={grp.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                          <div className="flex items-center justify-between">
                            <p className="text-sm font-bold">{grp.groupName}</p>
                            <span className="text-xs font-semibold text-[#0EA5E9] tabular-nums">
                              {grp.memberCount} {grp.memberCount === 1 ? 'member' : 'members'}
                            </span>
                          </div>
                          <div className="text-xs text-[#64748B] dark:text-slate-400 space-y-1">
                            {grp.members.map((m) => (
                              <p key={m.uid}>
                                {m.displayName} · {m.role} ·{' '}
                                {m.sharingEnabled ? 'Sharing active (coordinates hidden)' : 'Sharing off'}
                              </p>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="lg:col-span-6 min-w-0 bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
                  <h2 className="font-display text-lg font-bold">
                    Reported Account Abuse ({abuseReports.length})
                  </h2>
                  {abuseReports.length === 0 ? (
                    <p className="text-xs text-[#64748B] py-4">
                      No abuse reports submitted.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-sky-900/40">
                      {abuseReports.map((rep) => (
                        <div key={rep.id} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold">
                              {rep.reportedEmail || rep.groupName || rep.reportedUserId || 'Reported Account'}
                            </p>
                            <span
                              className={`text-xs font-semibold capitalize ${
                                rep.status === 'open'
                                  ? 'text-[#DC2626]'
                                  : rep.status === 'resolved'
                                  ? 'text-[#16A34A]'
                                  : 'text-[#D97706]'
                              }`}
                            >
                              {rep.status}
                            </span>
                          </div>
                          <p className="text-xs text-[#64748B] dark:text-slate-300">{rep.reason}</p>
                          <input
                            type="text"
                            value={resolutionNotes[rep.id] ?? rep.resolutionNote ?? ''}
                            onChange={(e) =>
                              setResolutionNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))
                            }
                            placeholder="Moderator resolution note..."
                            className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => void handleUpdateAbuse(rep, 'reviewing')}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-sky-900/50 text-xs font-semibold cursor-pointer"
                            >
                              Mark Reviewing
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleUpdateAbuse(rep, 'resolved')}
                              className="px-2.5 py-1 rounded-lg bg-[#16A34A] text-white text-xs font-semibold cursor-pointer"
                            >
                              Resolve
                            </button>
                            {rep.reportedUserId && (
                              <button
                                type="button"
                                onClick={() => void handleUpdateAbuse(rep, 'resolved', true)}
                                className="px-2.5 py-1 rounded-lg bg-[#DC2626] text-white text-xs font-semibold cursor-pointer"
                              >
                                Resolve & Deactivate Account
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleUpdateAbuse(rep, 'dismissed')}
                              className="px-2.5 py-1 rounded-lg text-xs font-semibold text-[#64748B] hover:underline cursor-pointer"
                            >
                              Dismiss
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              {/* Community Safety Reports Moderation */}
              <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold">
                      Community Safety Reports Moderation ({safetyReports.length})
                    </h2>
                    <p className="text-xs text-[#64748B] dark:text-slate-400">
                      Review public neighborhood hazards and community reports submitted by TrustSphere users.
                    </p>
                  </div>
                </div>

                {safetyReports.length === 0 ? (
                  <p className="text-xs text-[#64748B] dark:text-slate-400 py-4">
                    No community safety reports submitted yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-sky-900/40">
                    {safetyReports.map((rep) => (
                      <div key={rep.id} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <p className="text-sm font-bold text-[#0F172A] dark:text-white">
                              {rep.title}
                            </p>
                            <p className="text-[11px] text-[#64748B] dark:text-slate-400 tabular-nums">
                              {rep.category.replace('_', ' ')} · {rep.severity} · {rep.scope} ·{' '}
                              {rep.authorName} · {rep.confirmedBy.length} confirmations
                              {rep.locationLabel ? ` · ${rep.locationLabel}` : ''}
                            </p>
                          </div>
                          <span
                            className={`text-xs font-semibold capitalize ${
                              rep.status === 'resolved'
                                ? 'text-[#16A34A]'
                                : rep.status === 'dismissed'
                                ? 'text-[#64748B]'
                                : rep.status === 'reviewing'
                                ? 'text-[#D97706]'
                                : 'text-[#0EA5E9]'
                            }`}
                          >
                            {rep.status}
                          </span>
                        </div>

                        <p className="text-xs text-[#475569] dark:text-slate-300">
                          {rep.description}
                        </p>

                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={safetyModNotes[rep.id] ?? rep.adminNote ?? ''}
                            onChange={(e) =>
                              setSafetyModNotes((prev) => ({
                                ...prev,
                                [rep.id]: e.target.value,
                              }))
                            }
                            placeholder="Optional moderation note visible on report..."
                            className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                          />
                          <div className="flex flex-wrap gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleModerateSafetyReport(rep, 'reviewing')}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-sky-900/50 text-xs font-semibold cursor-pointer"
                            >
                              Reviewing
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleModerateSafetyReport(rep, 'resolved')}
                              className="px-2.5 py-1 rounded-lg bg-[#16A34A] text-white text-xs font-semibold cursor-pointer"
                            >
                              Resolve
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleModerateSafetyReport(rep, 'dismissed')}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#081028] text-[#64748B] dark:text-slate-300 text-xs font-semibold cursor-pointer"
                            >
                              Dismiss
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 4. SOS MANAGEMENT */}
          {tab === 'sos' && (
            <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
              <div>
                <h1 className="font-display text-2xl font-bold">SOS Alert Records</h1>
                <p className="text-sm text-[#64748B] dark:text-slate-400">
                  Lifecycle status, activation timestamps, acknowledgements, and resolution status (coordinates hidden for privacy).
                </p>
              </div>

              {sosRecords.length === 0 ? (
                <p className="text-xs text-[#64748B] py-8 text-center">
                  No SOS alerts recorded yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-sky-900/50 text-[#64748B]">
                      <tr>
                        <th className="py-2.5 pr-4 font-semibold">Alert ID</th>
                        <th className="py-2.5 pr-4 font-semibold">User</th>
                        <th className="py-2.5 pr-4 font-semibold">Circle</th>
                        <th className="py-2.5 pr-4 font-semibold">Status</th>
                        <th className="py-2.5 pr-4 font-semibold">Acknowledgements</th>
                        <th className="py-2.5 pr-4 font-semibold">Activated</th>
                        <th className="py-2.5 font-semibold">Resolution</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-sky-900/40">
                      {sosRecords.map((a) => (
                        <tr key={a.id}>
                          <td className="py-3 pr-4 font-mono">{a.id}</td>
                          <td className="py-3 pr-4 font-semibold">{a.userName}</td>
                          <td className="py-3 pr-4 text-[#64748B]">{a.groupName}</td>
                          <td className="py-3 pr-4 font-semibold uppercase">
                            <span
                              className={
                                a.status === 'active'
                                  ? 'text-[#DC2626]'
                                  : a.status === 'acknowledged'
                                  ? 'text-[#D97706]'
                                  : 'text-[#16A34A]'
                              }
                            >
                              {a.status}
                            </span>
                          </td>
                          <td className="py-3 pr-4 tabular-nums">{a.acknowledgementCount}</td>
                          <td className="py-3 pr-4 tabular-nums text-[#64748B]">
                            {new Date(a.activatedAt).toLocaleString()}
                          </td>
                          <td className="py-3 tabular-nums text-[#64748B]">
                            {a.resolvedAt ? new Date(a.resolvedAt).toLocaleString() : 'Pending'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* 5. APPLICATION MONITORING */}
          {tab === 'monitoring' && systemHealth && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold">Application Monitoring & Audit Log</h1>
                <p className="text-sm text-[#64748B] dark:text-slate-400">
                  Live API health, notification delivery totals, recent backend errors, and sensitive admin audit trail.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-5 space-y-1">
                  <p className="text-xs text-[#64748B]">API Health</p>
                  <p className="text-lg font-bold text-[#16A34A] capitalize">
                    {systemHealth.health.status} · DB {systemHealth.health.databaseStatus}
                  </p>
                </div>
                <div className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-5 space-y-1">
                  <p className="text-xs text-[#64748B]">Server Uptime</p>
                  <p className="text-lg font-bold tabular-nums">
                    {systemHealth.health.uptimeSeconds}s
                  </p>
                </div>
                <div className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-5 space-y-1">
                  <p className="text-xs text-[#64748B]">Notification Delivery</p>
                  <p className="text-lg font-bold tabular-nums">
                    {systemHealth.notificationsSummary.totalDelivered} sent ·{' '}
                    {systemHealth.notificationsSummary.readCount} read
                  </p>
                </div>
                <div className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-5 space-y-1">
                  <p className="text-xs text-[#64748B]">Active Auth Sessions</p>
                  <p className="text-lg font-bold tabular-nums">
                    {systemHealth.health.activeSessions}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-5 min-w-0 bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-3">
                  <h2 className="font-display text-lg font-bold">Recent System Errors</h2>
                  {systemHealth.recentErrors.length === 0 ? (
                    <p className="text-xs text-[#16A34A] py-4 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" />
                      No recent backend API errors recorded.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-sky-900/40 max-h-80 overflow-y-auto">
                      {systemHealth.recentErrors.map((err) => (
                        <div key={err.id} className="py-3 first:pt-0 last:pb-0 text-xs space-y-1">
                          <div className="flex items-center justify-between font-mono">
                            <span className="font-semibold text-[#DC2626]">
                              {err.statusCode} · {err.route}
                            </span>
                            <span className="text-[11px] text-[#64748B]">
                              {new Date(err.createdAt).toLocaleTimeString()}
                            </span>
                          </div>
                          <p className="text-[#64748B] dark:text-slate-400">{err.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="lg:col-span-7 min-w-0 bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-3">
                  <h2 className="font-display text-lg font-bold">Security & Admin Audit Log</h2>
                  {systemHealth.auditLogs.length === 0 ? (
                    <p className="text-xs text-[#64748B] py-4">No audit events recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-sky-900/40 max-h-80 overflow-y-auto">
                      {systemHealth.auditLogs.map((log) => (
                        <div key={log.id} className="py-3 first:pt-0 last:pb-0 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-[#0EA5E9]">
                              {log.action}
                            </span>
                            <span className="text-[11px] text-[#64748B] tabular-nums">
                              {new Date(log.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-[#0F172A] dark:text-slate-200">{log.summary}</p>
                          <p className="text-[11px] text-[#64748B]">
                            Actor: {log.actorEmail} · IP: {log.ipAddress}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* 6. ADMIN PROFILE */}
          {tab === 'profile' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-5 min-w-0 bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
                <h1 className="font-display text-xl font-bold">Administrator Profile</h1>
                <div className="space-y-3 text-xs">
                  <div>
                    <p className="text-[#64748B]">Administrator Email</p>
                    <p className="text-sm font-semibold break-all">{adminUser.email}</p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Assigned Server Role</p>
                    <p className="font-mono font-bold text-[#0EA5E9]">{adminUser.role}</p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Account Status</p>
                    <p className="font-semibold text-[#16A34A]">Active · Verified</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onLogout()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-red-200 dark:border-red-900 text-[#DC2626] text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Logout & Revoke Tokens
                </button>
              </section>

              <section className="lg:col-span-7 min-w-0 bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-[#0EA5E9]" />
                  <h2 className="font-display text-lg font-bold">Change Administrator Password</h2>
                </div>

                {profileError && (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-[#DC2626] flex items-center gap-2">
                    <XCircle className="w-4 h-4 shrink-0" />
                    <span>{profileError}</span>
                  </div>
                )}

                {profileNotice && (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-[#16A34A] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{profileNotice}</span>
                  </div>
                )}

                <form onSubmit={(e) => void handleChangeAdminPass(e)} className="space-y-4">
                  <div>
                    <label htmlFor="adm-cur-pass" className="block text-xs font-semibold mb-1.5">
                      Current Password
                    </label>
                    <input
                      id="adm-cur-pass"
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="adm-new-pass" className="block text-xs font-semibold mb-1.5">
                        New Password (min 8 chars)
                      </label>
                      <input
                        id="adm-new-pass"
                        type="password"
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                      />
                    </div>
                    <div>
                      <label htmlFor="adm-cfm-pass" className="block text-xs font-semibold mb-1.5">
                        Confirm New Password
                      </label>
                      <input
                        id="adm-cfm-pass"
                        type="password"
                        required
                        minLength={8}
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={changingPass}
                    className="px-5 py-2.5 rounded-xl ts-btn-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {changingPass ? 'Updating Password...' : 'Update Administrator Password'}
                  </button>
                </form>
              </section>
            </div>
          )}
        </main>
      </div>
      <BrandFooter isAdmin />
    </div>
  );
};
