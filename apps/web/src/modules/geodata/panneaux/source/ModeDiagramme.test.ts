import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lireDroits, validerComposition } from "@parcours/geodata-model";
import en from "../../../../lib/i18n/en.json";
import { Traducteur } from "../../../../lib/i18n/traduire";
import type { CoucheRecue, IndicateurRecu, LigneTable, ZoneRecue } from "../../client";
import { entreeSpatiale, refusSpatial } from "./diagramme-gde";
import { coucheDansTerritoire, ModeDiagramme, preparerDiagrammesSource } from "./ModeDiagramme";

const indicateur = (o: Partial<IndicateurRecu> = {}): IndicateurRecu => ({
  id: "effectif", titre: "Effectif témoin", unite: "personnes", periode: "2024", nature: "source",
  methode: "", denominateur: null, description: "", absentes: 0, total: 3,
  theme: null, famille: null, modalite: null, milieu: null, sexe: null, ...o,
});

function couche(indicateurs: IndicateurRecu[]): CoucheRecue {
  return {
    id: "c-a", titre: "Couche témoin", typeGeometrie: "polygone", description: "", niveau: null,
    proprietesExposees: [], styleDefaut: { mode: "simple", couleur: "#235045" }, nombreObjets: 3,
    emprise: null, indicateurs, raster: null, niveauAdministratif: null,
    version: {
      id: "v-a", libelle: "Version témoin", empreinte: "", urlSource: null, recupereLe: null, periode: "2024",
      licence: "Licence témoin", attribution: "Attribution témoin", droits: lireDroits({ consultation: "autorise" }),
      crsSource: "EPSG:4326", precision: null, transformations: [], synthetique: true, etat: "publiee",
      publieeLe: null, privee: false,
      source: { id: "s", titre: "Source témoin", producteur: "", theme: "", couverture: "", description: "" },
    },
  };
}

function ligne(code: string, valeur: number | null): LigneTable {
  return {
    code, nom: `Zone ${code}`, niveau: null, geometrieReparee: false, proprietes: {},
    valeurs: { effectif: { valeur, motifAbsence: valeur === null ? "non-publiee" : null } },
  };
}

function verifierNomGraphique(html: string, titre: string) {
  expect.soft(html).toContain(`<h3 translate="no">${titre}</h3>`);
  const titreId = html.match(/<svg[^>]* aria-labelledby="([^"]+)"/)?.[1];
  expect.soft(titreId).toBeDefined();
  expect.soft(html).toContain(`<title id="${titreId}" translate="no">${titre}</title>`);
}

describe("Mode Diagramme des retenues Source", () => {
  it("rend le graphique natif, le dénominateur, la provenance, le zéro et l’absence", () => {
    const resultat = preparerDiagrammesSource([{
      couche: couche([indicateur({ unite: "%", denominateur: "Effectif publié" })]),
      lignes: [ligne("A", 25), ligne("B", 0), ligne("C", null)], total: 40,
    }]);
    expect(resultat.etat.disponible).toBe(true);
    const html = renderToStaticMarkup(createElement(ModeDiagramme, { diagrammes: resultat.diagrammes }));
    expect(html).toContain('data-gd-graphique="barres-horizontales"');
    for (const texte of ["Effectif publié", "2024", "Source témoin", "Attribution témoin", 'class="gd-txt gd-txt-nd">Non évaluée</text>', 'title="Valeur non publiée par le producteur"', ">0</text>"]) {
      expect(html).toContain(texte);
    }
  });

  it("rend le compteur de la fenêtre comme un libellé intégralement traduit", () => {
    const { diagrammes } = preparerDiagrammesSource([{
      couche: couche([indicateur()]), lignes: [ligne("A", 1), ligne("B", 2), ligne("C", 3), ligne("D", 4)], total: 26,
    }]);
    const html = renderToStaticMarkup(createElement(ModeDiagramme, { diagrammes }));
    const compteur = html.match(/<p class="gd-discret">(Objets affichés[^<]*)<\/p>/)?.[1] ?? "";
    expect(compteur).toBe("Objets affichés 4 sur 26");
    expect(new Traducteur(en).traduire(compteur)).toBe("Features shown 4 of 26");
  });

  it("conserve le nom métier et distingue zéro de 0,001 dans les barres", () => {
    const { diagrammes } = preparerDiagrammesSource([{
      couche: couche([indicateur({ titre: "Unité", unite: "Unité" })]),
      lignes: [{ ...ligne("A", 0), nom: "Zéro témoin" }, { ...ligne("B", 0.001), nom: "Unité" }], total: 2,
    }]);
    const html = renderToStaticMarkup(createElement(ModeDiagramme, { diagrammes }));
    verifierNomGraphique(html, "Unité");
    expect.soft(html).toContain('class="gd-txt gd-txt-libelle" translate="no">Unité</text>');
    expect.soft(html).toContain('<title translate="no">Zéro témoin — Unité : 0</title>');
    expect.soft(html).toContain('<title translate="no">Unité — Unité : 0,001</title>');
    expect.soft(html).toMatch(/<text[^>]*translate="no"[^>]*>0,001<\/text>/);
  });

  it("signale la provenance synthétique et la qualification provisoire avec leurs métadonnées", () => {
    const jeu = couche([indicateur()]);
    jeu.version.qualification = {
      etat: "provisoire", decision: "D-GD-54", motif: "Droits de diffusion à qualifier",
    };
    const { diagrammes } = preparerDiagrammesSource([{ couche: jeu, lignes: [ligne("A", 25)], total: 1 }]);
    const html = renderToStaticMarkup(createElement(ModeDiagramme, { diagrammes }));
    expect.soft(html).toContain("Jeu synthétique : valeurs de démonstration, sans portée réelle.");
    expect.soft(html).toContain("Source provisoire, non qualifiée : valeurs à ne pas diffuser ni retenir pour une décision.");
    expect.soft(html).toContain('data-gd-source-provisoire="v-a"');
    expect.soft(html).toContain('translate="no">Version témoin (D-GD-54) Droits de diffusion à qualifier</span>');
  });

  it("écarte une absence totale et un taux sans dénominateur", () => {
    const vide = preparerDiagrammesSource([{ couche: couche([indicateur()]), lignes: [ligne("A", null)], total: 1 }]);
    const taux = preparerDiagrammesSource([{ couche: couche([indicateur({ unite: "%" })]), lignes: [ligne("A", 25)], total: 1 }]);
    expect(vide).toMatchObject({ etat: { disponible: false, motif: "aucune-variable-chiffree" }, diagrammes: [] });
    expect(taux).toMatchObject({ etat: { disponible: false, motif: "denominateur-non-declare" }, diagrammes: [] });
  });

  it("ne confond pas un code d’objet homonyme avec un territoire qualifié", () => {
    const nonQualifiee = couche([indicateur()]);
    const niveau = { pays: "MA", code: "ADM2", rang: 2, singulier: "Commune", pluriel: "Communes" };
    expect(coucheDansTerritoire(nonQualifiee, "001", 2, "MA")).toBe(false);
    expect(coucheDansTerritoire({ ...nonQualifiee, niveauAdministratif: { ...niveau, pays: "FR" } }, "001", 2, "MA")).toBe(false);
    expect(coucheDansTerritoire({ ...nonQualifiee, niveauAdministratif: niveau }, "001", 2, "MA")).toBe(true);
    expect(coucheDansTerritoire(nonQualifiee, null, null, "MA")).toBe(true);
  });

  it("réemploie la pyramide pour les tranches et sexes effectivement déclarés", () => {
    const indicateurs = Array.from({ length: 5 }, (_, k) => (["masculin", "feminin"] as const).map((sexe) =>
      indicateur({
        id: `${sexe}-${k}`, theme: "Population", famille: "Âges", modalite: `${k * 5}-${k * 5 + 4} ans`, sexe, milieu: "ensemble",
      }))).flat().filter((i) => i.sexe === "masculin" || i.id === "feminin-0");
    const objet = { ...ligne("A", 0), valeurs: Object.fromEntries(indicateurs.map((i) => [i.id, { valeur: 5, motifAbsence: null }])) };
    const resultat = preparerDiagrammesSource([{ couche: couche(indicateurs), lignes: [objet], total: 1 }]);
    expect(resultat.diagrammes[0]).toMatchObject({
      type: "pyramide", titre: "Âges",
      tranches: [{ feminin: 5 }, { feminin: null }, { feminin: null }, { feminin: null }, { feminin: null }],
    });
    const html = renderToStaticMarkup(createElement(ModeDiagramme, { diagrammes: resultat.diagrammes }));
    expect(html).toContain('data-gd-graphique="pyramide"');
    expect(html.match(/gd-txt-nd">Non évaluée<\/text>/g)).toHaveLength(4);
    expect(html.match(/<td>Non évaluée<\/td>/g)).toHaveLength(4);
  });

  it("protège les titres de la pyramide et distingue zéro de 0,001", () => {
    const modalite = "0-4 ans — Unité";
    const indicateurs = Array.from({ length: 5 }, (_, k) => indicateur({
      id: `masculin-${k}`, theme: "Population", famille: "Unité", modalite: k === 0 ? modalite : `${k * 5}-${k * 5 + 4} ans`,
      sexe: "masculin", milieu: "ensemble",
    }));
    indicateurs.push(indicateur({ id: "feminin-0", theme: "Population", famille: "Unité", modalite, sexe: "feminin", milieu: "ensemble" }));
    const objet = { ...ligne("A", 0), valeurs: Object.fromEntries(indicateurs.map(({ id }) =>
      [id, { valeur: id === "feminin-0" ? 0.001 : 0, motifAbsence: null }])) };
    const { diagrammes } = preparerDiagrammesSource([{ couche: couche(indicateurs), lignes: [objet], total: 1 }]);
    const html = renderToStaticMarkup(createElement(ModeDiagramme, { diagrammes }));
    verifierNomGraphique(html, "Unité");
    expect.soft(html).toContain('class="gd-txt gd-txt-libelle" translate="no">0-4 ans — Unité</text>');
    expect.soft(html).toContain('<title translate="no">0-4 ans — Unité — Masculin : 0</title>');
    expect.soft(html).toContain('<title translate="no">0-4 ans — Unité — Féminin : 0,001</title>');
    expect.soft(html).toMatch(/<text[^>]*>0,001<\/text>/);
  });

  it("n'invente pas une colonne féminine à partir d'une autre famille d'indicateurs", () => {
    const indicateurs = Array.from({ length: 5 }, (_, k) => indicateur({
      id: `masculin-${k}`, theme: "Population", famille: "Âges", modalite: `${k * 5}-${k * 5 + 4} ans`,
      sexe: "masculin", milieu: "ensemble",
    }));
    indicateurs.push(indicateur({
      id: "feminin-autre-famille", theme: "Population", famille: "Ménages", modalite: "Âge déclaré", sexe: "feminin", milieu: "ensemble",
    }));
    const objet = { ...ligne("A", 0), valeurs: Object.fromEntries(indicateurs.map((i) => [i.id, { valeur: 5, motifAbsence: null }])) };
    const { diagrammes } = preparerDiagrammesSource([{ couche: couche(indicateurs), lignes: [objet], total: 1 }]);
    expect(diagrammes).toHaveLength(indicateurs.length);
    expect(diagrammes.every(({ type }) => type === "barres-horizontales")).toBe(true);
    expect(renderToStaticMarkup(createElement(ModeDiagramme, { diagrammes }))).not.toContain("Féminin");
  });
});

describe("Accès spatial de Source", () => {
  const zone: ZoneRecue = {
    id: "zone", revision: 1, nature: "zone", nom: "Zone témoin", texte: "", provenance: "dessin",
    geometrie: { type: "Polygon", coordinates: [[[0, 0], [0, 1], [1, 1], [0, 0]]] },
    geometrieReparee: false, aireM2: null, avertissement: "", creeLe: "",
  };
  const reference = { coucheId: "c-a", versionId: "v-a" };

  it("exige zone, couple exact publié et droits de consultation et de tuiles", () => {
    const c = couche([indicateur()]);
    expect(refusSpatial(null, c, reference)).toContain("Activez");
    expect(refusSpatial({ ...zone, nature: "annotation" }, c, reference)).toContain("Activez");
    expect(refusSpatial(zone, c, reference)).toContain("non établi");
    c.version.droits = lireDroits({ consultation: "autorise", tuiles: "refuse" });
    expect(refusSpatial(zone, c, reference)).toContain("refusé");
    c.version.droits = lireDroits({ consultation: "refuse", tuiles: "autorise" });
    expect(refusSpatial(zone, c, reference)).not.toBeNull();
    c.version.droits = lireDroits({ consultation: "autorise", tuiles: "autorise" });
    expect(refusSpatial(zone, c, reference)).toBeNull();
    expect(refusSpatial(zone, c, { ...reference, versionId: "autre" })).not.toBeNull();
    expect(refusSpatial(zone, c, { ...reference, coucheId: "autre" })).not.toBeNull();
    c.version.etat = "retiree";
    expect(refusSpatial(zone, c, reference)).not.toBeNull();
  });

  it("ouvre la matrice dans son style publié sans lire de série ni ajouter une autre couche", async () => {
    const c = couche([indicateur()]);
    const entree = await entreeSpatiale(c, null, async () => { throw Error("Lecture superflue"); });
    expect(entree).toMatchObject({ composition: { couches: [{ ...reference, style: c.styleDefaut }] } });
  });

  it("calcule le style sur la lecture intégrale et conserve les zéros", async () => {
    const c = couche([indicateur()]);
    const entree = await entreeSpatiale(c, "effectif", async id => {
      expect(id).toBe("effectif");
      return { valeurs: Array.from({ length: 50 }, (_, i) => ({
        code: String(i), valeur: i, motifAbsence: null,
      })) };
    });
    if (!("composition" in entree)) throw Error(entree.motif);
    expect(validerComposition(entree.composition).ok).toBe(true);
    expect(entree.composition.couches).toHaveLength(1);
    const style = entree.composition.couches[0]!.style;
    expect(style.mode === "thematique" && Math.max(...style.seuils)).toBeGreaterThan(25);
    expect(c.styleDefaut.mode).toBe("simple");
    expect(await entreeSpatiale(c, "effectif", async () => ({
      valeurs: [{ code: "A", valeur: 0, motifAbsence: null }],
    }))).toHaveProperty("composition");
  });

  it("ne fabrique pas de classe si la lecture échoue ou si tout est absent", async () => {
    const c = couche([indicateur()]);
    expect(await entreeSpatiale(c, "effectif", async () => ({
      valeurs: [{ code: "A", valeur: null, motifAbsence: "non-publiee" }],
    }))).toEqual({ motif: "Valeur non évaluée" });
    expect(await entreeSpatiale(c, "effectif", async () => { throw Error("Indisponible"); }))
      .toEqual({ motif: "Indicateur indisponible" });
  });
});
