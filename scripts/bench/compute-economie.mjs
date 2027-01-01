#!/usr/bin/env node
/**
 * Calculs de l'analyse économique (Studio 06) dans un vrai navigateur, sur des études inventées, jusqu'à la plus grosse
 * que le serveur accepte (corps de 256 Ko). Ni serveur ni base. Usage : CHROMIUM_PATH=… N=30 node scripts/bench/compute-economie.mjs
 * « frappe » : tout ce que l'écran recalcule à chaque saisie ; « enregistrer » : lecture stricte et contrôles.
 */
import os from "node:os";
import { build } from "esbuild";
import { chromium } from "playwright";

const N = Number(process.env.N ?? 30);
const LIMITE = 256 * 1024;
const code = (await build({
  stdin: {
    contents: `import { comparerScenarios, controlerSensibilites, evaluerSensibilite, fluxScenario, lireEtudeEconomique, valoriserScenario } from "@parcours/domain-model";
      import { evaluerScenario } from "./apps/web/src/modules/studio/etudes/scenario-economique";
      globalThis.frappe = (e) => {
        const [a, b] = e.scenarios;
        const v = valoriserScenario(e, a.id), f = fluxScenario(e, a.id), c = comparerScenarios(e, a.id, b.id), s = evaluerSensibilite(e, e.sensibilites[0]);
        const soldes = f.ok && f.periodes.every((p) => p.solde !== null) ? f.periodes.map((p) => p.solde) : null;
        const r = soldes && evaluerScenario({ devise: "XTS", periode: f.pas, tauxPourcent: 1, flux: soldes }, 1201);
        return { valorises: v.couverture.valorises, van: r?.van ?? null, tri: r?.triPourcent ?? null, compare: !!c, plage: s.ok };
      };
      globalThis.enregistrer = (e) => { const l = lireEtudeEconomique(JSON.parse(JSON.stringify(e))); return l.ok && l.problemes.length + controlerSensibilites(l.etude).length === 0; };`,
    resolveDir: process.cwd(), loader: "ts",
  }, bundle: true, write: false, format: "iife", platform: "browser", minify: true,
})).outputFiles[0].text;

// Études inventées : devise d'essai XTS, valeurs sans aucun sens économique.
const hypothese = (valeur, unite, mots) => ({ etat: "hypothese", valeur, unite, justification: "essai ".repeat(mots).trim(), auteur: "banc" });
function etude({ postes, scenarios, mots, echeances = 0, chaine = false }) {
  const poste = (i, k) => ({
    id: `p${i}`, libelle: `Poste ${i}`, categorie: i % 5 === 4 ? "recette" : "investissement",
    valorisation: { mode: "unitaire", quantite: hypothese(10 + i + k, "m2", mots), prixUnitaire: hypothese(i % 5 === 4 ? 900 : 100, "XTS/m2", mots) },
    couverture: chaine && i + 1 < postes ? { relation: "inclus-dans", poste: `p${i + 1}` } : { relation: "autonome" },
    ...(echeances ? { echeancier: Array.from({ length: echeances }, (_, j) => ({ periode: i % 5 === 4 ? 1201 - echeances + j : j, part: 1 / echeances })) } : {}),
  });
  return {
    format: "studio06.etude-economique/1", question: "Banc", responsable: "banc", perimetre: "Essai", usage: null, rattachement: { type: "autonome" },
    conventions: { devise: "XTS", dateReference: "2026-01-01", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: "mois", horizon: 1200 },
    sources: [],
    scenarios: Array.from({ length: scenarios }, (_, k) => ({ id: `s${k}`, nom: `Scénario ${k}`, revision: 1, programme: null, postes: Array.from({ length: postes }, (_, i) => poste(i, k)), hypotheses: [] })),
    sensibilites: [{ scenario: "s0", poste: `p${chaine ? postes - 1 : 0}`, valeur: "quantite", unite: "m2", basse: 1, haute: 1e6, justification: "essai", auteur: "banc" }],
  };
}
const octets = (e) => Buffer.byteLength(JSON.stringify(e));
function laPlusGrosse(options) {
  let bas = 1, haut = 2000;
  while (bas < haut) { const m = Math.ceil((bas + haut) / 2); if (octets(etude({ ...options, postes: m })) <= LIMITE) bas = m; else haut = m - 1; }
  return etude({ ...options, postes: bas });
}
const etudes = {
  "ordinaire : 3 scénarios de 33 postes": etude({ postes: 33, scenarios: 3, mots: 25, echeances: 4 }),
  "limite : 3 scénarios, textes ordinaires": laPlusGrosse({ scenarios: 3, mots: 25 }),
  "limite : 2 scénarios, le plus de postes": laPlusGrosse({ scenarios: 2, mots: 1 }),
  "limite : échéanciers longs": laPlusGrosse({ scenarios: 2, mots: 1, echeances: 120 }),
  "pire cas construit : postes inclus en chaîne": laPlusGrosse({ scenarios: 2, mots: 1, chaine: true }),
};

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await navigateur.newPage();
  await page.route("http://banc.localhost/**", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><title>Banc</title>",
    headers: { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" } }));
  await page.goto("http://banc.localhost");
  await page.addScriptTag({ content: code });
  const cdp = await page.context().newCDPSession(page);
  const centile = (v, q) => { const t = [...v].sort((a, b) => a - b); return Math.round(t[Math.max(0, Math.ceil(q * t.length) - 1)] * 100) / 100; };
  const resume = (v) => ({ premierMs: Math.round(v[0] * 100) / 100, p50Ms: centile(v, 0.5), p95Ms: centile(v, 0.95), maxMs: centile(v, 1) });
  const mesures = [];
  for (const ralenti of [1, 4]) {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: ralenti });
    for (const [nom, e] of Object.entries(etudes)) {
      const r = await page.evaluate(({ e, n }) => {
        const frappes = [], enregistrements = [];
        let calcul, valide;
        for (let i = 0; i < n; i++) {
          let d = performance.now(); calcul = globalThis.frappe(e); frappes.push(performance.now() - d);
          d = performance.now(); valide = globalThis.enregistrer(e); enregistrements.push(performance.now() - d);
        }
        return { frappes, enregistrements, calcul, valide };
      }, { e, n: N });
      mesures.push({ etude: nom, processeurRalenti: ralenti, octets: octets(e), postes: e.scenarios[0].postes.length, scenarios: e.scenarios.length, calcul: r.calcul, valide: r.valide, frappe: resume(r.frappes), enregistrer: resume(r.enregistrements) });
    }
  }
  console.log(JSON.stringify({ date: new Date().toISOString(), machine: `${os.cpus()[0].model} × ${os.cpus().length}`, chromium: navigateur.version(), n: N, limiteOctets: LIMITE, mesures }, null, 2));
} finally { await navigateur.close(); }
