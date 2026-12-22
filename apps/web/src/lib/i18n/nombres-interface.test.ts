/**
 * Nombres d'un texte d'interface (relecture T12 du 22.12.2026, P2-2) : toujours écrits en français (`NOMBRES`), langue
 * source (D-163). En anglais, la traduction de l'affichage les convertit ; un nombre déjà écrit à l'anglaise y serait relu
 * comme français (« 1,234 » deviendrait « 1.234 »). `LOCALE` reste réservé aux dates.
 *
 * RESTANTS : appels encore en `LOCALE` (Planche et Studio, repris après les fusions en cours ; relevé
 * docs/workstreams/geodata/I18N-NOMBRES.md). La liste ne peut que rétrécir : un nouvel appel ailleurs échoue, et un fichier corrigé
 * doit en sortir.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const RACINE = join(__dirname, "..", "..");

const RESTANTS: Readonly<Record<string, number>> = {
  "modules/atelier/nouveau/planche/panneau-debit.tsx": 1,
  "modules/sandbox/planche/Planche.tsx": 50,
  "modules/sandbox/planche/assistant-integre.tsx": 1,
  "modules/sandbox/planche/lecteur-presentation.tsx": 1,
  "modules/sandbox/planche/panneau-debit.tsx": 4,
  "modules/sandbox/planche/panneau-dxf.tsx": 1,
  "modules/sandbox/planche/panneau-dynamique.tsx": 1,
  "modules/sandbox/planche/panneau-enveloppe.tsx": 1,
  "modules/sandbox/planche/panneau-fonds.tsx": 5,
  "modules/sandbox/planche/panneau-pdf-recu.tsx": 7,
  "modules/sandbox/planche/panneau-plan-decoupe.tsx": 3,
  "modules/sandbox/planche/panneau-references.tsx": 4,
  "modules/sandbox/planche/planche-c3-consultation.tsx": 1,
  "modules/sandbox/planche/planche-c3-programme.tsx": 1,
  "modules/sandbox/planche/planche-c3-site.tsx": 1,
  "modules/sandbox/planche/planche-c3-surfaces.tsx": 1,
  "modules/sandbox/planche/planche-c3-urbanisme.tsx": 1,
  "modules/sandbox/planche/recherche-locaux.tsx": 1,
  "modules/studio/VariantWorkspace.tsx": 1,
  "modules/studio/batiment/PanneauBatiment.tsx": 1,
  "modules/studio/chargement/PanneauRessources.tsx": 3,
  "modules/studio/comparaison/PageComparaison.tsx": 1,
  "modules/studio/espace/EspaceStudio.tsx": 1,
  "modules/studio/etudes/economie/ComparaisonEtude.tsx": 1,
  "modules/studio/etudes/economie/DemandeEtude.tsx": 1,
  "modules/studio/etudes/economie/DiagnosticEtude.tsx": 1,
  "modules/studio/etudes/economie/EstimationEtude.tsx": 1,
  "modules/studio/etudes/economie/FluxEtude.tsx": 1,
  "modules/studio/etudes/economie/ScenarioEconomique.tsx": 1,
  "modules/studio/etudes/scenarios/ComparaisonScenarios.tsx": 2,
  "modules/studio/exigences/PanneauExigences.tsx": 1,
  "modules/studio/planche2d/ListeElements.tsx": 1,
  "modules/studio/planche2d/accrochage/ChampMesures.tsx": 1,
  "modules/studio/planche2d/architecture/PanneauArchitecture.tsx": 2,
  "modules/studio/vue3d/PanneauBooleen.tsx": 1,
  "modules/studio/vue3d/PanneauSubdivisions.tsx": 1,
  "modules/studio/vue3d/PanneauSurfaces.tsx": 1,
  "modules/studio/vue3d/Vue3DStudio.tsx": 1,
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

/** Appels d'un nombre formaté selon la langue (`toLocaleString(LOCALE…)`, `Intl.NumberFormat(LOCALE…)`), par fichier. */
export function appelsNombresLangue(texte: string): number {
  let n = 0;
  for (const ligne of texte.split("\n")) {
    for (const m of ligne.matchAll(/\.toLocaleString\(LOCALE|NumberFormat\(LOCALE/g)) {
      if (m[0].startsWith(".") && estDate(ligne, ligne.slice(0, m.index))) continue;
      n++;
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
  });
  it("aucun nouvel appel hors de la liste ; la liste suit les corrections", () => {
    const trouves: Record<string, number> = {};
    for (const f of sources(RACINE)) {
      const n = appelsNombresLangue(readFileSync(f, "utf8"));
      if (n) trouves[relative(RACINE, f).split("\\").join("/")] = n;
    }
    expect(trouves).toEqual(RESTANTS);
  });
});
