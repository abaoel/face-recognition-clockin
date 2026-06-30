import type { PunchKind, TimeLogEntry } from './storage';

/** Local-date `YYYY-MM-DD` (NOT UTC). */
export function iso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** `HH:MM` from an ISO timestamp; `'—'` when null. */
export function formatTime(value: string | null | undefined): string {
  if (!value) return '—';
  return new Date(value).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Minutes between two ISO timestamps; 0 when either side is missing. */
export function diffMinutes(
  start: string | null | undefined,
  end: string | null | undefined,
): number {
  if (!start || !end) return 0;
  const ms = new Date(end).getTime() - new Date(start).getTime();
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.round(ms / 60_000);
}

/** `Hh MMm` (e.g. `4h 35m`). */
export function formatHours(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function weekdayLabel(d: Date): string {
  return d.toLocaleDateString([], { weekday: 'short' });
}

export function formatRangeDay(d: Date): string {
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export interface WeekRange {
  fromDate: string;
  toDate: string;
  days: Date[];
}

/** Monday → Sunday window containing `anchor`, shifted by `offset` weeks. */
export function computeWeekRange(anchor: Date, offset: number): WeekRange {
  const dow = (anchor.getDay() + 6) % 7;
  const monday = new Date(
    anchor.getFullYear(),
    anchor.getMonth(),
    anchor.getDate() - dow + offset * 7,
  );
  const days: Date[] = [];
  for (let i = 0; i < 7; i += 1) {
    days.push(
      new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i),
    );
  }
  return {
    fromDate: iso(days[0]),
    toDate: iso(days[6]),
    days,
  };
}

/* -------------------------------------------------------------------------- */
/* Day state — derived from today's logs                                       */
/* -------------------------------------------------------------------------- */

export const PUNCH_LABEL: Record<PunchKind, string> = {
  TIME_IN: 'Time In',
  LUNCH_OUT: 'Lunch Out',
  LUNCH_IN: 'Lunch In',
  CLOCK_OUT: 'Clock Out',
};

export interface DayState {
  next: PunchKind | null;
  timeIn: string | null;
  lunchOut: string | null;
  lunchIn: string | null;
  clockOut: string | null;
}

const ORDER: PunchKind[] = ['TIME_IN', 'LUNCH_OUT', 'LUNCH_IN', 'CLOCK_OUT'];

/**
 * Derive the four-point day state from a (possibly unordered) list of
 * today's punches for one user. Out-of-sequence entries are ignored
 * for "next" calculation but still surface their timestamp.
 */
export function deriveDayState(todays: TimeLogEntry[]): DayState {
  const byKind: Partial<Record<PunchKind, string>> = {};
  for (const log of todays) {
    // First write wins so the displayed timestamp is the original
    // punch, not any later override.
    if (!byKind[log.kind]) byKind[log.kind] = log.timestamp;
  }
  let next: PunchKind | null = null;
  for (const kind of ORDER) {
    if (!byKind[kind]) {
      next = kind;
      break;
    }
  }
  return {
    next,
    timeIn: byKind.TIME_IN ?? null,
    lunchOut: byKind.LUNCH_OUT ?? null,
    lunchIn: byKind.LUNCH_IN ?? null,
    clockOut: byKind.CLOCK_OUT ?? null,
  };
}

/** Group entries by their local `logDate`. */
export function groupLogsByDate(
  logs: TimeLogEntry[],
): Map<string, TimeLogEntry[]> {
  const map = new Map<string, TimeLogEntry[]>();
  for (const row of logs) {
    const bucket = map.get(row.logDate);
    if (bucket) bucket.push(row);
    else map.set(row.logDate, [row]);
  }
  return map;
}

/**
 * Worked minutes for a day = (LunchOut − TimeIn) + (ClockOut − LunchIn).
 * Returns 0 when any of the bracketing punches is missing for either
 * half-day.
 */
export function workedMinutesForDay(dayLogs: TimeLogEntry[]): number {
  const state = deriveDayState(dayLogs);
  return (
    diffMinutes(state.timeIn, state.lunchOut) +
    diffMinutes(state.lunchIn, state.clockOut)
  );
}
