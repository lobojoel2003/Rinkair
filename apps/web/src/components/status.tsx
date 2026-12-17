import { packOrDefault } from '@rinkair/rules';
import { LEVEL_TEXT, countdown, date, relative, time } from '../lib/format';
import { Link } from '../lib/router';
import type { Check, Occurrence, PlannedCheckWithStatus, RinkDto, WeekCompliance } from '../types';
import { Icon } from './icons';
import { LEVEL_ICON } from './ui';

const machineWord = (m: string) => (m === 'edger' ? 'edging' : 'resurfacing');

export function ReadingHero({
  check,
  rink,
  now,
}: {
  check: Check | null;
  rink: RinkDto;
  now: number;
}) {
  if (!check) {
    return (
      <section class="hero level-none" aria-label="Latest reading">
        <Icon name="air" class="big" />
        <div>
          <h2>No readings yet</h2>
          <p>Record the first check after your next resurfacing.</p>
        </div>
      </section>
    );
  }
  const stale = now - Date.parse(check.takenAt) > 7 * 86400_000;
  return (
    <Link
      href={`/rinks/${rink.id}/checks/${check.id}`}
      class={`hero level-${check.level}`}
      style="text-decoration:none"
      aria-label={`Latest reading: ${LEVEL_TEXT[check.level].label}`}
    >
      <Icon name={LEVEL_ICON[check.level]} class="big" />
      <div style="flex:1">
        <div
          class="kicker"
          style="opacity:.85;font-weight:700;font-size:.78rem;text-transform:uppercase;letter-spacing:.06em"
        >
          Latest reading{stale ? ' · out of date' : ''}
        </div>
        <h2>{LEVEL_TEXT[check.level].label}</h2>
        <div class="values">
          <div>
            <b>{check.coMax ?? '–'}</b>
            <span>ppm CO</span>
          </div>
          <div>
            <b>{check.no2Max ?? '–'}</b>
            <span>ppm NO₂</span>
          </div>
        </div>
        <p style="margin-top:8px;font-size:.92rem">
          {relative(check.takenAt, now)} · {check.testerName}
          {check.minutesAfter !== null && check.resurfacingAt
            ? ` · ${check.minutesAfter} min after the ${time(check.resurfacingAt, rink.timezone)} ${machineWord(check.resurfacingMachine ?? 'resurfacer')}`
            : ''}
        </p>
      </div>
    </Link>
  );
}

export function NextCheckCard({
  next,
  rink,
  now,
}: {
  next: PlannedCheckWithStatus | null;
  rink: RinkDto;
  now: number;
}) {
  const pack = packOrDefault(rink.rulePack);
  if (!next) {
    return (
      <section class="card">
        <div class="kicker">Next check</div>
        <h2 style="margin:6px 0">Nothing planned</h2>
        <p class="muted">Add resurfacing times so Rinkair can tell you when to test.</p>
        <Link href={`/rinks/${rink.id}/schedule`} class="btn btn-secondary" style="margin-top:12px">
          <Icon name="calendar" /> Set up the schedule
        </Link>
      </section>
    );
  }
  const due = Date.parse(next.dueAt);
  const end = Date.parse(next.windowEndAt);
  const isDue = next.status === 'due' || (now >= due && now <= end);
  const today =
    date(next.dueAt, rink.timezone) === date(new Date(now).toISOString(), rink.timezone);
  return (
    <section class={`card ${isDue ? 'soft-amber' : ''}`} aria-live="polite">
      <div class="row between">
        <div class="kicker">{isDue ? 'Check due now' : 'Next check'}</div>
        {isDue ? (
          <span class="chip warn">Window closes {time(next.windowEndAt, rink.timezone)}</span>
        ) : null}
      </div>
      <div class="row between" style="margin:8px 0;align-items:flex-end">
        <div>
          <div class="countdown">
            {isDue
              ? countdown(end - now)
              : due - now < 6 * 3600_000
                ? countdown(due - now)
                : time(next.dueAt, rink.timezone)}
          </div>
          <small>
            {isDue
              ? 'left in the window'
              : due - now < 6 * 3600_000
                ? `until ${time(next.dueAt, rink.timezone)}`
                : today
                  ? 'today'
                  : date(next.dueAt, rink.timezone)}
          </small>
        </div>
        <Icon name="clock" class="list-icon" />
      </div>
      <p>
        <strong>
          {pack.schedule.minutesAfterResurfacing} min after the{' '}
          {time(next.resurfacingAt, rink.timezone)} {machineWord(next.machine)}
        </strong>
        {next.label ? ` · ${next.label}` : ''}
      </p>
      <p class="muted" style="margin-top:2px">
        {next.reason}.{' '}
        {rink.locations.length > 1
          ? `${rink.locations.length} sampling points.`
          : pack.schedule.locations.guidance}
      </p>
      <Link
        href={`/rinks/${rink.id}/record?resurfacing=${encodeURIComponent(next.resurfacingAt)}`}
        class={`btn btn-block ${isDue ? '' : 'btn-secondary'}`}
        style="margin-top:14px"
      >
        <Icon name="plus" /> {isDue ? 'Record this check' : 'Record a check'}
      </Link>
    </section>
  );
}

export function TodayTimeline({
  occurrences,
  planned,
  rink,
  now,
}: {
  occurrences: Occurrence[];
  planned: PlannedCheckWithStatus[];
  rink: RinkDto;
  now: number;
}) {
  if (occurrences.length === 0) return <p class="muted">No resurfacing scheduled today.</p>;
  return (
    <ol class="timeline">
      {occurrences.map((o) => {
        const p = planned.find((x) => x.resurfacingAt === o.at);
        const past = Date.parse(o.at) < now;
        const dot = p
          ? p.status === 'done'
            ? 'done'
            : p.status === 'missed'
              ? 'missed'
              : 'check'
          : '';
        return (
          <li>
            <span class="t">{time(o.at, rink.timezone)}</span>
            <span class={`dot ${dot} ${past && !p ? 'past' : ''}`} />
            <span class="what">
              {o.machine === 'edger' ? 'Edging' : 'Resurfacing'}
              {o.label ? ` · ${o.label}` : ''}
              {p ? (
                <small>
                  {p.status === 'done' ? (
                    <Link href={`/rinks/${rink.id}/checks/${p.checkId}`}>
                      Checked ✓ {p.checkLevel ? LEVEL_TEXT[p.checkLevel].short.toLowerCase() : ''}
                    </Link>
                  ) : p.status === 'missed' ? (
                    <span style="color:var(--red);font-weight:600">
                      Check missed ({p.dueLocalTime})
                    </span>
                  ) : p.status === 'due' ? (
                    <strong>Check due now</strong>
                  ) : (
                    <>Check at {time(p.dueAt, rink.timezone)}</>
                  )}
                </small>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const STATUS: Record<WeekCompliance['status'], { label: string; cls: string }> = {
  met: { label: 'Requirements met', cls: 'ok' },
  'in-progress': { label: 'In progress', cls: 'warn' },
  short: { label: 'Short', cls: 'bad' },
  'no-ice': { label: 'No ice', cls: '' },
};

export function ComplianceChips({ week, compact }: { week: WeekCompliance; compact?: boolean }) {
  const s = STATUS[week.status];
  if (compact) return <span class={`chip ${s.cls}`}>{s.label}</span>;
  const pct =
    week.required > 0 ? Math.min(100, Math.round((week.completed / week.required) * 100)) : 100;
  return (
    <div class="stack" style="gap:10px">
      <div class="row between">
        <strong class="num">
          {week.completed} of {week.required} checks
        </strong>
        <span class={`chip ${s.cls}`}>{s.label}</span>
      </div>
      <div
        class="progress"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <i style={`width:${pct}%`} />
      </div>
      <div class="row">
        {week.weekendRequired > 0 ? (
          <span class={`chip ${week.weekendDone >= week.weekendRequired ? 'ok' : ''}`}>
            Weekend {week.weekendDone}/{week.weekendRequired}
          </span>
        ) : null}
        {week.weekdayRequired > 0 ? (
          <span class={`chip ${week.weekdayDone >= week.weekdayRequired ? 'ok' : ''}`}>
            Weekday {week.weekdayDone}/{week.weekdayRequired}
          </span>
        ) : null}
        {week.edgerRequired > 0 ? (
          <span class={`chip ${week.edgerDone >= week.edgerRequired ? 'ok' : ''}`}>
            Edger {week.edgerDone}/{week.edgerRequired}
          </span>
        ) : null}
      </div>
      {week.issues.length > 0 && week.status !== 'in-progress' ? (
        <ul class="muted" style="margin:0;padding-left:20px">
          {week.issues.map((i) => (
            <li>{i}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
