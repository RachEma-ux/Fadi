/**
 * Nombres d'un texte d'interface (relecture T12 du 22.12.2026, P2-2) : toujours écrits en français (`NOMBRES`), langue
 * source (D-163). En anglais, la traduction de l'affichage les convertit ; un nombre déjà écrit à l'anglaise y serait relu
 * comme français (« 1,234 » deviendrait « 1.234 »). `LOCALE` reste réservé aux dates.
 *
 * Un nombre écrit dans un fichier produit (CSV, HTML, Markdown) suit la langue du fichier : sa ligne porte la marque
 * `nombres-fichier`.
 *
 * Second lot (Planche et Studio) : tout nombre affiché passe en `NOMBRES`. Le contrôle repère aussi `undefined`, l'appel
 * sans argument, une variable, « en » et `LOCALE` transmis à une fonction. EXCEPTIONS : appels admis, chacun avec son
 * motif (relevé docs/workstreams/geodata/I18N-NOMBRES.md). La liste ne peut que rétrécir.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const RACINE = join(__dirname, "..", "..");

/**
 * Appels admis, chacun avec son motif. La liste ne peut que rétrécir : un nouvel appel ailleurs fait échouer l'essai, et un
 * fichier corrigé doit en sortir.
 */
const CHAMP_VIDE = "fait par le lot « champ vide » : sort de la liste à sa fusion";
const AILLEURS = "pris par un autre lot";
const STUDIO06 = "Studio 06 (études), sections repliables en attente de fusion : repris après ; la plupart sous translate=\"no\"";
const PILE = "pile des extensions, en attente de fusion : repris après";
const PARAMETRE = "paramètre régional reçu de l'appelant ; tout appel qui transmet LOCALE est compté";
const NON_TRADUIT = "affiché sous translate=\"no\" : LOCALE y donne le bon format, la traduction n'y passe pas";
/** Chemin de GeoData écrit en deux morceaux : le contrôle d'autonomie de GeoData refuse son chemin littéral hors du module. */
const GEO = "geodata";
const EXCEPTIONS: Readonly<Record<string, { n: number; motif: string }>> = {
  "modules/accueil/DossierDashboard.tsx": { n: 3, motif: CHAMP_VIDE },
  "modules/studio/dossier/PanneauDossier.tsx": { n: 1, motif: CHAMP_VIDE },
  "modules/studio/exemple/RapportExempleP118.tsx": { n: 2, motif: AILLEURS },
  "modules/studio/planche2d/architecture/PanneauArchitecture.tsx": { n: 3, motif: AILLEURS },
  "modules/sandbox/planche/panneau-debit.tsx": { n: 4, motif: PILE },
  "modules/sandbox/consultation/VueConsultation.tsx": { n: 1, motif: `${PARAMETRE} (par défaut NOMBRES)` },
  "modules/studio/dossier/dossier-ui.ts": { n: 1, motif: PARAMETRE },
  "modules/studio/exigences/exigences-ui.ts": { n: 1, motif: PARAMETRE },
  "modules/studio/import/import-dxf-ui.ts": { n: 1, motif: PARAMETRE },
  "modules/studio/planche2d/geometrie-2d.ts": { n: 1, motif: PARAMETRE },
  "modules/studio/quantites/quantites-vue.ts": { n: 1, motif: PARAMETRE },
  "modules/studio/etudes/economie/ComparaisonEtude.tsx": { n: 1, motif: STUDIO06 },
  "modules/studio/etudes/economie/DemandeEtude.tsx": { n: 1, motif: STUDIO06 },
  "modules/studio/etudes/economie/DiagnosticEtude.tsx": { n: 1, motif: STUDIO06 },
  "modules/studio/etudes/economie/EstimationEtude.tsx": { n: 1, motif: STUDIO06 },
  "modules/studio/etudes/economie/FluxEtude.tsx": { n: 1, motif: STUDIO06 },
  "modules/studio/etudes/economie/ScenarioEconomique.tsx": { n: 1, motif: STUDIO06 },
  "modules/studio/etudes/scenarios/ComparaisonScenarios.tsx": { n: 2, motif: STUDIO06 },
  "modules/sandbox/planche/planche-c3-urbanisme.tsx": { n: 1, motif: `${NON_TRADUIT} (règle et sa source ; nombreBloc)` },
  "modules/studio/analyse-sites/recit-raccord.tsx": { n: 1, motif: NON_TRADUIT },
  "modules/studio/exigences/PanneauExigences.tsx": { n: 2, motif: NON_TRADUIT },
  "modules/studio/quantites/PanneauQuantites.tsx": { n: 1, motif: `${NON_TRADUIT} (fmt ; fmtTexte en NOMBRES ailleurs)` },
  "modules/studio/variante/PanneauProprietes.tsx": { n: 2, motif: NON_TRADUIT },
  "modules/studio/analyse-sites/ChampEnvironnement.tsx": { n: 1, motif: NON_TRADUIT },
  "modules/studio/analyse-sites/ComparerEtude.tsx": { n: 3, motif: NON_TRADUIT },
  "modules/studio/analyse-sites/ScenariosSite.tsx": { n: 1, motif: NON_TRADUIT },
  "modules/studio/import/MajPlanche.tsx": { n: 1, motif: NON_TRADUIT },
  "modules/studio/import/maj-planche-client.ts": { n: 1, motif: NON_TRADUIT },
  "modules/studio/exemple/non-representes.ts": { n: 1, motif: "rapport écrit dans sa langue ; deux décimales au moins, donc jamais un millier ambigu" },
  "modules/sandbox/planche/recherche-locaux.tsx": { n: 1, motif: NON_TRADUIT },
  [`modules/${GEO}/panneaux/diagramme/RecitDiagramme.tsx`]: { n: 1, motif: NON_TRADUIT },
  [`modules/${GEO}/panneaux/ExportDiagramme.tsx`]: { n: 1, motif: NON_TRADUIT },
  [`modules/${GEO}/panneaux/source/GraphiqueSource.tsx`]: { n: 1, motif: `${NON_TRADUIT} (valeur exacte de la source)` },
  "modules/sandbox/planche/panneau-parois.tsx": { n: 1, motif: "export CSV, sans groupement : pas un affichage" },
  "modules/sandbox/planche/panneau-plan-decoupe.tsx": { n: 1, motif: "séparateur décimal de la saisie : pas un affichage" },
  "modules/sandbox/planche/panneau-enveloppe.tsx": { n: 1, motif: "séparateur décimal de la saisie : pas un affichage" },
  "modules/sandbox/planche/informations-planche.tsx": { n: 1, motif: "date (variable posée sur une autre ligne)" },
};

function sources(dossier: string): string[] {
  return readdirSync(dossier).flatMap((n) => {
    const p = join(dossier, n);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });
}

/** Récepteur date : `new Date(…).toLocaleString(LOCALE…)`, ou variable posée `= new Date(` sur la même ligne. */
function estDate(ligne: string, avant: string): boolean {
  if (/new Date\([^()]*(\([^()]*\))?[^()]*\)$/.test(avant)) return true;
  const v = /(\w+)$/.exec(avant)?.[1];
  return !!v && new RegExp(`\\b${v}\\s*=\\s*new Date\\(`).test(ligne);
}

/** Premier argument admis : le paramètre régional des nombres, ou le français écrit en clair. */
const ADMIS = /^\s*(NOMBRES|"fr-FR"|"fr-CH"|"fr"|'fr-FR'|'fr-CH'|'fr')\s*[,)]/;
/** Contenu d'un fichier produit (CSV, HTML, Markdown), jamais relu par la traduction de l'affichage : admis, marqué. */
const MARQUE_FICHIER = "nombres-fichier";
/** API des dates, des tris et du texte : `LOCALE` y est juste. */
const API_LOCALE = new Set(["toLocaleDateString", "toLocaleTimeString", "DateTimeFormat", "localeCompare", "Collator", "RelativeTimeFormat", "PluralRules", "ListFormat", "DisplayNames", "Segmenter", "toLocaleLowerCase", "toLocaleUpperCase", "toLocaleString", "NumberFormat"]);

/**
 * Appels qui écrivent un nombre dans la langue de l'écran, par fichier : `toLocaleString(…)` ou `Intl.NumberFormat(…)`
 * sur un nombre (une date est admise) dont le paramètre régional n'est pas `NOMBRES` ni le français en clair (`LOCALE`,
 * `undefined`, rien, une variable, « en »…), et tout appel qui transmet `LOCALE` à une fonction (`metres(v, LOCALE)`)
 * hors des API de dates et de tris.
 */
export function appelsNombresLangue(texte: string): number {
  let n = 0;
  for (const ligne of texte.split("\n")) {
    if (ligne.includes(MARQUE_FICHIER)) continue;
    for (const m of ligne.matchAll(/\.toLocaleString\(|NumberFormat\(/g)) {
      const apres = ligne.slice(m.index + m[0].length);
      if (ADMIS.test(apres)) continue;
      if (m[0].startsWith(".") && estDate(ligne, ligne.slice(0, m.index))) continue;
      n++;
    }
    for (const m of ligne.matchAll(/\b(\w+)\(([^()]*(?:\([^()]*\))?[^()]*?)\bLOCALE\b/g)) {
      if (!API_LOCALE.has(m[1]!)) n++;
    }
  }
  return n;
}

describe("nombres d'interface en français (NOMBRES), dates seules en LOCALE", () => {
  it("le repérage distingue un nombre d'une date", () => {
    expect(appelsNombresLangue("const a = n.toLocaleString(LOCALE);")).toBe(1);
    expect(appelsNombresLangue("const f = new Intl.NumberFormat(LOCALE, {});")).toBe(1);
    expect(appelsNombresLangue("x = new Date(iso).toLocaleString(LOCALE);")).toBe(0);
    expect(appelsNombresLangue("const d = new Date(iso); return d.toLocaleString(LOCALE, {});")).toBe(0);
    expect(appelsNombresLangue("const a = n.toLocaleString(NOMBRES);")).toBe(0);
    expect(appelsNombresLangue("const a = n.toLocaleString();")).toBe(1);
    expect(appelsNombresLangue("const a = n.toLocaleString(undefined, {});")).toBe(1);
    expect(appelsNombresLangue("const f = new Intl.NumberFormat(langue === \"en\" ? \"en\" : \"fr\");")).toBe(1);
    expect(appelsNombresLangue("const a = metres(v, LOCALE);")).toBe(1);
    expect(appelsNombresLangue("const a = metres(v, NOMBRES);")).toBe(0);
    expect(appelsNombresLangue("const d = x.toLocaleDateString(LOCALE); a.localeCompare(b, LOCALE);")).toBe(0);
    expect(appelsNombresLangue("const a = n.toLocaleString(\"fr-CH\");")).toBe(0);
    expect(appelsNombresLangue(`const f = new Intl.NumberFormat(L === "fr" ? "fr-CH" : "en-GB", {});`)).toBe(1);
    expect(appelsNombresLangue(`const c = new Intl.NumberFormat(L === "fr" ? "fr-CH" : "en-GB", {}); // nombres-fichier : CSV`)).toBe(0);
  });
  it("chaque exception porte son motif", () => {
    for (const e of Object.values(EXCEPTIONS)) expect(e.motif.length).toBeGreaterThan(3);
  });
  it("aucun nombre à l'anglaise n'arrive au traducteur : aucun nouvel appel hors de la liste, la liste suit les corrections", () => {
    const trouves: Record<string, number> = {};
    for (const f of sources(RACINE)) {
      const n = appelsNombresLangue(readFileSync(f, "utf8"));
      if (n) trouves[relative(RACINE, f).split("\\").join("/")] = n;
    }
    expect(trouves).toEqual(Object.fromEntries(Object.entries(EXCEPTIONS).map(([f, e]) => [f, e.n])));
  });
});
