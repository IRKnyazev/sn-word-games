# Contributing

Thanks for wanting to help! This project is finished and maintained on a
best-effort basis. Bug reports with a log and small, focused pull requests
are the most likely to be picked up. Forks are welcome.

## Reporting a bug

Open a [bug report](https://github.com/IRKnyazev/sn-word-games/issues/new?template=bug_report.yml)
and **attach the plugin's `log.txt`**. The README's
[Reporting a problem](README.md#reporting-a-problem) section says where to
find it. Read it first: issues are public.

## Ground rules

These keep the project safe to share publicly. Please follow them in code,
tests, docs, issues and pull requests.

- **No puzzle content in the repository.** Don't commit NYT or Minute
  Cryptic puzzles, clues, answers, feeds, word lists, screenshots of them,
  or captured network traffic (HAR files, proxy logs). Tests use invented
  puzzles. See `__tests__/helpers/` for builders.
- **The log never holds answers, clue or hint text, or document names.**
  It may hold what was read from the player's own ink, and counts. Several
  tests check this. Keep them passing, and add one when you log something
  new.
- **No secrets and no accounts.** The plugin never logs in and sends no
  cookies or tokens. Don't add a feature that needs the player's
  credentials.
- **Only the publishers' own hosts.** Requests go to `www.nytimes.com`,
  `static01.nyt.com` and `www.minutecryptic.com`. An answer redirected to
  another host is never used.

## Development

```bash
npm ci
```

```bash
npm run check
```

`npm run check` runs ESLint, TypeScript and Jest. CI also runs:

```bash
npm run render-templates -- --check
```

That check fails if the embedded pictures are stale. After changing
anything in `src/layout/` or `src/render/`, run `npm run render-templates`
and commit the result. Format with Prettier (`npx prettier --write src
__tests__`).

- Code that touches the Supernote SDK or the file system belongs in
  `src/sdk/device.ts`. Everything else uses the interfaces in
  `src/sdk/types.ts`, so it can be tested with the fakes in
  `__tests__/helpers/fakes.ts`.
- Every pull request builds a `.snplg` in GitHub Actions (Artifacts on the
  run's page). If you can, try it on a Manta and say what you tested.
  [docs/FINAL-TEST-PLAN.md](docs/FINAL-TEST-PLAN.md) lists the on-device
  checks.
- Record the why of any non-obvious choice in
  [docs/DECISIONS.md](docs/DECISIONS.md) (newest first).
- [docs/SUPERNOTE-PLUGIN-GUIDE.md](docs/SUPERNOTE-PLUGIN-GUIDE.md) explains
  the SDK's surprises. Read it before changing how the plugin reads ink or
  writes to the page.

## Releasing (maintainers)

1. Set the new `version` in `package.json` (and `package-lock.json`).
2. Merge to `main`.
3. Tag the commit `v<version>`, e.g. `v1.0.1`, and push the tag.

CI checks that the tag matches `package.json` and publishes a GitHub
Release with `SupernotePuzzles.snplg` attached.

By contributing, you agree that your contributions are licensed under the
[MIT License](LICENSE).
