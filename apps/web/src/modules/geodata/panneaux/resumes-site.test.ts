import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LectureSite, Provenance, Rubrique } from "@parcours/geodata-model";
import en from "../../../lib/i18n/en.json";
import { Traducteur } from "../../../lib/i18n/traduire";
import { PliSite } from "./PliSite";
import { compter, regrouper, resumeEnsemble, resumeLireLieu, resumeNonEvalue, resumesSite, type ResumeSite } from "./resumes-site";

// Lecture fictive : noms, valeurs et sources de recette, aucune donnée réelle.
const ne = <T>(motif: Parameters<typeof resumeNonEvalue>[0]): Rubrique<T> => ({ etat: "non-evaluee", motif, detail: null, provenance: [] });
const ev = <T>(valeur: T, lacunes?: { coucheId: string; titre: string | null; motif: "couche-inaccessible" }[]): Rubrique<T> =>
  ({ etat: "evaluee", valeur, provenance: [] as Provenance[], nature: "source", ...(lacunes ? { lacunes } : {}) });
const vide: LectureSite = {
  entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: { lon: 0, lat: 0 } }, lueLe: "2026-12-22T13:00:00Z",
  unites: ne("aucune-unite"), indicateurs: ne("sans-unite"), services: ne("aucune-couche-services"), prix: ne("sans-unite"),
  grilles: ne("aucune-couche-raster"), terrain: ne("terrain-indisponible"), parcelle: ne("source-a-qualifier"),
};
const remplie: LectureSite = {
  ...vide,
  unites: ev([{ code: "T-01", nom: "Commune fictive", rang: 3, coucheId: "c3", versionId: "v3" }, { code: "T-0", nom: "Région fictive", rang: 1, coucheId: "c1", versionId: "v1" }]),
  indicateurs: ev([
    { titre: "Indicateur A", unite: null, periode: null, valeur: { valeur: 12, motifAbsence: null } },
    { titre: "Indicateur B", unite: null, periode: null, valeur: { valeur: null, motifAbsence: "non-collectee" } },
  ] as never),
  services: ev([{ coucheId: "p1", titre: "Points fictifs", nombre: 1250, plusProche: null, couvertureDeclaree: null }], [{ coucheId: "p2", titre: null, motif: "couche-inaccessible" }]),
  prix: ev([{ versionId: "e1", libelle: "Édition fictive", editeur: "Éditeur fictif", periode: null }]),
  grilles: ev([
    { coucheId: "g1", titre: "Grille fictive", grandeur: "g", unite: null, valeur: 3, classe: null, motif: null },
    { coucheId: "g2", titre: "Grille fictive 2", grandeur: "g", unite: null, valeur: null, classe: null, motif: "hors-emprise" },
  ]),
  terrain: ev({ altitude: 1234.56, produit: "MNT", titreSource: "Terrain fictif" }),
};
const texte = (r: ResumeSite) => r.parties.map((p) => p.texte).join("");
const tr = new Traducteur(en as Record<string, string>);
const anglais = (fr: string) => tr.traduire(fr);

describe("GeoData · « Que sait-on d'ici ? » : résumés des sections pliées", () => {
  it("une rubrique non évaluée se lit « Non évalué : motif », motif en minuscule, Territoires et Altitude compris", () => {
    const r = resumesSite(vide, 500);
    for (const cle of Object.keys(r) as (keyof typeof r)[]) {
      expect(r[cle].ton).toBe("non-evaluee");
      expect(texte(r[cle]), cle).toMatch(/^Non évalué : \p{Ll}/u);
    }
    expect(texte(r.unites)).toBe("Non évalué : aucune unité du découpage en base à cet endroit");
    expect(texte(r.terrain)).toBe("Non évalué : terrain indisponible à cet endroit");
    expect(texte(r.parcelle)).toBe("Non évalué : source à qualifier");
    expect(texte(r.services)).toBe("Non évalué : aucune couche de points affichée sur la carte");
    expect(resumeEnsemble(vide)).toBe("Aucune rubrique évaluée sur 7");
  });

  it("une rubrique évaluée dit sa valeur clé ou son compte, accordé, nombres à la française", () => {
    const r = resumesSite(remplie, 500);
    expect(r.unites.parties).toEqual([{ texte: "Commune fictive", traduire: false }, { texte: " · 2 territoires", traduire: true }]);
    expect(texte(r.indicateurs)).toBe("2 indicateurs · 1 valeur absente");
    expect(texte(r.services)).toBe("1\u202f250 équipements dans 500 m · Lecture partielle");
    expect(texte(r.prix)).toBe("1 édition publiée");
    expect(texte(r.grilles)).toBe("2 grilles · 1 hors emprise");
    expect(texte(r.terrain)).toBe("Altitude 1\u202f234,6 m");
    expect(resumeEnsemble(remplie)).toBe("6 rubriques évaluées sur 7");
    expect(compter(1, "territoire", "territoires")).toBe("1 territoire");
    expect(compter(0 + 3, "territoire", "territoires")).toBe("3 territoires");
  });

  it("tout passe en anglais par le traducteur, nombres compris", () => {
    const r = resumesSite(remplie, 500);
    expect(anglais(texte(resumesSite(vide, 500).unites))).toBe("Not evaluated: no unit of the territorial division in the database at this location");
    expect(anglais("2 territoires")).toBe("2 territories");
    expect(anglais(texte(r.indicateurs))).toBe("2 indicators · 1 missing value");
    expect(anglais(texte(r.services))).toBe("1,250 facilities within 500 m · Partial reading");
    expect(anglais(texte(r.prix))).toBe("1 published edition");
    expect(anglais(texte(r.grilles))).toBe("2 grids · 1 outside coverage");
    expect(anglais(texte(r.terrain))).toBe("Elevation 1,234.6 m");
    expect(anglais(resumeEnsemble(remplie))).toBe("6 sections evaluated out of 7");
    expect(anglais(resumeEnsemble(vide))).toBe("No section evaluated out of 7");
    expect(anglais("Équipements à 500 m")).toBe("Facilities within 500 m");
    expect(anglais(texte(resumeLireLieu(null)))).toBe("By longitude and latitude, without a mouse");
    expect(anglais(texte(resumeLireLieu("Longitude −180 à 180 et latitude −90 à 90, en degrés décimaux."))))
      .toBe("Error · Longitude −180 to 180 and latitude −90 to 90, in decimal degrees.");
  });

  it("tous les motifs prennent la même forme, et chacun a sa traduction", () => {
    const motifs = ["aucune-unite", "hors-emprise", "couche-inaccessible", "aucune-couche-services", "aucune-source-prix", "terrain-indisponible",
      "lecture-impossible", "source-a-qualifier", "sans-unite", "aucune-couche-raster", "non-publiee", "indisponible", "secret-statistique",
      "hors-couverture", "non-appariee", "non-comparable", "sans-objet"] as const;
    for (const m of motifs) {
      const fr = resumeNonEvalue(m);
      expect(fr, m).toMatch(/^Non évalué : \p{Ll}/u);
      expect(anglais(fr), m).toMatch(/^Not evaluated: \p{Ll}/u);
    }
    expect(resumeNonEvalue("hors-emprise")).toBe("Non évalué : hors emprise ou cellule sans donnée");
    expect(resumeNonEvalue("non-evaluee")).toBe("Non évalué");
  });

  it("une erreur de saisie passe dans le résumé, en ton « erreur »", () => {
    expect(resumeLireLieu("Longitude invalide.")).toEqual({ parties: [{ texte: "Erreur · Longitude invalide.", traduire: true }], ton: "erreur" });
  });

  it("parties traduisibles voisines réunies, données laissées à part", () => {
    expect(regrouper([{ texte: "A", traduire: true }, { texte: " · B", traduire: true }, { texte: "nom", traduire: false }]))
      .toEqual([{ texte: "A · B", traduire: true }, { texte: "nom", traduire: false }]);
  });
});

describe("GeoData · PliSite", () => {
  const rendu = (ouvert: boolean) => renderToStaticMarkup(createElement(PliSite, {
    id: "terrain", titre: "Altitude", resume: resumesSite(vide, 500).terrain, ouvert, basculer: () => undefined,
    attributs: { "data-gd-site-rubrique": "terrain" }, children: createElement("p", null, "Corps de recette"),
  }));
  it("bouton avec aria-expanded et aria-controls, chevron Tabler ; corps gardé monté et caché quand plié", () => {
    const plie = rendu(false);
    expect(plie).toMatch(/<h3 class="gd-pli-tete"><button type="button" class="gd-pli-bouton" aria-expanded="false" aria-controls="[^"]+"/);
    expect(plie).toContain('data-tabler="chevron-right"');
    expect(plie).toMatch(/<div id="[^"]+" class="gd-pli-corps" hidden="">.*Corps de recette/);
    expect(plie).toContain('data-gd-site-rubrique="terrain"');
    expect(plie).toContain('data-ton="non-evaluee"');
    const ouvert = rendu(true);
    expect(ouvert).toContain('aria-expanded="true"');
    expect(ouvert).not.toContain('hidden=""');
  });
});
