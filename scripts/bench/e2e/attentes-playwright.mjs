/**
 * Chargé par `profil-recette.mjs --attentes` (node --import) : relève chaque appel Playwright d'une recette qui dure plus
 * de PROFIL_SEUIL_MS (2 s par défaut), avec la ligne de la recette qui l'a fait et son issue (rendu ou levé). La recette
 * n'est pas modifiée : seules les méthodes des prototypes Page, Locator, Keyboard, Mouse et BrowserContext sont enveloppées, et
 * elles rendent exactement ce qu'elles rendaient. Relevés écrits en JSON lignes dans PROFIL_ATTENTES.
 */
import { appendFileSync } from "node:fs";
import { createRequire } from "node:module";

const SORTIE = process.env.PROFIL_ATTENTES;
const RECETTE = process.env.PROFIL_RECETTE ?? "";
const SEUIL = Number(process.env.PROFIL_SEUIL_MS ?? 2000);
const requerir = createRequire(`${process.cwd()}/`);
const envelopes = new WeakSet();

function appelant() {
  const limite = Error.stackTraceLimit;
  Error.stackTraceLimit = 60;
  const pile = new Error().stack ?? "";
  Error.stackTraceLimit = limite;
  const lignes = pile.split("\n").slice(1).map((l) => l.trim());
  const dansRecette = lignes.find((l) => RECETTE && l.includes(RECETTE));
  const brut = dansRecette ?? lignes.find((l) => !l.includes("attentes-playwright") && !l.includes("node_modules") && !l.includes("node:")) ?? "?";
  const m = brut.match(/([^/(\s]+\.m?js):(\d+):\d+\)?$/);
  return m ? `${m[1]}:${m[2]}` : brut;
}

function envelopper(proto, nom) {
  if (!proto || envelopes.has(proto)) return;
  envelopes.add(proto);
  for (const cle of Object.getOwnPropertyNames(proto)) {
    if (cle === "constructor" || cle.startsWith("_")) continue;
    const d = Object.getOwnPropertyDescriptor(proto, cle);
    if (!d || typeof d.value !== "function") continue;
    const original = d.value;
    proto[cle] = function (...args) {
      const debut = performance.now();
      const r = original.apply(this, args);
      if (!r || typeof r.then !== "function") return r;
      const ou = appelant();
      const noter = (issue) => {
        const ms = performance.now() - debut;
        if (ms >= SEUIL && SORTIE) appendFileSync(SORTIE, `${JSON.stringify({ ou, appel: `${nom}.${cle}`, ms: Math.round(ms), issue })}\n`);
      };
      return r.then((v) => (noter("rendu"), v), (e) => { noter(/Timeout/i.test(String(e?.name ?? e)) ? "délai dépassé" : "levé"); throw e; });
    };
  }
}

const { chromium } = requerir("playwright");
const BrowserType = Object.getPrototypeOf(chromium);
const lancer = BrowserType.launch;
BrowserType.launch = async function (...args) {
  const navigateur = await lancer.apply(this, args);
  const ctx = await navigateur.newContext();
  const page = await ctx.newPage();
  envelopper(Object.getPrototypeOf(page), "page");
  envelopper(Object.getPrototypeOf(page.locator("html")), "locator");
  envelopper(Object.getPrototypeOf(page.keyboard), "keyboard");
  envelopper(Object.getPrototypeOf(page.mouse), "mouse");
  envelopper(Object.getPrototypeOf(ctx), "contexte");
  await ctx.close();
  return navigateur;
};
