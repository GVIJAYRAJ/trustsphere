export type AuthRole = 'ADMIN' | 'USER';
export type LanguageCode = 'en' | 'ta';

export interface BackendUserRecord {
  id: string;
  full_name: string;
  email: string;
  phone_number: string;
  password_hash: string; // Empty string only for Google-synced users before setting a password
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
  firebase_uid?: string;
  photo_url?: string;
  created_at: string;
  updated_at: string;
  last_login_at?: string;
}

export interface BackendFamilyMember {
  uid: string;
  firebaseUid?: string;
  groupId: string;
  displayName: string;
  photoURL?: string;
  role: 'admin' | 'member';
  sharingEnabled: boolean;
  sharingDuration: '15m' | '1h' | '4h' | 'manual' | 'off';
  sharingExpiresAt?: number;
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  locationUpdatedAt?: number;
  batteryLevel?: number;
  batteryCharging?: boolean;
  batteryUpdatedAt?: number;
  safetyStatus: 'safe' | 'in_journey' | 'sos' | 'offline';
  joinedAt: number;
  updatedAt: number;
}

export interface BackendFamilyGroup {
  id: string;
  groupName: string;
  createdBy: string;
  inviteCode: string;
  memberUids: string[];
  members: Record<string, BackendFamilyMember>;
  createdAt: number;
  updatedAt: number;
}

export interface BackendJourney {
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
  status: 'active' | 'arrived' | 'overdue' | 'ended';
  notes?: string;
  startedAt: number;
  completedAt?: number;
  updatedAt: number;
}

export interface BackendSafeZone {
  id: string;
  userId: string;
  name: string;
  category: 'home' | 'college' | 'school' | 'office' | 'hospital' | 'custom';
  latitude: number;
  longitude: number;
  radiusMeters: number;
  isEnabled: boolean;
  notifyArrival: boolean;
  notifyDeparture: boolean;
  lastInsideState: 'inside' | 'outside' | 'unknown';
  createdAt: number;
  updatedAt: number;
}

export interface BackendSafeZoneHistoryEvent {
  id: string;
  userId: string;
  zoneId: string;
  zoneName: string;
  zoneCategory: 'home' | 'college' | 'school' | 'office' | 'hospital' | 'custom';
  eventType: 'entered' | 'exited';
  latitude?: number;
  longitude?: number;
  recordedAt: number;
}

export interface BackendBatterySample {
  id: string;
  userId: string;
  level: number;
  charging: boolean;
  recordedAt: number;
}

export interface BackendEmergencyContact {
  id: string;
  userId: string;
  name: string;
  email?: string;
  phone?: string;
  relationship: string;
  source: 'manual' | 'google_contacts';
  createdAt: number;
  updatedAt: number;
}

export interface BackendSosAlert {
  id: string;
  userId: string;
  userName: string;
  groupId: string;
  viewerUids: string[];
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  message: string;
  status: 'active' | 'acknowledged' | 'resolved' | 'cancelled';
  acknowledgedBy: string[];
  emailDispatched: boolean;
  activatedAt: number;
  resolvedAt?: number;
  updatedAt: number;
}

export interface BackendNotification {
  id: string;
  userId: string;
  viewerUids: string[];
  title: string;
  message: string;
  type: 'invitation' | 'sharing' | 'journey' | 'sos' | 'safe_zone' | 'low_battery' | 'system';
  isRead: boolean;
  createdAt: number;
}

export interface BackendAiMessage {
  id: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  language: LanguageCode;
  modelUsed: string;
  createdAt: number;
}

export interface AbuseReportRecord {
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

export interface AuditLogRecord {
  id: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  ipAddress: string;
  createdAt: string;
}

export interface SystemErrorRecord {
  id: string;
  route: string;
  statusCode: number;
  message: string;
  createdAt: string;
}

export interface PasswordResetRecord {
  email: string;
  tokenHash: string;
  expiresAt: number;
  used: boolean;
}

export interface RefreshTokenRecord {
  tokenId: string;
  userId: string;
  role: AuthRole;
  expiresAt: number;
  revoked: boolean;
}

export interface TelemetrySnapshot {
  userId: string;
  activeGroupCount: number;
  activeSharingCount: number;
  activeJourneyCount: number;
  activeSosCount: number;
  notificationCount: number;
  updatedAt: number;
}

export interface CommunitySafetyReportRecord {
  id: string;
  userId: string;
  authorName: string;
  groupId?: string;
  scope: 'community' | 'family';
  category: 'suspicious_activity' | 'road_hazard' | 'harassment' | 'scam_alert' | 'safe_spot';
  severity: 'low' | 'moderate' | 'urgent';
  title: string;
  description: string;
  locationLabel: string;
  status: 'active' | 'reviewing' | 'resolved' | 'dismissed';
  confirmedBy: string[];
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SafeCircleStoreData {
  users: Record<string, BackendUserRecord>;
  familyGroups: Record<string, BackendFamilyGroup>;
  journeys: Record<string, BackendJourney>;
  safeZones: Record<string, BackendSafeZone>;
  safeZoneHistory: Record<string, BackendSafeZoneHistoryEvent>;
  batteryHistory: Record<string, BackendBatterySample>;
  emergencyContacts: Record<string, BackendEmergencyContact>;
  sosAlerts: Record<string, BackendSosAlert>;
  notifications: Record<string, BackendNotification>;
  aiConversations: Record<string, BackendAiMessage>;
  abuseReports: Record<string, AbuseReportRecord>;
  communitySafetyReports: Record<string, CommunitySafetyReportRecord>;
  auditLogs: AuditLogRecord[];
  systemErrors: SystemErrorRecord[];
  passwordResets: Record<string, PasswordResetRecord>;
  refreshTokens: Record<string, RefreshTokenRecord>;
  revokedAccessJtis: Record<string, number>;
  telemetryByUser: Record<string, TelemetrySnapshot>;
}
