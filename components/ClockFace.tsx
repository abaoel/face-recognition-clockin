'use client';

import { Clock, Coffee, LogIn, LogOut, Utensils } from 'lucide-react';
import type { PunchKind } from '@/lib/storage';
import { type DayState, formatTime, PUNCH_LABEL } from '@/lib/time';

interface ClockFaceProps {
  state: DayState;
  /** `null` while loading, otherwise the next punch to issue. */
  nextPunch: PunchKind | null;
  onPunch: (kind: PunchKind) => void;
  disabled: boolean;
  disabledReason?: string;
}

const PUNCH_ICON: Record<PunchKind, React.ReactNode> = {
  TIME_IN: <LogIn className="h-4 w-4" aria-hidden />,
  LUNCH_OUT: <Coffee className="h-4 w-4" aria-hidden />,
  LUNCH_IN: <Utensils className="h-4 w-4" aria-hidden />,
  CLOCK_OUT: <LogOut className="h-4 w-4" aria-hidden />,
};

/** Four buttons + four read-only timestamps. */
export function ClockFace({
  state,
  nextPunch,
  onPunch,
  disabled,
  disabledReason,
}: ClockFaceProps) {
  return (
    <section className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-black/5">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Clock className="h-4 w-4 text-[var(--accent)]" aria-hidden />
            Today&apos;s punches
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Each tap opens the camera and verifies your face before
            saving the punch locally.
          </p>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <PunchTile
          kind="TIME_IN"
          time={state.timeIn}
          isNext={nextPunch === 'TIME_IN'}
          onClick={() => onPunch('TIME_IN')}
          disabled={disabled || nextPunch !== 'TIME_IN'}
        />
        <PunchTile
          kind="LUNCH_OUT"
          time={state.lunchOut}
          isNext={nextPunch === 'LUNCH_OUT'}
          onClick={() => onPunch('LUNCH_OUT')}
          disabled={disabled || nextPunch !== 'LUNCH_OUT'}
        />
        <PunchTile
          kind="LUNCH_IN"
          time={state.lunchIn}
          isNext={nextPunch === 'LUNCH_IN'}
          onClick={() => onPunch('LUNCH_IN')}
          disabled={disabled || nextPunch !== 'LUNCH_IN'}
        />
        <PunchTile
          kind="CLOCK_OUT"
          time={state.clockOut}
          isNext={nextPunch === 'CLOCK_OUT'}
          onClick={() => onPunch('CLOCK_OUT')}
          disabled={disabled || nextPunch !== 'CLOCK_OUT'}
        />
      </div>

      {disabled && disabledReason ? (
        <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {disabledReason}
        </p>
      ) : null}

      {!disabled && nextPunch === null ? (
        <p className="mt-3 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">
          All four punches recorded for today — see you tomorrow.
        </p>
      ) : null}
    </section>
  );
}

function PunchTile({
  kind,
  time,
  isNext,
  onClick,
  disabled,
}: {
  kind: PunchKind;
  time: string | null;
  isNext: boolean;
  onClick: () => void;
  disabled: boolean;
}) {
  const done = time !== null;
  const base =
    'flex flex-col items-start gap-1 rounded-lg border px-4 py-3 text-left transition focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40';
  const variant = done
    ? 'border-green-200 bg-green-50'
    : isNext
      ? 'border-[var(--accent)] bg-[color:var(--accent)]/5 hover:bg-[color:var(--accent)]/10'
      : 'border-[var(--border)] bg-white';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={`${PUNCH_LABEL[kind]} ${done ? `at ${formatTime(time)}` : isNext ? '(tap to punch)' : ''}`}
      className={`${base} ${variant} disabled:hover:bg-inherit`}
    >
      <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)]">
        {PUNCH_ICON[kind]}
        {PUNCH_LABEL[kind]}
      </span>
      <span className="text-lg font-semibold tabular-nums">
        {done ? formatTime(time) : '—'}
      </span>
      {isNext && !done ? (
        <span className="rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white">
          Next
        </span>
      ) : null}
    </button>
  );
}
