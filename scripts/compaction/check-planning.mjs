import {createEngine} from "../../services/demo-compaction/engine.mjs";
import assert from "node:assert/strict";
import { createHash,randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import {
  loopbackStore,
  fields,
} from "../../services/demo-compaction/store.mjs";
import { seedGoldenMonth } from "./golden-fixture.mjs";
if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8180")
  throw new Error("Local emulators required");
const email = randomUUID() + "@example.invalid",
  password = randomUUID(),
  base = "http://localhost:8195";
const signup = await fetch(
  "http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key",
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  },
);
const { idToken, localId } = await signup.json(),
  store = loopbackStore(localId, async () => idToken);
await seedGoldenMonth(
  loopbackStore(localId, async () => "owner"),
  "2024-02",
);
await store.commit([
  store.write("paymentChannelBudgets","jan-card",fields({monthKey:"2024-01",paymentMethod:{id:"card"},amount:1800})),
  store.write(
    "budgets",
    "jan",
    fields({ monthKey: "2024-01", category: { id: "food" }, amount: 1700 }),
  ),
  store.write(
    "schedules",
    "bill",
    fields({
      kind: "creditCardPayments",
      title: "QA bill",
      cadence: "monthly",
      next: "2024-02-29",
      anchorDay: 29,
      template: {
        description: "QA bill",
        amount: 50,
        bankAccount: { id: "bank" },
        paymentMethod: { id: "card" },
      },
    }),
  ),
]);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ timezoneId: "Asia/Kolkata" });
  page.setDefaultTimeout(15000);
  const go = (path) => page.goto(base + path),
    click = (name) => page.getByRole("button", { name, exact: true }).click(),
    see = (pattern) => page.getByText(pattern).first().waitFor();
  await page.clock.setFixedTime(new Date("2024-02-29T18:00:00+05:30"));
  await go("/login");
  await page.locator("input").first().fill(email);
  await page.locator("input[type=password]").fill(password);
  await click("Login");
  await page.getByRole("button", { name: "Open settings" }).waitFor();
  await go("/budget/2024-02");
  await click("Copy previous month");
  await see(/Replace.*1,500.*1,700/);
  assert.equal(
    (await store.get("budgets", "food")).fields.amount.integerValue,
    "1500",
  );
  await click("Apply to draft");
  await click("Save Budgets for 2024-02");
  await page.waitForTimeout(500);
  assert.equal(
    (await store.get("budgets", "food")).fields.amount.integerValue,
    "1700",
  );
  await go("/payment-channel-budget/2024-02");await click("Copy previous month");await see(/Replace.*2,000.*1,800/);
  await click("Apply to draft");await click("Save Budgets for 2024-02");
  await page.getByRole("button",{name:"Save Budgets for 2024-02"}).waitFor({state:"hidden"});
  assert.equal((await store.get("paymentChannelBudgets","card")).fields.amount.integerValue,"1800");
  await go("/account/card?kind=card");
  await see(/Calculated charges.*1,200/);await see(/Opening.*0.00.*Credits.*500.00.*Closing.*700.00/);
  await page.getByRole("textbox").last().fill("1200");
  await click("Finalize statement");
  await see(/remaining.*1,200/);
  await click("View finalized entries");
  await see(/expense\/purchase/);
  await page.getByRole("button", { name: /Link QA bill/ }).click();
  await page.getByRole("button", { name: /Record planned payment/ }).click();
  await see(/remaining.*1,150/);
  await go("/account/bank?kind=bank");
  await page.getByText("Reconciliation", { exact: true }).click();
  await page.getByRole("textbox").last().fill("9751");
  await click("Preview comparison");
  await see(/Tracked.*9,750.*Difference.*1.00/);
  await page.getByRole("textbox").last().fill("QA bank correction");
  await page.getByRole("button", { name: /adjustment and save/ }).click();
  await see("Reconciliation saved.").catch(async error=>{throw new Error((await page.locator("body").innerText()).slice(-1200),{cause:error});});
  await click("View finalized entries");
  await see(/Card payment/);
  const payment = await store.get("creditCardPayments", "bill_2024-02-29");
  assert.equal(payment.fields.statementId.stringValue, "card_2024-02-29");
  await go("/accounts");
  await see(/9,751.00/);
  await see(/650.00 outstanding/);
  const engine=createEngine(store,"2024-02",{uuid:randomUUID,hash:text=>createHash("sha256").update(text).digest("hex")});
  await engine.begin();const backup=await engine.export();await engine.compact(backup);
  await go("/account/card?kind=card");await see(/Finalized snapshot/);await click("View finalized entries");await see(/expense\/purchase/);
  await engine.restore(backup);
  console.log(
    "Passed budget copy, finalized statement, linked payment, reconciliation adjustment and stored snapshot detail.",
  );
} finally {
  await browser.close();
}
