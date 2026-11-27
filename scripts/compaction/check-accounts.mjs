import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import {
  fields,
  loopbackStore,
} from "../../services/demo-compaction/store.mjs";
if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8180")
  throw new Error("Requires the local release emulators.");
const origin = "http://localhost:8195",
  browser = await chromium.launch({ channel: "chrome" });
const metrics = [];
try {
  for (const history of [0, 60]) {
    const email = randomUUID() + "@example.invalid",
      password = randomUUID();
    const signup = await fetch(
      "http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
      },
    );
    const { idToken, localId } = await signup.json();
    const store = loopbackStore(localId, async () => idToken);
    const record = (month, amount) => ({
      ...fields({
        monthKey: month,
        amount,
        source: { id: "salary" },
        bankAccount: { id: "main" },
        description: "QA salary",
      }),
      date: { timestampValue: month + "-12T12:00:00Z" },
    });
    const configs = [
      store.write(
        "bankAccounts",
        "main",
        fields({ name: "QA main", openingBalance: 1000 }),
      ),
      store.write(
        "bankAccounts",
        "other",
        fields({ name: "QA second", openingBalance: 0 }),
      ),
      store.write("incomeSources", "salary", fields({ name: "Salary" })),
    ];
    await store.commit([
      ...configs,
      store.write("incomes", "current", record("2024-09", 5)),
    ]);
    const records = Array.from({ length: history }, (_, i) =>
      store.write(
        "incomes",
        "old-" + i,
        record(new Date(Date.UTC(2024, 7 - i, 1)).toISOString().slice(0, 7), 1),
      ),
    );
    for (let i = 0; i < records.length; i += 8)
      await store.commit(records.slice(i, i + 8));
    const context = await browser.newContext({ timezoneId: "Asia/Kolkata" });
    await context.route("**/*", (r) =>
      ["localhost", "127.0.0.1"].includes(new URL(r.request().url()).hostname)
        ? r.continue()
        : r.abort(),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    await page.clock.setFixedTime(new Date("2024-09-20T12:00:00+05:30"));
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    await page.goto(origin + "/login");
    await page.locator("input").first().fill(email);
    await page.locator("input[type=password]").fill(password);
    await click("Login");
    await page.getByRole("button", { name: "Open settings" }).waitFor();
    async function rebuild() {
      await page.goto(origin + "/profile/storage");
      await click("Build or resume balances");
      await page
        .getByText("Monthly closing balances are ready.", { exact: true })
        .waitFor({ timeout: 180000 });
    }
    await rebuild();
    const state = await store.get("accountMaintenance", "state");
    assert.equal(state.fields.phase.stringValue, "ready");
    assert.equal(state.fields.through.stringValue, "2024-08");
    const balanceText = (amount) =>
      new RegExp("₹\\s*" + amount.toLocaleString("en-IN") + "\\.00");
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    for (let pass = 1; pass <= 5; pass++) {
      const time = performance.now();
      await page.goto(origin + "/accounts", { waitUntil: "domcontentloaded" });
      await page.getByText("Accounts", { exact: true }).first().waitFor();
      const shellMs = Math.round(performance.now() - time);
      await page
        .getByText(balanceText(1005 + history))
        .first()
        .waitFor();
      metrics.push({
        screen: "Accounts",
        history,
        pass,
        shellMs,
        verifiedMs: Math.round(performance.now() - time),
      });
      const homeTime = performance.now();
      await page.goto(origin + "/home", { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: "Open settings" }).waitFor();
      const homeShell = Math.round(performance.now() - homeTime);
      await page.getByText(/Income.*5.00.*Investments/).waitFor();
      await page.getByText(/Cached data/).waitFor({ state: "hidden" });
      metrics.push({
        screen: "Home",
        history,
        pass,
        shellMs: homeShell,
        verifiedMs: Math.round(performance.now() - homeTime),
      });
    }
    const scoped = await fetch(
      "http://127.0.0.1:8180/v1/projects/demo-budgettracker/databases/(default)/documents/users/" +
        localId +
        ":runQuery",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + idToken,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: "incomes" }],
            where: {
              fieldFilter: {
                field: { fieldPath: "date" },
                op: "GREATER_THAN_OR_EQUAL",
                value: { timestampValue: "2024-08-31T18:30:00Z" },
              },
            },
          },
        }),
      },
    );
    assert.deepEqual(
      (await scoped.json())
        .filter((r) => r.document)
        .map((r) => r.document.name.split("/").at(-1)),
      ["current"],
    );
    if (history) {
      const before = await store.get("incomes", "old-0");
      await assert.rejects(
        store.commit([
          store.write("incomes", "old-0", record("2024-08", 11), before),
        ]),
        /PERMISSION_DENIED/,
      );
      for(const [id,amount,expectedPhase] of [["current","5","ready"],["old-0","11","dirty"]]){
        await page.goto(origin+"/income/"+id);
        await page.getByRole("button",{name:"Update Income"}).waitFor();
        await page.locator("input").first().fill(amount);
        await page.getByRole("button",{name:"Update Income"}).click();
        await page.getByRole("button",{name:"Update Income"}).waitFor({state:"hidden"});
        assert.equal((await store.get("accountMaintenance","state")).fields.phase.stringValue,expectedPhase);
      }
      await store.commit([
        store.write("accountTransfers", "moved", {
          ...fields({
            amount: 20,
            monthKey: "2024-08",
            fromBankAccount: { id: "main" },
            toBankAccount: { id: "other" },
          }),
          date: { timestampValue: "2024-08-20T00:00:00Z" },
        }),
      ]);
      await rebuild();
      await page.goto(origin + "/accounts");
      await page.getByText(balanceText(1055)).waitFor();
      await page.getByText(balanceText(20)).waitFor();
    }
    await context.close();
  }
  console.table(metrics);
} finally {
  await browser.close();
}
