import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";
import {
  fields,
  loopbackStore,
} from "../../services/demo-compaction/store.mjs";
import { seedGoldenMonth } from "./golden-fixture.mjs";

if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8180")
  throw new Error("Local release emulators required.");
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
assert.ok(signup.ok);
const { localId } = await signup.json();
const store = loopbackStore(localId, async () => "owner");
const month = "2024-02",
  longName =
    "Household groceries, school supplies and shared family essentials";
await seedGoldenMonth(store, month);
const purchase = await store.get("expenses", "purchase");
await store.commit([
  store.write(
    "expenseCategories",
    "food",
    fields({ name: longName }),
    await store.get("expenseCategories", "food"),
  ),
  store.write(
    "expenses",
    "purchase",
    { ...purchase.fields, amount: { integerValue: "12345678" } },
    purchase,
  ),
  store.write("expenseCategories", "other", fields({ name: "Other expenses" })),
]);
await store.commit(
  Array.from({ length: 18 }, (_, i) =>
    store.write("expenses", "aaa-" + i, {
      ...purchase.fields,
      amount: { integerValue: "0" },
      description: { stringValue: "Fixture companion " + i },
    }),
  ),
);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ timezoneId: "Asia/Kolkata" });
  page.on("pageerror", error => console.log(error.message));
  await page.clock.install({ time: new Date("2024-02-29T18:00:00+05:30") });
  await page.addInitScript(() => {
    window.routeFades = 0;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      if (
        Array.isArray(frames) &&
        frames[0]?.opacity === 0.78 &&
        options === 150
      )
        window.routeFades++;
      return animate.call(this, frames, options);
    };
  });
  const base = "http://localhost:8195",
    go = (route) => page.goto(base + route);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await go("/login");
  await page.locator("input").first().fill(email);
  await page.locator("input[type=password]").fill(password);
  await button("Login").click();
  await button("Open settings").waitFor();
  await go("/plan");
  await button("Budgets").click();
  const shots = process.env.QA_SHOTS;
  if (shots) await mkdir(shots, { recursive: true });
  for (const [width, zoom] of [
    [360, 1],
    [1280, 1],
    [1280, 2],
  ])
    for (const colorScheme of ["light", "dark"]) {
      await page.setViewportSize({ width, height: 850 });
      await page.emulateMedia({ colorScheme });
      await page.evaluate(
        (z) => (document.documentElement.style.zoom = String(z)),
        zoom,
      );
      for (const [dimension, name] of [
        ["Category", longName],
        ["Payment method", "Card"],
      ]) {
        await button(dimension).click();
        const row = page.getByText(name, { exact: true }).locator("..");
        await row.getByText(/over budget/).waitFor();
        const bar = row.getByRole("progressbar");
        const geometry = await bar.evaluate((el) => {
          const bounds = (n) => n.getBoundingClientRect();
          const container = el.closest('[role="progressbar"]');
          const row = container.parentElement.parentElement;
          const text = [...row.querySelectorAll("*")].filter(
            (n) => !n.childElementCount,
          );
          const spent = text.find((n) => n.textContent.includes(" spent"));
          const balance = text.find((n) =>
            n.textContent.includes("over budget"),
          );
          // The actual Paper track and its accessible hit area must both stay in the slot.
          if (!spent || !balance) return { height: bounds(el).height };
          return {
            height: bounds(el).height,
            track: bounds(el.firstElementChild).height,
            above: bounds(el).top - bounds(spent).bottom,
            below: bounds(balance).top - bounds(el).bottom,
          };
        });
        assert.equal(
          geometry.height,
          4 * zoom,
          JSON.stringify({ width, zoom, dimension, geometry }),
        );
        assert.equal(geometry.track, 4 * zoom);
        assert.ok(
          geometry.above >= 8 * zoom - 1 && geometry.below >= 8 * zoom - 1,
          JSON.stringify(geometry),
        );
        assert.equal(await bar.getAttribute("aria-valuenow"), "100");
        const unlimited = page.getByText(/No limit set/).first();
        await unlimited.waitFor();
        assert.equal(
          await unlimited.locator("..").getByRole("progressbar").count(),
          0,
        );
        await page.waitForFunction(() =>
          [...document.querySelectorAll('[role="progressbar"]')].some(
            (el) =>
              Number(getComputedStyle(el.firstElementChild).opacity) > 0.99 &&
              el.querySelector('[data-testid="progress-bar-fill"]'),
          ),
        );
        if (shots && zoom === 1)
          await page.screenshot({
            path: join(
              shots,
              dimension.replace(" ", "-") +
                "-" +
                width +
                "-" +
                colorScheme +
                ".png",
            ),
          });
      }
    }
  await page.evaluate(() => (document.documentElement.style.zoom = "1"));
  await page.setViewportSize({ width: 600, height: 550 });
  for (const reducedMotion of ["no-preference", "reduce"]) {
    await page.emulateMedia({ reducedMotion });
    for (const back of ["app", "browser"]) {
      console.log("Navigation", reducedMotion, back);
      await go("/activity");
      const search = page.getByLabel("Search this month");
      await search.fill("Fixture");
      const entry = page.getByRole("button", { name: /^Fixture,/ });
      await entry.scrollIntoViewIfNeeded();
      const scrollPosition = () =>
        entry.evaluate((el) => {
          for (let n = el.parentElement; n; n = n.parentElement)
            if (
              n.scrollHeight > n.clientHeight &&
              getComputedStyle(n).overflowY === "auto"
            )
              return n.scrollTop;
          return 0;
        });
      const before = await scrollPosition();
      assert.ok(before > 0, "fixture row must be below the fold");
      const fades = await page.evaluate(() => window.routeFades);
      await entry.click();
      await button("Edit entry").click();
      await button("Update Expense").waitFor();
      const draft = page.locator("input:visible").first();
      await draft.fill("19.25");
      await button("Category").press("Enter");
      await page
        .getByRole("menuitem", { name: "+ Add New Category" })
        .press("Enter");
      await page
        .getByText("Create Category", { exact: true })
        .first()
        .waitFor();
      if (back === "browser") await page.goBack();
      else await button("Back").click();
      await button("Update Expense").waitFor();
      assert.equal(await draft.inputValue(), "19.25");
      if (back === "browser") await page.goBack();
      else await button("Back").click();
      await entry.waitFor();
      assert.equal(await search.inputValue(), "Fixture");
      assert.ok(
        Math.abs((await scrollPosition()) - before) <= 1,
        "Activity lost its scroll position",
      );
      const after = await page.evaluate(() => window.routeFades);
      if (reducedMotion === "reduce") assert.equal(after, fades);
      else assert.ok(after >= fades + 4, "Expected arriving-page fades");

      await go("/accounts");
      await page.getByRole("button", { name: /Bank.*9,800/ }).click();
      await page.getByText("Current balance", { exact: true }).waitFor();
      if (back === "browser") await page.goBack();
      else await button("Accounts").click();
      await page.getByText("Bank accounts", { exact: true }).waitFor();

      await go("/plan");
      await button("Budgets").click();
      await button("Edit budgets").click();
      await page.getByText("Edit Category Budgets", { exact: true }).waitFor();
      if (back === "browser") await page.goBack();
      else await button("Back").click();
      await button("Edit budgets").waitFor();
      await page.getByText(longName, { exact: true }).waitFor();
    }
  }
  for (const name of ["Home", "Activity", "Plan", "Accounts", "Activity"])
    await page.getByText(name, { exact: true }).last().click();
  await page.getByLabel("Search this month").waitFor();
  await page.keyboard.press("Tab");
  assert.ok(
    await page.evaluate(() =>
      Boolean(document.querySelector(":focus-visible")),
    ),
  );
  console.log(
    "Passed budget geometry at all sizes, zoom levels and themes, both Back paths, tab switching and keyboard focus.",
  );
} finally {
  await browser.close();
}
