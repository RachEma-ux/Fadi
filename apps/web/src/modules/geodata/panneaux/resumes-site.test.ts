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
  services: ev([{ coucheId: "p1", titre: "Points fictifs", nombre: 1000, plusProche: null, couvertureDeclaree: null },
    { coucheId: "p3", titre: "Points fictifs 3", nombre: 250, plusProche: null, couvertureDeclaree: null }], [{ coucheId: "p2", titre: null, motif: "couche-inaccessible" }]),
  prix: ev([{ versionId: "e1", libelle: "Édition fictive", editeur: "Éditeur fictif", periode: null }]),
  grilles: ev([
    { coucheId: "g1", titre: "Grille fictive", grandeur: "g", unite: null, valeur: 3, classe: null, motif: null },
    { coucheId: "g2", titre: "Grille fictive 2", grandeur: "g", unite: null, valeur: null, classe: null, motif: "hors-emprise" },
    { coucheId: "g3", titre: "Grille fictive 3", grandeur: "g", unite: null, valeur: null, classe: null, motif: "sans-donnee" },
  ]),
  terrain: ev({ altitude: 1234.56, produit: "MNT", titreSource: "Terrain fictif" }),
};
const texte = (r: ResumeSite) => r.parties.map((p) => p.texte).join("");
const tr = new Traducteur(en as Record<string, string>);
const anglais = (fr: string) => tr.traduire(fr);

describe("GeoData · « Que sait-on d'ici ? » : résumés des sections pliées", () => {
  it("une rubrique non évaluée se lit « Non évalué : motif », motif en minuscule, Territoires et Altitude compris", () => {
    const r = resumesSite(vide);
    for (const cle of Object.keys(r) as (keyof typeof r)[]) {
      expect(r[cle].ton).toBe("non-evaluee");
      expect(texte(r[cle]), cle).toMatch(/^Non évalué : \p{Ll}/u);
    }
    expect(texte(r.unites)).toBe("Non évalué : aucune unité du découpage en base à cet endroit");
    expect(texte(r.terrain)).toBe("Non évalué : terrain indisponible à cet endroit");
    expect(texte(r.parcelle)).toBe("Non évalué : source à qualifier");
    expect(texte(r.services)).toBe("Non évalué : aucune couche de points affichée sur la carte");
    expect(resumeEnsemble(vide, null)).toBe("Aucune rubrique évaluée sur 13");
  });

  it("une rubrique évaluée dit sa valeur clé ou son compte, accordé, nombres à la française", () => {
    const r = resumesSite(remplie);
    expect(r.unites.parties).toEqual([{ texte: "Commune fictive", traduire: false }, { texte: " · 2 territoires", traduire: true }]);
    // Indicateurs : du territoire le plus fin, nommé (donnée, hors traduction).
    expect(r.indicateurs.parties).toEqual([{ texte: "Commune fictive", traduire: false }, { texte: " · 2 indicateurs · 1 valeur absente", traduire: true }]);
    // Points additionnés couche par couche : le résumé dit combien de couches, sans parler d'équipements distincts.
    expect(texte(r.services)).toBe("1\u202f250 points lus dans 2 couches · Lecture partielle");
    expect(texte(r.prix)).toBe("1 édition publiée");
    // Hors emprise et cellule sans donnée : deux motifs, deux comptes.
    expect(texte(r.grilles)).toBe("3 grilles · 1 hors emprise · 1 sans donnée");
    // Un droit de calcul qui manque ne se lit pas comme une cellule vide (GWS-439).
    const interdite = resumesSite({ ...remplie, grilles: ev([{ coucheId: "g4", titre: "Grille fictive 4", grandeur: "g", unite: null, valeur: null, classe: null, motif: "calcul-interdit" as const }]) }).grilles;
    expect(texte(interdite)).toBe("1 grille · 1 sans droit de calcul");
    expect(anglais(texte(interdite))).toBe("1 grid · 1 without calculation rights");
    // Le titre dit « Altitude » : le résumé ne le répète pas.
    expect(texte(r.terrain)).toBe("1\u202f234,6 m");
    expect(resumeEnsemble(remplie, null)).toBe("6 rubriques évaluées sur 13");
    const absente = { etat: "non-evaluee", motif: null, pieces: [] } as const;
    const source = { periode: "2020", attribution: "a", licence: "l", precision: null, celluleM: [10, 10] } as const;
    expect(resumeEnsemble(vide, { occupationSol: { etat: "evaluee", valeur: { code: 1, libelle: "Fictif" }, source }, population: { etat: "evaluee", valeur: { habitants: 3 }, source },
      bruit: absente, risques: absente, roseDesVents: absente, temperature: absente } as never)).toBe("2 rubriques évaluées sur 13");
    expect(compter(1, "territoire", "territoires")).toBe("1 territoire");
    expect(compter(0 + 3, "territoire", "territoires")).toBe("3 territoires");
  });

  it("tout passe en anglais par le traducteur, nombres compris", () => {
    const r = resumesSite(remplie);
    expect(anglais(texte(resumesSite(vide).unites))).toBe("Not evaluated: no unit of the territorial division in the database at this location");
    expect(anglais("2 territoires")).toBe("2 territories");
    expect(anglais(r.indicateurs.parties[1]!.texte)).toBe(" · 2 indicators · 1 missing value");
    expect(anglais(texte(r.services))).toBe("1,250 points read in 2 layers · Partial reading");
    expect(anglais(texte(r.prix))).toBe("1 published edition");
    expect(anglais(texte(r.grilles))).toBe("3 grids · 1 outside coverage · 1 without data");
    expect(anglais(texte(r.terrain))).toBe("1,234.6 m");
    expect(anglais("Coordonnées saisies")).toBe("Entered coordinates");
    expect(anglais(resumeEnsemble(remplie, null))).toBe("6 sections evaluated out of 13");
    expect(anglais(resumeEnsemble(vide, null))).toBe("No section evaluated out of 13");
    expect(anglais("Équipements à 500 m")).toBe("Facilities within 500 m");
    expect(anglais(texte(resumeLireLieu(null)))).toBe("By longitude and latitude, without a mouse");
    expect(anglais(texte(resumeLireLieu("Longitude −180 à 180 et latitude −90 à 90, en degrés décimaux."))))
      .toBe("Error · Longitude −180 to 180 and latitude −90 to 90, in decimal degrees.");
  });

  it("tous les motifs prennent la même forme, et chacun a sa traduction", () => {
    const motifs = ["aucune-unite", "hors-emprise", "sans-donnee", "couche-inaccessible", "aucune-couche-services", "aucune-source-prix", "terrain-indisponible",
      "lecture-impossible", "source-a-qualifier", "sans-unite", "aucune-couche-raster", "non-publiee", "indisponible", "secret-statistique",
      "hors-couverture", "non-appariee", "non-comparable", "sans-objet",
      "relief-hors-emprise", "relief-sans-donnee", "relief-calcul-interdit", "calcul-interdit"] as const;
    for (const m of motifs) {
      const fr = resumeNonEvalue(m);
      expect(fr, m).toMatch(/^Non évalué : \p{Ll}/u);
      expect(anglais(fr), m).toMatch(/^Not evaluated: \p{Ll}/u);
    }
    expect(resumeNonEvalue("hors-emprise")).toBe("Non évalué : hors emprise");
    expect(resumeNonEvalue("sans-donnee")).toBe("Non évalué : cellule sans donnée");
    expect(resumeNonEvalue("non-evaluee")).toBe("Non évalué");
  });

  it("aucun point lu : jamais une absence affirmée, la couverture n'est pas évaluée (FR et EN)", () => {
    const zero = resumesSite({ ...remplie, services: ev([{ coucheId: "p1", titre: "Points fictifs", nombre: 0, plusProche: null, couvertureDeclaree: null }]) }).services;
    expect(texte(zero)).toBe("0 point lu · Couverture non évaluée");
    expect(texte(zero)).not.toMatch(/Aucun/);
    expect(anglais(texte(zero))).toBe("0 point read · Coverage not evaluated");
    const un = resumesSite({ ...remplie, services: ev([{ coucheId: "p1", titre: "Points fictifs", nombre: 1, plusProche: null, couvertureDeclaree: null }]) }).services;
    expect(texte(un)).toBe("1 point lu dans 1 couche");
    expect(anglais(texte(un))).toBe("1 point read in 1 layer");
  });

  it("une source provisoire se voit section pliée, rubrique évaluée ou non", () => {
    const prov = { versionId: "v9", qualification: { etat: "provisoire" } } as unknown as Provenance;
    const evaluee = resumesSite({ ...remplie, prix: { ...(remplie.prix as Extract<LectureSite["prix"], { etat: "evaluee" }>), provenance: [prov] } }).prix;
    expect(evaluee.parties).toEqual([{ texte: "1 édition publiée", traduire: true }, { texte: " · ", traduire: false }, { texte: "Source provisoire", traduire: true, alerte: true }]);
    expect(evaluee.parties.filter((p) => p.traduire).map((p) => anglais(p.texte))).toEqual(["1 published edition", "Provisional source"]);
    const nonEvaluee = resumesSite({ ...remplie, grilles: { etat: "non-evaluee", motif: "sans-donnee", detail: null, provenance: [prov] } }).grilles;
    expect(texte(nonEvaluee)).toBe("Non évalué : cellule sans donnée · Source provisoire");
    expect(anglais("Source provisoire")).toBe("Provisional source");
    expect(texte(resumesSite(remplie).prix)).not.toContain("provisoire");
    const html = renderToStaticMarkup(createElement(PliSite, { id: "prix", titre: "Prix publiés", resume: evaluee, ouvert: false, basculer: () => undefined, children: null }));
    expect(html).toContain('<span class="gd-badge gd-badge-alerte" data-gd-pli-alerte="true">Source provisoire</span>');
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
    id: "terrain", titre: "Altitude", resume: resumesSite(vide).terrain, ouvert, basculer: () => undefined,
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
