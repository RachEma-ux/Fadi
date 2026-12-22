/**
 * Planche en anglais, lot A : captures de la barre d'aide et du panneau Instructeur, en anglais, à 390 px (téléphone)
 * et à 1280 px (bureau), pour une dizaine d'outils. Vérifie que rien n'est coupé : la consigne de la barre d'aide et
 * chaque ligne de l'Instructeur tiennent dans leur boîte (pas de débordement horizontal, pas de points de suspension).
 * Préparé sans être lancé sur le serveur de préproduction (aucun navigateur ni installation là-bas) : à jouer sur une
 * instance locale jetable.
 *
 *   BASE_URL=http://localhost:3001 node apps/web/e2e/planche-anglais-outils.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { ecarterBarreActions } from "./lib-barre.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(BASE).hostname)) throw new Error("Instance locale jetable seulement.");
const OUT = process.env.OUT ?? "docs/atelier/captures/planche-anglais-outils";
mkdirSync(OUT, { recursive: true });
const OUTILS = ["selection", "ligne", "rectangle", "cercle", "deplacer", "faire-pivoter", "echelle", "pousser-tirer", "metre", "peinture", "decalage"];
const LARGEURS = [
  { nom: "390", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  { nom: "1280", viewport: { width: 1280, height: 900 } },
];
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

/** Éléments coupés dans une zone : contenu plus large que la boîte, ou texte rendu avec des points de suspension. */
const coupes = (page, zone) =>
  page.evaluate((sel) => {
    const out = [];
    for (const racine of document.querySelectorAll(sel)) {
      for (const el of [racine, ...racine.querySelectorAll("*")]) {
        const s = getComputedStyle(el);
        if (s.display === "none" || s.visibility === "hidden") continue;
        const deborde = el.scrollWidth > el.clientWidth + 1 && s.overflowX !== "visible" && s.overflowX !== "auto" && s.overflowX !== "scroll";
        const ellipse = s.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1;
        if (deborde || ellipse) out.push((el.textContent ?? "").trim().slice(0, 80));
      }
    }
    return out;
  }, zone);

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  for (const l of LARGEURS) {
    const ctx = await navigateur.newContext({ viewport: l.viewport, isMobile: l.isMobile ?? false, hasTouch: l.hasTouch ?? false, locale: "en-GB" });
    await ctx.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
    const page = await ctx.newPage();
    await ecarterBarreActions(page);
    await inscrireDansLaPage(page, `anglais-a-${l.nom}-${Date.now()}@example.com`, "planche-pass-123", BASE);
    await page.waitForURL(/\/(projets|accueil)/);
    const r = await page.request.post(`${BASE}/examples/p118-exemple-complet/import`);
    const pid = (await r.json()).id;
    await page.goto(`${BASE}/projets/${pid}?module=atelier`);
    await page.locator("[data-mode-planche]").click();
    await page.waitForSelector("[data-planche-vue] canvas", { timeout: 30000 });
    await page.waitForFunction(() => !!window.fadiPlanche, null, { timeout: 30000 });
    for (const id of OUTILS) {
      const bouton = page.locator(`[data-planche-outil="${id}"]`).first();
      if (!(await bouton.isVisible().catch(() => false))) {
        check(`${l.nom} px · ${id} : bouton visible`, false, "outil non montré à cette largeur, à choisir par la recherche");
        continue;
      }
      await bouton.click();
      await page.waitForFunction((x) => window.fadiPlanche.outil() === x, id, { timeout: 5000 }).catch(() => {});
      const aide = await coupes(page, "[data-planche-etat]");
      check(`${l.nom} px · ${id} : barre d'aide entière`, aide.length === 0, aide.join(" | "));
      await page.locator('[data-planche-panneau-icone="instructeur"]').click();
      const panneau = page.locator('[data-planche-panneau="instructeur"]');
      await panneau.waitFor({ timeout: 5000 });
      const instr = await coupes(page, '[data-planche-panneau="instructeur"]');
      check(`${l.nom} px · ${id} : Instructeur entier`, instr.length === 0, instr.join(" | "));
      const francais = await panneau.evaluate((p) => (p.textContent ?? "").match(/\b(maintenu|Cliquez|Sélectionnez|aucune|après)\b/g) ?? []);
      check(`${l.nom} px · ${id} : Instructeur sans français`, francais.length === 0, francais.join(", "));
      await page.screenshot({ path: `${OUT}/${l.nom}-${id}.png` });
      await page.locator('[data-planche-panneau-icone="instructeur"]').click();
    }
    await ctx.close();
  }
} finally {
  await navigateur.close();
}
console.log(echecs ? `${echecs} contrôle(s) en échec` : "Tous les contrôles passent.");
process.exit(echecs ? 1 : 0);
