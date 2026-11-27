import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import {
  fields,
  loopbackStore,
} from "../../services/demo-compaction/store.mjs";
import { createEngine } from "../../services/demo-compaction/engine.mjs";
import { seedGoldenMonth } from "./golden-fixture.mjs";
import { rawMonth } from "./month-report.mjs";
if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8180")
  throw new Error("Loopback emulator required.");
const origin =
  "http://127.0.0.1:8180/v1/projects/demo-budgettracker/databases/(default)/documents";
const signup = await fetch(
  "http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key",
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ returnSecureToken: true }),
  },
);
assert.ok(signup.ok);
const { idToken, localId } = await signup.json();
const store = loopbackStore(localId, async () => idToken);
const month = "2024-02",
  engine = () =>
    createEngine(store, month, {
      uuid: randomUUID,
      hash: (text) => createHash("sha256").update(text).digest("hex"),
    });
await seedGoldenMonth(
  loopbackStore(localId, async () => "owner"),
  month,
);
const original = await rawMonth(store, month),
  expected = await engine().preview();
assert.equal(original.length, 55);
await assert.rejects(engine().begin(), /PERMISSION_DENIED/);
const marker = await fetch(origin + "/releaseConfig/maintenance", {
  method: "PATCH",
  headers: {
    Authorization: "Bearer owner",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    fields: {
      enabled: { booleanValue: true },
      readerVersion: { integerValue: "1" },
      checkpoints: { booleanValue: true },
    },
  }),
});
assert.ok(marker.ok);
await engine().begin();
await assert.rejects(engine().begin());
const file = await engine().export();
const row = await store.get("expenses", "purchase");
await assert.rejects(store.commit([store.remove(row)]), /PERMISSION_DENIED/);
await assert.rejects(
  engine().compact(file.replace("Fixture", "Changed")),
  /Corrupt/,
);
assert.equal(await engine().compact(file, 1), "interrupted");
assert.equal(await engine().compact(file), "compacted");
assert.deepEqual(await engine().preview(), expected);
assert.equal((await rawMonth(store, month)).length, 0);
const otherMonth = {
  ...row.fields,
  date: { timestampValue: "2024-04-01T12:00:00Z" },
  monthKey: { stringValue: "2024-04" },
};
await store.commit([store.write("expenses", "purchase", otherMonth)]);
await assert.rejects(engine().restore(file), /Conflicting restore ID/);
const conflict = await store.get("expenses", "purchase");
await store.commit([store.remove(conflict)]);
assert.equal(await engine().restore(file, 1), "interrupted");
assert.equal(await engine().restore(file), "restored");
assert.deepEqual(await rawMonth(store, month), original);
assert.deepEqual(await engine().preview(), expected);
const empty = createEngine(store, "2023-01", {
  uuid: randomUUID,
  hash: (text) => createHash("sha256").update(text).digest("hex"),
});
await empty.begin();
const emptyFile = await empty.export();
await assert.rejects(
  empty.compact(emptyFile.replace(localId, "another-account")),
  /Wrong backup/,
);
await empty.compact(emptyFile);
await empty.restore(emptyFile);
const category = await store.get("expenseCategories", "food");
await store.commit([
  store.write(
    "expenseCategories",
    "food",
    fields({ name: "X".repeat(910000) }),
    category,
  ),
]);
await engine().begin();
const large = await engine().export();
await assert.rejects(engine().compact(large), /size limit/);
assert.equal((await rawMonth(store, month)).length, 55);
await engine().cancel();
console.log(
  "Release rules: ordinary owner restored all 55 exact rows; cutover totals, restart checkpoints, activation gate and locked deletes passed.",
);
