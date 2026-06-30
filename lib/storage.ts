/**
 * localStorage-backed persistence for users (face references) and
 * time logs. All reads/writes are synchronous and run on the client
 * only — call sites must guard with `typeof window !== 'undefined'`
 * or run inside an effect.
 *
 * Storage shape (all under the `frc.*` namespace so we never collide
 * with another app on the same origin):
 *
 *   frc.users         — EnrolledUser[]
 *   frc.sessionUserId — string | null   (currently logged-in user;
 *                                        set by the face-login flow,
 *                                        cleared by logout)
 *   frc.timeLogs      — TimeLogEntry[]  (append-only chronological)
 */

export const STORAGE_KEYS = {
  users: 'frc.users',
  sessionUserId: 'frc.sessionUserId',
  timeLogs: 'frc.timeLogs',
} as const;

export type PunchKind = 'TIME_IN' | 'LUNCH_OUT' | 'LUNCH_IN' | 'CLOCK_OUT';

export interface EnrolledUser {
  id: string;
  name: string;
  /** 128-D averaged face descriptor. */
  embedding: number[];
  modelVersion: string;
  enrolledAt: string;
}

export interface TimeLogEntry {
  id: string;
  userId: string;
  kind: PunchKind;
  /** ISO timestamp (UTC). */
  timestamp: string;
  /** Local-date `YYYY-MM-DD` captured at punch time. */
  logDate: string;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function readJson<T>(key: string, fallback: T): T {
  if (!isBrowser()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    // Corrupted entry — wipe it so the app can recover on next write.
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(key, JSON.stringify(value));
}

/* -------------------------------------------------------------------------- */
/* Users                                                                       */
/* -------------------------------------------------------------------------- */

export function listUsers(): EnrolledUser[] {
  return readJson<EnrolledUser[]>(STORAGE_KEYS.users, []);
}

export function getUser(id: string): EnrolledUser | null {
  return listUsers().find((u) => u.id === id) ?? null;
}

export function saveUser(user: EnrolledUser): void {
  const all = listUsers();
  const idx = all.findIndex((u) => u.id === user.id);
  if (idx >= 0) all[idx] = user;
  else all.push(user);
  writeJson(STORAGE_KEYS.users, all);
}

export function deleteUser(id: string): void {
  const remaining = listUsers().filter((u) => u.id !== id);
  writeJson(STORAGE_KEYS.users, remaining);
  // Cascade: drop the user's punches and log them out if they happen
  // to be the active session so the clock page doesn't try to render
  // a ghost.
  const logs = listTimeLogs().filter((l) => l.userId !== id);
  writeJson(STORAGE_KEYS.timeLogs, logs);
  if (getSessionUserId() === id) clearSession();
}

export function getSessionUserId(): string | null {
  return readJson<string | null>(STORAGE_KEYS.sessionUserId, null);
}

export function setSessionUserId(id: string): void {
  writeJson(STORAGE_KEYS.sessionUserId, id);
}

export function clearSession(): void {
  if (!isBrowser()) return;
  window.localStorage.removeItem(STORAGE_KEYS.sessionUserId);
}

/* -------------------------------------------------------------------------- */
/* Time logs                                                                   */
/* -------------------------------------------------------------------------- */

export function listTimeLogs(): TimeLogEntry[] {
  return readJson<TimeLogEntry[]>(STORAGE_KEYS.timeLogs, []);
}

export function listTimeLogsForUser(userId: string): TimeLogEntry[] {
  return listTimeLogs().filter((l) => l.userId === userId);
}

export function appendTimeLog(entry: TimeLogEntry): void {
  const all = listTimeLogs();
  all.push(entry);
  writeJson(STORAGE_KEYS.timeLogs, all);
}

export function clearAllData(): void {
  if (!isBrowser()) return;
  window.localStorage.removeItem(STORAGE_KEYS.users);
  window.localStorage.removeItem(STORAGE_KEYS.sessionUserId);
  window.localStorage.removeItem(STORAGE_KEYS.timeLogs);
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

/** RFC-4122 v4 — falls back to a non-crypto UUID for older browsers. */
export function newId(): string {
  if (isBrowser() && 'crypto' in window && 'randomUUID' in window.crypto) {
    return window.crypto.randomUUID();
  }
  return `id-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
}
