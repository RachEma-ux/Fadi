// L16-4 · Studio 05 : les textes français des onglets Globe, Cadrer, Données et Livrer ont leur traduction anglaise,
// lue par le vrai traducteur sur en.json (relevé sans navigateur, comme pour la Planche).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import en from "./en.json";
import { Traducteur } from "./traduire";

const t = new Traducteur(en as Record<string, string>);
const DOSSIER = "../../modules/studio/analyse-sites/";
/** Composants rendus par les quatre onglets (le catalogue du globe, SourcesGlobe, suit son propre lot). */
const COMPOSANTS = ["Globe.tsx", "AnalyseSites.tsx", "PersistanceEtude.tsx", "PanneauReferences.tsx", "ContextesGeoData.tsx",
  "SiteRepris.tsx", "ContexteRepris.tsx", "LivrerEtude.tsx", "RecitDossier.tsx",
  "RenvoiFamille.tsx", "TableauQualification.tsx", "ScenariosSite.tsx"];
const MODULES = ["messages.ts", "choix.ts", "navigation.ts", "references-etude.ts", "livrer-client.ts",
  "messages-globe.ts", "messages-renvois.ts", "messages-qualification.ts", "messages-scenarios.ts"];
/** Marques, codes et textes déjà anglais à l'écran français : identiques dans les deux langues. */
const IDENTIQUES = new Set(["FADI", "Studio 05", "STUDIO 05", "03 / ANALYSER"]);

const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const lire = (f: string) => sansCommentaires(readFileSync(new URL(DOSSIER + f, import.meta.url), "utf8"));
const francais = (s: string) => /[A-Za-zÀ-ÿ]/.test(s) && s.length >= 3 && (/\s/.test(s) || /^[A-ZÀ-Ý][a-zà-ÿ’']+$/.test(s));

/** Textes d'écran d'un composant : texte JSX entre balises et attributs lus (aria-label, title, placeholder, alt). */
function textesEcran(source: string): string[] {
  const textes: string[] = [];
  for (const m of source.matchAll(/(?<![=-])>([^<>{}]*[A-Za-zÀ-ÿ][^<>{}]*)</g)) {
    const texte = m[1]!.split(/\s+/).join(" ").trim();
    if (!/[;=()[\]&?|]|^:/.test(texte) && francais(texte)) textes.push(texte);
  }
  for (const m of source.matchAll(/\b(?:aria-label|title|placeholder|alt)="([^"]+)"/g)) textes.push(m[1]!);
  return textes;
}

/** Chaînes entières des modules de textes (sans paramètre `{n}`, couvert par les motifs). */
function chainesModule(source: string): string[] {
  return [...source.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)].map(m => m[1]!).filter(s => francais(s) && !s.includes("{"));
}

const traduit = (texte: string) => IDENTIQUES.has(texte) || t.traduire(texte) !== texte || (en as Record<string, string>)[texte] === texte;

describe("L16-4 · Studio 05 en anglais : Globe, Cadrer, Données, Livrer", () => {
  it("chaque texte d'écran des composants a sa traduction", () => {
    const restes = COMPOSANTS.flatMap(f => textesEcran(lire(f)).filter(s => !traduit(s)).map(s => `${f} : ${s}`));
    expect(restes).toEqual([]);
  });

  it("chaque texte des modules de messages a sa traduction", () => {
    const restes = MODULES.flatMap(f => chainesModule(lire(f)).filter(s => !traduit(s)).map(s => `${f} : ${s}`));
    expect(restes).toEqual([]);
  });

  it("le globe : outils et reprise du chargement", () => {
    expect(t.traduire("Recentrer")).toBe("Recentre");
    expect(t.traduire("Réessayer le chargement")).toBe("Retry loading");
    expect(t.traduire("Rechercher un pays, une ville ou un lieu")).not.toBe("Rechercher un pays, une ville ou un lieu");
    expect(t.traduire("Zoom avant")).not.toBe("Zoom avant");
  });

  it("le relevé voit bien les textes (garde contre un relevé vide)", () => {
    expect(textesEcran(lire("Globe.tsx"))).toEqual(expect.arrayContaining(["Recentrer", "Territoires", "Rechercher un pays, une ville ou un lieu"]));
    // Les textes des familles 14 à 16 sont sortis d'AnalyseSites vers leur module : les deux se comptent ensemble.
    expect(textesEcran(lire("AnalyseSites.tsx")).length + chainesModule(lire("messages-renvois.ts")).length).toBeGreaterThan(20);
    expect(chainesModule(lire("messages.ts")).length).toBeGreaterThan(100);
  });
});

describe("L16-4 · un mot, deux contextes", () => {
  it("« Cadrer » est une étape de Studio 05 (Frame) et reste un geste de la vue ailleurs (Fit)", () => {
    expect(t.enContexte("Cadrer", "étape")).toBe("Frame");
    expect(t.traduire("Cadrer")).toBe("Fit");
    expect(t.enContexte("Livrer", "étape")).toBeNull();
    expect(lire("AnalyseSites.tsx")).toContain('<span data-contexte="étape">{label}</span>');
  });
});
