<p align="center">
  <img src="docs/images/logo.svg" alt="Rinkair logo" width="96" height="96">
</p>

<h1 align="center">Rinkair</h1>

<p align="center">
  <strong>Air quality checks for ice rinks with fuel-burning resurfacers.</strong><br>
  Rinkair tells rink staff when to test, records the readings, and shows what to do when they are high.
</p>

<p align="center">
  <a href="https://github.com/lobojoel2003/Rinkair/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/lobojoel2003/Rinkair/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/lobojoel2003/Rinkair/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/lobojoel2003/Rinkair?sort=semver"></a>
  <a href="LICENSE"><img alt="License: AGPL-3.0-or-later" src="https://img.shields.io/badge/license-AGPL--3.0--or--later-blue"></a>
  <a href="packages/rules/LICENSE"><img alt="Rule packs: Apache-2.0" src="https://img.shields.io/badge/rule%20packs-Apache--2.0-2ea44f"></a>
  <img alt="Node.js 22.13 or newer" src="https://img.shields.io/badge/node-%E2%89%A522.13-339933">
  <img alt="Installable PWA" src="https://img.shields.io/badge/PWA-installable-0e6fb8">
</p>

<p align="center">
  <img src="docs/images/dashboard.png" alt="Rinkair dashboard: the latest reading is green, a check is due now, today's resurfacing timeline and this week's progress" width="900">
</p>

---

## Contents

- [Why Rinkair](#why-rinkair)
- [What it does](#what-it-does)
- [Rule packs](#rule-packs)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Bluetooth meters](#bluetooth-meters)
- [Development](#development)
- [Versions, builds and releases](#versions-builds-and-releases)
- [Security and privacy](#security-and-privacy)
- [License](#license)

## Why Rinkair

Ice resurfacers and edgers that burn propane or gasoline can fill an indoor rink with **carbon monoxide (CO)** and **nitrogen dioxide (NO₂)**. Only Massachusetts, Minnesota and Rhode Island require rinks to test the air; elsewhere the guidance is voluntary ([Stateline](https://stateline.org/2024/08/05/ice-rink-fumes-have-sent-kids-to-the-hospital-still-few-states-require-tests/), [ELI](https://www.eli.org/buildings/air-quality-indoor-ice-arenas)).

- The U.S. has about 2,000 indoor rinks. In December 2023, dozens of young players near Buffalo, New York, were taken to hospital after carbon monoxide exposure; similar incidents hit Delaware, Illinois, Ohio and Wisconsin ([Stateline](https://stateline.org/2024/08/05/ice-rink-fumes-have-sent-kids-to-the-hospital-still-few-states-require-tests/)).
- In Alberta, more than 40 children from four teams were treated after one rink exposure, and a medical journal commentary counted at least 11 such events in Canadian arenas ([University of Calgary](https://ucalgary.ca/news/hockey-arena-carbon-monoxide-exposure-prompts-calls-stronger-safety-measures)).
- Minnesota’s rule shows the work involved: readings at least twice a week, including one on Saturday or Sunday, 20 minutes after resurfacing, at the times the resurfacer is used most ([Minn. R. 4620.4510](https://www.revisor.mn.gov/rules/4620.4510/)). Each rink keeps its own log for at least three years.

The record keeping is left to each rink, and in states without rules there is no schedule at all unless the rink makes one. Rinkair makes the schedule from the rink’s own ice times and keeps the log.

## What it does

|                                                                                                                                                                                                                                                                                                           |                                                                                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **The ice schedule drives the testing calendar.** Enter weekly resurfacing times or import the rink’s calendar (.ics). Rinkair plans each check 20 minutes after the right resurfacing: the busiest stretch, the weekend day the rule needs, the weekly edger check, and follow-ups after a high reading. | <img src="docs/images/schedule.png" alt="Weekly resurfacing grid and planned checks" width="440">                                                                                         |
| **Readings turn green, amber or red** against the chosen state’s limits as they are typed in or read from a Bluetooth meter. Rules that depend on time (Minnesota’s five-minute evacuation rule) or on repeated samples (Massachusetts’ six-sample rule) are applied too.                                 | <img src="docs/images/mobile-record.png" alt="Recording a check on a phone with a live green result" width="240">                                                                         |
| **Red opens a checklist:** clear the ice, call the fire department, park the machine, ventilate, notify the health department, retest. Passing retests tick themselves off, and the ice reopens only when the rule’s reopening condition is met.                                                          | <img src="docs/images/mobile-response.png" alt="Red response checklist on a phone" width="240">                                                                                           |
| **A QR code at the door shows families the latest reading.** The public page needs no app or sign-in, never shows an out-of-date green, and Rinkair prints the door sign for you.                                                                                                                         | <img src="docs/images/public-red.png" alt="Public page: ice closed for air quality" width="240"> <img src="docs/images/door-sign.png" alt="Printable door sign with QR code" width="190"> |
| **Records stay ready for the inspector:** weekly compliance, every reading by sampling point, voided entries kept with a reason, CSV export and a printable _Air Quality Record Keeping Log_.                                                                                                             | <img src="docs/images/history.png" alt="History with weekly requirements and checks" width="440">                                                                                         |

More:

- **Works in the basement.** Rinkair is an installable PWA. Checks recorded with no signal are kept on the device and sync when the connection is back (the server ignores duplicates).
- **Reminders.** Web Push notifications when a check or a retest is due and when someone records an amber or red reading, plus a private calendar feed (Google, Outlook, Apple) with alerts.
- **Several rinks, one install.** Each rink has its own schedule, rule pack, sampling points, public page and feed.
- **People and roles.** Admins manage rinks and people; staff record checks and run responses. Sessions are HttpOnly cookies, passwords are hashed with scrypt, and every change goes to an activity log.
- **Meters and calibration.** Track each meter’s calibration date and get reminders before it is due.
- **Self-contained.** One Node.js process with SQLite: no database server, no external services.

<p align="center">
  <img src="docs/images/mobile-dashboard.png" alt="Dashboard on a phone" width="240">
  <img src="docs/images/public-green.png" alt="Public page: air quality within limits" width="240">
  <img src="docs/images/mobile-response.png" alt="Response checklist on a phone" width="240">
</p>

<details>
<summary><strong>More screenshots</strong></summary>

<p>
  <img src="docs/images/response.png" alt="Response checklist on a computer, with retest countdown and steps" width="900"><br>
  <img src="docs/images/report.png" alt="Printable Air Quality Record Keeping Log" width="900"><br>
  <img src="docs/images/rule-pack.png" alt="Minnesota rule pack: limits, timing and sources" width="900">
</p>

</details>

## Rule packs

Rule packs encode each jurisdiction’s limits, cadence and response steps, with a source for every number. They live in [`packages/rules`](packages/rules) under the **Apache-2.0** license so other projects can use them.

| Pack                         | Source                                                                                                                                                         | Checks a week                                                | Corrective action                                                                     | Evacuation                                                                                            |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Massachusetts                | [105 CMR 675.000](https://www.mass.gov/regulations/105-CMR-67500-state-sanitary-code-chapter-xi-requirements-to-maintain-air-quality-in-indoor-skating-rinks)  | 3: 2 weekdays, 1 weekend (every resurfacing if fewer than 4) | CO > 30 ppm, NO₂ > 0.5 ppm; notify above 60 ppm / 1.0 ppm or after 6 samples in a row | CO > 125 ppm, NO₂ > 2.0 ppm                                                                           |
| Minnesota                    | [Minn. R. 4620.3900–4620.4700](https://www.revisor.mn.gov/rules/4620/)                                                                                         | 2, one on Saturday or Sunday; edger weekly                   | CO > 20 ppm, NO₂ > 0.3 ppm                                                            | CO > 83 ppm or NO₂ > 2.0 ppm for more than 5 min; also after 1 h above 40 / 0.6 or 2 h above 20 / 0.3 |
| Rhode Island                 | [216-RICR-50-15-4](https://rules.sos.ri.gov/regulations/part/216-50-15-4)                                                                                      | 3: 2 weekdays, 1 weekend; edger weekly                       | CO > 30 ppm, NO₂ > 0.5 ppm; phone RIDOH after 1 h                                     | CO ≥ 85 ppm, NO₂ ≥ 2 ppm                                                                              |
| Voluntary guidance (default) | [Connecticut DPH](https://portal.ct.gov/-/media/Departments-and-Agencies/DPH/dph/environmental_health/eoha/pdf/IceRinkGuidancepdf.pdf) with Minnesota’s levels | 2, one on a weekend day; edger weekly                        | CO > 20 ppm, NO₂ > 0.3 ppm                                                            | CO > 83 ppm, NO₂ > 2 ppm                                                                              |

All checks are due **20 minutes after resurfacing**. **Green** is at or below the corrective level, **amber** means corrective action (ventilate, park the machine, retest) and **red** means clear the ice. Each pack also lists the record keeping, reporting deadlines, meter requirements and exemptions (for example, electric-only equipment), and the app shows them under **More → Rule packs**.

> [!IMPORTANT]
> Rule packs are a plain-language reading of public texts, reviewed on 17 December 2026. They are **not legal advice**: the official regulation and your health department have the final word. Found a mistake or a new rule? [Open a rule correction](https://github.com/lobojoel2003/Rinkair/issues/new?template=rule-correction.yml).

## Quick start

### Docker

```bash
docker run -d --name rinkair -p 8080:8080 -v rinkair-data:/data \
  -e RINKAIR_PUBLIC_URL=http://localhost:8080 \
  ghcr.io/lobojoel2003/rinkair:latest
```

Open <http://localhost:8080> and follow the two-step setup (your admin account, then your rink). Images are published for `linux/amd64` and `linux/arm64`, tagged `latest`, `1`, `1.0` and `1.0.0`.

Or use [`docker-compose.yml`](docker-compose.yml):

```bash
docker compose up -d
```

### Release archive (Node.js 22.13 or newer)

Download `rinkair-<version>.tar.gz` from the [latest release](https://github.com/lobojoel2003/Rinkair/releases/latest), check it against `SHA256SUMS`, then:

```bash
tar -xzf rinkair-1.0.0.tar.gz && cd rinkair-1.0.0
```

```bash
node --disable-warning=ExperimentalWarning server.mjs
```

The archive is self-contained: no `npm install` needed.

### Try the demo

```bash
docker run --rm -p 8080:8080 -e RINKAIR_DEMO=1 ghcr.io/lobojoel2003/rinkair:latest
```

Sign in as `demo@rinkair.app` / `rinkair-demo`: two rinks under Minnesota rules with eight weeks of history, including an amber and a red response.

### Put it on the internet

Run Rinkair behind HTTPS (for example Caddy, nginx or a tunnel) so phones can install it, use Bluetooth and receive notifications. Set `RINKAIR_PUBLIC_URL` to the HTTPS address and `RINKAIR_TRUST_PROXY=1`. Back up the `/data` volume: it holds the SQLite database (`rinkair.db`).

## Configuration

All settings are environment variables; see [`.env.example`](.env.example).

| Variable                | Default                        | Purpose                                                  |
| ----------------------- | ------------------------------ | -------------------------------------------------------- |
| `PORT` / `HOST`         | `8080` / `0.0.0.0`             | Where the server listens                                 |
| `RINKAIR_DATA_DIR`      | `./data` (`/data` in Docker)   | Folder for `rinkair.db`                                  |
| `RINKAIR_DATABASE`      | `$RINKAIR_DATA_DIR/rinkair.db` | Full database path (`:memory:` for tests)                |
| `RINKAIR_PUBLIC_URL`    | taken from the request         | Public address used in QR codes, feeds and notifications |
| `RINKAIR_TRUST_PROXY`   | `0`                            | Trust `X-Forwarded-*` headers from a reverse proxy       |
| `RINKAIR_SESSION_DAYS`  | `30`                           | How long a sign-in lasts                                 |
| `RINKAIR_VAPID_SUBJECT` | public URL or a placeholder    | Contact sent to push services (`mailto:` or `https:`)    |
| `RINKAIR_SCHEDULER`     | `1`                            | Send due-check and retest reminders                      |
| `RINKAIR_DEMO`          | `0`                            | Load demo data into an empty database                    |

Web Push keys are generated on first start and stored in the database.

## Bluetooth meters

Rinkair reads meters through Web Bluetooth (Chrome or Edge on Android, ChromeOS, Windows and macOS; iOS Safari does not support it, so iPhone users type readings in):

- **Standard gas sensors**: the Bluetooth SIG Environmental Sensing Service (`0x181A`) with _Carbon Monoxide Concentration_ (`0x2BD0`) and _Nitrogen Dioxide Concentration_ (`0x2BD2`). Values are IEEE 11073 SFLOAT in kg/m³ and are converted to ppm at 25 °C.
- **Text meters (UART)**: devices or bridges that send lines such as `CO=12 NO2=0.15`, `co: 9 ppm, no2: 150 ppb` or `{"co":12,"no2":0.15}` over the Nordic UART Service. A small ESP32 bridge can connect almost any meter with a serial output.
- **Practice meter**: a simulator for training (demo installs, or add `?simulator` to the record page).

Adapters live in [`apps/web/src/bluetooth`](apps/web/src/bluetooth); new ones are welcome.

## Development

```bash
npm ci
```

```bash
npm run dev
```

`npm run dev` starts the API on port 8080 (with demo data) and the Vite dev server on <http://localhost:5173>.

| Command               | What it does                                                                            |
| --------------------- | --------------------------------------------------------------------------------------- |
| `npm test`            | Unit and API tests (Vitest)                                                             |
| `npm run test:e2e`    | End-to-end tests in Chromium, desktop and phone (Playwright; run `npm run build` first) |
| `npm run lint`        | ESLint and Prettier                                                                     |
| `npm run typecheck`   | TypeScript, every package                                                               |
| `npm run build`       | Builds the PWA into `dist/public` and bundles the server into `dist/server.mjs`         |
| `npm run demo`        | Builds if needed and starts a demo install                                              |
| `npm run screenshots` | Regenerates the images in `docs/images`                                                 |

```text
packages/rules   Rule packs and classification (Apache-2.0, no dependencies)
packages/core    Scheduling engine: time zones, resurfacing expansion, check planning, compliance, iCalendar, CSV
apps/server      Hono API on Node's built-in SQLite; public page, QR codes, calendar feed, reminders
apps/web         Preact + Vite PWA: dashboard, recording, Bluetooth, checklists, schedule, history
e2e              Playwright tests
scripts          Dev, demo, screenshots, icons and release helpers
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for conventions and how to propose a rule pack.

## Versions, builds and releases

- **Versions** follow [Semantic Versioning](https://semver.org). All packages share one version, set with `npm run release:bump -- <version>`; [CHANGELOG.md](CHANGELOG.md) records each release.
- **Build numbers** are the commit count of the released commit (`git rev-list --count`), so they only ever go up. The app shows `version · build · commit` under **More → About**, and `/api/health` returns them for monitoring.
- **CI** ([`ci.yml`](.github/workflows/ci.yml)) runs on every push and pull request: lint, typecheck, unit tests on Node 22 and 24 with coverage, the production build with release archives, Playwright end-to-end tests, and a Docker build with a container smoke test. [CodeQL](.github/workflows/codeql.yml) scans the code weekly and on every change.
- **Releases** ([`release.yml`](.github/workflows/release.yml)) run when a `v*.*.*` tag is pushed. The workflow checks the tag matches the version, runs the full test suite, builds the archives (`.tar.gz`, `.zip`, the `@rinkair/rules` npm tarball and `SHA256SUMS`) with build provenance attestations, publishes multi-arch images to GHCR with an SBOM, and creates the GitHub release from the changelog.

To cut a release:

```bash
npm run release:bump -- 1.1.0
```

Fill in the new CHANGELOG section, commit, then tag and push:

```bash
git tag -a v1.1.0 -m "Rinkair v1.1.0" && git push origin main v1.1.0
```

## Security and privacy

- Rinkair stores only what the rink enters: staff names and emails, schedules and readings. The public page shows the latest reading and whether a response is open, never who took it.
- Passwords are hashed with scrypt; sessions are random tokens stored hashed; sign-in attempts are rate limited; cross-origin writes are refused; responses carry a strict Content Security Policy.
- Readings are never deleted: mistakes are voided with a reason so the log stays trustworthy.

Please report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## License

- The Rinkair application is free software under the **GNU Affero General Public License v3.0 or later** ([LICENSE](LICENSE)). If you run a modified version for others, you must offer them its source.
- The rule packs in [`packages/rules`](packages/rules) are under the **Apache License 2.0**.
- Third-party notices for bundled dependencies ship in every release as `THIRD_PARTY_NOTICES.md`.

Rinkair helps rinks follow their air quality rules. It does not replace those rules, a meter manufacturer’s instructions or advice from your health department. If anyone feels unwell at the rink, get them to fresh air and call 911.
