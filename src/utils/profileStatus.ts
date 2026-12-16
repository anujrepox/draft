export type ProfileSection =
  | 'profile'
  | 'repositories'
  | 'stars'
  | 'gists'
  | 'organizations'
  | 'enterprises'
  | 'sponsors';

export interface ProfileStatusData {
  emoji: string;
  text: string;
}

export const PROFILE_STATUS_EVENT = 'lostatom-profile-status-change';

const STATUS_STORAGE_PREFIX = 'lostatom-profile-status-v1:';
const BIO_STORAGE_PREFIX = 'lostatom-profile-bio-v1:';

export function readProfileStatus(uid?: string | null): ProfileStatusData {
  if (typeof window === 'undefined' || !uid) {
    return { emoji: '', text: '' };
  }
  try {
    const raw = window.localStorage.getItem(`${STATUS_STORAGE_PREFIX}${uid}`);
    if (!raw) return { emoji: '', text: '' };
    const parsed = JSON.parse(raw) as Partial<ProfileStatusData>;
    return {
      emoji: typeof parsed.emoji === 'string' ? parsed.emoji : '',
      text: typeof parsed.text === 'string' ? parsed.text : '',
    };
  } catch {
    return { emoji: '', text: '' };
  }
}

export function writeProfileStatus(uid: string, status: ProfileStatusData): void {
  if (typeof window === 'undefined' || !uid) return;
  const clean: ProfileStatusData = {
    emoji: status.emoji.trim().slice(0, 8),
    text: status.text.trim().slice(0, 60),
  };
  try {
    if (!clean.emoji && !clean.text) {
      window.localStorage.removeItem(`${STATUS_STORAGE_PREFIX}${uid}`);
    } else {
      window.localStorage.setItem(`${STATUS_STORAGE_PREFIX}${uid}`, JSON.stringify(clean));
    }
    window.dispatchEvent(new CustomEvent(PROFILE_STATUS_EVENT, { detail: { uid, status: clean } }));
  } catch {
    // ignore storage quota errors
  }
}

export function readProfileBio(uid?: string | null): string {
  if (typeof window === 'undefined' || !uid) return '';
  try {
    return window.localStorage.getItem(`${BIO_STORAGE_PREFIX}${uid}`) || '';
  } catch {
    return '';
  }
}

export function writeProfileBio(uid: string, bio: string): void {
  if (typeof window === 'undefined' || !uid) return;
  const clean = bio.trim().slice(0, 220);
  try {
    if (!clean) {
      window.localStorage.removeItem(`${BIO_STORAGE_PREFIX}${uid}`);
    } else {
      window.localStorage.setItem(`${BIO_STORAGE_PREFIX}${uid}`, clean);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function parseProfileSectionFromHash(hash: string): ProfileSection {
  if (!hash.startsWith('#/profile')) return 'profile';
  const sub = hash.slice('#/profile'.length).replace(/^\/+/, '').split(/[?#]/)[0].toLowerCase();
  const allowed: ProfileSection[] = [
    'profile',
    'repositories',
    'stars',
    'gists',
    'organizations',
    'enterprises',
    'sponsors',
  ];
  return allowed.includes(sub as ProfileSection) ? (sub as ProfileSection) : 'profile';
}
