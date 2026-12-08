// Recette Chromium sur un serveur Fadi. Les services privés utilisent des réponses de test.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const url = process.env.BASE_URL ?? "http://localhost:3001";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const results = [];
try {
  for (const [width, height, frameBudget, language] of [[1440, 1000, 33, "fr"], [390, 844, 50, "en"]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 600,
      reducedMotion: "reduce", locale: language, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.addInitScript(lang => localStorage.setItem("fadi.langue", lang), language);
    await page.route("**/auth/me", route => route.fulfill({ json: {
      id: "release-fixture", displayName: "Studio", email: "test@example.invalid", emailVerified: true,
    } }));
    await page.route("**/projects", route => route.fulfill({ json: [] }));
    await page.route("**/geodata/api/territoires", route => route.fulfill({ json: { pays: [] } }));
    await page.route("**/studio05/api/catalogues/actif", route => route.fulfill({ json: { catalogue: null } }));
    await page.goto(url + "/studio/analyse-sites");
    const studio = page.locator(".analyse-sites");
    const canvas = studio.locator("canvas");
    await canvas.waitFor();
    const links = studio.locator("nav a");
    assert.equal(await links.count(), 7);
    const consoleLink = studio.locator('header a[href="/studio/console"]');
    const card = page.locator('[data-studio-console-carte="analyse-sites"]');
    const cdp = await context.newCDPSession(page);
    const counts = [];
    const entryMs = [];
    // Mesurer l'interaction après préchauffage des modules et de la session.
    for (let i = 0; i < 20; i++) {
      await consoleLink.click();
      await card.waitFor();
      await cdp.send("HeapProfiler.collectGarbage");
      const dom = await cdp.send("Memory.getDOMCounters");
      const heap = await cdp.send("Runtime.getHeapUsage");
      counts.push({ ...dom, usedHeapBytes: heap.usedSize });
      const start = performance.now();
      await card.click();
      await canvas.waitFor();
      await studio.locator(".as-sphere button").first().waitFor();
      entryMs.push(performance.now() - start);
    }
    const box = await canvas.boundingBox();
    assert.ok(box);
    const frames = page.evaluate(() => new Promise(resolve => {
      const deltas = [];
      let last;
      function frame(now) {
        if (last !== undefined) deltas.push(now - last);
        last = now;
        if (deltas.length === 90) resolve(deltas);
        else requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }));
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 0; i < 90; i++) {
      await page.mouse.move(cx + 50 * Math.sin(i / 9), cy + 15 * Math.cos(i / 9));
    }
    await page.mouse.up();
    const samples = await frames;
    await links.nth(1).focus();
    await page.keyboard.press("Enter");
    const expected = language === "fr" ? "Une étude, un contexte clair." : "One study, a clear context.";
    await studio.getByRole("heading", { name: expected, exact: true }).waitFor();
    assert.equal(await links.nth(1).getAttribute("aria-current"), "page");
    for (const [key, index] of [["Home", 0], ["ArrowLeft", 6], ["ArrowRight", 0], ["End", 6]]) {
      await page.keyboard.press(key);
      await page.waitForFunction(i => document.querySelectorAll(".analyse-sites nav a")[i]?.getAttribute("aria-current") === "page", index);
      assert.ok(await links.nth(index).evaluate(el => document.activeElement === el));
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    const p95 = values => values.toSorted((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1];
    const growing = key => counts.slice(1).every((sample, i) => sample[key] > counts[i][key]);
    results.push({ width, height, language, browser: browser.version(), entryP95Ms: p95(entryMs),
      frameP95Ms: p95(samples), frameBudgetMs: frameBudget, overflow,
      retained: counts, continuousHeapGrowth: growing("usedHeapBytes"),
      continuousNodeGrowth: growing("nodes"), continuousListenerGrowth: growing("jsEventListeners") });
    await context.close();
  }
  console.log(JSON.stringify(results, null, 2));
  for (const r of results) {
    assert.ok(r.entryP95Ms <= 2000, "Délai des contrôles " + r.width);
    assert.ok(r.frameP95Ms <= r.frameBudgetMs, "Temps de trame " + r.width);
    assert.equal(r.overflow, false);
    assert.equal(r.continuousNodeGrowth, false);
    assert.equal(r.continuousHeapGrowth, false);
    assert.equal(r.continuousListenerGrowth, false);
  }
} finally {
  await browser.close();
}
