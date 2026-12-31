// E70 · GWS-308 · Recette sur huit territoires représentatifs (concept GeoData V3, §55) : grande métropole, ville moyenne,
// zone industrielle, zone rurale, territoire montagneux, littoral, territoire pauvre en données, territoire riche en données.
//
// Chaque territoire est une commune du découpage HCP RGPH 2024 désignée par son CODE (choix de Fadi, raison ci-dessous) ;
// son contour est relu en base (`/territoires/MA/unites/:code`) et le plus grand polygone forme la zone en cas de commune
// multipartie. Aucune coordonnée n'est écrite ici ni dans le relevé. Pour chaque territoire, le catalogue est lu deux fois.
// Les trois fiches de relief sont relevées avec leur état, leurs motifs et leurs sources. Les autres producteurs sont absents.
// Invariants vérifiés : une rubrique évaluée a une source publiée (version, empreinte, licence, attribution) ; une rubrique
// non évaluée n'a aucune valeur (jamais zéro) et dit son motif ; deux lectures successives rendent la même chose.
//
// Base requise : les fiches livrées publiées et le découpage importé (`geodata:import-reference -- --archiver`, puis
// `--fiche toutes --livraison`, puis `--decoupage`). La base de CI ne les a pas : recette locale, non inscrite en CI.
// FADI_RECETTE_JETABLE=oui E70_RELEVE=<dossier> node apps/web/e2e/geodata-territoires.mjs
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { choisirPolygone, comparerLectures, controlerCatalogueRelief, controlerTopographieMontagne,
  FICHES_RELIEF, lireReferenceCatalogue } from "./lib-geodata-territoires.mjs";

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
  { type: "territoire pauvre en données", code: "120660307", raison: "commune saharienne de moins de dix mille habitants (RGPH 2024)" },
  { type: "territoire riche en données", code: "6141010", raison: "commune retenue pour l’édition de prix FeenWay et les grilles nationales dans le relevé historique" },
];

function etatFiche(f) {
  if (!f.disponible) return { etat: "non évalué", motif: f.motif, manques: f.manques ?? [] };
  const r = f.analyse.rubriques;
  const non = r.filter(x => x.etat !== "évalué");
  return { etat: non.length ? "partiel" : "lu", rubriques: r.length, nonEvaluees: non.length,
    motifs: [...new Set(non.map(x => x.motif))], sources: [...new Map(r.flatMap(x => x.sources).map(s => [s.version, s])).values()] };
}

const nombre = v => typeof v === "number" ? v.toLocaleString("fr-FR", { maximumFractionDigits: 2 }).replace(/[\u202f\u00a0]/g, " ") : String(v);
const cellule = s => String(s).replace(/\|/g, "\\|");

/** Ce qui a été lu d'une fiche, en une ligne : valeurs principales, jamais de position. */
function lecture(f) {
  return f.valeurs.map(x => x.id + " " + nombre(x.valeur) + (x.unite ? " " + x.unite : "")).join(", ");
}

function releveMarkdown(territoires) {
  const l = ["# Relevé des huit territoires représentatifs (GeoData V3, §55)", "",
    "Produit par `apps/web/e2e/geodata-territoires.mjs` (E70, GWS-308). Une commune HCP RGPH 2024 par type, choisie par Fadi ;",
    "contour relu en base. Pour un contour multipartie, on retient le polygone dont l’anneau extérieur a la plus grande aire plane",
    "dans les coordonnées du contour (formule du lacet), avec tous ses trous. À égalité, le premier polygone est retenu.",
    "Aucune position n’est écrite. Les trois producteurs inscrits couvrent la topographie, les courbes de niveau et les pentes.",
    "« lu » indique que toutes les rubriques sont évaluées. « partiel » indique que certaines ne le sont pas.",
    "« non évalué » désigne une fiche de relief fermée avec son motif. Les autres familles ont un producteur absent.",
    "Toutes les familles de l’édition de référence doivent figurer une fois dans le catalogue.",
    "Les deux lectures HTTP 200 de chaque territoire sont comparées, durée exclue.", ""];
  for (const t of territoires) {
    const f = Object.entries(t.fiches);
    l.push(`## ${t.type} : ${t.nom} (code ${t.code})`, "", `Raison du choix : ${t.raison}.` + (t.parties > 1 ? ` Commune en ${t.parties} parties : la plus grande est mesurée.` : ""),
      `Lu ${f.filter(([, x]) => x.etat === "lu").length}, partiel ${f.filter(([, x]) => x.etat === "partiel").length}, non évalué ${f.filter(([, x]) => x.etat === "non évalué").length} sur ${f.length} fiches de relief. Lectures identiques en ${t.ms[0]} puis ${t.ms[1]} ms.`, "",
      "| Fiche | État | Lu, ou motif | Source (édition, période) |", "|---|---|---|---|");
    for (const [n, x] of f) {
      const texte = x.etat === "non évalué" ? x.motif : lecture(x) + (x.etat === "partiel" ? ". Rubriques non évaluées : " + x.motifs.join(" ") : "");
      const src = (x.sources ?? []).map(s => s.nom + " (" + [s.edition, s.periode].filter(Boolean).join(", ") + ")").join(" ; ") || "—";
      l.push(`| ${n} | ${x.etat} | ${cellule(texte)} | ${cellule(src)} |`);
    }
    if (t.autres.absentes.length) l.push("", `Producteur absent (${t.autres.absentes.length} familles) : ${t.autres.absentes.join(", ")}.`);
    l.push("");
  }
  return l.join("\n");
}

const reference = lireReferenceCatalogue(await readFile(new URL("../../../docs/workstreams/moteur-3d/GDE-L09-0-SOURCES.tsv", import.meta.url)));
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
    const { forme, parties } = choisirPolygone(contour);
    const z = await appel("decoupages/zones", { nom: "E70 " + t.type, forme });
    assert.equal(z.statut, 201, t.type + " : zone refusée " + JSON.stringify(z.corps).slice(0, 200));
    const selection = { zoneId: z.corps.zoneId, revision: z.corps.revision, carte: null };
    const lire = () => appel("catalogue-thematique", { definition: null, selection });
    const [a, b] = [await lire(), await lire()];
    comparerLectures(a, b, t.type);
    assert.equal(a.corps?.empreinte, reference.empreinte, t.type + " : édition différente de la référence livrée");
    const { fiches, absentes } = controlerCatalogueRelief(t.type, a.corps.familles, reference.familles);
    const relief = t.type === "territoire montagneux"
      ? controlerTopographieMontagne(fiches.topographie, await appel("terrain/jeux?produit=MNT"))
      : null;
    releve.push({ ...t, nom, parties, ms: [a.ms, b.ms], stable: true, ...(relief && { relief }),
      fiches: Object.fromEntries(Object.entries(fiches).map(([n, f]) => [n, { ...etatFiche(f), valeurs: f.disponible
        ? f.analyse.rubriques.filter(x => x.etat === "évalué").map(x => ({ id: x.id, lieu: x.lieu ?? null, valeur: x.valeur, unite: x.unite })) : [] }])),
      autres: { total: absentes.length, disponibles: [], absentes } });
    const n = Object.values(releve.at(-1).fiches);
    console.log(t.type.padEnd(30), nom.padEnd(36), "lu", n.filter(x => x.etat === "lu").length, "partiel", n.filter(x => x.etat === "partiel").length,
      "non évalué", n.filter(x => x.etat === "non évalué").length, "producteurs absents", absentes.length, a.ms + " / " + b.ms + " ms");
  }
  console.log("Topographie en montagne", releve.find(r => r.type === "territoire montagneux").relief);
  if (process.env.E70_RELEVE) {
    await mkdir(process.env.E70_RELEVE, { recursive: true });
    await writeFile(process.env.E70_RELEVE + "/releve-territoires.json", JSON.stringify({ format: "geodata.releve-territoires/1", fiches: FICHES_RELIEF, territoires: releve }, null, 2) + "\n");
    await writeFile(process.env.E70_RELEVE + "/releve-territoires.md", releveMarkdown(releve));
  }
} finally { await browser.close(); }
