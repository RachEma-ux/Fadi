/** Recette CG-D T4/T6 : vrai moteur GeoData + MapLibre/WebGL, avec deux zones synthétiques et une tuile transparente. */
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";

// Vite de apps/web, du même code que ce test ; aucune API ni compte ne sont requis. FADI_WEB_DEV : un Vite déjà lancé.
const vite = process.env.FADI_WEB_DEV ? null : await (await createServer({
  root: fileURLToPath(new URL("../../", import.meta.url)), server: { host: "127.0.0.1", port: 0, hmr: false }, logLevel: "error",
})).listen();
const origine = new URL(process.env.FADI_WEB_DEV ?? `http://127.0.0.1:${vite.httpServer.address().port}`);
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(origine.hostname), "Le banc doit utiliser Vite local.");
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH ?? undefined,
  args: ["--enable-webgl", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 460 }, deviceScaleFactor: 1 });
  const route = new URL("/__recette-colorgram-t4-t6", origine).href;
  await page.route(route, (r) => r.fulfill({
    contentType: "text/html",
    body: '<!doctype html><meta charset="utf-8"><div id="carte" style="width:760px;height:420px;position:relative"></div>',
  }));
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    return c.toDataURL("image/png").split(",")[1];
  });
  // Une carte qui ne demande aucune tuile garderait le sol natif sans que le fond soit jamais passé dessus (X-132).
  let tuiles = 0;
  await page.route("**/__tuile-cgd/**", async (r) => {
    await r.fulfill({ contentType: "image/png", body: Buffer.from(png, "base64") });
    tuiles++;
  });
  await page.goto(route);
  const resultat = await page.evaluate(async () => {
    const { creerMoteur, originalColorgramPalette, renduColorgram2D } = await import("/e2e/colorgram/carte-native-fixture.mjs");
    const site = document.getElementById("carte");
    const composition = { camera: { lon: 0, lat: 0, zoom: 9, cap: 0 }, couches: [] };
    const ev = { surDeplacement() {}, surClic() {}, surTrace() {}, surTraceTermine() {}, surErreur(message) { throw new Error(message); } };
    const moteur = creerMoteur(site, composition, ev);
    const rectangle = (id, min, max) => ({
      type: "Feature", properties: { id }, geometry: {
        type: "Polygon", coordinates: [[[min, -0.1], [max, -0.1], [max, 0.1], [min, 0.1], [min, -0.1]]],
      },
    });
    const donnees = {
      valeurs: new Map(), categories: new Map(), rangs: new Map(), rasters: new Set(), filtres: new Map(),
      selection: null, valeursAffichees: new Map(), attributions: [],
      zones: { type: "FeatureCollection", features: [rectangle("A", -0.40, -0.2), rectangle("B", 0.2, 0.40)] },
    };
    const orig = originalColorgramPalette();
    const [a, b] = orig.colors;
    const palette = {
      ...orig, colors: orig.colors.map((c) => c.id === a.id ? { ...c, hex: "#FF0000" } : c.id === b.id ? { ...c, hex: "#00FFFF" } : c),
      bindings: { ground: b.id, vegetation: null, water: null, roads: null, buildings: null, studyBoundary: a.id },
    };
    const natif = { id: "neutre", type: "neutre" };
    const image = { id: "image-recette", type: "raster", tuiles: [location.origin + "/__tuile-cgd/{z}/{x}/{y}.png"], attribution: "", zoomMax: 9 };
    const pixels = () => {
      const c = moteur.canevas();
      const copie = document.createElement("canvas");
      copie.width = c.width; copie.height = c.height;
      const ctx = copie.getContext("2d");
      ctx.drawImage(c, 0, 0);
      const deux = (x, w) => {
        const d = ctx.getImageData(x, c.height / 4, w, c.height / 2).data;
        let rouge = 0, natif = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i] > 230 && d[i + 1] < 45 && d[i + 2] < 45) rouge++;
          if (Math.abs(d[i] - 199) < 3 && Math.abs(d[i + 1] - 123) < 3 && Math.abs(d[i + 2] - 53) < 3) natif++;
        }
        return { rouge, natif };
      };
      return {
        gauche: deux(0, Math.floor(c.width / 2)), droite: deux(Math.floor(c.width / 2), Math.floor(c.width / 2)),
        fond: [...ctx.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data],
      };
    };
    const pose = async (p, zone, f = natif) => {
      moteur.appliquer(composition, f, { ...donnees, zoneColorgram: zone, colorgram: renduColorgram2D(p, f.type === "raster" ? "image" : "neutre", new Set(["studyBoundary"])).peintures });
      if (!await moteur.attendreChargement(12_000)) throw new Error("MapLibre non stabilisé");
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return pixels();
    };
    try {
      return { base: await pose(orig, null), a: await pose(palette, "A"), b: await pose(palette, "B"),
        aucune: await pose(palette, null), image: await pose(palette, "B", image), origine: await pose(orig, "B") };
    } finally { moteur.detruire(); }
  });
  const { base, a, b, aucune, image, origine: remise } = resultat;
  assert.ok(base.gauche.natif > 10 && base.droite.natif > 10, "les deux vrais contours natifs doivent être dessinés");
  assert.ok(a.gauche.rouge > 10 && a.droite.rouge === 0 && a.droite.natif > 10, JSON.stringify(a));
  assert.ok(b.droite.rouge > 10 && b.gauche.rouge === 0 && b.gauche.natif > 10, JSON.stringify(b));
  assert.ok(aucune.gauche.rouge === 0 && aucune.droite.rouge === 0 && aucune.gauche.natif > 10 && aucune.droite.natif > 10);
  assert.notDeepEqual(b.fond, base.fond, "le sol neutre reçoit sa couleur en l’absence de fond image");
  assert.ok(tuiles > 0, "aucune tuile du fond n'a été servie : la protection du sol n'est pas prouvée");
  assert.deepEqual(image.fond, base.fond, "sous la tuile de fond transparente, le sol protégé reste natif");
  assert.ok(image.droite.rouge > 10 && image.gauche.rouge === 0);
  assert.deepEqual(remise, base, "Origine restaure la peinture native sur l’ensemble de la carte");
  console.log(JSON.stringify(resultat, null, 2));
  console.log(`Recette native du Colorgram : tout est vert, ${tuiles} tuile(s) servie(s).`);
} finally {
  await browser.close();
  await vite?.close();
}
