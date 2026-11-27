# BudgetTracker revamp — implementation and verification handoff

Historical implementation notes for baseline b2540fb. See [the release candidate runbook](release-readiness.md) for current functionality, activation, verification and recovery.

At the time of this earlier review: This is a partial release candidate, not authorization to remove ledger rows. No production rules were deployed. The app has no monthly purge or restore command.

## Try the current build

Run `npx expo start` and select web (no tunnel). Home opens expense entry in one tap; choose the gear for Settings. Activity merges dated rows with cursor pagination and provides a link to the original detailed filters. From an expense, income, or card-payment Activity row choose Schedule repeat. Plan previews, records or skips the next occurrence. Accounts shows bank projections, statement entry/payment, and reconciliation. A repayment starts from the IOU detail or list action and requires an explicit destination.

On a supported native build enable check-ins under Settings → Reminders, select the cadence and time, and save. Families start off. Pause all preserves settings. Web edits account preferences but does not deliver native alerts. Native alerts use a bounded rolling queue replenished when the app runs; delivery indefinitely without reopening is not guaranteed. Rebuild the Android binary after installing the SDK-aligned native modules.

## Data and rules runbook

1. Settings → Data & storage → Audit all history is an explicit full collection read. Review missing dates, mismatched keys and incomplete references before relying on migrated reports. It does not silently repair ambiguous records.
2. Choose an eligible YYYY-MM, preview, save the local JSON, then reselect it. Verification checks SHA-256, project, user, month, exact typed Firestore values and current source contents. This file covers expenses/incomes/investments only, not a backup of the entire account. Never attach it to support tickets. Keep originals and protect the phone copy.
3. Default preview/export is non-locking. The optional backup lock is gated by EXPO_PUBLIC_VERIFIED_BACKUP_RULES=1. Do not set it against the existing production wildcard grant. Test candidate rules in a separate staging project, inventory additional collection paths, save the existing deployed rules for rollback, and verify both clients first. Never deploy the benchmark's firestore.demo.rules as hardening.
4. With tested backup rules enabled, use Lock month and preview backup. Unrelated raw months remain editable; retained dependency writes are conservatively paused during backup. File verification releases the active lock. On cancellation, interruption, or returning after sign-out, sign in as the same user, select the affected month, and explicitly confirm release. This is safe only for the backup-only phase because nothing has been deleted.
5. Development builds explicitly configured for the loopback demo project now expose compaction and restore in Settings. Production builds retain backup-only controls. Never manually delete records after exporting.

## Actual checks

| Check | Result |
|---|---|
| TypeScript; production Expo web static export; git diff whitespace | Passed |
| Expo lint | Zero errors; five existing warnings in unchanged files |
| Localhost browser | Signed in with dummy account, saw monthly Home, all four tabs, Settings, enabled a reminder in an unsaved draft, and observed the weekday/time controls and next-date preview |
| Fixed-clock script | Passed daily/weekly/fortnightly/monthly, leap-February clamping, weekly year rollover, integer-paise breakdowns and ₹9,800 bank → ₹8,800 projection before/after confirmed occurrence |
| Firestore emulator | Passed concurrent scheduled confirmation, skip vs record, duplicate repayment, overpayment rejection, payoff and one-time legacy recovery capture |
| Candidate lock rules in emulator | Passed old-client deletion denial, date moves in both directions including stale key, lock conflict, dependency freeze, unrelated-month writes, cancellation and cross-user read denial |
| Android OS permission, grouped delivery, taps, keyboard, document picker, TalkBack and system Back | Not run; owner tests |
| All browser widths/themes, populated interactive saves, saved-file round trip and screenshots | Not fully verified |
| Raw → compacted → restored golden ledger | Passed in the loopback emulator, including interrupted cleanup and restore. Not run on production or Android. |

### Query benchmark (local emulator, one sample per cell)

Each fixture adds one document per transaction family per historical month. Both contain identical current-month records. Durations measure attaching listeners until all have server snapshots, not browser navigation or Firestore billing.

| Query set | Extra history | Documents per query | First attach / reattach |
|---|---:|---|---:|
| Baseline: expense, income, investment, IOU | None | 1 / 1 / 1 / 1 | 47 / 16 ms |
| Baseline | 60 months | 61 / 61 / 61 / 61 | 33 / 23 ms |
| Bounded: baseline families plus dated repayments | None | 1 / 1 / 1 / 1 / 1 | 27 / 17 ms |
| Bounded | 60 months | 1 / 1 / 1 / 1 / 1 | 13 / 10 ms |

Five extra years added zero historical transaction documents to the bounded reads. The separate limited upcoming-schedule query and browser shell time are not included. Do not interpret these individual timings as a production speedup.

### Reproduce

Use Node 24 and Java 21+ with a local Firebase CLI. The scripts configure the SDK for loopback port 8180 and the demo project, not the application's live account.

```sh
node scripts/check-reporting.mjs
npx firebase-tools --config firebase.demo.json --project demo-budgettracker emulators:exec --only firestore 'node scripts/benchmark-home.mjs && node scripts/check-occurrences.mjs'
npx firebase-tools --config firebase.staging-demo.json --project demo-budgettracker emulators:exec --only firestore 'node scripts/check-lock.mjs'
npx tsc --noEmit
npx expo lint
```

## Settings emulator rehearsal

Use Node 24, Java 21+, installed Chrome, and the project dependencies. Start Expo in one terminal, then run the test in another:
```sh
EXPO_PUBLIC_COMPACTION_DEMO=1 EXPO_PUBLIC_FIREBASE_PROJECT_ID=demo-budgettracker npx expo start --localhost --port 8195 --clear
```
```sh
npx firebase-tools --config firebase.compaction-demo.json --project demo-budgettracker emulators:exec --only auth,firestore 'TZ=Asia/Kolkata node scripts/compaction/check-settings.mjs'
```

The test seeds a fresh synthetic user in the Auth emulator with the demo worker claim, signs in through the web app, and navigates to Settings → Data & storage. The app never mints the worker token. The maintenance transport is pinned to the demo database on loopback port 8180; Auth uses 9199. Chrome blocks non-loopback requests during the test. Do not grant this claim in production or deploy demo rules.

Select an eligible month, review counts and totals, lock, export, and reselect the saved file. **Verify and compact** processes one batch at a time. Use **Resume compaction** until the summary is finalized. For restoration, select the same file, choose **Verify and restore**, then **Resume restore**. Closing the screen loses the in-memory file selection, not the committed cursor; reopening detects the locked month. Once cleanup starts, resume rather than cancelling. There is no background job.

**Web result (passed):** reload at deletion checkpoint 50 left five of 55 raw documents; reselecting the file resumed to zero. Reload at restoration checkpoint 50 left 50 documents; reselection resumed to 55. Restored IDs and Firestore typed fields matched the originals. Bank ₹9,800, card liability ₹700 and net spending ₹900 matched before compaction, when compacted and after restore. These financial results were independently checked from emulator records; this was not an Android test.

## Emulator compaction runbook

Run against disposable synthetic records only, using Node 24 and the Firebase CLI:

```sh
npx firebase-tools --config firebase.compaction-demo.json --project demo-budgettracker emulators:exec --only firestore 'TZ=Asia/Kolkata node scripts/compaction/check-roundtrip.mjs'
```

For an interactive rehearsal start that same emulator with `emulators:start --only firestore`. In a second shell set `FIRESTORE_EMULATOR_HOST=127.0.0.1:8180` and `TZ=Asia/Kolkata`. Seed a synthetic user first. Use `node scripts/compact-demo.mjs COMMAND UID YYYY-MM [FILE]`:
- **begin → export FILE**: acquire the backup lock, audit the raw date/month keys, resolve referenced dimensions and write a new local file. Export never overwrites an existing file. **cancel** releases a pre-cutover lock without changing raw data.
- **compact FILE**: re-open the saved file and compare identity, exact typed rows, counts, totals and checksum. The summary becomes authoritative in the same commit that switches to cleanup. Rerun with the identical file after interruption; each batch advances a persisted cursor atomically.
- **restore FILE**: validate the summary manifest, check for conflicting IDs and reporting drift, then recreate the raw documents. The summary remains authoritative until exact rows and financial contributions verify. Rerun with the identical file after interruption. Conflicts are not overwritten. If preflight fails before any restore batch, cancel releases the restore lock; otherwise resume rather than discarding progress.
- The runner uses a **fixed loopback HTTP endpoint**, demo project, synthetic owner token and emulator-only worker claim, separate from the app backup-only rules. Do not deploy these rules or introduce this claim into production. The app backup flag cannot activate this runner.

**Observed result:** 55 source documents → zero source documents and one monthly summary → 55 documents with identical IDs and typed fields. At all five checkpoints (raw, interrupted cleanup, compacted, interrupted restore, restored), bank ₹9,800, card liability ₹700, net expense ₹900. Category/method spend ₹1,200, recovery ₹300, income source ₹500 and investment type ₹500. Verified the retained open IOU, next-month repayment, statement, reconciliation and budgets. Also passed an empty month, corrupt/wrong-user files, old-client write rejection, conflicting restore ID, and recording a new repayment against a compacted expense. These are local emulator results, not Android document-picker or production-client results.

## Remaining release gates

- Keep production deletion disabled. The demo runner scans full collections for its audit and uses a privileged emulator-only identity; it is not a deployable client maintenance protocol. Complete production-grade rules, account checkpoints, atomic cross-listener freshness checks and Android picker/restore verification before considering rollout.
- Complete integrated activity filter/search/sort persistence, setup-aware empty states, accessible form feedback throughout, editable repeat drafts and previous-month budget replacement previews.
- Complete future-only schedule editing and statement-to-occurrence links to deduplicate planned card payments. Rehearse native notifications, timezone changes, permission denial, stale taps and sign-out.
- Verify finalized statement and reconciliation flows end to end. Preserve constituent data without exceeding Firestore document limits; stage hardened rules for finalized snapshots and dated-repayment invariants across older clients.
- Verify shell-ready timing, perform full keyboard/zoom/dark-mode web QA with synthetic screenshots, and exercise device-local backup verification. Android testing alone will not close the compaction release gate.
