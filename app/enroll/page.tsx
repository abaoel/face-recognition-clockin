'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowLeft, RotateCcw, Trash2, UserPlus, Users } from 'lucide-react';
import { FaceEnrollmentWizard } from '@/components/FaceEnrollmentWizard';
import {
  clearAllData,
  deleteUser,
  listUsers,
  type EnrolledUser,
} from '@/lib/storage';

export default function EnrollPage() {
  const [users, setUsers] = useState<EnrolledUser[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    setUsers(listUsers());
    setHydrated(true);
  }, []);

  function refresh() {
    setUsers(listUsers());
  }

  function handleDelete(user: EnrolledUser) {
    const ok = window.confirm(
      `Delete ${user.name}'s enrollment? Their face fingerprint and every punch they recorded will be removed from this device.`,
    );
    if (!ok) return;
    deleteUser(user.id);
    refresh();
    toast.success(`${user.name} removed`);
  }

  function handleReset() {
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
    toast.success('All local data cleared', {
      description: 'Enrollments, punches, and the session were wiped.',
    });
    router.push('/');
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
      <header className="flex items-start justify-between gap-3">
        <div>
          <Link
            href="/"
            className="mb-2 inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            Back to clock
          </Link>
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            <Users className="h-6 w-6 text-[var(--accent)]" aria-hidden />
            Enrolled users
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            Each enrollment stores a 128-number face descriptor in this
            browser&apos;s localStorage.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            disabled={!hydrated}
            title="Wipe every enrolled user, punch, and session from this browser."
            className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 py-2 text-sm font-medium text-[var(--danger)] shadow-sm hover:bg-red-50 disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden />
            Reset all data
          </button>
          <button
            type="button"
            onClick={() => setWizardOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--ink)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            <UserPlus className="h-4 w-4" aria-hidden />
            Enroll new face
          </button>
        </div>
      </header>

      <section className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-black/5">
        {!hydrated ? (
          <div className="p-6 text-sm text-[var(--text-muted)]">Loading…</div>
        ) : users.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-10 text-center">
            <Users
              className="h-8 w-8 text-[var(--text-muted)]"
              aria-hidden
            />
            <div className="text-sm font-medium">No users enrolled yet</div>
            <p className="max-w-sm text-xs text-[var(--text-muted)]">
              Tap <em>Enroll new face</em> to capture the first user. The
              wizard will ask for a name and take three webcam frames.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {users.map((u) => (
              <li
                key={u.id}
                className="flex items-center justify-between gap-3 px-5 py-3"
              >
                <div>
                  <div className="text-sm font-medium">{u.name}</div>
                  <div className="text-xs text-[var(--text-muted)]">
                    Enrolled {new Date(u.enrolledAt).toLocaleString()} ·{' '}
                    {u.modelVersion}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(u)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--danger)] hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <FaceEnrollmentWizard
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onEnrolled={() => {
          refresh();
          setWizardOpen(false);
          // After a successful enrollment, drop the admin back on the
          // landing page so they can immediately sign in with the
          // face they just registered.
          router.push('/');
        }}
      />
    </main>
  );
}
