import type { UserProfile } from './types';

const STORAGE_KEY = 'workdesk_user_profile_v1';

const AVATAR_COLORS = [
  '#1A73E8',
  '#0F9D58',
  '#D93025',
  '#E37400',
  '#7C3AED',
  '#0D9488',
  '#C026D3',
  '#0369A1',
];

export function pickColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function getLocalUserProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as UserProfile;
      if (parsed.id && parsed.name && parsed.email && parsed.color) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage read errors in restricted contexts
  }

  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const profile: UserProfile = {
    id: `u_${Math.random().toString(36).slice(2, 10)}`,
    name: `Paul Rheinert`,
    email: 'paul@workdesk.app',
    color: pickColor(suffix),
  };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage write errors
  }
  return profile;
}

export function saveLocalUserProfile(profile: UserProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage write errors
  }
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
