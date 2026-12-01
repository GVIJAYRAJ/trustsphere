import type { Timestamp } from 'firebase/firestore';

export type LanguageCode = 'en' | 'ta';
export type SharingDuration = '15m' | '1h' | '4h' | 'manual' | 'off';
export type SafetyStatus = 'safe' | 'in_journey' | 'sos' | 'offline';
export type JourneyStatus = 'active' | 'arrived' | 'overdue' | 'ended';
export type SafeZoneCategory = 'home' | 'college' | 'school' | 'office' | 'hospital' | 'custom';
export type SosStatus = 'active' | 'acknowledged' | 'resolved' | 'cancelled';
export type NotificationType = 'invitation' | 'sharing' | 'journey' | 'sos' | 'safe_zone' | 'low_battery' | 'system';
export type LocationPermissionState = 'prompt' | 'granted' | 'denied' | 'unavailable';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  phoneNumber?: string;
  photoURL?: string;
  preferredLanguage: LanguageCode;
  acceptedTerms: boolean;
  activeGroupId?: string;
  notifySafeZones?: boolean;
  notifyJourneys?: boolean;
  notifySos?: boolean;
  notifyLowBattery?: boolean;
  hideAddressOnLockScreen?: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface FamilyGroup {
  id: string;
  groupName: string;
  createdBy: string;
  inviteCode: string;
  memberUids: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface FamilyMember {
  uid: string;
  firebaseUid?: string;
  groupId: string;
  displayName: string;
  photoURL?: string;
  role: 'admin' | 'member';
  sharingEnabled: boolean;
  sharingDuration: SharingDuration;
  sharingExpiresAt?: number;
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  locationUpdatedAt?: number;
  batteryLevel?: number;
  batteryCharging?: boolean;
  batteryUpdatedAt?: number;
  safetyStatus: SafetyStatus;
  joinedAt: Timestamp;
  updatedAt: Timestamp;
}

export interface FamilyInvitation {
  inviteCode: string;
  groupId: string;
  groupName: string;
  invitedBy: string;
  invitedByName: string;
  invitedEmail?: string;
  status: 'active' | 'revoked';
  createdAt: Timestamp;
}

export interface Journey {
  id: string;
  userId: string;
  userName: string;
  groupId: string;
  viewerUids: string[];
  startLabel: string;
  destinationLabel: string;
  startLat?: number;
  startLng?: number;
  destLat?: number;
  destLng?: number;
  expectedArrivalAt: number;
  status: JourneyStatus;
  notes?: string;
  startedAt: Timestamp;
  completedAt?: Timestamp;
  updatedAt: Timestamp;
}

export interface SafeZone {
  id: string;
  userId: string;
  name: string;
  category: SafeZoneCategory;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  isEnabled: boolean;
  notifyArrival: boolean;
  notifyDeparture: boolean;
  lastInsideState: 'inside' | 'outside' | 'unknown';
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type SafeZoneHistoryEventType = 'entered' | 'exited';

export interface SafeZoneHistoryEvent {
  id: string;
  userId: string;
  zoneId: string;
  zoneName: string;
  zoneCategory: SafeZoneCategory;
  eventType: SafeZoneHistoryEventType;
  latitude?: number;
  longitude?: number;
  recordedAt: Timestamp;
}

export interface BatteryHistorySample {
  id: string;
  userId: string;
  level: number;
  charging: boolean;
  recordedAt: Timestamp;
}

export interface EmergencyContact {
  id: string;
  userId: string;
  name: string;
  email?: string;
  phone?: string;
  relationship: string;
  source: 'manual' | 'google_contacts';
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface SosAlert {
  id: string;
  userId: string;
  userName: string;
  groupId: string;
  viewerUids: string[];
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  message: string;
  status: SosStatus;
  acknowledgedBy: string[];
  emailDispatched: boolean;
  activatedAt: Timestamp;
  resolvedAt?: Timestamp;
  updatedAt: Timestamp;
}

export interface NotificationItem {
  id: string;
  userId: string;
  viewerUids: string[];
  title: string;
  message: string;
  type: NotificationType;
  isRead: boolean;
  createdAt: Timestamp;
}

export interface AiConversationMessage {
  id: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  language: LanguageCode;
  modelUsed: string;
  createdAt: Timestamp;
}

export interface GoogleContactCandidate {
  resourceName: string;
  name: string;
  email: string;
  phone: string;
  photoURL?: string;
}

export interface GmailMessagePreview {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  snippet: string;
}

export interface MapsGroundingReviewSnippet {
  uri?: string;
  text?: string;
}

export interface MapsGroundingSource {
  title: string;
  uri: string;
  placeId?: string;
  reviewSnippets?: MapsGroundingReviewSnippet[];
}

export type AppRoute =
  | 'dashboard'
  | 'family'
  | 'map'
  | 'scene3d'
  | 'journeys'
  | 'community'
  | 'sos'
  | 'assistant'
  | 'notifications'
  | 'profile';

export type SafetyReportCategory =
  | 'suspicious_activity'
  | 'road_hazard'
  | 'harassment'
  | 'scam_alert'
  | 'safe_spot';

export type SafetyReportSeverity = 'low' | 'moderate' | 'urgent';

export type SafetyReportStatus = 'active' | 'reviewing' | 'resolved' | 'dismissed';

export interface CommunitySafetyReport {
  id: string;
  userId: string;
  authorName: string;
  groupId?: string;
  scope: 'community' | 'family';
  category: SafetyReportCategory;
  severity: SafetyReportSeverity;
  title: string;
  description: string;
  locationLabel: string;
  status: SafetyReportStatus;
  confirmedBy: string[];
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export type AuthRole = 'ADMIN' | 'USER';

export type AuthScreenStage =
  | 'splash'
  | 'selection'
  | 'admin-login'
  | 'user-login'
  | 'admin-dashboard'
  | 'user-app';

export type AdminModuleTab =
  | 'overview'
  | 'users'
  | 'family'
  | 'sos'
  | 'monitoring'
  | 'profile';

export interface BackendAuthUser {
  id: string;
  full_name: string;
  email: string;
  phone_number: string;
  role: AuthRole;
  is_active: boolean;
  is_verified: boolean;
  preferred_language: LanguageCode;
  accepted_terms: boolean;
  active_group_id?: string;
  notify_safe_zones: boolean;
  notify_journeys: boolean;
  notify_sos: boolean;
  notify_low_battery: boolean;
  hide_address_on_lock_screen: boolean;
  auth_provider: 'password' | 'google';
  photo_url?: string;
  created_at: string;
  updated_at: string;
  last_login_at?: string;
}

export interface AdminDashboardResponse {
  stats: {
    totalRegisteredUsers: number;
    verifiedUsers: number;
    totalFamilyGroups: number;
    activeSharingSessions: number;
    activeJourneys: number;
    activeSosAlerts: number;
    totalNotifications: number;
    openAbuseReports: number;
    openSafetyReports: number;
  };
  registrationSeries: Array<{
    date: string;
    label: string;
    users: number;
    reports: number;
  }>;
  recentRegistrations: Array<{
    id: string;
    full_name: string;
    email: string;
    is_verified: boolean;
    is_active: boolean;
    auth_provider: 'password' | 'google';
    created_at: string;
  }>;
}

export interface AdminFamilyGroupSummary {
  id: string;
  groupName: string;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
  members: Array<{
    uid: string;
    displayName: string;
    role: 'admin' | 'member';
    sharingEnabled: boolean;
  }>;
}

export interface AbuseReportItem {
  id: string;
  reportedUserId?: string;
  reportedEmail?: string;
  groupId?: string;
  groupName?: string;
  reason: string;
  submittedByUserId: string;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  resolutionNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSosAlertRecord {
  id: string;
  userId: string;
  userName: string;
  groupId: string;
  groupName: string;
  status: SosStatus;
  acknowledgementCount: number;
  emailDispatched: boolean;
  activatedAt: string;
  resolvedAt: string | null;
  updatedAt: string;
}

export interface AdminSystemHealthResponse {
  health: {
    status: string;
    uptimeSeconds: number;
    timestamp: string;
    databaseStatus: string;
    geminiConfigured: boolean;
    mapsConfigured: boolean;
    activeSessions: number;
  };
  notificationsSummary: {
    totalDelivered: number;
    readCount: number;
    unreadCount: number;
    byType: Record<string, number>;
  };
  recentErrors: Array<{
    id: string;
    route: string;
    statusCode: number;
    message: string;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: string;
    actorId: string;
    actorEmail: string;
    action: string;
    targetType: string;
    targetId: string;
    summary: string;
    ipAddress: string;
    createdAt: string;
  }>;
}

