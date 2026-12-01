import type { SharingDuration } from '../types/safecircle';

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function computeSharingExpiry(duration: SharingDuration): number | undefined {
  const now = Date.now();
  switch (duration) {
    case '15m':
      return now + 15 * 60 * 1000;
    case '1h':
      return now + 60 * 60 * 1000;
    case '4h':
      return now + 4 * 60 * 60 * 1000;
    case 'manual':
    case 'off':
    default:
      return undefined;
  }
}

export type LocationFreshness = 'live' | 'stale' | 'unavailable';

export function classifyLocationFreshness(
  locationUpdatedAt?: number | null,
  sharingEnabled?: boolean
): LocationFreshness {
  if (!sharingEnabled || !locationUpdatedAt) return 'unavailable';
  const ageMs = Date.now() - locationUpdatedAt;
  if (ageMs <= 5 * 60 * 1000) return 'live';
  return 'stale';
}

export function formatRelativeTime(epochMs?: number | null): string {
  if (!epochMs) return 'No recent update';
  const diffSec = Math.max(0, Math.floor((Date.now() - epochMs) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(epochMs).toLocaleDateString();
}

export function formatCoords(lat?: number | null, lng?: number | null): string {
  if (typeof lat !== 'number' || typeof lng !== 'number') return 'Coordinates unavailable';
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'SC-';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function generateId(prefix = 'sc'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function isLowBattery(level?: number | null, charging?: boolean): boolean {
  return typeof level === 'number' && level <= 20 && !charging;
}

export function formatBatteryStatus(
  level?: number | null,
  charging?: boolean
): string | null {
  if (typeof level !== 'number' || Number.isNaN(level)) return null;
  const clamped = Math.min(100, Math.max(0, Math.round(level)));
  if (charging) return `${clamped}% (Charging)`;
  if (clamped <= 20) return `${clamped}% (Low)`;
  return `${clamped}%`;
}
