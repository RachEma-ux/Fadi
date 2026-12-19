/** Témoin local Chromium de P3-4, autonome et sans connexion à une base. */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { attendreEtatCoucheAuZoom, attendreRetraitEtatCouche, observerRelectureVue } from "./lib-geodata-p3-4.mjs";

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const page = await navigateur.newPage();
  const afficher = (zoom, etats) => page.setContent(
    `<div data-geodata-page data-gd-etats-couches="${etats}"><main class="gd-carte" data-gd-zoom="${zoom}"></main></div>`,
  );
  const coucheId = "synthese";
  const zoomFinal = "5.00";

  for (let essai = 0; essai < 5; essai++) {
    await afficher("6.00", "synthese:ok");
    // Ancien P3-4 : un premier état permet de sortir de l’attente. L’assertion lit une seconde fois.
    await page.waitForFunction(() => /:ok(\s|$)/.test(document.querySelector("[data-geodata-page]")?.getAttribute("data-gd-etats-couches") ?? ""));
    await page.evaluate(() => {
      document.querySelector("main.gd-carte").setAttribute("data-gd-zoom", "5.00");
      document.querySelector("[data-geodata-page]").setAttribute("data-gd-etats-couches", "synthese:chargement");
    });
    const ancienneLecture = await page.locator("[data-geodata-page]").getAttribute("data-gd-etats-couches");
    assert.equal(ancienneLecture, "synthese:chargement");
    assert.equal(/:ok(\s|$)/.test(ancienneLecture) && !/:vide(\s|$)/.test(ancienneLecture), false);

    await afficher("6.00", "synthese:ok");
    const retrait = attendreRetraitEtatCouche(page, coucheId);
    await page.evaluate(() => document.querySelector("[data-geodata-page]").setAttribute("data-gd-etats-couches", ""));
    await retrait;
    const attente = attendreEtatCoucheAuZoom(page, coucheId, zoomFinal);
    await page.evaluate((zoom) => {
      const racine = document.querySelector("[data-geodata-page]");
      racine.setAttribute("data-gd-etats-couches", "synthese:chargement");
      document.querySelector("main.gd-carte").setAttribute("data-gd-zoom", zoom);
      setTimeout(() => racine.setAttribute("data-gd-etats-couches", "synthese:ok"), 70);
    }, zoomFinal);
    assert.deepEqual(await attente, { zoom: zoomFinal, etats: "synthese:ok" });
  }
  console.log("P3-4 : 5/5 échecs avec les deux lectures anciennes, 5/5 réussites avec l’observation unique.");

  const echangesRefuses = [
    [zoomFinal, "synthese:chargement"],
    [zoomFinal, "synthese:vide"],
    ["6.00", "synthese:ok"],
    [zoomFinal, "synthese:chargement autre:ok"],
    [zoomFinal, "synthese:ok autre:vide"],
  ];
  await afficher("6.00", "synthese:ok");
  await assert.rejects(attendreRetraitEtatCouche(page, coucheId, 200), { name: "TimeoutError" });
  console.log("P3-4 : un ancien état encore présent empêche le dernier zoom d’être validé comme observation neuve.");
  for (const [zoom, etats] of echangesRefuses) {
    await afficher(zoom, etats);
    await assert.rejects(attendreEtatCoucheAuZoom(page, coucheId, zoomFinal, 200), { name: "TimeoutError" }, `${zoom} ${etats}`);
  }
  console.log("P3-4 : 5/5 états hors critère refusés.");

  const lancienne = Promise.withResolvers();
  const repondreAncienne = Promise.withResolvers();
  const empriseAvant = [-2, -2, 2, 2];
  const empriseAttendue = [-4, -3.997565, 4, 3.997565].join(",");
  await page.route("http://p34.test/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: "<main></main>" });
    if (url.searchParams.has("ancienne")) {
      lancienne.resolve();
      await repondreAncienne.promise;
    }
    return route.fulfill({ json: { emprise: url.searchParams.get("bbox"), ancienne: url.searchParams.has("ancienne") } });
  });
  await page.goto("http://p34.test/");
  await page.evaluate((bbox) => { void fetch(`/geodata/api/couches/synthese/vue?bbox=${bbox}&ancienne=1`); }, empriseAttendue);
  await lancienne.promise;
  const relecture = await observerRelectureVue(page, coucheId, { emprise: empriseAvant, zoom: "6.00" }, async () => {
    repondreAncienne.resolve();
    await page.evaluate(async (bbox) => {
      await fetch("/geodata/api/couches/synthese/vue?bbox=-3.99,-3.99,3.99,3.99");
      await fetch("/geodata/api/couches/synthese/vue?bbox=-4,-2.001,4,80");
      await fetch(`/geodata/api/couches/autre/vue?bbox=${bbox}`);
      await fetch(`/geodata/api/couches/synthese/vue?bbox=${bbox}`);
    }, empriseAttendue);
    return zoomFinal;
  });
  assert.deepEqual(await relecture?.json(), { emprise: empriseAttendue, ancienne: false });
  console.log("P3-4 : l’ancienne requête et les emprises intermédiaires sont écartées, la réponse du zoom cible reste observable.");
} finally {
  await navigateur.close();
}
