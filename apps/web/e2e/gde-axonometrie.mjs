// Depuis apps/web : CHROMIUM_PATH=/usr/bin/chromium node e2e/gde-axonometrie.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";

function anneau(r) {
  const origine = [-r, -r];
  return [origine, [r, -r], [r, r], [-r, r], origine];
}
const zone = {
  id: "zone-synthetique", nature: "zone", revision: 1, nom: "Zone synthétique", provenance: "Témoin synthétique",
  texte: "", geometrieReparee: false, aireM2: null, avertissement: "", creeLe: "2026-12-20T00:00:00Z",
  geometrie: {
    type: "Polygon", coordinates: [anneau(0.01)],
  },
};
const couche = {
  id: "triangle-synthetique", titre: "Triangle synthétique", description: "", typeGeometrie: "polygone",
  niveau: null, proprietesExposees: [], styleDefaut: { mode: "simple", couleur: "#1a6b70" },
  nombreObjets: 1, emprise: null, indicateurs: [], raster: null,
  version: {
    id: "v1", libelle: "1", etat: "publiee", droits: { consultation: "autorise", tuiles: "autorise" },
    empreinte: createHash("sha256").update("témoin géométrique synthétique").digest("hex"),
    attribution: "Témoin synthétique", licence: "Témoin", crsSource: "OGC:CRS84", synthetique: true, privee: true,
    urlSource: null, recupereLe: null, periode: null, precision: null, transformations: [], publieeLe: null,
    source: { id: "source-synthetique", titre: "Témoin synthétique", producteur: "", theme: "", couverture: "", description: "" },
  },
};
const serveur = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, esbuild: { jsx: "automatic" },
  server: { host: "127.0.0.1", port: 0, hmr: false }, optimizeDeps: { entries: ["e2e/gde-axonometrie-hote.tsx"] },
});
let navigateur;
try {
  await serveur.listen();
  const origine = serveur.resolvedUrls.local[0];
  navigateur = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });

  for (const [langue, largeur] of [["fr", 1280], ["en", 390]]) for (const [cas, forme] of [
    ["AB", "identique"], ["BA", "identique"], ["AB", "petit"], ["BA", "petit"],
    ["AB", "derriere"], ["BA", "derriere"], ["sans-webgl2", "identique"],
  ]) {
    const page = await navigateur.newPage({ viewport: { width: largeur, height: 900 }, hasTouch: largeur === 390 });
    try {
      const fr = langue === "fr";
      const incidents = [], demandes = [];
      page.on("pageerror", e => incidents.push(e.message));
      page.on("request", requete => demandes.push(new URL(requete.url()).pathname));
      await page.addInitScript(sansWebGl2 => {
        const ouvrir = HTMLCanvasElement.prototype.getContext;
        const dessiner = WebGL2RenderingContext.prototype.drawElements;
        const supprimerTampon = WebGL2RenderingContext.prototype.deleteBuffer;
        window.temoinAxonometrie = { contextes: 0, dessins: 0, tamponsLiberes: 0 };
        HTMLCanvasElement.prototype.getContext = function (type, ...options) {
          if (type === "webgl2" && this.classList.contains("gd-diagramme-canevas")) {
            window.temoinAxonometrie.contextes++;
            if (sansWebGl2) return null;
          }
          return ouvrir.call(this, type, ...options);
        };
        WebGL2RenderingContext.prototype.drawElements = function (...args) {
          dessiner.apply(this, args);
          if (!this.canvas.classList.contains("gd-diagramme-canevas")) return;
          const temoin = window.temoinAxonometrie;
          if (++temoin.dessins === 2) {
            const pixel = new Uint8Array(4);
            this.readPixels(this.drawingBufferWidth >> 1, this.drawingBufferHeight >> 1,
              1, 1, this.RGBA, this.UNSIGNED_BYTE, pixel);
            temoin.centre = Array.from(pixel);
          }
        };
        WebGL2RenderingContext.prototype.deleteBuffer = function (tampon) {
          if (tampon && this.canvas.classList.contains("gd-diagramme-canevas")) window.temoinAxonometrie.tamponsLiberes++;
          return supprimerTampon.call(this, tampon);
        };
      }, cas === "sans-webgl2");
      await page.route(origine + "gde-axonometrie*", r => r.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html lang="${langue}"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script type="module" src="/e2e/gde-axonometrie-hote.tsx"></script></body></html>`,
      }));
      await page.route("**/geodata/api/**", r => {
        const p = new URL(r.request().url()).pathname.slice("/geodata/api/".length);
        if (p === "zones") return r.fulfill({ json: { zones: [zone] } });
        if (p.startsWith("couches/" + couche.id + "-")) return r.fulfill({ json: { ...couche, id: p.slice("couches/".length) } });
        if (p.startsWith("tuiles/")) return r.fulfill({ contentType: "application/x-protobuf", body: Buffer.alloc(0) });
        return r.fulfill({ status: 404, json: {} });
      });

      await page.goto(origine + "gde-axonometrie?ordre=" + cas + "&forme=" + forme);
      await page.locator("[data-gd-synthetique]").waitFor();
      await page.locator("[data-gd-diagramme]").click();
      const dialogue = page.getByRole("dialog");
      const plan = dialogue.locator("svg[role=img]");
      await plan.waitFor();
      const svg = await plan.innerHTML();
      assert.equal(await page.evaluate(() => window.temoinAxonometrie.contextes), 0);
      const module3D = p => p.includes("DiagrammeAxonometrie.") || /(?:^|\/)three(?:[/.]|$)/.test(p);
      assert.equal(demandes.some(module3D), false);
      const axonometrie = dialogue.getByRole("button", { name: fr ? "Axonométrie" : "Axonometric", exact: true });
      const boutonPlan = dialogue.getByRole("button", { name: "Plan", exact: true });
      await axonometrie.click();
      if (cas === "sans-webgl2") {
        await dialogue.getByRole("status").filter({ hasText: /WebGL2/ }).waitFor();
        assert.equal(await plan.innerHTML(), svg);
        assert.equal(await boutonPlan.getAttribute("aria-pressed"), "true");
        assert.equal(await dialogue.locator("[data-gd-axonometrie]").count(), 0);
      } else {
        const canvas = dialogue.locator("canvas.gd-diagramme-canevas");
        await canvas.waitFor();
        await page.waitForFunction(() => window.temoinAxonometrie.centre);
        const [rouge, , bleu] = await page.evaluate(() => window.temoinAxonometrie.centre);
        // Le même témoin contrôle la visibilité effective et la sélection.
        // À 5 mm d'écart, A doit rester devant, même si B est dessiné après.
        const aDevant = cas === "BA" || forme === "derriere";
        assert(aDevant ? bleu > rouge : rouge > bleu, `pixel central ${langue} ${cas} ${forme} R=${rouge} B=${bleu}`);
        assert.equal(demandes.some(module3D), true);
        const taille = await canvas.boundingBox();
        assert(taille && taille.width > 0 && taille.height > 0);
        const attendu = aDevant ? "objet-A" : "objet-B";
        const selection = dialogue.locator("[data-gd-objet-selectionne]");
        if (largeur === 390) assert((await axonometrie.boundingBox()).height >= 44);
        if (largeur === 390) {
          await canvas.tap({ position: { x: taille.width / 2, y: taille.height / 2 } });
          await selection.waitFor();
          assert((await selection.textContent()).includes(attendu), "toucher " + cas + " " + forme);
          const auCentre = dialogue.getByRole("button", { name: fr ? "Sélectionner au centre" : "Select at center" });
          await auCentre.focus();
          await page.keyboard.press("Enter");
        } else {
          await canvas.click({ position: { x: taille.width / 2, y: taille.height / 2 } });
        }
        await selection.waitFor();
        assert((await selection.textContent()).includes(attendu), "sélection " + cas + " " + forme);
        const initial = await page.evaluate(() => window.temoinAxonometrie.dessins);
        await dialogue.getByRole("button", { name: fr ? "Pivoter à gauche" : "Turn left", exact: true }).click();
        await dialogue.getByRole("button", { name: fr ? "Zoom avant" : "Zoom in", exact: true }).click();
        await dialogue.getByRole("button", { name: fr ? "Cadrer" : "Fit", exact: true }).click();
        await page.waitForFunction(n => window.temoinAxonometrie.dessins > n, initial);
        const avantFermeture = await page.evaluate(() => window.temoinAxonometrie.tamponsLiberes);
        await boutonPlan.click();
        await canvas.waitFor({ state: "detached" });
        await page.waitForFunction(n => window.temoinAxonometrie.tamponsLiberes > n, avantFermeture);
        assert.equal(await plan.innerHTML(), svg);
        await selection.filter({ hasText: attendu }).waitFor();
        await axonometrie.click();
        await canvas.waitFor();
        await canvas.evaluate(el => {
          const extension = el.getContext("webgl2").getExtension("WEBGL_lose_context");
          if (!extension) throw new Error("WEBGL_lose_context indisponible sur le banc");
          extension.loseContext();
        });
        await dialogue.getByRole("status").filter({ hasText: fr ? /contexte WebGL2/ : /WebGL2 context/ }).waitFor();
        assert.equal(await plan.innerHTML(), svg);
        await axonometrie.click();
        await canvas.waitFor();
        await page.locator("[data-gd-revoquer]").evaluate(bouton => bouton.click());
        await canvas.waitFor({ state: "detached" });
        await dialogue.getByRole("status").filter({ hasText: fr ? /lecture.*indisponible/i : /reading.*unavailable/i }).waitFor();
        assert.equal(await selection.count(), 0);
      }
      assert(await dialogue.evaluate(e => e.scrollWidth <= e.clientWidth));
      assert.deepEqual(incidents, []);
      console.log(`GDE-L06 ${langue} ${largeur}px ${cas} ${forme} OK`);
    } finally {
      await page.close();
    }
  }
} finally {
  await navigateur?.close();
  await serveur.close();
}
