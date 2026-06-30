'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { LogIn, LogOut, RotateCcw, ScanFace, UserPlus } from 'lucide-react';
import { ClockFace } from '@/components/ClockFace';
import { FaceLoginModal, type LoginResult } from '@/components/FaceLoginModal';
import { WeeklyTimesheet } from '@/components/WeeklyTimesheet';
import {
  appendTimeLog,
  clearAllData,
  clearSession,
  getSessionUserId,
  listTimeLogsForUser,
  listUsers,
  newId,
  setSessionUserId,
  type EnrolledUser,
  type PunchKind,
  type TimeLogEntry,
} from '@/lib/storage';
import { deriveDayState, iso, PUNCH_LABEL } from '@/lib/time';

export default function ClockPage() {
  const [users, setUsers] = useState<EnrolledUser[]>([]);
  const [sessionUserIdState, setSessionUserIdStateLocal] = useState<
    string | null
  >(null);
  const [logs, setLogs] = useState<TimeLogEntry[]>([]);
  const [hydrated, setHydrated] = useState(false);
  // `now` stays `null` on the server so the rendered HTML does not
  // include a timestamp the client would immediately rewrite — that
  // mismatch trips React 19's hydration check. The first client render
  // still has `now === null`; the effect below seeds it on mount.
  const [now, setNow] = useState<Date | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [clockOutOpen, setClockOutOpen] = useState(false);

  /* Hydrate from localStorage on mount. */
  useEffect(() => {
    const enrolled = listUsers();
    setUsers(enrolled);
    const session = getSessionUserId();
    // Validate: if the saved session points at a deleted user, drop it.
    const valid =
      session && enrolled.some((u) => u.id === session) ? session : null;
    if (session && !valid) clearSession();
    setSessionUserIdStateLocal(valid);
    if (valid) setLogs(listTimeLogsForUser(valid));
    setHydrated(true);
  }, []);

  /* Ticking clock for the header. Seeded on mount (client-only). */
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1_000);
    return () => clearInterval(id);
  }, []);

  const sessionUser = useMemo(
    () => users.find((u) => u.id === sessionUserIdState) ?? null,
    [users, sessionUserIdState],
  );

  // Before the first client tick `now` is null — fall back to a fresh
  // `Date()` for date arithmetic. The fallback never reaches the DOM
  // (we gate the header timestamp on `now !== null` instead).
  const todayIso = iso(now ?? new Date());
  const todays = useMemo(
    () => logs.filter((l) => l.logDate === todayIso),
    [logs, todayIso],
  );
  const dayState = useMemo(() => deriveDayState(todays), [todays]);

  const handleLogin = useCallback((result: LoginResult) => {
    setSessionUserId(result.user.id);
    setSessionUserIdStateLocal(result.user.id);
    // Auto-record Time In on sign-in when it's the first punch of the
    // user's day. Subsequent sign-ins (e.g. logging back in after
    // lunch) only restore the session — they never overwrite an
    // existing TIME_IN or jump past Lunch Out / Lunch In.
    const existingLogs = listTimeLogsForUser(result.user.id);
    const todayKey = iso(new Date());
    const todaysExisting = existingLogs.filter((l) => l.logDate === todayKey);
    const nextPunch = deriveDayState(todaysExisting).next;
    let autoPunched = false;
    if (nextPunch === 'TIME_IN') {
      const entry: TimeLogEntry = {
        id: newId(),
        userId: result.user.id,
        kind: 'TIME_IN',
        timestamp: new Date().toISOString(),
        logDate: todayKey,
      };
      appendTimeLog(entry);
      autoPunched = true;
    }
    setLogs(listTimeLogsForUser(result.user.id));
    setLoginOpen(false);
    if (autoPunched) {
      toast.success(`Welcome, ${result.user.name} — Time In recorded`, {
        description: `Match distance ${result.distance.toFixed(2)} · session started`,
      });
    } else {
      toast.success(`Welcome back, ${result.user.name}`, {
        description: `Match distance ${result.distance.toFixed(2)} · session resumed`,
      });
    }
  }, []);

  const handleLogout = useCallback(() => {
    clearSession();
    setSessionUserIdStateLocal(null);
    setLogs([]);
    toast.message('Signed out', {
      description: 'Scan a face again to start a new session.',
    });
  }, []);

  const handleReset = useCallback(() => {
    const count = users.length;
    const ok = window.confirm(
      'Reset ALL local data?\n\n' +
        `This will permanently wipe ${count} enrolled ${
          count === 1 ? 'user' : 'users'
        }, every recorded punch, and the current session from this browser. This cannot be undone.`,
    );
    if (!ok) return;
    clearAllData();
    setUsers([]);
    setSessionUserIdStateLocal(null);
    setLogs([]);
    toast.success('All local data cleared', {
      description: 'Enrollments, punches, and the session were wiped.',
    });
  }, [users.length]);

  const handlePunch = useCallback(
    (kind: PunchKind) => {
      if (!sessionUser) {
        toast.error('Sign in with your face first.');
        return;
      }
      if (dayState.next !== kind) {
        toast.error('That punch is not the next step.', {
          description:
            dayState.next === null
              ? "You've already recorded all four punches today."
              : `Next expected punch: ${PUNCH_LABEL[dayState.next]}.`,
        });
        return;
      }
      // Clock Out requires a face re-scan and signs the user out
      // automatically afterwards. Defer to the verify modal.
      if (kind === 'CLOCK_OUT') {
        setClockOutOpen(true);
        return;
      }
      const entry: TimeLogEntry = {
        id: newId(),
        userId: sessionUser.id,
        kind,
        timestamp: new Date().toISOString(),
        logDate: iso(new Date()),
      };
      appendTimeLog(entry);
      setLogs(listTimeLogsForUser(sessionUser.id));
      toast.success(`${PUNCH_LABEL[kind]} recorded`, {
        description: entry.timestamp.slice(11, 16),
      });
    },
    [sessionUser, dayState.next],
  );

  const handleClockOutVerified = useCallback(
    (result: LoginResult) => {
      // Re-check the punch state at the moment of confirmation in
      // case something raced (extremely unlikely with a single tab,
      // but cheap insurance).
      const todayKey = iso(new Date());
      const fresh = listTimeLogsForUser(result.user.id).filter(
        (l) => l.logDate === todayKey,
      );
      if (deriveDayState(fresh).next !== 'CLOCK_OUT') {
        toast.error('Clock Out is no longer the next punch.', {
          description: 'Refresh and try again.',
        });
        setClockOutOpen(false);
        return;
      }
      const entry: TimeLogEntry = {
        id: newId(),
        userId: result.user.id,
        kind: 'CLOCK_OUT',
        timestamp: new Date().toISOString(),
        logDate: todayKey,
      };
      appendTimeLog(entry);
      setClockOutOpen(false);
      // Clear the session and local state — same effect as the
      // header Logout button, but with a clock-out-aware toast.
      clearSession();
      setSessionUserIdStateLocal(null);
      setLogs([]);
      toast.success(`Clock Out recorded for ${result.user.name}`, {
        description: `${entry.timestamp.slice(11, 16)} · signed out (match ${result.distance.toFixed(2)})`,
      });
    },
    [],
  );

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
      <header className="flex flex-col items-start gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            <ScanFace className="h-6 w-6 text-[var(--accent)]" aria-hidden />
            Face Recognition Clocking
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            Local-only attendance
            {now ? (
              <>
                {' · '}
                {formatHeaderDate(now)} ·{' '}
                <span className="font-mono" suppressHydrationWarning>
                  {formatHeaderTime(now)}
                </span>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hydrated && sessionUser ? (
            <>
              <span className="inline-flex items-center gap-2 rounded-md border border-[var(--border)] bg-white px-3 py-2 text-sm shadow-sm">
                <span
                  aria-hidden
                  className="inline-block h-2 w-2 rounded-full bg-green-500"
                />
                Signed in as{' '}
                <span className="font-medium">{sessionUser.name}</span>
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-white px-3 py-2 text-sm font-medium shadow-sm hover:bg-[var(--surface-hover)]"
              >
                <LogOut
                  className="h-4 w-4 text-[var(--danger)]"
                  aria-hidden
                />
                Logout
              </button>
            </>
          ) : null}
          {hydrated && !sessionUser ? (
            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              disabled={users.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--ink)] px-3 py-2 text-sm font-medium text-white hover:opacity-90"
            >
              <LogIn className="h-4 w-4" aria-hidden />
              Login with face
            </button>
          ) : null}
          <Link
            href="/enroll"
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-white px-3 py-2 text-sm font-medium shadow-sm hover:bg-[var(--surface-hover)]"
          >
            <UserPlus className="h-4 w-4 text-[var(--accent)]" aria-hidden />
            Manage users
          </Link>
          {hydrated ? (
            <button
              type="button"
              onClick={handleReset}
              title="Wipe every enrolled user, punch, and session from this browser."
              className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 py-2 text-sm font-medium text-[var(--danger)] shadow-sm hover:bg-red-50"
            >
              <RotateCcw className="h-4 w-4" aria-hidden />
              Reset all data
            </button>
          ) : null}
        </div>
      </header>

      {hydrated && users.length === 0 ? (
        <EmptyEnrollmentState />
      ) : hydrated && !sessionUser ? (
        <SignedOutState onLogin={() => setLoginOpen(true)} />
      ) : hydrated && sessionUser ? (
        <>
          <ClockFace
            state={dayState}
            nextPunch={dayState.next}
            onPunch={handlePunch}
            disabled={false}
          />
          <WeeklyTimesheet logs={logs} />
        </>
      ) : null}

      <FaceLoginModal
        open={loginOpen}
        users={users}
        onClose={() => setLoginOpen(false)}
        onLogin={handleLogin}
      />

      <FaceLoginModal
        open={clockOutOpen}
        users={users}
        requireUserId={sessionUser?.id}
        title="Confirm Clock Out"
        description={
          sessionUser
            ? `Re-scan ${sessionUser.name}'s face to record Clock Out and sign out.`
            : 'Re-scan your face to record Clock Out and sign out.'
        }
        submitLabel="Scan and clock out"
        busyLabel="Verifying face…"
        onClose={() => setClockOutOpen(false)}
        onLogin={handleClockOutVerified}
      />

      <footer className="mt-auto flex flex-col items-center gap-1 pt-6 text-center text-[11px] text-[var(--text-muted)]">
        <p>
          All data stays in this browser&apos;s localStorage. Clearing
          site data wipes enrollments, sessions, and punches.
        </p>
        <p>
          Developer: Emmanuel Abao (
          <a
            href="mailto:abaoel@gmail.com"
            className="text-[var(--accent)] hover:underline"
          >
            abaoel@gmail.com
          </a>
          )
        </p>
      </footer>
    </main>
  );
}

/* -------------------------------------------------------------------------- */
/* Empty states                                                                */
/* -------------------------------------------------------------------------- */

function EmptyEnrollmentState() {
  return (
    <section className="rounded-xl border border-dashed border-[var(--border)] bg-white p-8 text-center">
      <ScanFace
        className="mx-auto mb-3 h-10 w-10 text-[var(--accent)]"
        aria-hidden
      />
      <h2 className="text-lg font-semibold">No users enrolled yet</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-[var(--text-muted)]">
        Enroll a face so the matcher has a reference to verify against.
        Enrollment captures three frames and averages them into a
        128-number fingerprint stored in this browser only.
      </p>
      <Link
        href="/enroll"
        className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[var(--ink)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
      >
        <UserPlus className="h-4 w-4" aria-hidden />
        Enroll a face
      </Link>
    </section>
  );
}

function SignedOutState({ onLogin }: { onLogin: () => void }) {
  return (
    <section className="rounded-xl border border-dashed border-[var(--border)] bg-white p-8 text-center">
      <LogIn
        className="mx-auto mb-3 h-10 w-10 text-[var(--accent)]"
        aria-hidden
      />
      <h2 className="text-lg font-semibold">Sign in to clock</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-[var(--text-muted)]">
        The clock face unlocks after you sign in with your face. The
        matcher compares the live frame against every enrolled
        reference and picks the closest one (L2 distance ≤ 0.50).
      </p>
      <button
        type="button"
        onClick={onLogin}
        className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[var(--ink)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
      >
        <LogIn className="h-4 w-4" aria-hidden />
        Login with face
      </button>
    </section>
  );
}

function formatHeaderDate(d: Date): string {
  return d.toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatHeaderTime(d: Date): string {
  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}
