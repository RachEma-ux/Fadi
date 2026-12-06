/** F17 : UTC conservé sur deux navigateurs ; l'autorité du décalage est l'API, pas Chromium. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { chromium, request } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const racine = fileURLToPath(new URL("../../../", import.meta.url));
const require = createRequire(new URL("../../../apps/api/package.json", import.meta.url));
const { build } = require("esbuild");
const base = (process.env.BASE_URL ?? "").replace(/\/$/, "");
const zone = "Africa/Casablanca";
const source = await build({
  stdin: { contents: `export { lireTableFuseauSolaire, instantSolaireCivil } from "./packages/sandbox-planche-model/src/fuseau-solaire-utc.ts";
     export { positionSoleil } from "./packages/sandbox-planche-model/src/soleil-l5.ts";`, resolveDir: racine, loader:"ts" },
  bundle: true, platform:"browser", format:"iife", write:false, globalName:"f17Test",
});
const client = await request.newContext();
let browser;
try {
  const compte = await inscrireAvecContexte(client, base, {email:`f17-${randomUUID()}@example.com`, password:randomUUID()});
  assert.equal(compte.status, 201);
  const r = await client.get(`${base}/sandbox/preferences/fuseau-solaire?zone=${encodeURIComponent(zone)}&annee=2026`);
  assert.equal(r.status(), 200);
  const table = await r.json();
  console.log(JSON.stringify({runtimeNode:process.versions.node, tzNode:process.versions.tz ?? null, tzAPI:table.tzdata ?? null, etat:table.etat, motif:table.motif}));
  // Pas de succès silencieux si l'image réellement utilisée ne qualifie pas sa source.
  assert.equal(table.etat, "qualifie");
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
  console.log("Chromium", browser.version());
  const mesures = [];
  for (const timezoneId of ["America/New_York", "Asia/Tokyo"]) {
    const contexte = await browser.newContext({timezoneId});
    try {
      const p = await contexte.newPage();
      await p.setContent("<!doctype html><title>Fuseau solaire F17</title>");
      await p.addScriptTag({ content: source.outputFiles[0].text });
      const v = await p.evaluate(({table, zone}) => {
        const { lireTableFuseauSolaire, instantSolaireCivil, positionSoleil } = window.f17Test;
        const t = lireTableFuseauSolaire(table, zone);
        if (lireTableFuseauSolaire({format:"fuseau-solaire/1", etat:"non-evalue"}, zone) !== null) throw new Error("Autorité absente acceptée.");
        if (!t) throw new Error("Table API non qualifiée dans le lecteur.");
        const lire = ([mois, jour]) => {
          const instant = instantSolaireCivil(t, 2026, mois, jour, 12);
          if (!instant) throw new Error("Heure civile non résolue");
          const position = positionSoleil({ annee:2026, mois, jour, heure:12, decalageMinutes:instant.minutes,latitude:33.6,longitude:-7.6 });
          return { ...instant, hauteur:position.hauteur, azimut:position.azimut };
        };
        const dates = [[9,19],[9,21],[12,21]];
        const navigateur = dates.map(([mois, jour]) => {
          const p = new Intl.DateTimeFormat("en-GB", { timeZone:zone, timeZoneName:"longOffset" })
            .formatToParts(Date.UTC(2026, mois - 1, jour, 12));
          return p.find(x => x.type === "timeZoneName")?.value ?? null;
        });
        const avant = dates.map(lire);
        // Même navigateur mais son horloge locale est rendue inutilisable : le code testé ne doit pas s'y reporter.
        const ancienne = Intl.DateTimeFormat;
        try {
          Intl.DateTimeFormat = function() { throw new Error("Intl navigateur interdit pour le décalage"); };
          return { avant, apres:dates.map(lire), navigateur, tzdata:t.tzdata };
        } finally { Intl.DateTimeFormat = ancienne; }
      }, {table,zone});
      console.log(JSON.stringify({timezoneId, ...v}));
      if (browser.version().startsWith("141.")) {
        // Témoin #747 : ne pas réparer la tzdata navigateur pour faire passer F17.
        assert.equal(v.navigateur[1], "GMT+01:00");
      }
      assert.deepEqual(v.avant, v.apres);
      assert.deepEqual(v.apres.map((x) => x.minutes), [60, 0, 0]);
      assert.deepEqual(v.apres.map((x) => x.utc), [Date.UTC(2026,8,19,11), Date.UTC(2026,8,21,12), Date.UTC(2026,11,21,12)]);
      mesures.push(v.apres);
    } finally { await contexte.close(); }
  }
  assert.deepEqual(mesures[0], mesures[1]);
  console.log("F17 : autorité API qualifiée, même temps légal, même UTC et même soleil avec deux fuseaux navigateur.");
} finally { await client.dispose(); if (browser) await browser.close(); }
