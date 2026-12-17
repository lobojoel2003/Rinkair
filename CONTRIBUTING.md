# Contributing to Rinkair

Thanks for helping rinks keep the air safe. Issues and pull requests are welcome.

## Correcting or adding a rule pack

Rule packs matter more than any code: a wrong number can mean a missed evacuation.

1. Open a [rule correction](https://github.com/lobojoel2003/Rinkair/issues/new?template=rule-correction.yml) with a link to the official text and the exact wording.
2. Packs live in [`packages/rules/src/packs`](packages/rules/src/packs). Every band and step needs a `source`.
3. Bump the pack’s `revision` and `reviewed` date whenever a number or step changes, and add tests in [`packages/rules/test`](packages/rules/test).
4. Rule packs are Apache-2.0; by contributing to them you agree to that license.

## Development

Requirements: Node.js 22.13 or newer (24 recommended) and npm.

```bash
npm ci
```

```bash
npm run dev
```

Before opening a pull request:

```bash
npm run ci
```

`npm run ci` runs lint, typecheck, unit tests and the production build. For end-to-end tests run `npx playwright install chromium` once, then `npm run test:e2e`.

## Conventions

- TypeScript everywhere, strict mode, no `any` outside tests.
- Times are stored as UTC instants; anything shown to people is converted to the rink’s time zone. Calendar dates are `YYYY-MM-DD` strings.
- Records are never deleted: checks are voided with a reason.
- Never edit a released database migration; add a new one to [`apps/server/src/db/migrations.ts`](apps/server/src/db/migrations.ts).
- Plain, specific language in the UI: rink staff read it in a hurry, often wearing gloves.
- Use [Conventional Commits](https://www.conventionalcommits.org) style messages (`feat:`, `fix:`, `docs:` …).

## Releases

Maintainers cut releases with `npm run release:bump -- <version>`, a CHANGELOG entry, and a `v<version>` tag; see the README.

## License

By contributing you agree that your contributions are licensed under the AGPL-3.0-or-later (application) or Apache-2.0 (`packages/rules`).
