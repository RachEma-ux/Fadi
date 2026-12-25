// E70 · GWS-308 · Recette sur huit territoires représentatifs (concept GeoData V3, §55) : grande métropole, ville moyenne,
// zone industrielle, zone rurale, territoire montagneux, littoral, territoire pauvre en données, territoire riche en données.
//
// Chaque territoire est une commune du découpage HCP RGPH 2024 désignée par son CODE (choix de Fadi, raison ci-dessous) ;
// son contour est relu en base (`/territoires/MA/unites/:code`) et posé tel quel comme zone : aucune coordonnée n'est écrite
// dans ce fichier, ni dans le relevé. Pour chaque territoire, le catalogue thématique est lu deux fois (stabilité) et chaque
// fiche branchée sur un producteur est relevée : lue, partielle ou non évaluée, avec son motif et sa source.
// Invariants vérifiés : une rubrique évaluée a une source publiée (version, empreinte, licence, attribution) ; une rubrique
// non évaluée n'a aucune valeur (jamais zéro) et dit son motif ; deux lectures successives rendent la même chose.
//
// Base requise : les fiches livrées publiées et le découpage importé (`geodata:import-reference -- --archiver`, puis
// `--fiche toutes --livraison`, puis `--decoupage`). La base de CI ne les a pas : recette locale, non inscrite en CI.
// FADI_RECETTE_JETABLE=oui E70_RELEVE=<dossier> node apps/web/e2e/geodata-territoires.mjs
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3001";
assert.ok(process.env.FADI_RECETTE_JETABLE === "oui" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base));

/** Choix de Fadi : une commune par type du §55, nommée par son code HCP ; la raison ne cite que la source livrée. */
export const TERRITOIRES = [
  { type: "grande métropole", code: "1511010", raison: "commune urbaine de plus d'un million d'habitants (RGPH 2024)" },
  { type: "ville moyenne", code: "50910101", raison: "commune entièrement urbaine, chef-lieu de région, environ deux cent mille habitants (RGPH 2024)" },
  { type: "zone industrielle", code: "61810501", raison: "commune du complexe industriel et portuaire de Jorf Lasfar (choix de Fadi)" },
  { type: "zone rurale", code: "61170527", raison: "commune sans population urbaine (RGPH 2024)" },
  { type: "territoire montagneux", code: "70410703", raison: "commune du Haut Atlas, sans population urbaine (choix de Fadi)" },
  { type: "littoral", code: "42811107", raison: "commune côtière atlantique avec sa lagune (choix de Fadi)" },
  { type: "territoire pauvre en données", code: "120660307", raison: "commune saharienne de moins de dix mille habitants (RGPH 2024), loin de toute source locale" },
  { type: "territoire riche en données", code: "6141010", raison: "seule commune avec une édition de prix publiée (FeenWay), en plus du recensement et des grilles nationales" },
];

/** Fiches du catalogue branchées sur un producteur (apps/api/src/lib/geodata/producteurs/index.ts). */
const FICHES = ["topographie", "courbes de niveau", "pentes", "visibilité", "population", "densité", "occupation du sol", "prix immobiliers", "ombres", "transports", "isochrones"];

export function etatFiche(f) {
  if (!f) return { etat: "absente" };
  if (!f.disponible) return { etat: "non évalué", motif: f.motif ?? f.condition ?? null, manques: f.manques ?? [] };
  const r = f.analyse?.rubriques ?? [];
  const non = r.filter(x => x.etat !== "évalué");
  return { etat: non.length ? "partiel" : "lu", rubriques: r.length, nonEvaluees: non.length,
    motifs: [...new Set(non.map(x => x.motif))], sources: [...new Map(r.flatMap(x => x.sources).map(s => [s.version, s])).values()] };
}

/** Invariants d'une fiche : rien d'évalué sans source, rien de non évalué avec une valeur ou sans motif. */
export function controlerFiche(nom, f) {
  if (!f?.disponible) {
    assert.ok(typeof (f?.motif ?? f?.condition) === "string" && (f.motif ?? f.condition).length > 0, nom + " : motif absent");
    return;
  }
  for (const x of f.analyse.rubriques) {
    if (x.etat === "évalué") {
      assert.ok(x.valeur !== null && x.motif === null, nom + "/" + x.id + " : évalué sans valeur");
      assert.ok(x.sources.length > 0, nom + "/" + x.id + " : valeur sans source");
      for (const s of x.sources) for (const k of ["nom", "version", "empreinte", "licence", "attribution", "publieeLe"])
        assert.ok(typeof s[k] === "string" && s[k].length > 0, nom + "/" + x.id + " : source sans " + k);
    } else {
      assert.equal(x.valeur, null, nom + "/" + x.id + " : une valeur absente n'est jamais un nombre");
      assert.ok(typeof x.motif === "string" && x.motif.length > 0, nom + "/" + x.id + " : non évalué sans motif");
    }
  }
}

const nombre = (v, d = 0) => typeof v === "number" ? v.toLocaleString("fr-FR", { maximumFractionDigits: d }).replace(/[\u202f\u00a0]/g, " ") : String(v);
const cellule = s => String(s).replace(/\|/g, "\\|");

/** Ce qui a été lu d'une fiche, en une ligne : valeurs principales, jamais de position. */
function lecture(n, f) {
  const v = f.valeurs, un = id => v.find(x => x.id === id);
  if (n === "population") return v.map(x => nombre(x.valeur) + " personnes").join(", ");
  if (n === "densité") return v.map(x => nombre(x.valeur) + " personnes/km²").join(", ");
  if (n === "occupation du sol") {
    const classes = v.filter(x => x.id === "part-classe").slice(0, 3).map(x => x.lieu + " " + nombre(x.valeur, x.valeur < 1 ? 1 : 0) + " %");
    return classes.join(", ") + " ; " + nombre(un("cellules-comptees")?.valeur) + " cellules d'environ " + nombre(un("pas-de-la-grille-metres")?.valeur) + " m";
  }
  if (n === "prix immobiliers") return v.length + " prix au m² publiés (" + [...new Set(v.map(x => x.id))].join(", ") + ")";
  return v.map(x => x.id + " " + nombre(x.valeur, 2) + (x.unite ? " " + x.unite : "")).join(", ");
}

function releveMarkdown(territoires) {
  const l = ["# Relevé des huit territoires représentatifs (GeoData V3, §55)", "",
    "Produit par `apps/web/e2e/geodata-territoires.mjs` (E70, GWS-308). Une commune HCP RGPH 2024 par type, choisie par Fadi ;",
    "contour relu en base, aucune position écrite. « lu » : toutes les rubriques évaluées ; « partiel » : certaines non évaluées ;",
    "« non évalué » : la fiche est fermée, avec son motif. Deux lectures successives par territoire (stabilité, durée en ms).", ""];
  for (const t of territoires) {
    const f = Object.entries(t.fiches);
    l.push(`## ${t.type} : ${t.nom} (code ${t.code})`, "", `Raison du choix : ${t.raison}.` + (t.parties > 1 ? ` Commune en ${t.parties} parties : la plus grande est mesurée.` : ""),
      `Lu ${f.filter(([, x]) => x.etat === "lu").length}, partiel ${f.filter(([, x]) => x.etat === "partiel").length}, non évalué ${f.filter(([, x]) => x.etat === "non évalué").length} sur ${f.length} fiches ; lectures ${t.ms[0]} puis ${t.ms[1]} ms, ${t.stable ? "identiques" : "DIFFÉRENTES"} ; autres familles du catalogue : ${t.autres.total}, ${t.autres.disponibles.length} disponibles.`, "",
      "| Fiche | État | Lu, ou motif | Source (édition, période) |", "|---|---|---|---|");
    for (const [n, x] of f) {
      const texte = x.etat === "non évalué" ? x.motif : lecture(n, x) + (x.etat === "partiel" ? " ; non évalué : " + x.motifs.join(" ") : "");
      const src = (x.sources ?? []).map(s => s.nom + " (" + [s.edition, s.periode].filter(Boolean).join(", ") + ")").join(" ; ") || "—";
      l.push(`| ${n} | ${x.etat} | ${cellule(texte)} | ${cellule(src)} |`);
    }
    l.push("");
  }
  return l.join("\n");
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const releve = [];
try {
  const page = await browser.newPage();
  const compte = { email: `e70-${randomUUID()}@example.com`, password: "gd-e70-" + randomUUID() };
  assert.equal((await inscrireAvecContexte(page.request, base, compte)).status, 201);
  assert.equal((await page.goto(base + "/geodata/api/espace")).status(), 200);
  const appel = (path, data) => page.evaluate(async ({ path, data }) => {
    const debut = performance.now();
    const r = await fetch("/geodata/api/" + path, data === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    return { statut: r.status, corps: await r.json(), ms: Math.round(performance.now() - debut) };
  }, { path, data });
  const decoupage = await appel("territoires/MA/decoupage");
  assert.equal(decoupage.statut, 200);
  assert.ok(decoupage.corps.entites.length > 0, "base sans découpage : importer les fiches livrées puis --decoupage (voir l'en-tête)");

  for (const t of TERRITOIRES) {
    const u = await appel("territoires/MA/unites/" + t.code);
    assert.equal(u.statut, 200, t.code + " absente du découpage en base");
    const { nom, contour } = u.corps;
    // Une zone est un seul polygone : d'une commune en plusieurs parties, la plus grande (dit dans le relevé).
    const parties = contour.type === "Polygon" ? [contour.coordinates] : contour.coordinates;
    const aire = a => Math.abs(a[0].reduce((s, p, i) => s + (i ? (a[0][i - 1][0] * p[1] - p[0] * a[0][i - 1][1]) : 0), 0));
    const forme = { type: "Polygon", coordinates: parties.reduce((m, p) => (aire(p) > aire(m) ? p : m)) };
    const z = await appel("decoupages/zones", { nom: "E70 " + t.type, forme });
    assert.equal(z.statut, 201, t.type + " : zone refusée " + JSON.stringify(z.corps).slice(0, 200));
    const selection = { zoneId: z.corps.zoneId, revision: z.corps.revision, carte: null };
    const lire = () => appel("catalogue-thematique", { definition: null, selection });
    const [a, b] = [await lire(), await lire()];
    assert.equal(a.statut, 200, t.type + " : " + JSON.stringify(a.corps).slice(0, 200));
    const fiches = Object.fromEntries(FICHES.map(n => [n, a.corps.familles.find(f => f.famille === n)]));
    for (const [n, f] of Object.entries(fiches)) controlerFiche(t.type + "/" + n, f);
    const resume = c => JSON.stringify(c.familles.map(f => [f.famille, f.disponible, f.motif ?? null, f.analyse?.rubriques ?? null]));
    const stable = resume(a.corps) === resume(b.corps);
    assert.ok(stable, t.type + " : deux lectures successives diffèrent");
    const autres = a.corps.familles.filter(f => !FICHES.includes(f.famille));
    releve.push({ ...t, nom, parties: parties.length, ms: [a.ms, b.ms], stable,
      fiches: Object.fromEntries(Object.entries(fiches).map(([n, f]) => [n, { ...etatFiche(f), valeurs: f?.analyse?.rubriques
        ?.filter(x => x.etat === "évalué").map(x => ({ id: x.id, lieu: x.lieu ?? null, valeur: x.valeur, unite: x.unite })) ?? [] }])),
      autres: { total: autres.length, disponibles: autres.filter(f => f.disponible).map(f => f.famille) } });
    const n = Object.values(releve.at(-1).fiches);
    console.log(t.type.padEnd(30), nom.padEnd(36), "lu", n.filter(x => x.etat === "lu").length, "partiel", n.filter(x => x.etat === "partiel").length,
      "non évalué", n.filter(x => x.etat === "non évalué").length, a.ms + " / " + b.ms + " ms");
  }
  // Terrain mondial publié (MNT lu à la demande) : la montagne a sa topographie, partielle, et la source la nomme.
  const jeux = await appel("terrain/jeux?produit=MNT");
  const mondial = jeux.statut === 200 && (jeux.corps.jeux ?? []).some(j => j.niveau === "mondial");
  const montagne = releve.find(r => r.type === "territoire montagneux").fiches.topographie;
  if (mondial) assert.equal(montagne.etat, "partiel", "terrain mondial publié : topographie partielle attendue en montagne");
  else assert.equal(montagne.etat, "non évalué");
  console.log("terrain mondial publié :", mondial ? "oui" : "non", "; topographie en montagne :", montagne.etat);
  // Les deux bouts du §55 : le territoire riche lit au moins autant de fiches que le pauvre.
  const lues = t => Object.values(releve.find(r => r.type === t).fiches).filter(f => f.etat !== "non évalué").length;
  assert.ok(lues("territoire riche en données") >= lues("territoire pauvre en données"));
  if (process.env.E70_RELEVE) {
    await mkdir(process.env.E70_RELEVE, { recursive: true });
    await writeFile(process.env.E70_RELEVE + "/releve-territoires.json", JSON.stringify({ format: "geodata.releve-territoires/1", fiches: FICHES, territoires: releve }, null, 2) + "\n");
    await writeFile(process.env.E70_RELEVE + "/releve-territoires.md", releveMarkdown(releve));
  }
} finally { await browser.close(); }
