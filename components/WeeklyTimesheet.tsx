'use client';

import { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
} from 'lucide-react';
import type { TimeLogEntry } from '@/lib/storage';
import {
  computeWeekRange,
  diffMinutes,
  deriveDayState,
  formatHours,
  formatRangeDay,
  formatTime,
  groupLogsByDate,
  iso,
  weekdayLabel,
} from '@/lib/time';

/**
 * Mon–Sun weekly timesheet, navigable backwards through history (the
 * future-week button is hidden once you reach the current week).
 * Driven entirely by the supplied `logs` array (already filtered by
 * user up-stream).
 */
export function WeeklyTimesheet({ logs }: { logs: TimeLogEntry[] }) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [expanded, setExpanded] = useState(true);
  const range = useMemo(
    () => computeWeekRange(new Date(), weekOffset),
    [weekOffset],
  );
  const inRange = useMemo(
    () =>
      logs.filter(
        (log) => log.logDate >= range.fromDate && log.logDate <= range.toDate,
      ),
    [logs, range.fromDate, range.toDate],
  );
  const grouped = useMemo(() => groupLogsByDate(inRange), [inRange]);
  const todayIso = iso(new Date());
  const isCurrentWeek = weekOffset === 0;
  const rangeLabel = `${formatRangeDay(range.days[0])} – ${formatRangeDay(
    range.days[6],
  )}`;

  const summary = useMemo(() => {
    let totalMinutes = 0;
    let daysWithLogs = 0;
    for (const day of range.days) {
      const rows = grouped.get(iso(day)) ?? [];
      if (rows.length === 0) continue;
      daysWithLogs += 1;
      const state = deriveDayState(rows);
      totalMinutes +=
        diffMinutes(state.timeIn, state.lunchOut) +
        diffMinutes(state.lunchIn, state.clockOut);
    }
    return { totalMinutes, daysWithLogs };
  }, [grouped, range.days]);

  return (
    <section className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-black/5">
      <header className="border-b border-[var(--border)]">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex w-full items-start justify-between gap-3 px-5 py-4 text-left hover:bg-[var(--surface-hover)]"
        >
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <CalendarDays
                className="h-4 w-4 text-[var(--accent)]"
                aria-hidden
              />
              Weekly timesheet
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {rangeLabel} · {summary.daysWithLogs}{' '}
              {summary.daysWithLogs === 1 ? 'day' : 'days'} logged ·{' '}
              {summary.totalMinutes > 0
                ? formatHours(summary.totalMinutes)
                : '0h 00m'}{' '}
              total
            </p>
          </div>
          <span
            aria-hidden
            className="mt-1 inline-flex h-6 w-6 items-center justify-center text-[var(--text-muted)]"
          >
            {expanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </span>
        </button>
      </header>

      {expanded ? (
        <div>
          <div className="flex items-center justify-between gap-2 px-5 pb-3 pt-3 text-xs text-[var(--text-muted)]">
            <span>
              Monday – Sunday · times shown in your local timezone.
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous week"
                onClick={() => setWeekOffset((o) => o - 1)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] hover:bg-[var(--surface-hover)]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              {!isCurrentWeek ? (
                <button
                  type="button"
                  onClick={() => setWeekOffset(0)}
                  className="inline-flex h-8 items-center rounded-md border border-[var(--border)] px-3 text-xs hover:bg-[var(--surface-hover)]"
                >
                  This week
                </button>
              ) : null}
              <button
                type="button"
                aria-label="Next week"
                onClick={() => setWeekOffset((o) => o + 1)}
                disabled={isCurrentWeek}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] hover:bg-[var(--surface-hover)]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-y border-[var(--border)] bg-[var(--surface-hover)]/60 text-left text-xs uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="px-5 py-2 font-medium">Day</th>
                  <th className="px-3 py-2 font-medium">Time In</th>
                  <th className="px-3 py-2 font-medium">Lunch Out</th>
                  <th className="px-3 py-2 font-medium">Lunch In</th>
                  <th className="px-3 py-2 font-medium">Clock Out</th>
                  <th className="px-5 py-2 text-right font-medium">Hours</th>
                </tr>
              </thead>
              <tbody>
                {range.days.map((day) => {
                  const key = iso(day);
                  const rows = grouped.get(key) ?? [];
                  const state = deriveDayState(rows);
                  const minutes =
                    diffMinutes(state.timeIn, state.lunchOut) +
                    diffMinutes(state.lunchIn, state.clockOut);
                  const isToday = key === todayIso;
                  return (
                    <tr
                      key={key}
                      className={
                        'border-b border-[var(--border)] last:border-b-0 ' +
                        (isToday
                          ? 'bg-[color:var(--accent)]/5 font-medium'
                          : '')
                      }
                    >
                      <td className="px-5 py-2.5">
                        <div className="text-sm">{weekdayLabel(day)}</div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {formatRangeDay(day)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-sm">
                        {formatTime(state.timeIn)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-sm">
                        {formatTime(state.lunchOut)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-sm">
                        {formatTime(state.lunchIn)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-sm">
                        {formatTime(state.clockOut)}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono text-sm">
                        {minutes > 0 ? formatHours(minutes) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </section>
  );
}
