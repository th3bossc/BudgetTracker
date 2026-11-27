# BudgetTracker release candidate

## Rollout order

1. Keep a copy of the currently deployed Firestore rules. Inventory the existing collection paths in staging, including profiles, settings, all transaction families, finalized records and linked statements. Use the standalone candidate rules in `firestore.release.rules` in a staging Firebase project first. The `firebase.release-test.json` configuration is for local emulator tests.
2. Release compatible web and Android readers before enabling maintenance. Older readers can omit archived totals, and clients without checkpoint invalidation can receive a permission error on backdated writes. Verify sign-in, ordinary writes and reading a compacted fixture on each supported client.
3. An administrator controls `releaseConfig/maintenance`. Set `readerVersion: 1` and `checkpoints: true` after testing the rules. Users can then open Settings → Data & storage → Build or resume balances. The audit identifies the source collection and record for incompatible dates or account references. Correct the source entry and retry. The migration freezes affected writes while building and saves progress after each month. Release interrupted rebuild lets the owner stop and edit history. Accounts uses historical closing deltas plus subsequent movements after the build. Editing covered history invalidates the closing state. Rebuild in Settings to verify new totals. Existing accounts retain legacy access before opting in.
4. Set `enabled: true` on that administrator-owned document only after signing off on restore, compatibility and the staging rules. Ledger maintenance uses the signed-in owner's Firebase ID token and the configured project. The production app must use its real Firebase configuration with the emulator flag off. No worker, service account or maintenance claim is required.
5. Keep the current month and preceding five complete months editable. For an earlier month, preview it, lock it, download the backup, reselect it and choose **Verify and compact**. Retain the exact JSON file for restore. The manifest binds ordered batches to the summary. Rules enforce owner identity, phase, cursor, locked dates, authorized batch IDs and protected collections. The client verifies SHA-256, row identity, typed fields and reporting arithmetic. The owner is trusted to run a compatible client. Source-document enumeration and financial arithmetic cannot be independently reproduced by Firestore rules.
6. If interrupted, reopen Data & storage as the same user, select the affected month, reselect the same file and choose **Resume compaction** or **Resume restore**. Each batch saves a checkpoint. A missing backup leaves the summary readable. A conflict or failed verification should be investigated before retrying. To pause new compactions set `enabled: false` and retain `readerVersion: 1` plus the compatible readers and rules so existing operations can finish. Restore existing compacted months before rolling back to a reader that needs raw history.

## Reproduce locally

Use Node 24, Java 21+, Firebase CLI, Chrome, and the project dependencies installed with npm install. The repository ignores the npm lockfile. Record the installed versions when comparing timings across machines. Keep the normal signed-in web app on port 8081. Use a separate working copy for the disposable preview on port 8195. In its local Expo environment set `EXPO_PUBLIC_COMPACTION_DEMO=1` and `EXPO_PUBLIC_FIREBASE_PROJECT_ID=demo-budgettracker`. Start it with `npx expo start --localhost --port 8195`. The browser tests route Firebase traffic to loopback emulators. The release rules test initializes the emulator-only release marker. Run the combined command in order against a fresh emulator.

```sh
npx tsc --noEmit
npx eslint .
node scripts/check-reporting.mjs
node scripts/check-activity-filters.mjs
firebase --project demo-budgettracker --config firebase.release-test.json emulators:exec --only auth,firestore 'node scripts/compaction/check-release.mjs && TZ=Asia/Kolkata node scripts/check-occurrences.mjs && RELEASE_RULES=1 TZ=Asia/Kolkata node scripts/compaction/check-settings.mjs && TZ=Asia/Kolkata node scripts/compaction/check-planning.mjs && TZ=Asia/Kolkata node scripts/compaction/check-accounts.mjs'
npx expo export --platform android --platform web --output-dir /tmp/budgettracker-release
```

For the normal web app, supply the designated dummy account in QA_EMAIL and its password in QA_PASSWORD. Run `node scripts/check-release-web.mjs` while localhost:8081 is running. QA_SHOTS optionally names a screenshot directory. The browser confirms the authenticated account, uses the existing QA bank groceries entry as a template, creates a uniquely named repeat, records it, edits its amount and verifies the change against the starting ledger. Keep labeled entries available for Android.

## Android owner sign-off

- Sign in, open all four tabs and Settings, switch light/dark, enlarge text and navigate with TalkBack. Verify that Back returns to the same list and the keyboard leaves the active field, error and save action reachable.
- Open Plan → Upcoming → Schedule repeat, select a QA expense, edit the draft and confirm the first due date. Confirm once and check one Activity row. Reopen the due card payment from both Plan and the statement and verify one payment and one balance change.
- Enable one reminder, deny notification permission, and check that preferences remain editable. Grant permission, change time zone, foreground the app and verify local delivery time. Sign out before opening an old alert and confirm that another account's ledger stays private.
- In a disposable staging account, verify the Android document picker, cancelled selection and a locally saved backup. For the February fixture expect ₹1,200 gross, ₹300 recovered, ₹900 net, ₹500 each income and investments, ₹900 used of ₹1,500, ₹9,800 month-end bank and ₹700 card. Current bank including March is ₹9,900. Close and reopen during removal and restoration, select the same file and compare each figure again. Preserve the backup through final verification.
