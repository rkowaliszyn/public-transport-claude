# Project context and migration status

Last updated: 2026-12-16 (evening). Read this first, then `docs/HANDOFF-original-session.md` (technical details of the app, written 2026-12-02 when GitLab `sandbox` was still the source of truth; its "blueprint / Synchronizacja" parts are OBSOLETE).

## Decision (owner requirement)
- **This GitHub repo (`rkowaliszyn/public-transport-claude`, branch `main`) is the single source of truth for the app and its source code.**
- The app is moved OUT of the private GitLab repo (`gitlab.com/rkrawczyszyn/sandbox`, `apps/public-transport/`) and stays here until the `@claude` bot has made it solid and usable. Do not sync changes back to GitLab; do not recreate the app there.

## Migration status
| Item | Status |
|---|---|
| `app/`, `tools/`, `deploy.yml` in this repo | done (bot has refreshed schedules daily since 2026-12-08) |
| `HANDOFF.md` + `mockups/` copied from GitLab | done in this PR (`docs/`, `mockups/`) |
| Owner's uncommitted edits to `app/app.js`, `app/style.css` | **Dropped** (owner decision 2026-12-16): old checkout not found, nothing on GitHub. The bot starts from the current `main`. |
| `@claude` mention workflow (`.github/workflows/claude.yml`) | **live** (PR #1 merged; secret `CLAUDE_CODE_OAUTH_TOKEN` set; trigger tested on issue #3) |
| Remove `apps/public-transport/` from GitLab `sandbox` master (leave a pointer to this repo) | pending; do LAST, only with owner approval. A local-only deletion commit `d54d6d2` exists on the other machine (never pushed) |

## Working agreement for the bot
- Owner decision 2026-12-16: agents may commit small, validated changes **directly to `main`** (no dev branch, no required PR). Never force-push or rewrite history. Larger or risky changes: still prefer a PR. The owner tests the deployed app and reports issues with `@claude`.
- Keep `claude.yml` separate from `deploy.yml`; only OWNER/MEMBER/COLLABORATOR can trigger it (public repo). Never put tokens in code, issues, PRs or logs.
- Do not change schedule data or data-selection policy, or `deploy.yml` permissions/triggers, without owner approval.
  - Exception, owner decision 2026-12-16: the `repair` job in `deploy.yml` (see below) is approved. It may fix `tools/` and `app/` and regenerate `app/data` via `tools/update.js` when the daily run or health check fails. It still must not change the data-selection policy or workflow permissions/triggers.
- Validate with `node --check`, relevant generators/`tools/update.js` when safe; do not overwrite checked-in `app/data` just to test a generator.

## Pipeline notes
- Workflow `update-and-deploy`: daily cron + push to `main` + manual; refreshes schedules, commits `app/data`, deploys `app/` to Pages.
- Deploy flake: `actions/deploy-pages@v4` sometimes reports "Found 0 artifact(s)" right after a successful upload (runs on 2026-12-10 and 2026-12-16 after the docs PR merge; artifact was present). GitHub-side timing issue; the next run succeeded. If it recurs often, propose a retry guard via PR.

## Accounts
- Owner's personal GitHub: `rkowaliszyn` (admin on this repo). Work account `krawczyszynr_CSL` has read-only access: do not use it.


## Data format additions (2026-12-16)
- Train departures carry a 4th element: GTFS agency id (`KD` = Koleje Dolnośląskie, `PR` = PolRegio/REGIO). The app shows a yellow KD / red REGIO badge; missing value = no badge.
- Every place has `updatedAt` (generation date, `YYYY-MM-DD`), written by `gen-mpk.js` / `gen-trains.js`. The Status tab uses it with `validTo`. Consequence: the daily refresh now commits `app/data` every day, even if schedules did not change.
- Status tab rules: yellow when `validTo` is <= 3 days away or data is > 3 days old; red when expired or data is > 7 days old. The app cannot know if a newer feed was published upstream.
- Owner decision 2026-12-19: the app covers EVERY day (weekday, saturday, sunday), not only working days. `tools/periods.js` builds periods per day type (each period has one of `deps.weekday|saturday|sunday`, holiday/gap dates go to `skip`); `depsFor()` in app.js and `check.js` skip periods that lack the requested day type. Plan screen can show any day (`#/plan/<dir>/<mode>/YYYY-MM-DD`, day strip after "Jutro").
- Pre-departure checklist (`CHECKLIST` in app.js, card under the hero): ticks are stored per day and direction in `pt.check` and reset each day.
- Tab "Wspólne" (`#/common`): `settings.wake` = alarm-to-elevator minutes (default 10), `settings.snooze` = one snooze (default 5). Alarm time = leave time - wake - snooze (`alarmAt()` in app.js); shown in the hero card, list rows and the connection popup (popup also shows the no-snooze time).

## Self-monitoring and self-repair (2026-12-16, owner-approved: Claude should watch and fix this on its own)
- `tools/check.js` runs after the daily refresh (`CHECK_ONLINE=1`). Errors (exit 1): expired data, data not refreshed for > 3 days, missing `validTo`/`updatedAt`, or a newer MPK feed published upstream that is missing from the data (`feeds` field). Warnings only: schedule ends in <= 3 days (waiting for upstream), no departures today.
- `tools/feeds.js` holds the shared parser of the Open Wroclaw file list (used by `update.js` and `check.js`).
- Job `repair` in `deploy.yml` runs only on the daily cron (or a manual dispatch with `repair_test=true`), after a failed refresh/check. Claude reproduces, classifies (our bug / upstream not published / transient), fixes our side, pushes to `main`, redispatches the workflow to deploy, and files or updates one issue titled `[schedule-health] ...`. Upstream-only causes change no code. At most one attempt per day (no loop: its own redeploy is a `workflow_dispatch` with `repair_test=false`).
- A fixed `0 4 * * *`-style alert is not needed: a failing daily run also produces GitHub's own failure e-mail, and the app's Status tab shows the same rules.
- Plan screen scopes (4th route segment): `#/plan/<dir>/<mode>` = from now (hero + upcoming), `/all` = full timetable of today (past dimmed, scrolls to the "teraz" line), `/tomorrow` = next working day (Fri-Sun -> Monday).
