/**
 * Planche en anglais, lot A : captures de la barre d'aide et du panneau Instructeur, en anglais, à 390 px (téléphone)
 * et à 1280 px (bureau), pour une dizaine d'outils. Vérifie que rien n'est coupé : la consigne de la barre d'aide et
 * chaque ligne de l'Instructeur tiennent dans leur boîte (pas de débordement horizontal, pas de points de suspension).
 * En-tête commun des panneaux flottants : titre sur la marge du contenu, croix de 44 px à droite, dans le panneau.
 * Planche détachée : l'aide d'un outil choisi dans l'autre fenêtre s'écrit en anglais, « Close » n'y devient pas « Closed ».
 * À jouer sur une instance locale jetable.
 *
 *   BASE_URL=http://localhost:3001 node apps/web/e2e/planche-anglais-outils.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { ecarterBarreActions } from "./lib-barre.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(BASE).hostname)) throw new Error("Instance locale jetable seulement.");
const OUT = process.env.OUT ?? "docs/atelier/captures/planche-anglais-outils";
mkdirSync(OUT, { recursive: true });
const OUTILS = ["selection", "ligne", "rectangle", "cercle", "deplacer", "faire-pivoter", "echelle", "pousser-tirer", "metre", "peinture", "decalage"];
/** Outils absents de la palette de départ. */
const TOUCHES = { cercle: "c" };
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
        const lignes = s.webkitLineClamp !== "none" && el.scrollHeight > el.clientHeight + 1;
        const ellipse = s.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1;
        if (deborde || ellipse || lignes) out.push((el.textContent ?? "").trim().slice(0, 80));
      }
    }
    return out;
  }, zone);

/** En-tête d'un panneau : même marge que le contenu à gauche et à droite, croix de 44 px entièrement dans le panneau. */
async function tete(page, largeur, id, bouton = page.locator(`[data-planche-panneau-icone="${id}"]`)) {
  const panneau = page.locator(`[data-planche-panneau="${id}"]`);
  if ((await panneau.count()) === 0) await bouton.click();
  await panneau.waitFor({ timeout: 5000 });
  const m = await panneau.evaluate((p) => {
    const boite = (e) => e.getBoundingClientRect();
    const t = p.querySelector(":scope > .canevas-panneau-tete"), croix = t.querySelector(".canevas-fermer");
    const marge = parseFloat(getComputedStyle(t).paddingLeft);
    return { marge, titre: boite(t.querySelector("h3")).left - boite(t).left, icone: boite(t).right - boite(croix.querySelector("svg")).right, bouton: boite(t).right - boite(croix).right, l: boite(croix).width, h: boite(croix).height };
  });
  check(`${largeur} px · en-tête « ${id} » : titre et croix sur la marge du contenu, cible de 44 px`,
    Math.abs(m.titre - m.marge) <= 1 && Math.abs(m.icone - m.marge) <= 1 && m.bouton >= 0 && m.l >= 44 && m.h >= 44, JSON.stringify(m));
  await panneau.locator(".canevas-fermer").first().click();
}

/** Fenêtre séparée simulée par un cadre de même origine, comme dans planche-detachee-documents.mjs. */
async function detachee(page) {
  await page.evaluate(() => {
    Object.defineProperty(window, "documentPictureInPicture", { configurable: true, value: {
      requestWindow: async ({ width, height }) => {
        const f = document.createElement("iframe");
        f.setAttribute("data-fenetre-detachee", "");
        f.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px;z-index:99999;background:#fff`;
        document.body.appendChild(f);
        return f.contentWindow;
      },
    } });
  });
  await page.locator("[data-planche-detacher]").click();
  const fenetre = page.frameLocator("[data-fenetre-detachee]");
  await fenetre.locator("[data-planche-etat]").waitFor({ timeout: 10000 });
  for (const id of ["ligne", "selection", "rectangle"]) {
    await fenetre.locator(`[data-planche-outil="${id}"]`).first().click();
    await page.waitForFunction((x) => window.fadiPlanche.outil() === x, id, { timeout: 5000 });
    const aide = (await fenetre.locator("[data-planche-etat]").textContent()) ?? "";
    check(`détachée · ${id} : barre d'aide en anglais`, /^Click /.test(aide) && !/Cliquez|glisser|Maj/.test(aide), aide);
  }
  const closed = await fenetre.locator("[data-planche-porte]").evaluate((p) => [...p.querySelectorAll("button")].filter((b) => /^Closed$/.test((b.textContent ?? "").trim()) || /^Closed\b/.test(b.getAttribute("aria-label") ?? "")).length);
  check("détachée : aucun bouton « Closed »", closed === 0, String(closed));
}

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  for (const l of LARGEURS) {
    const ctx = await sectionsOuvertes(navigateur.newContext({ viewport: l.viewport, isMobile: l.isMobile ?? false, hasTouch: l.hasTouch ?? false, locale: "en-GB" }));
    await ctx.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
    const page = await ctx.newPage();
    await ecarterBarreActions(page);
    await inscrireDansLaPage(page, `anglais-a-${l.nom}-${Date.now()}@example.com`, "planche-pass-123", BASE);
    await page.waitForURL(/\/(projets|accueil)/);
    // Planche du module Sandbox (celle qui porte le catalogue des outils), pas l'ancienne Planche de l'Atelier.
    await page.goto(`${BASE}/sandbox`);
    await page.waitForSelector("[data-sandbox-page] [data-sandbox-planche] [data-planche-vue] canvas", { timeout: 30000 });
    await page.waitForFunction(() => !!window.fadiPlanche, null, { timeout: 30000 });
    for (const id of OUTILS) {
      // Par le bouton de la palette ; un outil qu'elle ne montre pas (Cercle) se prend par sa touche.
      const bouton = page.locator(`[data-planche-outil="${id}"]`).first();
      if (await bouton.isVisible()) await bouton.click();
      else {
        await page.locator("[data-planche-vue]").focus();
        await page.keyboard.press(TOUCHES[id]);
      }
      await page.waitForFunction((x) => window.fadiPlanche.outil() === x, id, { timeout: 5000 });
      // Jusqu'à 760 px, la consigne tient exprès sur une ligne coupée (6d32e94e) : son texte entier se lit dans « ? ».
      const etroit = l.viewport.width <= 760;
      let consigne = null;
      const pied = await page.locator(".planche-bas").evaluate((e) => [e, ...e.querySelectorAll("[aria-label], [title], [placeholder]")]
        .flatMap((x) => [x === e ? [...e.querySelectorAll("p, span, button")].map((y) => y.textContent).join(" ") : "", x.getAttribute("aria-label"), x.getAttribute("title"), x.getAttribute("placeholder")])
        .filter(Boolean).join(" ").match(/\b(Aide|Langue|Cliquez|Maj|glisser|maintenu|aucune|Repère|Unité|Périphérique|Barre|Rien)\b/gi) ?? []);
      check(`${l.nom} px · ${id} : barre du bas et ses infobulles sans français`, pied.length === 0, pied.join(", "));
      if (!etroit) {
        const aide = await coupes(page, "[data-planche-etat]");
        check(`${l.nom} px · ${id} : barre d'aide entière`, aide.length === 0, aide.join(" | "));
      } else {
        consigne = await page.locator("[data-planche-etat]").evaluate((e) => {
          const s = getComputedStyle(e), c = e.querySelector(".planche-consigne");
          return { h: e.getBoundingClientRect().height, blanc: s.whiteSpace, coupe: s.textOverflow, texte: (c?.textContent ?? "").replace(/\s+/g, " ").trim() };
        });
        check(`${l.nom} px · ${id} : consigne sur une seule ligne`, consigne.h <= 26 && consigne.blanc === "nowrap" && consigne.coupe === "ellipsis" && consigne.texte.length > 0, JSON.stringify(consigne));
      }
      await page.locator('[data-planche-panneau-icone="instructeur"]').click();
      const panneau = page.locator('[data-planche-panneau="instructeur"]');
      await panneau.waitFor({ timeout: 5000 });
      await panneau.locator("details[data-section-pliable][open]").first().waitFor({ timeout: 5000 });
      check(`${l.nom} px · ${id} : Instructeur, sections ouvertes`, (await panneau.locator("details[data-section-pliable]:not([open])").count()) === 0);
      const instr = await coupes(page, '[data-planche-panneau="instructeur"]');
      check(`${l.nom} px · ${id} : Instructeur entier`, instr.length === 0, instr.join(" | "));
      if (consigne) {
        const lu = await panneau.evaluate((p) => (p.textContent ?? "").replace(/\s+/g, " "));
        check(`${l.nom} px · ${id} : consigne entière dans « ? »`, lu.includes(consigne.texte), consigne.texte);
      }
      const francais = await panneau.evaluate((p) => (p.textContent ?? "").match(/\b(maintenu|Flèche|Cliquez|Sélectionnez|aucune|après)\b/g) ?? []);
      check(`${l.nom} px · ${id} : Instructeur sans français`, francais.length === 0, francais.join(", "));
      await page.screenshot({ path: `${OUT}/${l.nom}-${id}.png` });
      await page.locator('[data-planche-panneau-icone="instructeur"]').click();
    }
    // Au téléphone, les options d'un outil (Décalage) recouvrent le bouton Agents : revenir à la sélection d'abord.
    await page.locator('[data-planche-outil="selection"]').first().click();
    await page.waitForFunction(() => window.fadiPlanche.outil() === "selection", null, { timeout: 5000 });
    await tete(page, l.nom, "instructeur");
    await tete(page, l.nom, "info-entite");
    await tete(page, l.nom, "agents", page.locator("[data-planche-bouton-agents]"));
    if (!l.isMobile) await detachee(page);
    await ctx.close();
  }
} finally {
  await navigateur.close();
}
console.log(echecs ? `${echecs} contrôle(s) en échec` : "Tous les contrôles passent.");
process.exit(echecs ? 1 : 0);
