import { describe, expect, it } from "vitest";
import {
  LIMITES_LECTURE_EMPRISE, METRES_PAR_DEGRE, bornageCarre, centreRendu, coteMaxAuCentre, coucheCandidate, couchesImportables, etatCoucheJeu,
  gabaritsProposes, lireCompteObjets, preremplirJeu, resumeJeu, validerGabarit, validerJeu, type GabaritContexte,
} from "./jeu-contexte.js";
import { roleCoucheContexte } from "./jeu-contexte.js";

const P118 = { repere: "geographic" as const, longitude: -7.619688, latitude: 34.0082391 };
const gabarit: GabaritContexte = {
  id: "g1", etat: "actif", revision: 1, nom: "Voirie et bâti", description: "", coteDefautM: 1000, coteMaxM: 2000,
  couches: [{ propriete: "highway", geometrie: "ligne", plafond: 5000 }, { propriete: "building", geometrie: "polygone", plafond: 2000 }],
};
const entree = (id: string, typeGeometrie: string, proprietesExposees: string[], plus: Record<string, unknown> = {}) => ({
  id, titre: id, typeGeometrie, raster: null, proprietesExposees,
  version: { id: `${id}-v1`, qualification: { etat: "qualifiee" }, droits: { consultation: "autorise", export: "autorise" }, attribution: "© source" }, ...plus,
});

describe("T12-1 · choix et limites (comportement)", () => {
  it("un plafond à la limite du serveur est admis, un objet de plus est refusé ; un jeu libre (sans gabarit) est permis", () => {
    const couche = { coucheId: "c", versionId: "v", plafond: LIMITES_LECTURE_EMPRISE.objetsMax, filtre: null };
    const libre = { nom: "libre", gabaritId: null, centre: P118, origineCentre: "vue", coteM: 500, couches: [couche] };
    expect(validerJeu(libre, null)).toMatchObject({ ok: true });
    expect(validerJeu({ ...libre, couches: [{ ...couche, plafond: LIMITES_LECTURE_EMPRISE.objetsMax + 1 }] }, null))
      .toEqual({ ok: false, motifs: ["plafond-au-dela-de-la-limite"] });
  });
});

describe("T12-1 · bornage carré", () => {
  it("rend un carré centré, arrondi à sept décimales, dans la limite du serveur", () => {
    const b = bornageCarre(P118, 1000);
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    const [o, s, e, n] = b.emprise;
    expect((o + e) / 2).toBeCloseTo(P118.longitude, 6);
    expect((s + n) / 2).toBeCloseTo(P118.latitude, 6);
    expect((n - s) * METRES_PAR_DEGRE).toBeCloseTo(1000, 0);
    expect(b.emprise.every((v) => Math.round(v * 1e7) / 1e7 === v)).toBe(true);
  });

  it("refuse un côté au-delà de la limite (axe est-ouest à la latitude du centre), du gabarit, nul ou un centre invalide", () => {
    const max = coteMaxAuCentre(P118.latitude)!;
    expect(max).toBeGreaterThan(1800);
    expect(max).toBeLessThan(2226);
    expect(bornageCarre(P118, max).ok).toBe(true);
    expect(bornageCarre(P118, max + 2)).toEqual({ ok: false, motif: "cote-au-dela-de-la-limite" });
    expect(bornageCarre(P118, 1500, 1000)).toEqual({ ok: false, motif: "cote-au-dela-du-gabarit" });
    expect(bornageCarre(P118, 0)).toEqual({ ok: false, motif: "cote-invalide" });
    expect(bornageCarre({ repere: "geographic", longitude: 200, latitude: 0 }, 100)).toEqual({ ok: false, motif: "centre-invalide" });
    expect(bornageCarre({ repere: "geographic", longitude: 179.9999, latitude: 0 }, 1000)).toEqual({ ok: false, motif: "traverse-antimeridien" });
    expect(bornageCarre({ repere: "local", longitude: 1, latitude: 1 } as never, 100)).toEqual({ ok: false, motif: "centre-invalide" });
    expect(coteMaxAuCentre(Number.NaN)).toBeNull();
  });
});

describe("T12-1 · gabarits", () => {
  it("valide un gabarit sous les limites", () => {
    expect(validerGabarit({ nom: "Voirie et bâti", couches: gabarit.couches, coteDefautM: 1000, coteMaxM: 2000 })).toMatchObject({ ok: true });
  });

  it("refuse un plafond ou un côté au-delà de la limite, un défaut au-dessus du maximum, un critère en double, une saisie invalide", () => {
    expect(validerGabarit({ nom: "x", couches: [{ propriete: "highway", geometrie: "ligne", plafond: 5001 }], coteDefautM: 3000, coteMaxM: 2500 }))
      .toEqual({ ok: false, motifs: ["plafond-au-dela-de-la-limite", "cote-defaut-au-dela-du-maximum", "cote-au-dela-de-la-limite"] });
    expect(validerGabarit({ nom: "x", couches: [gabarit.couches[0], gabarit.couches[0]], coteDefautM: 500, coteMaxM: 1000 }))
      .toEqual({ ok: false, motifs: ["critere-en-double"] });
    expect(validerGabarit({ nom: "", couches: [], coteDefautM: 1, coteMaxM: 1 })).toEqual({ ok: false, motifs: ["saisie-invalide"] });
    expect(validerGabarit({ nom: "x", couches: gabarit.couches, coteDefautM: 1, coteMaxM: 1, proprietaire: "z" })).toEqual({ ok: false, motifs: ["saisie-invalide"] });
  });

  it("un gabarit archivé n'est plus proposé et ne prépare plus de nouveau jeu", () => {
    const archive = { ...gabarit, id: "g2", etat: "archive" as const };
    expect(gabaritsProposes([gabarit, archive]).map((g) => g.id)).toEqual(["g1"]);
    const jeu = { nom: "j", gabaritId: "g2", centre: P118, origineCentre: "site", coteM: 500, couches: [] };
    expect(validerJeu(jeu, archive)).toEqual({ ok: false, motifs: ["gabarit-archive"] });
    expect(validerJeu(jeu, archive, false)).toMatchObject({ ok: true });
  });
});

describe("T12-1 · couches candidates et préremplissage", () => {
  it("retient les couches vectorielles qualifiées aux droits autorisés, par propriété exposée et géométrie, jamais par le nom", () => {
    const entrees = [
      entree("voirie-osm", "ligne", ["highway", "name"]),
      entree("voirie-p118", "ligne", ["highway"]),
      entree("canaux", "ligne", ["waterway"]),
      entree("bati-cadastre", "polygone", ["building"]),
      entree("bati-provisoire", "polygone", ["building"], { version: { id: "v", qualification: { etat: "provisoire" }, droits: { consultation: "autorise", export: "autorise" } } }),
      entree("bati-sans-export", "polygone", ["building"], { version: { id: "v", qualification: { etat: "qualifiee" }, droits: { consultation: "autorise", export: "inconnu" } } }),
      entree("ortho", "polygone", ["building"], { raster: {} }),
    ];
    const { jeu, critereSansCouche } = preremplirJeu(gabarit, entrees, P118, "site");
    expect(jeu).toMatchObject({ nom: "Voirie et bâti", gabaritId: "g1", coteM: 1000, origineCentre: "site" });
    expect(jeu.couches.map((c) => [c.coucheId, c.plafond])).toEqual([["voirie-osm", 5000], ["voirie-p118", 5000], ["bati-cadastre", 2000]]);
    expect(critereSansCouche).toEqual([]);
    expect(preremplirJeu(gabarit, [entrees[0]], P118, "vue").critereSansCouche).toEqual(["building|polygone"]);
    expect(coucheCandidate({})).toBeNull();
  });

  it("un jeu prérempli est valide ; un plafond au-delà de la limite, une couche en double ou un gabarit introuvable sont refusés", () => {
    const { jeu } = preremplirJeu(gabarit, [entree("voirie-osm", "ligne", ["highway"])], P118, "site");
    expect(validerJeu(jeu, gabarit)).toMatchObject({ ok: true });
    const couche = jeu.couches[0]!;
    expect(validerJeu({ ...jeu, couches: [couche, { ...couche, plafond: 6000 }] }, gabarit))
      .toEqual({ ok: false, motifs: ["couche-en-double", "plafond-au-dela-de-la-limite"] });
    expect(validerJeu(jeu, null)).toEqual({ ok: false, motifs: ["gabarit-introuvable"] });
    expect(validerJeu(jeu, { ...gabarit, id: "autre" })).toEqual({ ok: false, motifs: ["gabarit-introuvable"] });
    expect(validerJeu({ ...jeu, gabaritId: null }, gabarit)).toEqual({ ok: false, motifs: ["gabarit-introuvable"] });
    expect(validerJeu({ ...jeu, centre: { longitude: 1, latitude: 1 } }, gabarit)).toEqual({ ok: false, motifs: ["saisie-invalide"] });
    expect(validerJeu({ ...jeu, gabaritId: null, coteM: 2100 }, null)).toMatchObject({ ok: false, motifs: ["cote-au-dela-de-la-limite"] });
    expect(validerJeu({ ...jeu, coteM: 2100 }, gabarit)).toMatchObject({ ok: false, motifs: ["cote-au-dela-du-gabarit"] });
  });
});

describe("T12-1 · état des couches", () => {
  const compte = (nombre: number, auDela = false) => ({ etat: "compte" as const, nombre, auDela });

  it("prête : tout est retenu sous le plafond", () => {
    expect(etatCoucheJeu({ plafond: 5000 }, compte(1284))).toEqual({ etat: "prete", disponibles: 1284, retenus: 1284, plafond: 5000 });
    expect(etatCoucheJeu({ plafond: 5000 }, compte(0))).toMatchObject({ etat: "prete", disponibles: 0 });
  });

  it("dépassement : rien n'est retenu ; relever le plafond n'est proposé que sous la limite du serveur", () => {
    expect(etatCoucheJeu({ plafond: 5000 }, compte(6412)))
      .toEqual({ etat: "depassement", disponibles: 6412, retenus: 0, plafond: 5000, gestes: ["reduire-cote", "filtrer-classe"] });
    expect(etatCoucheJeu({ plafond: 2000 }, compte(3000)))
      .toMatchObject({ etat: "depassement", gestes: ["reduire-cote", "filtrer-classe", "relever-plafond"] });
    expect(etatCoucheJeu({ plafond: 2000 }, compte(5000, true)))
      .toMatchObject({ etat: "depassement", disponibles: null, gestes: ["reduire-cote", "filtrer-classe"] });
  });

  it("non évaluée : un compte inconnu ou illisible n'est jamais zéro", () => {
    expect(etatCoucheJeu({ plafond: 5000 }, { etat: "non-evalue", motif: "maille-non-lue" }))
      .toEqual({ etat: "non-evaluee", disponibles: null, retenus: null, plafond: 5000, motif: "maille-non-lue" });
    expect(lireCompteObjets({ etat: "compte", nombre: -1, auDela: false })).toEqual({ etat: "non-evalue", motif: "compte-illisible" });
    expect(lireCompteObjets(null)).toEqual({ etat: "non-evalue", motif: "compte-illisible" });
    const z: [number, number, number, number] = [6.6, 46.5, 6.63, 46.53];
    expect(lireCompteObjets({ etat: "non-evalue", motif: "maille-non-lue", zones: [z, z] })).toEqual({ etat: "non-evalue", motif: "maille-non-lue", zones: [z, z] });
    expect(lireCompteObjets({ etat: "non-evalue", motif: "maille-non-lue", zones: [] })).toEqual({ etat: "non-evalue", motif: "maille-non-lue" });
    expect(lireCompteObjets({ etat: "non-evalue", motif: "maille-non-lue", zones: [[1, 2, 3]] })).toEqual({ etat: "non-evalue", motif: "maille-non-lue" });
    expect(etatCoucheJeu({ plafond: 5000 }, { etat: "non-evalue", motif: "maille-non-lue", zones: [z] })).toMatchObject({ etat: "non-evaluee", zones: [z] });
    expect(lireCompteObjets({ etat: "non-evalue", motif: "droit-inconnu" })).toEqual({ etat: "non-evalue", motif: "droit-inconnu" });
    expect(lireCompteObjets({ etat: "compte", nombre: 12, auDela: false })).toEqual(compte(12));
  });

  it("résumé d'une ligne ; import des seules couches prêtes, associées par identifiant, écarts signalés", () => {
    const etats = new Map([
      ["a", etatCoucheJeu({ plafond: 5000 }, compte(1284))],
      ["b", etatCoucheJeu({ plafond: 5000 }, compte(6412))],
      ["c", etatCoucheJeu({ plafond: 2000 }, { etat: "non-evalue", motif: "maille-non-lue" })],
      ["d", etatCoucheJeu({ plafond: 2000 }, compte(312))],
      ["orpheline", etatCoucheJeu({ plafond: 2000 }, compte(1))],
    ]);
    expect(resumeJeu([...etats.values()])).toEqual({ pretes: 3, depassement: 1, nonEvaluees: 1 });
    const couches = [{ coucheId: "d" }, { coucheId: "a" }, { coucheId: "b" }, { coucheId: "c" }, { coucheId: "sans-etat" }];
    expect(couchesImportables(couches, etats)).toEqual({
      importables: [{ coucheId: "d" }, { coucheId: "a" }],
      ecarts: { sansEtat: ["sans-etat"], sansCouche: ["orpheline"] },
    });
  });
});

describe("T12-1 · site privé", () => {
  it("le centre d'un jeu sur site privé n'est rendu qu'au propriétaire", () => {
    expect(centreRendu({ centre: P118 }, true, false)).toBeNull();
    expect(centreRendu({ centre: P118 }, true, true)).toEqual(P118);
    expect(centreRendu({ centre: P118 }, false, false)).toEqual(P118);
  });
});

describe("T12-6 · rôle d'une couche pour la Planche", () => {
  it("la géométrie limite les rôles, la déclaration de la couche les décide", () => {
    expect(roleCoucheContexte({ typeGeometrie: "ligne", proprietesExposees: ["highway"], qualifiee: true })).toEqual({ declare: "voirie", compatibles: ["voirie"] });
    expect(roleCoucheContexte({ typeGeometrie: "polygone", proprietesExposees: ["building", "height"], qualifiee: true })).toEqual({ declare: "bati", compatibles: ["bati"] });
    // Sans déclaration, ou version non qualifiée : aucun rôle présumé, l'utilisateur choisit parmi les compatibles.
    expect(roleCoucheContexte({ typeGeometrie: "ligne", proprietesExposees: ["waterway"], qualifiee: true })).toEqual({ declare: null, compatibles: ["voirie"] });
    expect(roleCoucheContexte({ typeGeometrie: "ligne", proprietesExposees: ["highway"], qualifiee: false })).toEqual({ declare: null, compatibles: ["voirie"] });
    // Balise contraire à la géométrie : ni déclaré ni compatible au-delà de la géométrie.
    expect(roleCoucheContexte({ typeGeometrie: "polygone", proprietesExposees: ["highway"], qualifiee: true })).toEqual({ declare: null, compatibles: ["bati"] });
    expect(roleCoucheContexte({ typeGeometrie: "point", proprietesExposees: ["building"], qualifiee: true })).toEqual({ declare: null, compatibles: [] });
  });
});
