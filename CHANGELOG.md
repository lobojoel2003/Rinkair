# Changelog

All notable changes to Rinkair are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.0] - 2026-12-17

The first release of Rinkair: air quality checks for ice rinks with fuel-burning resurfacers.

### Added

- **Rule packs** (`@rinkair/rules`, Apache-2.0) for Massachusetts (105 CMR 675.000), Minnesota (Minn. R. 4620.3900–4620.4700), Rhode Island (216-RICR-50-15-4) and a voluntary-guidance default based on Connecticut DPH guidance. They cover CO and NO₂ limits, duration and consecutive-sample rules, weekly cadence, sampling points, response steps, reopening conditions, follow-up testing, record keeping and meter requirements, with a source for every number.
- **Schedule-driven testing calendar**: weekly resurfacing times, one-off additions and skips, iCalendar (.ics) import with recurrence rules, and a planner that picks the busiest resurfacings, the required weekday and weekend checks, weekly edger checks and follow-ups after a response. Three planning modes: rule minimum, daily, every resurfacing.
- **Recording checks** at any number of sampling points, with live green/amber/red classification, a warning when readings are close to the limit, links to the right resurfacing, meter tracking and timing checks.
- **Bluetooth meters** through Web Bluetooth: the standard Environmental Sensing Service (CO 0x2BD0, NO₂ 0x2BD2, SFLOAT kg/m³ converted to ppm), Nordic UART text meters, and a practice meter.
- **Response checklists** that open on amber or red readings, escalate as readings change, tick the retest step automatically, count down to the next retest and only close when the rule’s reopening condition is met.
- **Public page and door sign**: a QR code links families to the latest reading (no sign-in), with a printable sign and a JSON endpoint.
- **Records**: weekly compliance, history, voiding with reasons, an activity log, CSV export with spreadsheet-formula protection and a printable _Air Quality Record Keeping Log_.
- **Reminders**: Web Push notifications for due checks, retests and high readings, and a private iCalendar feed of planned checks with alerts.
- **Offline support**: installable PWA; checks recorded offline are queued on the device and synced without duplicates.
- **Several rinks per install**, admin and staff roles, meter calibration reminders, demo data and a two-step first-run setup.
- **Operations**: single-file server bundle on Node.js’s built-in SQLite, multi-arch Docker image, health endpoint with version, build number and commit.
- **CI/CD**: lint, typecheck, unit tests on Node 22 and 24, Playwright end-to-end tests, Docker smoke test, CodeQL, Dependabot, and a tag-driven release workflow that publishes archives, checksums, provenance attestations and GHCR images.

[Unreleased]: https://github.com/lobojoel2003/Rinkair/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/lobojoel2003/Rinkair/releases/tag/v1.0.0
