import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Bell,
  Bot,
  Box,
  Compass,
  ExternalLink,
  Flag,
  Home,
  Languages,
  LogOut,
  MapPin,
  Menu,
  Moon,
  RefreshCw,
  Siren,
  Sun,
  User as UserIcon,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TrustSphereLogo } from './components/TrustSphereLogo';
import { BrandFooter } from './components/BrandFooter';
import { LoginSelectionScreen } from './components/auth/LoginSelectionScreen';
import { AdminLoginScreen } from './components/auth/AdminLoginScreen';
import { UserLoginScreen } from './components/auth/UserLoginScreen';
import { AdminDashboardShell } from './components/admin/AdminDashboardShell';
import { DashboardView } from './components/views/DashboardView';
import { FamilyView } from './components/views/FamilyView';
import { MapAndZonesView } from './components/views/MapAndZonesView';
import { JourneyView } from './components/views/JourneyView';
import { CommunityView } from './components/views/CommunityView';
import { SosView } from './components/views/SosView';
import { AssistantView } from './components/views/AssistantView';
import { NotificationsView } from './components/views/NotificationsView';
import { ProfileView } from './components/views/ProfileView';
import { TrustSphere3DScene } from './components/scene3d/TrustSphere3DScene';
import {
  connectGoogleWorkspace,
  getCachedWorkspaceToken,
  initFirebaseAuth,
  signInWithGoogle,
  signOutSafeCircle,
  testFirestoreConnection,
} from './lib/firebase';
import {
  logoutBackendSession,
  registerSessionExpiredHandler,
  syncFirebaseUserToBackend,
  syncUserTelemetryCounts,
} from './lib/authSession';
import {
  clearBackendOnlyGroups,
  fetchBackendUserWorkspace,
  mapBackendUserToProfile,
  markBackendOnlyGroup,
  mirrorFirestoreGroupsToBackend,
  notifyBackendWorkspaceRefresh,
  subscribeBackendWorkspaceRefresh,
  unmarkBackendOnlyGroup,
  type HydratedUserWorkspace,
} from './lib/backendDataBridge';
import {
  clearSafeOfflineSnapshot,
  isNetworkOfflineError,
  loadSafeOfflineSnapshot,
  saveSafeOfflineSnapshot,
} from './lib/offlineCache';
import {
  clearBatteryHistory,
  createNotification,
  ensureUserProfile,
  recordBatteryHistorySample,
  recordSafeZoneHistoryEvent,
  repairCreatorGroupRecords,
  subscribeAiConversation,
  subscribeBatteryHistory,
  subscribeEmergencyContacts,
  subscribeGroupMembers,
  subscribeJourneys,
  subscribeMyFamilyGroups,
  subscribeNotifications,
  subscribeSafeZoneHistory,
  subscribeSafeZones,
  subscribeSosAlerts,
  subscribeUserProfile,
  updateJourneyStatus,
  updateMyLocationSharing,
  updateSafeZone,
  updateUserProfile,
} from './lib/firestoreService';
import { formatCoords, formatRelativeTime, haversineMeters } from './lib/geo';
import { UI_COPY } from './lib/i18n';
import type {
  AiConversationMessage,
  AppRoute,
  AuthScreenStage,
  BackendAuthUser,
  BatteryHistorySample,
  EmergencyContact,
  FamilyGroup,
  FamilyMember,
  Journey,
  LanguageCode,
  LocationPermissionState,
  NotificationItem,
  SafeZone,
  SafeZoneHistoryEvent,
  SharingDuration,
  SosAlert,
  UserProfile,
} from './types/safecircle';

function SafeCircleShell() {
  // Maps Quota Banner (Case A)
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // Google Maps API key resolution
  const bundledMapsKey =
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY &&
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY !== 'MY_GOOGLE_MAPS_API_KEY'
      ? String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY)
      : '';
  const [mapsApiKey, setMapsApiKey] = useState<string>(bundledMapsKey);
  const [mapsKeyResolved, setMapsKeyResolved] = useState<boolean>(Boolean(bundledMapsKey));

  // Theme & Language UI preferences
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('safecircle_theme');
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [language, setLanguage] = useState<LanguageCode>('en');

  // Role-isolated Auth & Navigation state
  const [authReady, setAuthReady] = useState(false);
  const [splashDone, setSplashDone] = useState(false);
  const [authStage, setAuthStage] = useState<AuthScreenStage>('splash');
  const [authMode, setAuthMode] = useState<'none' | 'admin' | 'backend-user' | 'firebase-user'>(
    'none'
  );
  const [backendUser, setBackendUser] = useState<BackendAuthUser | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [userLoginInitialTab, setUserLoginInitialTab] = useState<'login' | 'register'>('login');

  const authModeRef = useRef<'none' | 'admin' | 'backend-user' | 'firebase-user'>('none');
  useEffect(() => {
    authModeRef.current = authMode;
  }, [authMode]);

  // Deep-link invite code (?invite=SC-...)
  const [initialInviteCode] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get('invite') || '').trim().toUpperCase();
    } catch {
      return '';
    }
  });

  // Navigation
  const [route, setRoute] = useState<AppRoute>(() =>
    initialInviteCode ? 'family' : 'dashboard'
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Realtime Workspace State (shared between Firestore & Backend User store)
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [groups, setGroups] = useState<FamilyGroup[]>([]);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [safeZones, setSafeZones] = useState<SafeZone[]>([]);
  const [safeZoneHistory, setSafeZoneHistory] = useState<SafeZoneHistoryEvent[]>([]);
  const [batteryHistory, setBatteryHistory] = useState<BatteryHistorySample[]>([]);
  const [emergencyContacts, setEmergencyContacts] = useState<EmergencyContact[]>([]);
  const [sosAlerts, setSosAlerts] = useState<SosAlert[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [aiMessages, setAiMessages] = useState<AiConversationMessage[]>([]);
  const [backendOverlay, setBackendOverlay] = useState<HydratedUserWorkspace | null>(null);

  // Safe Offline connectivity & localStorage snapshot status
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineSavedAt, setOfflineSavedAt] = useState<number | null>(null);
  const [retryingConnection, setRetryingConnection] = useState(false);

  // Device GPS state
  const [currentCoords, setCurrentCoords] = useState<{
    lat: number;
    lng: number;
    accuracy?: number;
  } | null>(null);
  const [locationUpdatedAt, setLocationUpdatedAt] = useState<number | null>(null);
  const [permissionState, setPermissionState] = useState<LocationPermissionState>(() =>
    typeof navigator !== 'undefined' && 'geolocation' in navigator ? 'prompt' : 'unavailable'
  );
  const watchIdRef = useRef<number | null>(null);
  const lastLocationPushRef = useRef<number>(0);
  const lastBatteryPushRef = useRef<{ level: number; charging: boolean; ts: number } | null>(null);
  const lastRecordedBatterySampleRef = useRef<{
    level: number;
    charging: boolean;
    ts: number;
  } | null>(null);
  const lowBatteryAlertSentRef = useRef<boolean>(false);
  const repairedGroupsRef = useRef<Set<string>>(new Set());
  const manuallyPausedSharingRef = useRef<boolean>(false);
  const autoSharedGroupsRef = useRef<Set<string>>(new Set());
  const lastPushedGroupCoordsRef = useRef<string | null>(null);
  const gpsAutoRequestedRef = useRef<boolean>(false);
  const [deviceBattery, setDeviceBattery] = useState<{
    level: number;
    charging: boolean;
  } | null>(null);
  const deviceBatteryRef = useRef<{ level: number; charging: boolean } | null>(null);

  // Refs for interval evaluators & Safe Offline snapshots
  const safeZonesRef = useRef<SafeZone[]>([]);
  const safeZoneHistoryRef = useRef<SafeZoneHistoryEvent[]>([]);
  const batteryHistoryRef = useRef<BatteryHistorySample[]>([]);
  const lastEvaluatedZoneStateRef = useRef<Map<string, 'inside' | 'outside'>>(new Map());
  const journeysRef = useRef<Journey[]>([]);
  const activeGroupRef = useRef<FamilyGroup | null>(null);
  const myMemberRef = useRef<FamilyMember | null>(null);
  const profileRef = useRef<UserProfile | null>(null);
  const currentCoordsRef = useRef<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const locationUpdatedAtRef = useRef<number | null>(null);
  const mergedGroupsRef = useRef<FamilyGroup[]>([]);
  const mergedMembersRef = useRef<FamilyMember[]>([]);
  const emergencyContactsRef = useRef<EmergencyContact[]>([]);
  const mergedSosAlertsRef = useRef<SosAlert[]>([]);
  const mergedNotificationsRef = useRef<NotificationItem[]>([]);

  const resetAllWorkspaceData = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    clearBackendOnlyGroups();
    setProfile(null);
    setGroups([]);
    setMembers([]);
    setJourneys([]);
    setSafeZones([]);
    setSafeZoneHistory([]);
    setBatteryHistory([]);
    lastEvaluatedZoneStateRef.current.clear();
    setEmergencyContacts([]);
    setSosAlerts([]);
    setNotifications([]);
    setAiMessages([]);
    setBackendOverlay(null);
    setOfflineSavedAt(null);
    lowBatteryAlertSentRef.current = false;
    lastBatteryPushRef.current = null;
    lastRecordedBatterySampleRef.current = null;
    repairedGroupsRef.current.clear();
    manuallyPausedSharingRef.current = false;
    autoSharedGroupsRef.current.clear();
    lastPushedGroupCoordsRef.current = null;
    gpsAutoRequestedRef.current = false;
    setMobileMenuOpen(false);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('safecircle_theme', theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Brief splash timer for Splash -> Login Selection transition
  useEffect(() => {
    const timer = window.setTimeout(() => setSplashDone(true), 350);
    return () => window.clearTimeout(timer);
  }, []);

  // Prevent browser back-button re-entry into protected screens after logout
  useEffect(() => {
    const handlePopState = () => {
      if (authModeRef.current === 'none') {
        setAuthStage('selection');
        window.history.replaceState({ stage: 'selection' }, '', '#login');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Register global JWT session expiration handler
  useEffect(() => {
    registerSessionExpiredHandler((reason) => {
      if (authModeRef.current === 'none') return;
      void signOutSafeCircle();
      resetAllWorkspaceData();
      setBackendUser(null);
      setFirebaseUser(null);
      setWorkspaceToken(null);
      setAuthMode('none');
      setSessionNotice(reason || 'Your session has expired. Please sign in again.');
      setAuthStage('selection');
      window.history.replaceState({ stage: 'selection' }, '', '#login');
    });
    return () => registerSessionExpiredHandler(null);
  }, [resetAllWorkspaceData]);

  // Monitor device battery via browser Battery Status API when supported
  useEffect(() => {
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{
        level: number;
        charging: boolean;
        addEventListener: (type: string, listener: () => void) => void;
        removeEventListener: (type: string, listener: () => void) => void;
      }>;
    };
    if (typeof nav === 'undefined' || typeof nav.getBattery !== 'function') {
      return;
    }

    let disposed = false;
    let batteryManager: {
      level: number;
      charging: boolean;
      addEventListener: (type: string, listener: () => void) => void;
      removeEventListener: (type: string, listener: () => void) => void;
    } | null = null;

    const handleBatteryChange = () => {
      if (!batteryManager || disposed) return;
      const next = {
        level: Math.min(100, Math.max(0, Math.round(batteryManager.level * 100))),
        charging: Boolean(batteryManager.charging),
      };
      setDeviceBattery(next);
      deviceBatteryRef.current = next;

      const member = myMemberRef.current;
      const grp = activeGroupRef.current;
      if (member && grp && member.sharingEnabled) {
        const prev = lastBatteryPushRef.current;
        const now = Date.now();
        const crossedLow = next.level <= 20 && (!prev || prev.level > 20);
        const crossedCritical = next.level < 15 && (!prev || prev.level >= 15);
        const significantDelta =
          !prev ||
          Math.abs(next.level - prev.level) >= 2 ||
          next.charging !== prev.charging;
        if (
          crossedLow ||
          crossedCritical ||
          (significantDelta && now - (prev?.ts ?? 0) >= 20000)
        ) {
          lastBatteryPushRef.current = { ...next, ts: now };
          void updateMyLocationSharing({
            groupId: grp.id,
            uid: member.uid,
            sharingEnabled: true,
            sharingDuration: member.sharingDuration,
            batteryLevel: next.level,
            batteryCharging: next.charging,
          }).catch(() => {});
        }
      }
    };

    nav
      .getBattery()
      .then((bm) => {
        if (disposed) return;
        batteryManager = bm;
        handleBatteryChange();
        bm.addEventListener('levelchange', handleBatteryChange);
        bm.addEventListener('chargingchange', handleBatteryChange);
      })
      .catch(() => {
        // Ignore browsers blocking Battery Status API
      });

    return () => {
      disposed = true;
      if (batteryManager) {
        batteryManager.removeEventListener('levelchange', handleBatteryChange);
        batteryManager.removeEventListener('chargingchange', handleBatteryChange);
      }
    };
  }, []);

  useEffect(() => {
    if (bundledMapsKey) return;
    let active = true;
    fetch('/api/config/maps')
      .then((res) => (res.ok ? res.json() : { apiKey: '' }))
      .then((data) => {
        if (!active) return;
        if (typeof data.apiKey === 'string' && data.apiKey.trim()) {
          setMapsApiKey(data.apiKey.trim());
        }
      })
      .catch(() => {
        // Fallback handled gracefully by SafeCircleMap
      })
      .finally(() => {
        if (active) setMapsKeyResolved(true);
      });
    return () => {
      active = false;
    };
  }, [bundledMapsKey]);

  // Firebase Auth & connection test
  useEffect(() => {
    void testFirestoreConnection();
    const unsub = initFirebaseAuth((user, token) => {
      if (authModeRef.current === 'backend-user') {
        setWorkspaceToken(token || getCachedWorkspaceToken());
        setAuthReady(true);
        return;
      }
      setFirebaseUser(user);
      setWorkspaceToken(token || getCachedWorkspaceToken());
      setAuthReady(true);
      if (user) {
        setAuthMode('firebase-user');
        setSessionNotice(null);
        setAuthStage((prev) =>
          prev === 'splash' || prev === 'selection' || prev === 'user-login' ? 'user-app' : prev
        );
        window.history.pushState({ stage: 'protected' }, '', '#app');
      } else if (authModeRef.current === 'firebase-user') {
        setAuthMode('none');
        setBackendUser(null);
        resetAllWorkspaceData();
        setAuthStage('selection');
        window.history.replaceState({ stage: 'selection' }, '', '#login');
      }
    });
    return () => unsub();
  }, [resetAllWorkspaceData]);

  // Transition from splash once auth check & splash timer finish
  useEffect(() => {
    if (!authReady || !splashDone || authStage !== 'splash') return;
    if (firebaseUser) {
      setAuthMode('firebase-user');
      setAuthStage('user-app');
      window.history.pushState({ stage: 'protected' }, '', '#app');
    } else if (backendUser?.role === 'ADMIN') {
      setAuthMode('admin');
      setAuthStage('admin-dashboard');
      window.history.pushState({ stage: 'protected' }, '', '#admin');
    } else if (backendUser?.role === 'USER') {
      setAuthMode('backend-user');
      setAuthStage('user-app');
      window.history.pushState({ stage: 'protected' }, '', '#app');
    } else {
      setAuthStage('selection');
      window.history.replaceState({ stage: 'selection' }, '', '#login');
    }
  }, [authReady, splashDone, authStage, firebaseUser, backendUser]);

  // Sync Firebase Google Sign-In user with backend RBAC store (always USER role)
  useEffect(() => {
    if (!firebaseUser) return;
    let active = true;
    firebaseUser
      .getIdToken()
      .then((firebaseIdToken) =>
        syncFirebaseUserToBackend({
          firebaseIdToken,
          preferredLanguage: language,
        })
      )
      .then((userRecord) => {
        if (!active) return;
        setBackendUser(userRecord);
      })
      .catch(() => {
        // Deactivated accounts are handled via registerSessionExpiredHandler
      });
    return () => {
      active = false;
    };
  }, [firebaseUser]);

  // Ensure UserProfile exists once signed in via Google/Firebase (with Safe Offline fallback)
  useEffect(() => {
    if (!firebaseUser) return;
    let cancelled = false;

    const applyOfflineSnapshotFallback = () => {
      const snap = loadSafeOfflineSnapshot(firebaseUser.uid);
      if (snap && !cancelled) {
        setProfile((prev) => prev || snap.profile);
        setGroups((prev) => (prev.length > 0 ? prev : snap.groups));
        setMembers((prev) => (prev.length > 0 ? prev : snap.members));
        setSafeZones((prev) => (prev.length > 0 ? prev : snap.safeZones));
        setSafeZoneHistory((prev) => (prev.length > 0 ? prev : snap.safeZoneHistory));
        setBatteryHistory((prev) => (prev.length > 0 ? prev : snap.batteryHistory));
        setEmergencyContacts((prev) => (prev.length > 0 ? prev : snap.emergencyContacts));
        setJourneys((prev) => (prev.length > 0 ? prev : snap.journeys));
        setSosAlerts((prev) => (prev.length > 0 ? prev : snap.sosAlerts));
        setNotifications((prev) => (prev.length > 0 ? prev : snap.notifications));
        if (snap.currentCoords) {
          setCurrentCoords((prev) => prev || snap.currentCoords);
        }
        if (snap.locationUpdatedAt) {
          setLocationUpdatedAt((prev) => prev || snap.locationUpdatedAt);
        }
        setOfflineSavedAt(snap.savedAt);
        if (
          snap.profile.preferredLanguage === 'en' ||
          snap.profile.preferredLanguage === 'ta'
        ) {
          setLanguage(snap.profile.preferredLanguage);
        }
        return true;
      }
      return false;
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOnline(false);
      if (applyOfflineSnapshotFallback()) {
        return () => {
          cancelled = true;
        };
      }
    }

    ensureUserProfile(firebaseUser)
      .then((prof) => {
        if (cancelled) return;
        setProfile(prof);
        if (prof.preferredLanguage === 'en' || prof.preferredLanguage === 'ta') {
          setLanguage(prof.preferredLanguage);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (isNetworkOfflineError(err)) {
          setIsOnline(false);
          if (applyOfflineSnapshotFallback()) {
            return;
          }
        }
        setAuthError(err instanceof Error ? err.message : 'Unable to load user profile.');
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser]);

  // Attach user-scoped Firestore subscriptions for Firebase users
  useEffect(() => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    const unsubs = [
      subscribeUserProfile(uid, (prof) => {
        if (prof) {
          setProfile(prof);
        }
      }),
      subscribeMyFamilyGroups(uid, setGroups),
      subscribeJourneys(uid, setJourneys),
      subscribeSafeZones(uid, setSafeZones),
      subscribeSafeZoneHistory(uid, setSafeZoneHistory),
      subscribeBatteryHistory(uid, setBatteryHistory),
      subscribeEmergencyContacts(uid, setEmergencyContacts),
      subscribeSosAlerts(uid, setSosAlerts),
      subscribeNotifications(uid, setNotifications),
      subscribeAiConversation(uid, setAiMessages),
    ];
    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [firebaseUser]);

  // Hydrate & refresh workspace for Backend Email/Phone JWT Users (resilient to Safe Offline drops)
  useEffect(() => {
    if (authMode !== 'backend-user' || backendUser?.role !== 'USER') return;
    let active = true;
    const loadWorkspace = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOnline(false);
        const cached = loadSafeOfflineSnapshot(backendUser.id);
        if (cached && active) {
          setOfflineSavedAt(cached.savedAt);
        }
        return;
      }
      try {
        const ws = await fetchBackendUserWorkspace();
        if (!active) return;
        setIsOnline(true);
        setProfile(ws.profile);
        setGroups(ws.groups);
        setMembers(ws.members);
        setJourneys(ws.journeys);
        setSafeZones(ws.safeZones);
        setSafeZoneHistory(ws.safeZoneHistory);
        setBatteryHistory(ws.batteryHistory);
        setEmergencyContacts(ws.emergencyContacts);
        setSosAlerts(ws.sosAlerts);
        setNotifications(ws.notifications);
        setAiMessages(ws.aiMessages);
        if (
          ws.profile.preferredLanguage === 'en' ||
          ws.profile.preferredLanguage === 'ta'
        ) {
          setLanguage(ws.profile.preferredLanguage);
        }
      } catch (err) {
        if (!active) return;
        if (isNetworkOfflineError(err)) {
          setIsOnline(false);
          const cached = loadSafeOfflineSnapshot(backendUser.id);
          if (cached) {
            setOfflineSavedAt(cached.savedAt);
          }
        }
      }
    };
    void loadWorkspace();
    const unsubRefresh = subscribeBackendWorkspaceRefresh(() => {
      void loadWorkspace();
    });
    const onFocus = () => {
      void loadWorkspace();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void loadWorkspace();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const poll = window.setInterval(() => {
      void loadWorkspace();
    }, 3500);
    return () => {
      active = false;
      unsubRefresh();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(poll);
    };
  }, [authMode, backendUser?.id, backendUser?.role]);

  // Cross-auth overlay: poll backend USER workspace for Google Sign-In users so Email/Phone family members sync seamlessly
  const activeCandidateGroupId = useMemo(() => {
    const combined = [...groups];
    if (backendOverlay?.groups) {
      for (const bg of backendOverlay.groups) {
        if (!combined.some((g) => g.id === bg.id)) {
          combined.push(bg);
        }
      }
    }
    if (combined.length === 0) return null;
    if (profile?.activeGroupId) {
      const matched = combined.find((g) => g.id === profile.activeGroupId);
      if (matched) return matched.id;
    }
    return combined[0].id;
  }, [groups, backendOverlay?.groups, profile?.activeGroupId]);

  useEffect(() => {
    if (authMode !== 'firebase-user' || backendUser?.role !== 'USER') return;
    let active = true;
    const loadOverlay = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOnline(false);
        return;
      }
      try {
        const ws = await fetchBackendUserWorkspace(activeCandidateGroupId);
        if (!active) return;
        setBackendOverlay(ws);
      } catch (err) {
        if (!active) return;
        if (isNetworkOfflineError(err)) {
          setIsOnline(false);
        }
      }
    };
    void loadOverlay();
    const unsubRefresh = subscribeBackendWorkspaceRefresh(() => {
      void loadOverlay();
    });
    const onFocus = () => {
      void loadOverlay();
    };
    window.addEventListener('focus', onFocus);
    const poll = window.setInterval(() => {
      void loadOverlay();
    }, 4000);
    return () => {
      active = false;
      unsubRefresh();
      window.removeEventListener('focus', onFocus);
      window.clearInterval(poll);
    };
  }, [authMode, backendUser?.id, backendUser?.role, activeCandidateGroupId]);

  // Track which joined groups exist only in Express backend (created by Email/Phone users)
  useEffect(() => {
    if (authMode !== 'firebase-user') return;
    const firestoreIds = new Set(groups.map((g) => g.id));
    for (const id of firestoreIds) {
      unmarkBackendOnlyGroup(id);
    }
    if (backendOverlay?.groups) {
      for (const bg of backendOverlay.groups) {
        if (!firestoreIds.has(bg.id)) {
          markBackendOnlyGroup(bg.id);
        }
      }
    }
  }, [authMode, groups, backendOverlay?.groups]);

  // Merge Firestore & Backend groups cleanly across Google and Email/Phone accounts
  const mergedGroups = useMemo(() => {
    if (authMode !== 'firebase-user' || !backendOverlay?.groups?.length) {
      return groups;
    }
    const byId = new Map<string, FamilyGroup>();
    for (const g of groups) {
      byId.set(g.id, g);
    }
    for (const bg of backendOverlay.groups) {
      const existing = byId.get(bg.id);
      if (!existing) {
        byId.set(bg.id, bg);
      } else {
        const mergedUids = Array.from(new Set([...existing.memberUids, ...bg.memberUids]));
        byId.set(bg.id, { ...existing, memberUids: mergedUids });
      }
    }
    return Array.from(byId.values());
  }, [authMode, groups, backendOverlay?.groups]);

  const activeGroup = useMemo(() => {
    if (mergedGroups.length === 0) return null;
    if (profile?.activeGroupId) {
      const matched = mergedGroups.find((g) => g.id === profile.activeGroupId);
      if (matched) return matched;
    }
    return mergedGroups[0];
  }, [mergedGroups, profile?.activeGroupId]);

  const activeGroupIsInFirestore = useMemo(
    () => Boolean(activeGroup && groups.some((g) => g.id === activeGroup.id)),
    [activeGroup, groups]
  );

  // Merge Firestore & Backend members for activeGroup (deduplicating self by firebaseUid / backendUser.id)
  const mergedMembers = useMemo(() => {
    if (authMode !== 'firebase-user') {
      return members;
    }
    const myFbUid = firebaseUser?.uid || profile?.uid;
    const myBackendId = backendUser?.id;
    const byUid = new Map<string, FamilyMember>();

    if (activeGroupIsInFirestore) {
      for (const m of members) {
        byUid.set(m.uid, m);
      }
    }

    if (activeGroup && backendOverlay?.members?.length) {
      for (const bm of backendOverlay.members) {
        if (bm.groupId !== activeGroup.id) continue;
        const normalizedUid =
          myFbUid && (bm.uid === myBackendId || (bm.firebaseUid && bm.firebaseUid === myFbUid))
            ? myFbUid
            : bm.firebaseUid || bm.uid;
        const normalizedMember: FamilyMember = {
          ...bm,
          uid: normalizedUid,
        };
        const existing = byUid.get(normalizedUid);
        if (!existing) {
          byUid.set(normalizedUid, normalizedMember);
        } else {
          const existingLocTs = existing.locationUpdatedAt ?? 0;
          const backendLocTs = normalizedMember.locationUpdatedAt ?? 0;
          if (backendLocTs > existingLocTs) {
            byUid.set(normalizedUid, {
              ...existing,
              latitude: normalizedMember.latitude,
              longitude: normalizedMember.longitude,
              accuracy: normalizedMember.accuracy,
              locationUpdatedAt: normalizedMember.locationUpdatedAt,
              batteryLevel: normalizedMember.batteryLevel ?? existing.batteryLevel,
              batteryCharging: normalizedMember.batteryCharging ?? existing.batteryCharging,
              sharingEnabled: normalizedMember.sharingEnabled,
              safetyStatus: normalizedMember.safetyStatus,
            });
          }
        }
      }
    }

    return Array.from(byUid.values());
  }, [
    authMode,
    activeGroup,
    activeGroupIsInFirestore,
    members,
    backendOverlay?.members,
    firebaseUser?.uid,
    profile?.uid,
    backendUser?.id,
  ]);

  // Merge Journeys, SOS Alerts, and Notifications across Firestore & Backend overlay
  const mergedJourneys = useMemo(() => {
    if (authMode !== 'firebase-user' || !backendOverlay?.journeys?.length) {
      return journeys;
    }
    const myFbUid = firebaseUser?.uid || profile?.uid;
    const myBackendId = backendUser?.id;
    const byId = new Map<string, Journey>();
    for (const j of journeys) byId.set(j.id, j);
    for (const bj of backendOverlay.journeys) {
      if (!byId.has(bj.id)) {
        byId.set(bj.id, {
          ...bj,
          userId: myFbUid && bj.userId === myBackendId ? myFbUid : bj.userId,
        });
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => (b.startedAt?.toMillis?.() ?? 0) - (a.startedAt?.toMillis?.() ?? 0)
    );
  }, [authMode, journeys, backendOverlay?.journeys, firebaseUser?.uid, profile?.uid, backendUser?.id]);

  const mergedSosAlerts = useMemo(() => {
    if (authMode !== 'firebase-user' || !backendOverlay?.sosAlerts?.length) {
      return sosAlerts;
    }
    const myFbUid = firebaseUser?.uid || profile?.uid;
    const myBackendId = backendUser?.id;
    const byId = new Map<string, SosAlert>();
    for (const a of sosAlerts) byId.set(a.id, a);
    for (const ba of backendOverlay.sosAlerts) {
      if (!byId.has(ba.id)) {
        byId.set(ba.id, {
          ...ba,
          userId: myFbUid && ba.userId === myBackendId ? myFbUid : ba.userId,
        });
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => (b.activatedAt?.toMillis?.() ?? 0) - (a.activatedAt?.toMillis?.() ?? 0)
    );
  }, [authMode, sosAlerts, backendOverlay?.sosAlerts, firebaseUser?.uid, profile?.uid, backendUser?.id]);

  const mergedNotifications = useMemo(() => {
    if (authMode !== 'firebase-user' || !backendOverlay?.notifications?.length) {
      return notifications;
    }
    const byId = new Map<string, NotificationItem>();
    for (const n of notifications) byId.set(n.id, n);
    for (const bn of backendOverlay.notifications) {
      if (!byId.has(bn.id)) {
        byId.set(bn.id, bn);
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
    );
  }, [authMode, notifications, backendOverlay?.notifications]);

  // Mirror Firestore groups & live GPS/battery into Express store so Email/Phone mobile members see updates
  useEffect(() => {
    if (
      authMode !== 'firebase-user' ||
      backendUser?.role !== 'USER' ||
      groups.length === 0 ||
      !isOnline
    ) {
      return;
    }
    const myFirestoreMember = members.find((m) => m.uid === firebaseUser?.uid);
    const timer = window.setTimeout(() => {
      void mirrorFirestoreGroupsToBackend({
        groups: groups.map((g) => ({
          id: g.id,
          groupName: g.groupName,
          inviteCode: g.inviteCode,
          createdBy: g.createdBy,
        })),
        activeGroupId: activeGroup?.id,
        sharingEnabled: myFirestoreMember?.sharingEnabled ?? true,
        sharingDuration: myFirestoreMember?.sharingDuration ?? 'manual',
        latitude: currentCoords?.lat ?? myFirestoreMember?.latitude,
        longitude: currentCoords?.lng ?? myFirestoreMember?.longitude,
        accuracy: currentCoords?.accuracy ?? myFirestoreMember?.accuracy,
        batteryLevel: deviceBattery?.level ?? myFirestoreMember?.batteryLevel,
        batteryCharging: deviceBattery?.charging ?? myFirestoreMember?.batteryCharging,
        safetyStatus: myFirestoreMember?.safetyStatus ?? 'safe',
      });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    authMode,
    backendUser?.role,
    isOnline,
    groups,
    members,
    firebaseUser?.uid,
    activeGroup?.id,
    currentCoords?.lat,
    currentCoords?.lng,
    currentCoords?.accuracy,
    deviceBattery?.level,
    deviceBattery?.charging,
  ]);

  // Automatically notify all group members once per episode when battery drops below 15% and is not charging
  useEffect(() => {
    if (!deviceBattery) return;
    if (deviceBattery.charging || deviceBattery.level >= 20) {
      lowBatteryAlertSentRef.current = false;
      return;
    }
    if (
      deviceBattery.level < 15 &&
      !deviceBattery.charging &&
      profile &&
      activeGroup &&
      profile.notifyLowBattery !== false &&
      !lowBatteryAlertSentRef.current
    ) {
      lowBatteryAlertSentRef.current = true;
      void createNotification({
        userId: profile.uid,
        viewerUids: activeGroup.memberUids,
        title: 'Low Battery Warning',
        message: `${profile.fullName}'s phone battery dropped to ${deviceBattery.level}% and may power off soon.`,
        type: 'low_battery',
      }).catch(() => {});
    }
  }, [
    deviceBattery?.level,
    deviceBattery?.charging,
    profile?.uid,
    profile?.fullName,
    profile?.notifyLowBattery,
    activeGroup?.id,
    activeGroup?.memberUids,
  ]);

  useEffect(() => {
    if (!firebaseUser || !activeGroup || !activeGroupIsInFirestore) {
      if (authMode === 'firebase-user') {
        setMembers([]);
      }
      return;
    }
    return subscribeGroupMembers(activeGroup.id, setMembers);
  }, [firebaseUser, activeGroup?.id, activeGroupIsInFirestore, authMode]);

  // Self-heal partial group creations (e.g. if creator doc exists without member/invite subrecords)
  useEffect(() => {
    if (
      authMode !== 'firebase-user' ||
      !firebaseUser ||
      !activeGroup ||
      !activeGroupIsInFirestore ||
      !profile ||
      activeGroup.createdBy !== profile.uid
    ) {
      return;
    }
    if (repairedGroupsRef.current.has(activeGroup.id)) return;
    repairedGroupsRef.current.add(activeGroup.id);
    void repairCreatorGroupRecords({
      group: activeGroup,
      uid: profile.uid,
      displayName: profile.fullName,
      photoURL: profile.photoURL,
    }).catch(() => {
      repairedGroupsRef.current.delete(activeGroup.id);
    });
  }, [authMode, firebaseUser, activeGroup, activeGroupIsInFirestore, profile]);

  const myMember = useMemo(() => {
    if (!profile) return null;
    return mergedMembers.find((m) => m.uid === profile.uid) || null;
  }, [mergedMembers, profile]);

  const activeJourney = useMemo(() => {
    if (!profile) return null;
    return (
      mergedJourneys.find(
        (j) => j.userId === profile.uid && (j.status === 'active' || j.status === 'overdue')
      ) || null
    );
  }, [mergedJourneys, profile]);

  const recentJourneys = useMemo(
    () => mergedJourneys.filter((j) => j.status === 'arrived' || j.status === 'ended').slice(0, 5),
    [mergedJourneys]
  );

  const activeSosAlerts = useMemo(
    () => mergedSosAlerts.filter((a) => a.status === 'active' || a.status === 'acknowledged'),
    [mergedSosAlerts]
  );

  const unreadCount = useMemo(
    () => mergedNotifications.filter((n) => !n.isRead).length,
    [mergedNotifications]
  );

  // Sync non-sensitive aggregate counts for Google/Firestore users so Admin Dashboard stats reflect live totals
  useEffect(() => {
    if (authMode !== 'firebase-user' || backendUser?.role !== 'USER' || !isOnline) return;
    const timer = window.setTimeout(() => {
      void syncUserTelemetryCounts({
        activeGroupCount: mergedGroups.length,
        activeSharingCount: mergedMembers.filter((m) => m.sharingEnabled).length,
        activeJourneyCount: mergedJourneys.filter(
          (j) => j.status === 'active' || j.status === 'overdue'
        ).length,
        activeSosCount: activeSosAlerts.length,
        notificationCount: mergedNotifications.length,
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [
    authMode,
    backendUser?.role,
    isOnline,
    mergedGroups.length,
    mergedMembers,
    mergedJourneys,
    activeSosAlerts.length,
    mergedNotifications.length,
  ]);

  useEffect(() => {
    safeZonesRef.current = safeZones;
    safeZoneHistoryRef.current = safeZoneHistory;
    batteryHistoryRef.current = batteryHistory;
    journeysRef.current = mergedJourneys;
    activeGroupRef.current = activeGroup;
    myMemberRef.current = myMember;
    profileRef.current = profile;
    currentCoordsRef.current = currentCoords;
    locationUpdatedAtRef.current = locationUpdatedAt;
    mergedGroupsRef.current = mergedGroups;
    mergedMembersRef.current = mergedMembers;
    emergencyContactsRef.current = emergencyContacts;
    mergedSosAlertsRef.current = mergedSosAlerts;
    mergedNotificationsRef.current = mergedNotifications;
  }, [
    safeZones,
    safeZoneHistory,
    batteryHistory,
    mergedJourneys,
    activeGroup,
    myMember,
    profile,
    currentCoords,
    locationUpdatedAt,
    mergedGroups,
    mergedMembers,
    emergencyContacts,
    mergedSosAlerts,
    mergedNotifications,
  ]);

  // Evaluate Safe Zone geofences when coordinates update
  const evaluateSafeZones = useCallback(async (lat: number, lng: number) => {
    const prof = profileRef.current;
    const grp = activeGroupRef.current;
    if (!prof) return;

    const zones = safeZonesRef.current.filter((z) => z.isEnabled);
    try {
      for (const zone of zones) {
        const dist = haversineMeters(lat, lng, zone.latitude, zone.longitude);
        const nextState: 'inside' | 'outside' = dist <= zone.radiusMeters ? 'inside' : 'outside';
        const prevState =
          lastEvaluatedZoneStateRef.current.get(zone.id) ?? zone.lastInsideState;

        if (prevState === 'unknown') {
          lastEvaluatedZoneStateRef.current.set(zone.id, nextState);
          void updateSafeZone(zone.id, { lastInsideState: nextState }).catch(() => {
            lastEvaluatedZoneStateRef.current.delete(zone.id);
          });
          continue;
        }

        if (prevState !== nextState) {
          lastEvaluatedZoneStateRef.current.set(zone.id, nextState);
          await updateSafeZone(zone.id, { lastInsideState: nextState });

          void recordSafeZoneHistoryEvent({
            userId: prof.uid,
            zoneId: zone.id,
            zoneName: zone.name,
            zoneCategory: zone.category,
            eventType: nextState === 'inside' ? 'entered' : 'exited',
            latitude: lat,
            longitude: lng,
          }).catch(() => {});

          const shouldAlert =
            (nextState === 'inside' && zone.notifyArrival) ||
            (nextState === 'outside' && zone.notifyDeparture);

          if (shouldAlert && prof.notifySafeZones !== false) {
            const viewers = grp ? grp.memberUids : [prof.uid];
            await createNotification({
              userId: prof.uid,
              viewerUids: viewers,
              title:
                nextState === 'inside'
                  ? `Arrived at ${zone.name}`
                  : `Left ${zone.name}`,
              message:
                nextState === 'inside'
                  ? `${prof.fullName} entered Safe Zone "${zone.name}".`
                  : `${prof.fullName} departed Safe Zone "${zone.name}".`,
              type: 'safe_zone',
            });
          }
        }
      }
    } catch {
      // Non-fatal background geofence tick
    }
  }, []);

  // Push live coordinates when sharing is enabled (throttled every 12s)
  const syncGpsPosition = useCallback(
    async (lat: number, lng: number, accuracy?: number) => {
      setCurrentCoords({ lat, lng, accuracy });
      setLocationUpdatedAt(Date.now());
      setPermissionState('granted');

      await evaluateSafeZones(lat, lng);

      const member = myMemberRef.current;
      const grp = activeGroupRef.current;
      if (member && grp && member.sharingEnabled) {
        const now = Date.now();
        const needsInitialCoords =
          typeof member.latitude !== 'number' || lastPushedGroupCoordsRef.current !== grp.id;
        if (needsInitialCoords || now - lastLocationPushRef.current >= 12000) {
          lastLocationPushRef.current = now;
          lastPushedGroupCoordsRef.current = grp.id;
          const batt = deviceBatteryRef.current;
          if (batt) {
            lastBatteryPushRef.current = { ...batt, ts: now };
          }
          void updateMyLocationSharing({
            groupId: grp.id,
            uid: member.uid,
            sharingEnabled: true,
            sharingDuration: member.sharingDuration,
            latitude: lat,
            longitude: lng,
            accuracy,
            batteryLevel: batt?.level,
            batteryCharging: batt?.charging,
          }).catch(() => {});
        }
      }
    },
    [evaluateSafeZones]
  );

  const requestDeviceGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setPermissionState('unavailable');
      return;
    }

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void syncGpsPosition(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.accuracy
        );
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setPermissionState('denied');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        void syncGpsPosition(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.accuracy
        );
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setPermissionState('denied');
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
    );
  }, [syncGpsPosition]);

  // Clean up geolocation watcher on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const isNormalUserActive =
    authMode === 'firebase-user' || (authMode === 'backend-user' && backendUser?.role === 'USER');

  // Proactively request & attach live GPS when signed in as a normal user
  useEffect(() => {
    if (!isNormalUserActive) return;
    if (permissionState === 'denied' || permissionState === 'unavailable') return;
    if (myMember?.sharingEnabled || !gpsAutoRequestedRef.current) {
      gpsAutoRequestedRef.current = true;
      requestDeviceGps();
    }
  }, [isNormalUserActive, myMember?.sharingEnabled, permissionState, requestDeviceGps]);

  // Automatically enable live circle location sharing when a user enters or joins a Family Circle
  useEffect(() => {
    if (!isNormalUserActive || !activeGroup || !myMember) return;
    if (myMember.sharingEnabled) return;
    if (manuallyPausedSharingRef.current) return;
    if (autoSharedGroupsRef.current.has(activeGroup.id)) return;

    autoSharedGroupsRef.current.add(activeGroup.id);
    const batt = deviceBatteryRef.current;
    if (currentCoords) {
      lastLocationPushRef.current = Date.now();
      lastPushedGroupCoordsRef.current = activeGroup.id;
    }
    void updateMyLocationSharing({
      groupId: activeGroup.id,
      uid: myMember.uid,
      sharingEnabled: true,
      sharingDuration: 'manual',
      latitude: currentCoords?.lat,
      longitude: currentCoords?.lng,
      accuracy: currentCoords?.accuracy,
      batteryLevel: batt?.level,
      batteryCharging: batt?.charging,
    }).catch(() => {
      autoSharedGroupsRef.current.delete(activeGroup.id);
    });
  }, [
    isNormalUserActive,
    activeGroup?.id,
    myMember?.uid,
    myMember?.sharingEnabled,
    currentCoords,
  ]);

  // Immediately push GPS coordinates to active family circle as soon as both sharing & GPS fix are ready
  useEffect(() => {
    if (!isNormalUserActive || !activeGroup || !myMember?.sharingEnabled || !currentCoords) {
      return;
    }
    const needsPush =
      typeof myMember.latitude !== 'number' || lastPushedGroupCoordsRef.current !== activeGroup.id;
    if (!needsPush) return;

    lastLocationPushRef.current = Date.now();
    lastPushedGroupCoordsRef.current = activeGroup.id;
    const batt = deviceBatteryRef.current;
    void updateMyLocationSharing({
      groupId: activeGroup.id,
      uid: myMember.uid,
      sharingEnabled: true,
      sharingDuration: myMember.sharingDuration || 'manual',
      latitude: currentCoords.lat,
      longitude: currentCoords.lng,
      accuracy: currentCoords.accuracy,
      batteryLevel: batt?.level,
      batteryCharging: batt?.charging,
    }).catch(() => {
      lastPushedGroupCoordsRef.current = null;
    });
  }, [
    isNormalUserActive,
    activeGroup?.id,
    myMember?.uid,
    myMember?.sharingEnabled,
    myMember?.sharingDuration,
    myMember?.latitude,
    currentCoords?.lat,
    currentCoords?.lng,
    currentCoords?.accuracy,
  ]);

  // Periodic timer: Sharing session auto-expiry + Journey overdue detection
  useEffect(() => {
    if (!isNormalUserActive) return;
    const interval = window.setInterval(() => {
      const now = Date.now();
      const member = myMemberRef.current;
      const grp = activeGroupRef.current;

      if (
        member &&
        grp &&
        member.sharingEnabled &&
        member.sharingExpiresAt &&
        now >= member.sharingExpiresAt
      ) {
        void updateMyLocationSharing({
          groupId: grp.id,
          uid: member.uid,
          sharingEnabled: false,
          sharingDuration: 'off',
        }).catch(() => {});
      }

      const prof = profileRef.current;
      if (prof) {
        for (const j of journeysRef.current) {
          if (
            j.userId === prof.uid &&
            j.status === 'active' &&
            now > j.expectedArrivalAt
          ) {
            void updateJourneyStatus({ journey: j, status: 'overdue' }).catch(() => {});
          }
        }
      }
    }, 15000);

    return () => window.clearInterval(interval);
  }, [isNormalUserActive]);

  // Automatic 24-hour device battery history sampling (logs on >=2% shift, charger change, or 15-min interval)
  const recordBatteryCheckpoint = useCallback(
    async (force = false) => {
      const prof = profileRef.current;
      const batt = deviceBatteryRef.current;
      if (!prof || !batt || !isOnline) return;

      const now = Date.now();
      const storageKey = `trustsphere_last_bat_sample_${prof.uid}`;
      let prev = lastRecordedBatterySampleRef.current;
      if (!prev) {
        const latestPersisted = batteryHistoryRef.current[batteryHistoryRef.current.length - 1];
        if (latestPersisted) {
          prev = {
            level: latestPersisted.level,
            charging: latestPersisted.charging,
            ts: latestPersisted.recordedAt?.toMillis?.() ?? 0,
          };
        } else {
          try {
            const raw = localStorage.getItem(storageKey);
            if (raw) {
              const parsed = JSON.parse(raw) as { level?: number; charging?: boolean; ts?: number };
              if (
                typeof parsed.level === 'number' &&
                typeof parsed.charging === 'boolean' &&
                typeof parsed.ts === 'number'
              ) {
                prev = { level: parsed.level, charging: parsed.charging, ts: parsed.ts };
              }
            }
          } catch {
            // Ignore localStorage parse errors
          }
        }
        if (prev) {
          lastRecordedBatterySampleRef.current = prev;
        }
      }

      const elapsed = prev ? now - prev.ts : Infinity;
      const levelChanged = !prev || Math.abs(batt.level - prev.level) >= 2;
      const chargingFlipped = Boolean(prev && batt.charging !== prev.charging && elapsed >= 30_000);
      const periodicDue = elapsed >= 15 * 60 * 1000;

      if (!force && prev && !levelChanged && !chargingFlipped && !periodicDue) {
        return;
      }

      const nextRecord = { level: batt.level, charging: batt.charging, ts: now };
      lastRecordedBatterySampleRef.current = nextRecord;
      try {
        localStorage.setItem(storageKey, JSON.stringify(nextRecord));
      } catch {
        // Ignore storage failures
      }

      await recordBatteryHistorySample({
        userId: prof.uid,
        level: batt.level,
        charging: batt.charging,
      });
    },
    [isOnline]
  );

  useEffect(() => {
    if (!isNormalUserActive || !profile?.uid || !deviceBattery) return;
    const timer = window.setTimeout(() => {
      void recordBatteryCheckpoint(false).catch(() => {});
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [
    isNormalUserActive,
    profile?.uid,
    deviceBattery?.level,
    deviceBattery?.charging,
    recordBatteryCheckpoint,
  ]);

  useEffect(() => {
    if (!isNormalUserActive || !profile?.uid) return;
    const interval = window.setInterval(() => {
      void recordBatteryCheckpoint(false).catch(() => {});
    }, 15 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [isNormalUserActive, profile?.uid, recordBatteryCheckpoint]);

  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    setSessionNotice(null);
    try {
      const { user } = await signInWithGoogle();
      setFirebaseUser(user);
      setAuthMode('firebase-user');
      setAuthStage('user-app');
      window.history.pushState({ stage: 'protected' }, '', '#app');
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error ? err.message : 'Google Sign-In failed or was cancelled.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleConnectWorkspace = async (): Promise<string | null> => {
    const { user, accessToken } = await connectGoogleWorkspace();
    setWorkspaceToken(accessToken);
    if (authModeRef.current !== 'backend-user') {
      setFirebaseUser(user);
      setAuthMode('firebase-user');
    }
    return accessToken;
  };

  const handleAdminAuthenticated = (user: BackendAuthUser) => {
    if (user.role !== 'ADMIN') return;
    setBackendUser(user);
    setAuthMode('admin');
    setSessionNotice(null);
    setAuthStage('admin-dashboard');
    window.history.pushState({ stage: 'protected' }, '', '#admin');
  };

  const handleBackendUserAuthenticated = (user: BackendAuthUser) => {
    if (user.role !== 'USER') return;
    setBackendUser(user);
    setProfile(mapBackendUserToProfile(user));
    if (user.preferred_language === 'en' || user.preferred_language === 'ta') {
      setLanguage(user.preferred_language);
    }
    setAuthMode('backend-user');
    setSessionNotice(null);
    setAuthStage('user-app');
    window.history.pushState({ stage: 'protected' }, '', '#app');
  };

  const persistOfflineSnapshotNow = useCallback(() => {
    const prof = profileRef.current;
    if (!prof) return;
    const savedAt = saveSafeOfflineSnapshot({
      userUid: prof.uid,
      profile: prof,
      currentCoords: currentCoordsRef.current,
      locationUpdatedAt: locationUpdatedAtRef.current,
      groups: mergedGroupsRef.current,
      members: mergedMembersRef.current,
      safeZones: safeZonesRef.current,
      safeZoneHistory: safeZoneHistoryRef.current,
      batteryHistory: batteryHistoryRef.current,
      emergencyContacts: emergencyContactsRef.current,
      journeys: journeysRef.current,
      sosAlerts: mergedSosAlertsRef.current,
      notifications: mergedNotificationsRef.current,
    });
    if (savedAt) {
      setOfflineSavedAt(savedAt);
    }
  }, []);

  // Persist critical safety snapshot to localStorage whenever safety state or GPS updates
  useEffect(() => {
    if (!isNormalUserActive || !profile) return;
    const timer = window.setTimeout(() => {
      persistOfflineSnapshotNow();
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    isNormalUserActive,
    profile,
    currentCoords,
    locationUpdatedAt,
    mergedGroups,
    mergedMembers,
    safeZones,
    safeZoneHistory,
    batteryHistory,
    emergencyContacts,
    mergedJourneys,
    mergedSosAlerts,
    mergedNotifications,
    persistOfflineSnapshotNow,
  ]);

  // Monitor device connectivity for Safe Offline state & immediate localStorage flush on offline/pagehide
  useEffect(() => {
    const handleOffline = () => {
      setIsOnline(false);
      persistOfflineSnapshotNow();
    };
    const handleOnline = () => {
      setIsOnline(true);
      notifyBackendWorkspaceRefresh();
      if (isNormalUserActive) {
        requestDeviceGps();
      }
      void testFirestoreConnection();
    };
    const handlePageHide = () => {
      persistOfflineSnapshotNow();
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [isNormalUserActive, persistOfflineSnapshotNow, requestDeviceGps]);

  const handleRetryConnection = useCallback(async () => {
    setRetryingConnection(true);
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOnline(false);
        persistOfflineSnapshotNow();
        return;
      }
      const res = await fetch('/api/health', { cache: 'no-store' });
      const fsOk = await testFirestoreConnection();
      if (res.ok || fsOk) {
        setIsOnline(true);
        notifyBackendWorkspaceRefresh();
        requestDeviceGps();
      } else {
        setIsOnline(false);
      }
    } catch {
      setIsOnline(false);
      persistOfflineSnapshotNow();
    } finally {
      setRetryingConnection(false);
    }
  }, [persistOfflineSnapshotNow, requestDeviceGps]);

  const handleLogout = useCallback(async () => {
    const uidToClear = profileRef.current?.uid || firebaseUser?.uid || backendUser?.id;
    clearSafeOfflineSnapshot(uidToClear);
    await logoutBackendSession();
    await signOutSafeCircle().catch(() => {});
    resetAllWorkspaceData();
    setBackendUser(null);
    setFirebaseUser(null);
    setWorkspaceToken(null);
    setAuthError(null);
    setSessionNotice(null);
    setAuthMode('none');
    setRoute('dashboard');
    setAuthStage('selection');
    window.history.replaceState({ stage: 'selection' }, '', '#login');
  }, [resetAllWorkspaceData, firebaseUser?.uid, backendUser?.id]);

  const handleToggleSharing = async (enabled: boolean, duration: SharingDuration) => {
    if (!activeGroup || !profile) return;
    manuallyPausedSharingRef.current = !enabled;
    if (enabled) {
      requestDeviceGps();
    }
    const now = Date.now();
    if (enabled && currentCoords) {
      lastLocationPushRef.current = now;
      lastPushedGroupCoordsRef.current = activeGroup.id;
    } else {
      lastLocationPushRef.current = 0;
      lastPushedGroupCoordsRef.current = null;
    }
    const batt = deviceBatteryRef.current;
    if (batt) {
      lastBatteryPushRef.current = { ...batt, ts: now };
    }
    await updateMyLocationSharing({
      groupId: activeGroup.id,
      uid: profile.uid,
      sharingEnabled: enabled,
      sharingDuration: enabled ? duration : 'off',
      latitude: enabled ? currentCoords?.lat : undefined,
      longitude: enabled ? currentCoords?.lng : undefined,
      accuracy: enabled ? currentCoords?.accuracy : undefined,
      batteryLevel: batt?.level,
      batteryCharging: batt?.charging,
    });
  };

  const handleLanguageChange = (nextLang: LanguageCode) => {
    setLanguage(nextLang);
    if (profile) {
      void updateUserProfile(profile.uid, { preferredLanguage: nextLang }).catch(() => {});
    }
  };

  const copy = UI_COPY[language];

  const quotaBanner = mapsQuotaExceeded ? (
    <div className="sticky top-0 z-50 bg-amber-50 dark:bg-amber-950 border-b border-amber-300 dark:border-amber-800 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-100 flex items-center justify-between gap-4">
      <div className="flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
        <span>
          Google Maps Platform demo quota exceeded. To lift demo limits, link a Cloud billing account or review quota guidance.
        </span>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold underline hover:text-amber-700"
        >
          Quota Guide
          <ExternalLink className="w-3 h-3" />
        </a>
        <button
          type="button"
          onClick={() => setMapsQuotaExceeded(false)}
          className="p-1 rounded hover:bg-amber-200/60 cursor-pointer"
          aria-label="Dismiss warning"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  ) : null;

  // 1. Splash Screen
  if (!authReady || !splashDone || authStage === 'splash') {
    return (
      <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#F8FAFC] dark:bg-[#060B1E] sc-canvas-bg flex flex-col">
        <div className="h-[3px] w-full sc-top-hairline" />
        {quotaBanner}
        <div className="flex-1 flex flex-col items-center justify-center gap-4 p-6">
          <TrustSphereLogo variant="hero" />
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
            Initializing TrustSphere...
          </p>
        </div>
      </div>
    );
  }

  // 2. Admin Dashboard (strict ADMIN role guard)
  if (authStage === 'admin-dashboard' && authMode === 'admin' && backendUser?.role === 'ADMIN') {
    return (
      <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#F8FAFC] dark:bg-[#060B1E] sc-canvas-bg flex flex-col">
        {quotaBanner}
        <AdminDashboardShell
          adminUser={backendUser}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          onLogout={handleLogout}
        />
      </div>
    );
  }

  // 3. Admin Login Screen
  if (authStage === 'admin-login') {
    return (
      <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#F8FAFC] dark:bg-[#060B1E] sc-canvas-bg flex flex-col">
        <div className="h-[3px] w-full sc-top-hairline" />
        {quotaBanner}
        <AdminLoginScreen
          language={language}
          onBack={() => {
            setSessionNotice(null);
            setAuthStage('selection');
          }}
          onAdminAuthenticated={handleAdminAuthenticated}
        />
      </div>
    );
  }

  // 4. Normal User Login / Registration Screen
  if (authStage === 'user-login') {
    return (
      <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#F8FAFC] dark:bg-[#060B1E] flex flex-col">
        {quotaBanner}
        <UserLoginScreen
          language={language}
          initialTab={userLoginInitialTab}
          onLanguageChange={handleLanguageChange}
          onBack={() => {
            setAuthError(null);
            setSessionNotice(null);
            setAuthStage('selection');
          }}
          onSwitchToAdmin={() => {
            setAuthError(null);
            setSessionNotice(null);
            setAuthStage('admin-login');
          }}
          onUserAuthenticated={handleBackendUserAuthenticated}
          onGoogleSignIn={handleGoogleSignIn}
          onClearGoogleError={() => setAuthError(null)}
          googleLoading={authLoading}
          googleError={authError}
        />
      </div>
    );
  }

  // 5. Login Selection Screen (or fallback if protected state isn't satisfied)
  if (authStage !== 'user-app' || !isNormalUserActive || !profile) {
    return (
      <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#F8FAFC] dark:bg-[#060B1E] flex flex-col">
        {quotaBanner}
        <LoginSelectionScreen
          language={language}
          onLanguageChange={handleLanguageChange}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          onSelectAdmin={() => {
            setSessionNotice(null);
            setAuthStage('admin-login');
          }}
          onSelectUser={(initialTab = 'login') => {
            setSessionNotice(null);
            setAuthError(null);
            setUserLoginInitialTab(initialTab);
            setAuthStage('user-login');
          }}
          sessionNotice={sessionNotice}
        />
      </div>
    );
  }

  const desktopNavItems: Array<{ id: AppRoute; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'dashboard', label: copy.nav.dashboard, icon: <Home className="w-4 h-4" /> },
    { id: 'family', label: copy.nav.family, icon: <Users className="w-4 h-4" /> },
    { id: 'map', label: copy.nav.map, icon: <MapPin className="w-4 h-4" /> },
    { id: 'scene3d', label: copy.nav.scene3d, icon: <Box className="w-4 h-4 text-[#0EA5E9]" /> },
    { id: 'journeys', label: copy.nav.journeys, icon: <Compass className="w-4 h-4" /> },
    { id: 'community', label: copy.nav.community, icon: <Flag className="w-4 h-4 text-[#0EA5E9]" /> },
    {
      id: 'sos',
      label: copy.nav.sos,
      icon: <Siren className="w-4 h-4 text-[#DC2626]" />,
      badge: activeSosAlerts.length || undefined,
    },
    { id: 'assistant', label: copy.nav.assistant, icon: <Bot className="w-4 h-4" /> },
    {
      id: 'notifications',
      label: copy.nav.notifications,
      icon: <Bell className="w-4 h-4" />,
      badge: unreadCount || undefined,
    },
    { id: 'profile', label: copy.nav.profile, icon: <UserIcon className="w-4 h-4" /> },
  ];

  const mobileNavItems: Array<{ id: AppRoute; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: copy.nav.dashboard, icon: <Home className="w-5 h-5" /> },
    { id: 'family', label: copy.nav.family, icon: <Users className="w-5 h-5" /> },
    { id: 'map', label: copy.nav.map, icon: <MapPin className="w-5 h-5" /> },
    { id: 'journeys', label: copy.nav.journeys, icon: <Compass className="w-5 h-5" /> },
    { id: 'assistant', label: copy.nav.assistant, icon: <Bot className="w-5 h-5" /> },
  ];

  const handleNavigate = (nextRoute: AppRoute) => {
    setRoute(nextRoute);
    setMobileMenuOpen(false);
  };

  const mainShell =
    route === 'scene3d' ? (
      <div className="fixed inset-0 z-50 w-screen h-screen bg-[#050A18] flex flex-col">
        {quotaBanner}
        <div className="flex-1 min-h-0 relative">
          <TrustSphere3DScene
            language={language}
            theme={theme}
            currentUid={profile.uid}
            currentUserName={profile.fullName}
            currentCoords={
              currentCoords ? { lat: currentCoords.lat, lng: currentCoords.lng } : null
            }
            members={mergedMembers}
            safeZones={safeZones}
            activeJourney={activeJourney}
            onBack={() => handleNavigate('map')}
          />
        </div>
      </div>
    ) : (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#F8FAFC] dark:bg-[#060B1E] sc-canvas-bg text-[#0F172A] dark:text-slate-100 flex flex-col">
      {quotaBanner}

      {/* Top Navigation Header (3-zone responsive) */}
      <header className="sticky top-0 z-40 h-16 bg-white/95 dark:bg-[#0A0F2D]/95 backdrop-blur border-b border-slate-200 dark:border-sky-900/50 px-2.5 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="lg:hidden inline-flex items-center justify-center p-2 min-w-[38px] min-h-[38px] rounded-xl border border-slate-200 dark:border-sky-900/60 hover:bg-slate-50 dark:hover:bg-[#111D42] cursor-pointer shrink-0"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="flex items-center gap-2 cursor-pointer min-w-0"
          >
            <TrustSphereLogo variant="navbar" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleLanguageChange(language === 'en' ? 'ta' : 'en')}
            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-sky-900/60 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-[#111D42] cursor-pointer whitespace-nowrap"
            aria-label="Toggle language"
          >
            <Languages className="w-3.5 h-3.5 text-[#0EA5E9]" />
            <span>{language === 'en' ? 'தமிழ்' : 'EN'}</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            className="p-1.5 sm:p-2 rounded-xl border border-slate-200 dark:border-sky-900/60 hover:bg-slate-50 dark:hover:bg-[#111D42] cursor-pointer"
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
            onClick={() => handleNavigate('notifications')}
            className="relative p-1.5 sm:p-2 rounded-xl border border-slate-200 dark:border-sky-900/60 hover:bg-slate-50 dark:hover:bg-[#111D42] cursor-pointer"
            aria-label="Notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#0EA5E9] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {/* Persistent SOS quick access with urgent pulse animation when active alerts exist */}
          <div className={activeSosAlerts.length > 0 ? 'ts-sos-pulse-wrap rounded-xl' : ''}>
            {activeSosAlerts.length > 0 && (
              <>
                <span className="ts-sos-ring rounded-xl" aria-hidden="true" />
                <span className="ts-sos-ring ts-sos-ring-delayed rounded-xl" aria-hidden="true" />
              </>
            )}
            <button
              type="button"
              onClick={() => handleNavigate('sos')}
              className={`relative inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap ${
                activeSosAlerts.length > 0 ? 'ts-sos-core-active' : ''
              }`}
              aria-label={
                activeSosAlerts.length > 0
                  ? `SOS, ${activeSosAlerts.length} active alert`
                  : 'Open Emergency SOS'
              }
            >
              <Siren className="w-3.5 h-3.5" />
              <span>SOS</span>
              {activeSosAlerts.length > 0 && (
                <span className="tabular-nums font-mono text-[11px] bg-white/20 px-1.5 py-0.5 rounded-md leading-none">
                  {activeSosAlerts.length}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Safe Offline Mode Banner when device loses connectivity */}
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="bg-amber-50 dark:bg-amber-950/90 border-b border-amber-300 dark:border-amber-700/70 px-3 sm:px-6 py-3 text-xs text-amber-950 dark:text-amber-100"
        >
          <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-[#D97706] dark:text-amber-300 flex items-center justify-center shrink-0">
                <WifiOff className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="font-display font-bold text-xs sm:text-sm">
                  {language === 'ta'
                    ? 'பாதுகாப்பான ஆஃப்லைன் நிலை (Safe Offline)'
                    : 'Safe Offline Mode — Using Cached Safety Data'}
                </p>
                <p className="text-[11px] text-amber-900/85 dark:text-amber-200/90 leading-relaxed tabular-nums">
                  {language === 'ta'
                    ? `இணைய இணைப்பு இல்லை. கடைசியாகச் சேமிக்கப்பட்ட ${mergedMembers.filter((m) => typeof m.latitude === 'number').length} குடும்ப இருப்பிடங்கள் மற்றும் ${emergencyContacts.length} அவசரத் தொடர்புகள் கிடைக்கின்றன.`
                    : `Device is offline. Showing last-known locations for ${mergedMembers.filter((m) => typeof m.latitude === 'number').length} circle members, ${safeZones.length} Safe Zones & ${emergencyContacts.length} emergency contacts${currentCoords ? ` · Your GPS: ${formatCoords(currentCoords.lat, currentCoords.lng)}` : ''}${offlineSavedAt ? ` · Saved ${formatRelativeTime(offlineSavedAt)}` : ''}.`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleNavigate('sos')}
                className="px-3 py-1.5 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                {language === 'ta' ? 'அவசரத் தொடர்புகள்' : 'Emergency Contacts'}
              </button>
              <button
                type="button"
                disabled={retryingConnection}
                onClick={() => void handleRetryConnection()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#0C1532] border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-100 text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${retryingConnection ? 'animate-spin' : ''}`} />
                {language === 'ta' ? 'மீண்டும் முயற்சி' : 'Retry'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile & Tablet Slide-Down Menu Drawer (exposes all 9 routes + Sign Out) */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-x-0 top-16 bottom-0 z-30 flex flex-col">
          <button
            type="button"
            aria-label="Dismiss navigation drawer"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 top-16 bg-slate-950/60 backdrop-blur-xs cursor-default"
          />
          <nav
            aria-label="Mobile Full Navigation"
            className="relative z-10 mx-3 mt-2 rounded-2xl bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/60 shadow-2xl p-3 space-y-1 max-h-[calc(100vh-7rem)] overflow-y-auto"
          >
            {desktopNavItems.map((item) => {
              const active = route === item.id;
              const hasSosUrgency = item.id === 'sos' && activeSosAlerts.length > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-[#2563EB] to-[#0EA5E9] text-white font-semibold'
                      : hasSosUrgency
                      ? 'bg-red-50 dark:bg-red-950/35 text-[#DC2626] dark:text-red-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#111D42]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center tabular-nums text-white ${
                        item.id === 'sos'
                          ? 'bg-[#DC2626]'
                          : active
                          ? 'bg-white/25'
                          : 'bg-[#0EA5E9]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
            <div className="pt-2 mt-2 border-t border-slate-100 dark:border-sky-900/50">
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>{language === 'ta' ? 'வெளியேறு' : 'Sign Out'}</span>
              </button>
            </div>
          </nav>
        </div>
      )}

      {/* Body Layout: Desktop Left Sidebar + Fluid Content */}
      <div className="flex-1 flex max-w-[1440px] w-full mx-auto min-w-0">
        <aside className="hidden lg:flex flex-col w-60 shrink-0 border-r border-slate-200 dark:border-sky-900/45 bg-white dark:bg-[#0C1532] p-4 gap-1">
          {desktopNavItems.map((item) => {
            const active = route === item.id;
            const hasSosUrgency = item.id === 'sos' && activeSosAlerts.length > 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#2563EB] to-[#0EA5E9] text-white font-semibold shadow-[0_6px_18px_-6px_rgba(14,165,233,0.55)]'
                    : hasSosUrgency
                    ? 'bg-red-50 dark:bg-red-950/35 text-[#DC2626] dark:text-red-300 font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#111D42]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center tabular-nums text-white ${
                      item.id === 'sos'
                        ? 'bg-[#DC2626]'
                        : active
                        ? 'bg-white/25'
                        : 'bg-[#0EA5E9]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          <div className="mt-auto pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{language === 'ta' ? 'வெளியேறு' : 'Sign Out'}</span>
            </button>
          </div>
        </aside>

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10">
          {route === 'dashboard' && (
            <DashboardView
              profile={profile}
              language={language}
              activeGroup={activeGroup}
              members={mergedMembers}
              myMember={myMember}
              activeJourney={activeJourney}
              recentJourneys={recentJourneys}
              safeZones={safeZones}
              emergencyContactsCount={emergencyContacts.length}
              activeSosAlerts={activeSosAlerts}
              notifications={mergedNotifications}
              currentCoords={currentCoords}
              locationUpdatedAt={locationUpdatedAt}
              permissionState={permissionState}
              deviceBattery={deviceBattery}
              onNavigate={setRoute}
              onToggleSharing={(enabled, duration) => void handleToggleSharing(enabled, duration)}
              onRequestGps={requestDeviceGps}
              onConfirmArrival={(journey) =>
                void updateJourneyStatus({ journey, status: 'arrived' }).catch(() => {})
              }
              onAcknowledgeSos={(alert) =>
                void import('./lib/firestoreService')
                  .then(({ acknowledgeSosAlert }) => acknowledgeSosAlert(alert, profile.uid))
                  .catch(() => {})
              }
            />
          )}

          {route === 'family' && (
            <FamilyView
              profile={profile}
              language={language}
              groups={mergedGroups}
              activeGroup={activeGroup}
              members={mergedMembers}
              workspaceToken={workspaceToken}
              onReconnectWorkspace={handleConnectWorkspace}
              initialInviteCode={initialInviteCode}
              currentCoords={currentCoords}
              deviceBattery={deviceBattery}
              onRequestGps={requestDeviceGps}
              onCircleJoinedOrCreated={() => {
                manuallyPausedSharingRef.current = false;
                lastPushedGroupCoordsRef.current = null;
                requestDeviceGps();
              }}
            />
          )}

          {route === 'map' && (
            <MapAndZonesView
              profile={profile}
              language={language}
              activeGroup={activeGroup}
              members={mergedMembers}
              myMember={myMember}
              safeZones={safeZones}
              safeZoneHistory={safeZoneHistory}
              activeJourney={activeJourney}
              currentCoords={currentCoords}
              permissionState={permissionState}
              deviceBattery={deviceBattery}
              onRequestGps={requestDeviceGps}
              onToggleSharing={(enabled, duration) => void handleToggleSharing(enabled, duration)}
              onOpen3D={() => handleNavigate('scene3d')}
            />
          )}

          {route === 'journeys' && (
            <JourneyView
              profile={profile}
              language={language}
              activeGroup={activeGroup}
              members={mergedMembers}
              journeys={mergedJourneys}
              safeZones={safeZones}
              currentCoords={currentCoords}
              onRequestGps={requestDeviceGps}
            />
          )}

          {route === 'community' && (
            <CommunityView
              profile={profile}
              language={language}
              activeGroup={activeGroup}
              currentCoords={currentCoords}
              onRequestGps={requestDeviceGps}
            />
          )}

          {route === 'sos' && (
            <SosView
              profile={profile}
              language={language}
              activeGroup={activeGroup}
              members={mergedMembers}
              emergencyContacts={emergencyContacts}
              sosAlerts={mergedSosAlerts}
              currentCoords={currentCoords}
              onRequestGps={requestDeviceGps}
              workspaceToken={workspaceToken}
              onReconnectWorkspace={handleConnectWorkspace}
            />
          )}

          {route === 'assistant' && (
            <AssistantView
              profile={profile}
              language={language}
              onLanguageChange={handleLanguageChange}
              activeGroup={activeGroup}
              members={mergedMembers}
              myMember={myMember}
              activeJourney={activeJourney}
              safeZones={safeZones}
              messages={aiMessages}
              currentCoords={
                currentCoords ? { lat: currentCoords.lat, lng: currentCoords.lng } : null
              }
            />
          )}

          {route === 'notifications' && (
            <NotificationsView
              profile={profile}
              language={language}
              notifications={mergedNotifications}
              workspaceToken={workspaceToken}
              onReconnectWorkspace={handleConnectWorkspace}
            />
          )}

          {route === 'profile' && (
            <ProfileView
              profile={profile}
              language={language}
              onLanguageChange={handleLanguageChange}
              theme={theme}
              onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              workspaceToken={workspaceToken}
              onReconnectWorkspace={handleConnectWorkspace}
              onSignOut={handleLogout}
              deviceBattery={deviceBattery}
              batteryHistory={batteryHistory}
              onCaptureBatterySnapshot={() => recordBatteryCheckpoint(true)}
              onClearBatteryHistory={async () => {
                await clearBatteryHistory(batteryHistory);
                lastRecordedBatterySampleRef.current = null;
                try {
                  localStorage.removeItem(`trustsphere_last_bat_sample_${profile.uid}`);
                } catch {
                  // Ignore storage failures
                }
              }}
            />
          )}
        </main>
      </div>

      <BrandFooter language={language} className="pb-20 lg:pb-0" />

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 min-h-[64px] pb-[env(safe-area-inset-bottom)] bg-white/95 dark:bg-[#0C1532]/95 backdrop-blur border-t border-slate-200 dark:border-sky-900/50 grid grid-cols-5"
        aria-label="Mobile Navigation"
      >
        {mobileNavItems.map((item) => {
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium cursor-pointer ${
                active
                  ? 'text-[#0EA5E9] dark:text-cyan-400 font-semibold'
                  : 'text-[#64748B] dark:text-slate-400'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-[64px]">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );

  if (!mapsKeyResolved) {
    return mainShell;
  }

  return (
    <APIProvider
      key={mapsApiKey ? `gmp-configured-${language}` : `gmp-empty-${language}`}
      apiKey={mapsApiKey}
      language={language}
      libraries={['places', 'routes', 'marker']}
    >
      {mainShell}
    </APIProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SafeCircleShell />
    </ErrorBoundary>
  );
}
