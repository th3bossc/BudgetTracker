import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const email = process.env.QA_EMAIL,
  password = process.env.QA_PASSWORD,
  out = process.env.QA_SHOTS;
if (email !== "test@test.com" || !password)
  throw new Error("Supply the authorized QA login.");
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    timezoneId: "Asia/Kolkata",
    viewport: { width: 1280, height: 900 },
  });
  page.setDefaultTimeout(20000);
  const base = "http://localhost:8081",
    button = (name) => page.getByRole("button", { name, exact: true }),
    click = (name) => button(name).click();
  const go = (route) => page.goto(base + route);
  await go("/login");
  await page.locator("input").first().fill(email);
  await page.locator("input[type=password]").fill(password);
  await click("Login");
  await button("Open settings").waitFor();
  const identity = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open("firebaseLocalStorageDb");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const rows = await new Promise((resolve, reject) => {
      const r = db
        .transaction("firebaseLocalStorage")
        .objectStore("firebaseLocalStorage")
        .getAll();
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    db.close();
    return rows.find((row) => row.fbase_key.startsWith("firebase:authUser:"))
      ?.value?.email;
  });
  assert.equal(identity, email);
  async function gross() {
    await page.getByText(/^Gross spend/).waitFor();
    await page.getByText(/Cached data/).waitFor({ state: "hidden" });
    const text = await page.getByText(/^Gross spend/).innerText();
    return Number(text.match(/₹\s*([\d,.]+)/)[1].replaceAll(",", ""));
  }
  const baseline = await gross();
  await click("Previous month");
  const adjacent = await gross();
  await click("Next month");
  const label = process.env.QA_RESUME || "QA RC " + new Date().toISOString();
  if (!process.env.QA_RESUME) {
    await go("/plan");
    await click("Schedule repeat");
    await page
      .getByText(/QA N28.*bank groceries/i)
      .first()
      .click();
    await page.waitForFunction(() =>
      [...document.querySelectorAll("input")].some(
        (el) => el.value && /QA N28/i.test(el.value),
      ),
    );
    await page.getByRole("textbox").nth(0).fill(label);
    await page.getByRole("textbox").nth(1).fill("6.50");
    await click("Create schedule");
    await button("Create schedule")
      .waitFor({ state: "hidden" })
      .catch(async (e) => {
        throw new Error((await page.locator("body").innerText()).slice(-1000), {
          cause: e,
        });
      });
    await go("/plan");
    await page.getByText(new RegExp(label)).first().waitFor();
  } else await go("/plan");
  const review = page.getByText(label + " ·", { exact: false }).first();
  const card = review
    .locator("..")
    .filter({ has: page.getByRole("button", { name: "Review occurrence" }) });
  await card.getByRole("button", { name: "Review occurrence" }).click();
  await page.getByRole("button", { name: /Confirm entry dated/ }).click();
  await page
    .getByRole("button", { name: /Confirm entry dated/ })
    .waitFor({ state: "hidden" });
  await go("/home");
  assert.equal(await gross(), baseline + 6.5);
  await go("/activity");
  await page.getByRole("button", { name: new RegExp("^" + label) }).click();
  await click("Edit entry");
  await page.locator("input").filter({ visible: true }).first().fill("7.50");
  await click("Update Expense");
  await page
    .getByRole("button", { name: new RegExp("^" + label + ".*7.50") })
    .waitFor();
  await go("/home");
  assert.equal(await gross(), baseline + 7.5);
  await click("Previous month");
  assert.equal(await gross(), adjacent);
  console.log(
    "Live dummy ledger",
    JSON.stringify({
      label,
      baseline,
      posted: baseline + 6.5,
      edited: baseline + 7.5,
      adjacent,
    }),
  );
  await go("/plan");await click("Budgets");await click("Edit budgets");await click("Copy previous month");
  await page.getByText("Review budget changes",{exact:true}).waitFor();await click("Close preview");
  await go("/accounts");
  await page.getByRole("button",{name:/QA N28 Card.*outstanding/}).first().click();
  const charges=page.getByText(/^Calculated charges/);await charges.waitFor();
  const closeValue=await page.getByRole("textbox").nth(1).inputValue();
  const statement=page.getByText("Closed "+closeValue+" ·",{exact:false}).first();
  if(!(await statement.count())){
      const amount=(await charges.innerText()).match(/₹\s*([\d,.]+)/)[1].replaceAll(",","");
      await page.getByRole("textbox").last().fill(amount);await click("Finalize statement");
  }
  await statement.waitFor();await page.reload();await statement.waitFor();
  await statement.locator("..").getByRole("button",{name:"View finalized entries"}).click();
  await page.getByText(/expense\//).first().waitFor();
  console.log("Live QA card statement and its finalized entries survived reload; category copy preview was reviewed without changing limits.");
  if (out) await mkdir(out, { recursive: true });
  for (const width of [360, 1280])
    for (const colorScheme of ["light", "dark"]) {
      await page.setViewportSize({ width, height: 850 });
      await page.emulateMedia({ colorScheme });
      for (const route of [
        "activity",
        "plan",
        "accounts",
        "profile/storage",
        "profile/reminders",
        "schedule/pick",
      ]) {
        await go("/" + route);
        await page
          .locator("body")
          .getByText(
            /Activity|Upcoming|Bank accounts|Back up a month|Pause all reminders|Choose an entry/,
          )
          .first()
          .waitFor();
        if (route === "accounts")
          await page.getByText("Bank accounts", { exact: true }).waitFor();
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          route + " overflow",
        );
        if(route==="activity")await page.getByRole("button",{name:new RegExp("^"+label)}).waitFor();
        await page.keyboard.press("Tab");
        assert.ok(await page.evaluate(()=>document.activeElement!==document.body),route+" keyboard focus");
        if(width===1280){
            await page.evaluate(()=>document.documentElement.style.zoom="200%");
            assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),route+" at 200% zoom");
            await page.evaluate(()=>document.documentElement.style.zoom="");
        }
        if (out && ["activity", "plan", "accounts"].includes(route))
          await page.screenshot({
            path: join(out, route + "-" + width + "-" + colorScheme + ".png"),
          });
      }
    }
} finally {
  await browser.close();
}
