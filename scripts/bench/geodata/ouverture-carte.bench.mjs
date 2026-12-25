#!/usr/bin/env node
/**
 * GWS-302 (INT-08) : mesures de performance GeoData à froid et à chaud, p50 et p95, avec machine, navigateur et jeu
 * déclarés. Jamais un seul temps.
 *
 * Mesures (contre l'API construite qui sert l'application, `BASE_URL`) :
 * - ouverture de la carte : navigation vers /geodata jusqu'à `data-gd-etat-moteur="pret"` (MapLibre chargé, carte prête) ;
 *   à froid = nouveau contexte de navigateur (aucun cache HTTP, aucun service worker), session reprise par ses cookies ;
 *   à chaud = rechargement dans le même contexte ;
 * - lectures de l'API GeoData appelées à l'ouverture (`/espace`, `/catalogue`, `/zones`, `/territoires`) : première lecture
 *   d'un contexte neuf (froid) puis lectures répétées (chaud), temps mesuré dans la page (fetch, performance.now).
 * Budgets du plan terrain (TER-D14, docs/workstreams/geodata/terrain/DECISIONS.md) rapportés à côté, jamais affirmés :
 * vue < 3 s. Le budget « point < 1 s en cache » demande un jeu de terrain servi : non mesuré ici, dit dans le rapport.
 *
 *   BASE_URL=http://localhost:3001 API_LOG=<journal de l'API> CHROMIUM_PATH=… N=20 \
 *     node scripts/bench/geodata/ouverture-carte.bench.mjs > rapport.md
 * Le compte de mesure est créé par l'inscription (lien lu dans API_LOG ou MAILPIT_URL). Le jeu est celui de la base
 * visée : le rapport compte ses couches publiées et le dit.
 */
import { execFileSync } from "node:child_process";
import os from "node:os";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "../../../apps/web/e2e/lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const N = Number(process.env.N ?? 20);
const LECTURES = ["/geodata/api/espace", "/geodata/api/catalogue", "/geodata/api/zones", "/geodata/api/territoires"];

const quantile = (valeurs, q) => {
  const v = [...valeurs].sort((a, b) => a - b);
  if (!v.length) return NaN;
  const i = (v.length - 1) * q, b = Math.floor(i);
  return v[b] + (v[Math.min(b + 1, v.length - 1)] - v[b]) * (i - b);
};
const ligne = (nom, v, budget = "") => `| ${nom} | ${v.length} | ${quantile(v, 0.5).toFixed(0)} | ${quantile(v, 0.95).toFixed(0)} | ${Math.min(...v).toFixed(0)} | ${Math.max(...v).toFixed(0)} | ${budget} |`;

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const version = navigateur.version();
const amorce = await navigateur.newContext({ locale: "fr-FR", viewport: { width: 1280, height: 844 } });
const p0 = await amorce.newPage();
await inscrireDansLaPage(p0, `bench-geodata-${Date.now().toString(36)}@example.test`, "bench-geodata-mesure-123", BASE);
await p0.waitForURL((u) => !u.pathname.startsWith("/compte"), { timeout: 30_000 }).catch(() => undefined);
const session = await amorce.storageState();
await p0.goto(`${BASE}/geodata`);
await p0.waitForFunction(() => document.querySelector("[data-gd-moteur]")?.getAttribute("data-gd-etat-moteur") === "pret", null, { timeout: 60_000 });
const webgl = await p0.evaluate(() => { const g = document.createElement("canvas").getContext("webgl2") ?? document.createElement("canvas").getContext("webgl"); const e = g?.getExtension("WEBGL_debug_renderer_info"); return g ? String(e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER)) : "aucun"; });
const jeu = await p0.evaluate(async () => { const r = await fetch("/geodata/api/catalogue"); const c = r.ok ? await r.json() : null; return c ? (c.couches ?? []).length : null; });
await amorce.close();

const ouverture = async (page) => {
  const t0 = Date.now();
  await page.goto(`${BASE}/geodata`, { waitUntil: "commit" });
  await page.waitForFunction(() => document.querySelector("[data-gd-moteur]")?.getAttribute("data-gd-etat-moteur") === "pret", null, { timeout: 60_000, polling: 20 });
  return Date.now() - t0;
};
const lire = (page, chemin) => page.evaluate(async (c) => { const t = performance.now(); const r = await fetch(c, { cache: "no-store" }); await r.arrayBuffer(); if (!r.ok) throw new Error(`${c} : ${r.status}`); return performance.now() - t; }, chemin);

// Requêtes de l'API GeoData par ouverture, hors tuiles (celles qui comptent dans la limite de l'API, X-257).
const LIMITE_TUILES = /\/geodata\/api\/(tuiles|etiquettes|raster|terrain\/tuiles|terrain\/courbes|fonds-relais)\//;
const requetesParOuverture = [];
const compter = (page) => { let n = 0; page.on("request", (r) => { const u = r.url(); if (u.includes("/geodata/api/") && !LIMITE_TUILES.test(u)) n++; }); return () => n; };
const froid = [], chaud = [], lecturesFroid = Object.fromEntries(LECTURES.map((c) => [c, []])), lecturesChaud = Object.fromEntries(LECTURES.map((c) => [c, []]));
for (let i = 0; i < N; i++) {
  const ctx = await navigateur.newContext({ locale: "fr-FR", viewport: { width: 1280, height: 844 }, storageState: session, serviceWorkers: "block" });
  const page = await ctx.newPage();
  const lu = compter(page);
  froid.push(await ouverture(page));
  await page.waitForLoadState("networkidle").catch(() => undefined);
  requetesParOuverture.push(lu());
  for (const c of LECTURES) lecturesFroid[c].push(await lire(page, c));
  await ctx.close();
}
const ctx = await navigateur.newContext({ locale: "fr-FR", viewport: { width: 1280, height: 844 }, storageState: session, serviceWorkers: "block" });
const page = await ctx.newPage();
await ouverture(page);
for (let i = 0; i < N; i++) {
  chaud.push(await ouverture(page));
  for (const c of LECTURES) lecturesChaud[c].push(await lire(page, c));
}
await navigateur.close();

const commit = (() => { try { return execFileSync("git", ["rev-parse", "--short=9", "HEAD"], { encoding: "utf8" }).trim(); } catch { return "inconnu"; } })();
const cpu = os.cpus();
console.log(`# GWS-302 — GeoData à froid et à chaud (${new Date().toISOString()})

- Code mesuré : \`${commit}\` ; serveur : ${BASE} (API construite qui sert l'application).
- Machine : ${cpu.length} cœur(s) ${cpu[0]?.model ?? "?"}, ${(os.totalmem() / 2 ** 30).toFixed(1)} Gio, ${os.type()} ${os.release()} ; navigateur et serveur sur la même machine.
- Navigateur : Chromium ${version}, fenêtre 1280 × 844, rendu WebGL : ${webgl}.
- Jeu : base visée, ${jeu ?? "?"} couche(s) au catalogue du compte de mesure. ${jeu ? "" : "Sans couche : l'ouverture mesure le fond et le moteur, pas l'affichage de couches."}
- Requêtes de l'API GeoData hors tuiles par ouverture à froid (limite de l'API) : p50 ${quantile(requetesParOuverture, 0.5).toFixed(0)}, max ${Math.max(...requetesParOuverture)}.
- Limite de l'API du serveur mesuré : \`API_RATE_LIMIT=${process.env.API_RATE_LIMIT_SERVEUR ?? "non déclarée"}\` (un banc enchaîne les ouvertures plus vite qu'une personne : la limite de production le refuserait, voir X-257).
- ${N} relevés par mesure. Froid : nouveau contexte (aucun cache HTTP, service worker bloqué). Chaud : rechargement du même contexte.

| Mesure (ms) | n | p50 | p95 | min | max | Budget |
|---|---|---|---|---|---|---|
${ligne("Ouverture de la carte, à froid", froid, "vue < 3 s (TER-D14)")}
${ligne("Ouverture de la carte, à chaud", chaud, "vue < 3 s (TER-D14)")}
${LECTURES.map((c) => ligne(`${c}, première lecture`, lecturesFroid[c])).join("\n")}
${LECTURES.map((c) => ligne(`${c}, lecture répétée`, lecturesChaud[c])).join("\n")}

Non mesuré ici : altitude au point en cache (budget < 1 s) et vue avec couches de terrain, faute de jeu de terrain servi sur cette base.
`);
