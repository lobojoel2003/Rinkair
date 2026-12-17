import { packOrDefault } from '@rinkair/rules';
import { Icon } from '../components/icons';
import { ComplianceChips, NextCheckCard, ReadingHero, TodayTimeline } from '../components/status';
import { ErrorBox, Spinner } from '../components/ui';
import { useRink } from '../context';
import { countdown, time } from '../lib/format';
import { useApi, useNow, useTitle } from '../lib/hooks';
import { Link } from '../lib/router';
import type { Dashboard } from '../types';

export function DashboardPage() {
  const rink = useRink();
  useTitle(rink.name);
  const now = useNow(1000);
  const { data, error, reload } = useApi<Dashboard>(`/rinks/${rink.id}/dashboard`, 30_000);
  const pack = packOrDefault(rink.rulePack);
  if (error && !data) return <ErrorBox error={error} onRetry={() => void reload()} />;
  if (!data) return <Spinner />;
  const incident = data.openIncident;

  return (
    <div class="stack">
      <div class="page-head">
        <div>
          <h1>{rink.name}</h1>
          <p>
            {rink.facility ? `${rink.facility} · ` : ''}
            <Link href={`/rules/${pack.id}`}>{pack.name}</Link>
          </p>
        </div>
        <Link href={`/rinks/${rink.id}/record`} class="btn no-print">
          <Icon name="plus" /> Record a check
        </Link>
      </div>

      {incident ? (
        <Link
          href={`/rinks/${rink.id}/incidents/${incident.id}`}
          class={`banner level-${incident.level}`}
        >
          <Icon name={incident.level === 'red' ? 'alarm' : 'warning'} />
          <span class="grow">
            {incident.level === 'red'
              ? 'Ice closed: air quality response open'
              : 'Corrective action in progress'}
            <small>
              {incident.outstanding.length} step{incident.outstanding.length === 1 ? '' : 's'} left
              {incident.retestDueAt
                ? Date.parse(incident.retestDueAt) > now
                  ? ` · retest due in ${countdown(Date.parse(incident.retestDueAt) - now)} (${time(incident.retestDueAt, rink.timezone)})`
                  : ' · retest due now'
                : ''}
            </small>
          </span>
          <Icon name="chevron" />
        </Link>
      ) : null}

      {rink.electricOnly ? (
        <div class="note">
          This rink’s ice equipment is electric.{' '}
          {pack.exemptions[0] ?? 'Check whether testing is still required.'}
        </div>
      ) : null}

      <div class="grid-2">
        <ReadingHero check={data.latestCheck} rink={rink} now={now} />
        <NextCheckCard next={data.next} rink={rink} now={now} />
      </div>

      <div class="grid-2">
        <section class="card">
          <header>
            <h2>Today</h2>
            <Link href={`/rinks/${rink.id}/schedule`} class="btn-ghost btn-small">
              Schedule
            </Link>
          </header>
          <TodayTimeline
            occurrences={data.todayResurfacings}
            planned={data.todayPlan}
            rink={rink}
            now={now}
          />
        </section>
        <section class="card">
          <header>
            <h2>This week</h2>
            <Link href={`/rinks/${rink.id}/history`} class="btn-ghost btn-small">
              History
            </Link>
          </header>
          <ComplianceChips week={data.week} />
          <p class="muted" style="margin-top:12px">
            {pack.schedule.summary}
          </p>
          <div class="divider" />
          <div class="row between">
            <span class="muted">Last week</span>
            <ComplianceChips week={data.lastWeek} compact />
          </div>
        </section>
      </div>

      {data.instruments.length > 0 ? (
        <section class="card">
          <h2>Meters need calibration</h2>
          <ul class="list">
            {data.instruments.map((i) => (
              <li>
                <Icon name="meter" class="list-icon" />
                <span style="flex:1">
                  <strong>{i.name}</strong>
                  <br />
                  <small>
                    {i.calibrationStatus === 'overdue'
                      ? 'Calibration overdue since'
                      : 'Calibration due'}{' '}
                    {i.calibrationDueOn}
                  </small>
                </span>
                <span class={`chip ${i.calibrationStatus === 'overdue' ? 'bad' : 'warn'}`}>
                  {i.calibrationStatus === 'overdue' ? 'Overdue' : 'Due soon'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data.hints.length > 0 ? (
        <section class="card">
          <h2>Finish setting up</h2>
          <ul class="list">
            {data.hints.includes('schedule') ? (
              <li>
                <Link href={`/rinks/${rink.id}/schedule`} class="rowlink">
                  <Icon name="calendar" />
                  <span style="flex:1">
                    <strong>Add your resurfacing times</strong>
                    <br />
                    <small>
                      Rinkair plans checks from your ice schedule. Add weekly times or import a
                      calendar.
                    </small>
                  </span>
                  <Icon name="chevron" />
                </Link>
              </li>
            ) : null}
            {data.hints.includes('instrument') ? (
              <li>
                <Link href="/settings#instruments" class="rowlink">
                  <Icon name="meter" />
                  <span style="flex:1">
                    <strong>Add your gas meter</strong>
                    <br />
                    <small>
                      Records which meter took each reading and reminds you about calibration.
                    </small>
                  </span>
                  <Icon name="chevron" />
                </Link>
              </li>
            ) : null}
          </ul>
        </section>
      ) : null}

      {data.timingNotes.length > 0 ? (
        <details class="card">
          <summary style="font-weight:700;cursor:pointer">Rule reminders</summary>
          <ul style="margin:10px 0 0;padding-left:20px" class="muted">
            {data.timingNotes.map((n) => (
              <li>{n}</li>
            ))}
            <li>{pack.schedule.locations.guidance}</li>
          </ul>
        </details>
      ) : null}
    </div>
  );
}
