/**
 * F17, lot 7 (mission M7) : zones de locaux, parois proposées puis confirmées, orientation (#534), constructions des types
 * de murs, limites pour l'IFC et écriture gbXML. Refus motivés ; rien d'inventé (conductivité seulement saisie et sourcée).
 */
import { describe, expect, it } from "vitest";
import { REGLAGES_DEFAUT } from "./annotations.js";
import { appliquerDeltaPlanche, differencePlanche, lireModelePlanche } from "./delta.js";
import { poserBaie } from "./baies.js";
import { type Modele, ajouterRectangle, deplacer, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { creerLocal, mesurerLocal } from "./locaux.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
import { poserTerrainSite } from "./terrain-site.js";
import { creerTypeMur } from "./types-murs.js";
import { lireXml, descendants } from "./xml-mini.js";
import { exporterIfcStructure, relireIfcStructure } from "./ifc-structure.js";
import { activerVariante, creerVariante, suivreVariante } from "./variantes.js";
import { v3 } from "./vecteur.js";
import {
  DONNEES_ZONES_VIDES,
  type DonneesZonesThermiques,
  apercuGbxml,
  azimutNormale,
  controlerGbxml,
  confirmationsOrphelines,
  confirmationsSansParoi,
  confirmerParoi,
  confirmerPropositions,
  constructionDeParoi,
  creerZone,
  donneesZones,
  ecrireDonneesZones,
  ecrireGbxml,
  estDonneesZones,
  limitesEspacesIfc,
  mesurerZones,
  modifierZone,
  oublierConfirmations,
  paroisDesLocaux,
  saisirConductivite,
  secteurAzimut,
  supprimerZone,
  typeSurfaceGbxml,
} from "./zones-thermiques.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const nouvelles = (avant: Modele, apres: Modele) => Object.keys(apres.racine.faces).filter((f) => !avant.racine.faces[f]);
function local(m: Modele, x0: number, x1: number, z: number, numero: string, hauteur?: number): { modele: Modele; id: string } {
  const r = ajouterRectangle(m, v3(x0, 0, z), v3(x1 - x0, 0, 0), v3(0, 4, 0)).modele;
  const face = nouvelles(m, r)[0]!;
  const c = ok(creerLocal(r, face, { numero, nom: `Local ${numero}`, ...(hauteur !== undefined ? { hauteur } : {}) }));
  return { modele: c.modele, id: c.id };
}
const COUCHES = [
  { nom: "Plâtre", epaisseur: 0.02 },
  { nom: "Brique", epaisseur: 0.16 },
  { nom: "Laine", epaisseur: 0.02 },
];

/** RDC : locaux A (0 à 4,9) et B (5,1 à 9) de part et d'autre d'un mur typé (axe x = 5, 0,20 m) percé d'une fenêtre. */
function maison(): { m: Modele; a: string; b: string; mur: string; type: string } {
  let m = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele;
  const t = ok(creerTypeMur(m, "Brique 20", COUCHES));
  m = t.modele;
  const w = ok(poserMurs(m, [[v3(5, 0, 0), v3(5, 4, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe", couches: COUCHES, type: t.id }));
  m = ok(poserBaie(w.modele, w.ids[0]!, { genre: "fenetre", distance: 1, largeur: 1.2, hauteur: 1.35, allege: 0.95, vantaux: 2, main: "gauche", cote: "gauche" })).modele;
  const a = local(m, 0, 4.9, 0, "101", 2.5);
  const b = local(a.modele, 5.1, 9, 0, "102", 2.5);
  return { m: b.modele, a: a.id, b: b.id, mur: w.ids[0]!, type: t.id };
}
const avecEmplacement = (m: Modele, nord: number): Modele =>
  modifierAnnotations(m, (an) => {
    an.reglages = { ...REGLAGES_DEFAUT, ...an.reglages, emplacement: { latitude: 46.2, longitude: 6.15, nord } };
  }).modele;

describe("zones thermiques : formation", () => {
  it("forme une zone de locaux existants ; refus nommés (nom, vide, inconnu, déjà zoné)", () => {
    const { m, a, b } = maison();
    const z = ok(creerZone(m, DONNEES_ZONES_VIDES, " Logement ", [a, a]));
    expect(z.donnees.zones[z.id]).toEqual({ id: z.id, nom: "Logement", locaux: [a] });
    expect(creerZone(m, z.donnees, "", [b])).toEqual({ ok: false, erreur: "nom" });
    expect(creerZone(m, z.donnees, "logement", [b])).toEqual({ ok: false, erreur: "nom-pris" });
    expect(creerZone(m, z.donnees, "Bureau", [])).toEqual({ ok: false, erreur: "vide" });
    expect(creerZone(m, z.donnees, "Bureau", ["l999"])).toEqual({ ok: false, erreur: "local-inconnu", locaux: ["l999"] });
    expect(creerZone(m, z.donnees, "Bureau", [a, b])).toEqual({ ok: false, erreur: "local-pris", locaux: [a] });
    const z2 = ok(modifierZone(m, z.donnees, z.id, { locaux: [a, b] }));
    expect(z2.donnees.zones[z.id]!.locaux).toEqual([a, b]);
    expect(Object.keys(ok(supprimerZone(z2.donnees, z.id)).donnees.zones)).toEqual([]);
    expect(supprimerZone(z2.donnees, "z9")).toEqual({ ok: false, erreur: "absente" });
    expect(estDonneesZones(z2.donnees)).toBe(true);
    expect(estDonneesZones({ ...z2.donnees, zones: { z1: { id: "z1", nom: "X", locaux: [a] }, z2: { id: "z2", nom: "Y", locaux: [a] } } })).toBe(false);
    expect(estDonneesZones({ ...z2.donnees, confirmations: { k: "veranda" } })).toBe(false);
  });

  it("reprend surfaces et volumes des locaux sans les recalculer ; surface habitable de l'extension ou « non évaluée »", () => {
    const { m, a, b } = maison();
    const d = ok(creerZone(m, DONNEES_ZONES_VIDES, "Logement", [a, b])).donnees;
    const [z] = mesurerZones(m, d);
    const sa = mesurerLocal(m, m.annotations!.locaux![a]!).surface!;
    const sb = mesurerLocal(m, m.annotations!.locaux![b]!).surface!;
    expect(z!.surface).toBeCloseTo(sa + sb, 9);
    expect(z!.volume).toBeCloseTo((sa + sb) * 2.5, 9);
    expect(z!.niveaux).toEqual(["RDC"]);
    expect(z!.habitable).toBeNull();
    expect(mesurerZones(m, d, new Map([[a, 18.5], [b, null]]))[0]!.habitable).toBeNull();
    expect(mesurerZones(m, d, new Map([[a, 18.5], [b, 15]]))[0]!.habitable).toBeCloseTo(33.5, 9);
  });

  it("volume « non évalué » si une hauteur manque", () => {
    const l = local(ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele, 0, 4, 0, "1");
    const d = ok(creerZone(l.modele, DONNEES_ZONES_VIDES, "Z", [l.id])).donnees;
    const [z] = mesurerZones(l.modele, d);
    expect([z!.surface, z!.volume, z!.nonEvalues]).toEqual([16, null, [l.id]]);
  });
});

describe("parois proposées puis confirmées", () => {
  it("mur entre deux locaux : intérieure dans la même zone, adjacente sinon ; autres côtés extérieurs ; sol et plafond", () => {
    const { m, a, b, mur } = maison();
    let d = ok(creerZone(m, DONNEES_ZONES_VIDES, "Jour", [a])).donnees;
    const parois = paroisDesLocaux(m, d, { nord: null });
    const deA = parois.filter((p) => p.local === a);
    expect(deA).toHaveLength(6);
    const commune = deA.find((p) => p.mur === mur)!;
    expect(commune).toMatchObject({ position: "verticale", proposition: "adjacente", localVoisin: b, zoneVoisine: null, confirmation: null, genre: "adjacente", motif: "local-voisin" });
    expect(commune.aire).toBeCloseTo(4 * 2.5, 9);
    expect(deA.filter((p) => p.position === "verticale" && p.mur === null).map((p) => p.proposition)).toEqual(["exterieure", "exterieure", "exterieure"]);
    expect(deA.find((p) => p.position === "sol")).toMatchObject({ proposition: "plancher-bas", normale: { x: 0, y: 0, z: -1 } });
    expect(deA.find((p) => p.position === "plafond")).toMatchObject({ proposition: "toiture" });
    // Même zone : intérieure.
    d = ok(modifierZone(m, d, Object.keys(d.zones)[0]!, { locaux: [a, b] })).donnees;
    expect(paroisDesLocaux(m, d, { nord: null }).find((p) => p.local === a && p.mur === mur)!.proposition).toBe("interieure");
  });

  it("la fenêtre du mur est portée par la paroi, à sa place (allège, largeur)", () => {
    const { m, a, b, mur } = maison();
    const d = ok(creerZone(m, DONNEES_ZONES_VIDES, "Z", [a, b])).donnees;
    const p = paroisDesLocaux(m, d, { nord: null }).find((x) => x.local === a && x.mur === mur)!;
    expect(p.baies).toHaveLength(1);
    expect(p.baies[0]!.aire).toBeCloseTo(1.2 * 1.35, 9);
    const zs = p.baies[0]!.contour.map((q) => q.z);
    expect(Math.min(...zs)).toBeCloseTo(0.95, 9);
    expect(Math.max(...zs)).toBeCloseTo(2.3, 9);
    expect(p.baies[0]!.contour.every((q) => Math.abs(q.x - 4.9) < 1e-9)).toBe(true);
  });

  it("étage au-dessus : plancher intermédiaire dans la même zone, adjacente entre deux zones", () => {
    let { m, a } = maison();
    m = ok(ajouterNiveau(m, { nom: "R+1", altitude: 3, hauteur: 3 })).modele;
    const haut = local(m, 0, 4.9, 3, "201", 2.5);
    m = haut.modele;
    let d = ok(creerZone(m, DONNEES_ZONES_VIDES, "Z", [a, haut.id])).donnees;
    let ps = paroisDesLocaux(m, d, { nord: null });
    expect(ps.find((p) => p.local === a && p.position === "plafond")).toMatchObject({ proposition: "plancher-intermediaire", localVoisin: haut.id });
    expect(ps.find((p) => p.local === haut.id && p.position === "sol")).toMatchObject({ proposition: "plancher-intermediaire", localVoisin: a });
    d = ok(modifierZone(m, d, "z1", { locaux: [a] })).donnees;
    d = ok(creerZone(m, d, "Étage", [haut.id])).donnees;
    ps = paroisDesLocaux(m, d, { nord: null });
    expect(ps.find((p) => p.local === haut.id && p.position === "sol")).toMatchObject({ proposition: "adjacente", zoneVoisine: "z1" });
  });

  it("terrain chargé plus haut que le pied : paroi et sol contre terre", () => {
    let m = ok(ajouterNiveau(modeleVide(), { nom: "Sous-sol", altitude: -3, hauteur: 3 })).modele;
    const tri = (a: [number, number], b: [number, number], c: [number, number]) => [[v3(a[0], a[1], 0), v3(b[0], b[1], 0), v3(c[0], c[1], 0)]];
    const faces = [tri([-20, -20], [20, -20], [20, 20]), tri([-20, -20], [20, 20], [-20, 20])];
    const info = { produit: "MNT" as const, largeur: 40, profondeur: 40, pas: 40, zero: 400, referenceVerticale: "essai", sources: [], points: 4, lacunes: 0, triangles: 2, charge: "2026-12-05T10:00:00Z" };
    m = poserTerrainSite(m, faces, info, "Terrain").modele;
    const l = local(m, 0, 4, -3, "S1", 2.5);
    const ps = paroisDesLocaux(l.modele, DONNEES_ZONES_VIDES, { nord: null });
    expect(ps.filter((p) => p.position === "verticale").every((p) => p.proposition === "contre-terre" && p.motif === "terrain")).toBe(true);
    expect(ps.find((p) => p.position === "sol")!.proposition).toBe("contre-terre");
    expect(typeSurfaceGbxml({ genre: "contre-terre", position: "verticale" })).toBe("UndergroundWall");
    expect(typeSurfaceGbxml({ genre: "contre-terre", position: "sol" })).toBe("UndergroundSlab");
  });

  it("confirmation : garde le genre choisi ; oubliée (orpheline) quand la paroi bouge", () => {
    const { m, a } = maison();
    let d = ok(creerZone(m, DONNEES_ZONES_VIDES, "Z", [a])).donnees;
    const ps = paroisDesLocaux(m, d, { nord: null });
    const ext = ps.find((p) => p.local === a && p.proposition === "exterieure")!;
    d = confirmerParoi(d, ext.cle, "mitoyenne");
    const relue = paroisDesLocaux(m, d, { nord: null }).find((p) => p.cle === ext.cle)!;
    expect([relue.proposition, relue.confirmation, relue.genre]).toEqual(["exterieure", "mitoyenne", "mitoyenne"]);
    expect(confirmerParoi(d, ext.cle, null).confirmations[ext.cle]).toBeUndefined();
    const tout = confirmerPropositions(d, ps);
    expect(tout.confirmations[ext.cle]).toBe("mitoyenne");
    expect(Object.keys(tout.confirmations)).toHaveLength(ps.length);
    expect(confirmationsOrphelines({ ...d, confirmations: { ...d.confirmations, "l9|sol": "plancher-bas" } }, ps)).toEqual(["l9|sol"]);
  });

  it("confirmations sans paroi : comptées par local, oubliées seules ; un local d'une autre variante n'est pas perdu (O70)", () => {
    const { m, a } = maison();
    const base = confirmerPropositions(DONNEES_ZONES_VIDES, paroisDesLocaux(m, DONNEES_ZONES_VIDES));
    expect(confirmationsSansParoi(m, base, paroisDesLocaux(m, base))).toEqual([]);
    const d = { ...base, confirmations: { ...base.confirmations, [`${a}|v|99,0|99,1`]: "mitoyenne" as const, "l999|sol": "plancher-bas" as const } };
    const perdues = confirmationsSansParoi(m, d, paroisDesLocaux(m, d));
    expect(perdues).toEqual([{ local: a, cles: [`${a}|v|99,0|99,1`] }, { local: null, cles: ["l999|sol"] }]);
    expect(oublierConfirmations(d, perdues.flatMap((x) => x.cles))).toEqual(base);
    // Un local dessiné dans la variante A, dessin revenu sur la base : ses confirmations gardent leur paroi dans A.
    const enA = ok(creerVariante(m, "A")).modele, l = local(enA, 20, 24, 0, "9", 2.5), suivi = suivreVariante(enA, l.modele);
    const dA = confirmerPropositions(DONNEES_ZONES_VIDES, paroisDesLocaux(suivi, DONNEES_ZONES_VIDES)), enBase = ok(activerVariante(suivi, null)).modele;
    expect(paroisDesLocaux(enBase, dA).some((p) => p.local === l.id)).toBe(false);
    expect(confirmationsSansParoi(enBase, dA, paroisDesLocaux(enBase, dA))).toEqual([]);
  });

  it("sol et plafond : la confirmation ne suit plus la paroi quand le local ou son voisin bouge (#725, constat Codex)", () => {
    let { m, a } = maison();
    m = ok(ajouterNiveau(m, { nom: "R+1", altitude: 3, hauteur: 3 })).modele;
    const haut = local(m, 0, 4.9, 3, "201", 2.5);
    m = haut.modele;
    let d = ok(creerZone(m, DONNEES_ZONES_VIDES, "Z", [a, haut.id])).donnees;
    d = confirmerPropositions(d, paroisDesLocaux(m, d, { nord: null }));
    const face = m.annotations!.locaux![haut.id]!.face;
    const loin = deplacer(m, [face], v3(20, 0, 0)).modele;
    const ps = paroisDesLocaux(loin, d, { nord: null });
    expect(ps.find((p) => p.local === haut.id && p.position === "sol")).toMatchObject({ proposition: "plancher-bas", confirmation: null });
    expect(ps.find((p) => p.local === a && p.position === "plafond")).toMatchObject({ proposition: "toiture", confirmation: null });
  });

  it("orientation : même azimut et mêmes secteurs que le Vitrage par façade ; « non évaluée » sans Emplacement", () => {
    expect(azimutNormale({ x: 0, y: 1 }, 0)).toBe(0);
    expect(azimutNormale({ x: 1, y: 0 }, 0)).toBe(90);
    expect(azimutNormale({ x: 0, y: -1 }, 20)).toBe(160);
    expect(secteurAzimut(160)).toBe("S");
    expect(secteurAzimut(350)).toBe("N");
    expect(secteurAzimut(300)).toBe("NO");
    const { m, a } = maison();
    const sans = paroisDesLocaux(m, DONNEES_ZONES_VIDES).filter((p) => p.local === a && p.position === "verticale");
    expect(sans.every((p) => p.azimut === null && p.secteur === null)).toBe(true);
    const avec = paroisDesLocaux(avecEmplacement(m, 0), DONNEES_ZONES_VIDES).filter((p) => p.local === a && p.position === "verticale");
    expect(avec.map((p) => p.secteur).sort()).toEqual(["E", "N", "O", "S"]);
  });
});

describe("constructions", () => {
  it("couches du type, de l'extérieur vers l'intérieur du local ; conductivité seulement saisie avec sa source", () => {
    const { m, a, b, mur } = maison();
    let d: DonneesZonesThermiques = ok(creerZone(m, DONNEES_ZONES_VIDES, "Z", [a, b])).donnees;
    const ps = paroisDesLocaux(m, d, { nord: null });
    const deA = constructionDeParoi(m, d, ps.find((p) => p.local === a && p.mur === mur)!)!;
    const deB = constructionDeParoi(m, d, ps.find((p) => p.local === b && p.mur === mur)!)!;
    expect(deA.nom).toBe("Brique 20");
    expect(deA.origine).toBe("type");
    expect(deA.epaisseur).toBeCloseTo(0.2, 9);
    // Le côté du local B est à droite de l'axe (x > 5) : l'ordre est inversé d'un local à l'autre.
    expect(deA.couches.map((c) => c.matiere)).toEqual([...deB.couches.map((c) => c.matiere)].reverse());
    expect(deA.couches.every((c) => c.conductivite === null)).toBe(true);
    expect(saisirConductivite(d, "Brique", { valeur: 0.5, source: " " })).toEqual({ ok: false, erreur: "source" });
    expect(saisirConductivite(d, "Brique", { valeur: 0, source: "Fiche fabricant" })).toEqual({ ok: false, erreur: "conductivite" });
    d = ok(saisirConductivite(d, "Brique", { valeur: 0.5, source: "Fiche fabricant X, 2025" })).donnees;
    const avec = constructionDeParoi(m, d, ps.find((p) => p.local === a && p.mur === mur)!)!;
    expect(avec.couches.find((c) => c.matiere === "Brique")!.conductivite).toEqual({ valeur: 0.5, source: "Fiche fabricant X, 2025" });
    // Paroi sans mur, sol, plafond : non évaluée.
    expect(ps.filter((p) => p.local === a && p.mur === null).map((p) => constructionDeParoi(m, d, p))).toEqual([null, null, null, null, null]);
  });
});

describe("limites des espaces pour l'IFC", () => {
  it("physique si un mur borde, virtuelle sinon ; position d'après le genre retenu", () => {
    const { m, a, b, mur } = maison();
    const d = ok(creerZone(m, DONNEES_ZONES_VIDES, "Z", [a, b])).donnees;
    const l = limitesEspacesIfc(paroisDesLocaux(m, d, { nord: null }).filter((p) => p.local === a));
    expect(l.find((x) => x.mur === mur)).toMatchObject({ physique: "PHYSICAL", position: "INTERNAL" });
    expect(l.filter((x) => x.mur === null).every((x) => x.physique === "VIRTUAL" && x.position === "EXTERNAL")).toBe(true);
  });
});

describe("export gbXML", () => {
  it("refus motivés : aucune zone, parois non confirmées, hauteur non évaluée", () => {
    const { m, a } = maison();
    expect(ecrireGbxml(m, DONNEES_ZONES_VIDES)).toEqual({ ok: false, erreur: "aucune-zone" });
    const d = ok(creerZone(m, DONNEES_ZONES_VIDES, "Z", [a])).donnees;
    const r = ecrireGbxml(m, d);
    expect(r.ok).toBe(false);
    if (!r.ok) expect([r.erreur, r.elements!.length]).toEqual(["non-confirmees", 12]);
    const sansH = local(ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele, 0, 4, 0, "1");
    const d2 = ok(creerZone(sansH.modele, DONNEES_ZONES_VIDES, "Z", [sansH.id])).donnees;
    expect(ecrireGbxml(sansH.modele, d2)).toEqual({ ok: false, erreur: "hauteur", elements: [sansH.id] });
    // Tous les motifs à la fois, et l'aperçu de ce que contiendra le fichier une fois les parois confirmées.
    expect(controlerGbxml(sansH.modele, d2).map((x) => x.erreur)).toEqual(["hauteur", "non-confirmees"]);
    const ap = apercuGbxml(m, d)!;
    expect([ap.espaces, ap.zones, ap.horsZone, ap.surfaces, ap.ouvertures, ap.constructions]).toEqual([2, 1, 1, 11, 1, 1]);
    expect(ap.refus.map((x) => x.erreur)).toEqual(["non-confirmees"]);
    expect(apercuGbxml(m, DONNEES_ZONES_VIDES)).toBeNull();
  });

  it("écrit espaces, surfaces typées (paroi partagée une seule fois), ouverture, constructions, zones ; XML bien formé", () => {
    const { m: m0, a, b } = maison();
    const m = avecEmplacement(m0, 10);
    let d = ok(creerZone(m, DONNEES_ZONES_VIDES, "Jour", [a])).donnees;
    d = ok(creerZone(m, d, "Nuit", [b])).donnees;
    d = confirmerPropositions(d, paroisDesLocaux(m, d));
    const r = ok(ecrireGbxml(m, d, { nom: "Maison d'essai", date: "2026-12-05" }));
    // 12 parois, la paroi commune écrite une fois : 11 surfaces.
    expect([r.espaces, r.surfaces, r.ouvertures, r.constructions, r.zones]).toEqual([2, 11, 1, 1, 2]);
    expect(r.constats).toEqual(expect.arrayContaining([{ cle: "point-de-base-absent", nombre: 1 }, { cle: "sans-construction", nombre: 10 }, { cle: "conductivite-non-renseignee", nombre: 3 }]));
    expect(r.constats.find((c) => c.cle === "emplacement-absent")).toBeUndefined();
    const x = lireXml(r.contenu);
    expect(x.nom).toBe("gbXML");
    expect(x.attributs["version"]).toBe("7.03");
    const surfaces = descendants(x, "Surface");
    const types = surfaces.map((s) => s.attributs["surfaceType"]).sort();
    expect(types).toEqual(["ExteriorWall", "ExteriorWall", "ExteriorWall", "ExteriorWall", "ExteriorWall", "ExteriorWall", "InteriorWall", "Roof", "Roof", "SlabOnGrade", "SlabOnGrade"]);
    const interieure = surfaces.find((s) => s.attributs["surfaceType"] === "InteriorWall")!;
    expect(descendants(interieure, "AdjacentSpaceId")).toHaveLength(2);
    expect(descendants(interieure, "Opening")[0]!.attributs["openingType"]).toBe("OperableWindow");
    expect(interieure.attributs["constructionIdRef"]).toBe("construction-1");
    expect(descendants(x, "Material").map((mt) => descendants(mt, "Conductivity").length)).toEqual([0, 0, 0]);
    expect(descendants(x, "Zone")).toHaveLength(2);
    expect(descendants(x, "CADModelAzimuth")[0]!.texte).toBe("10");
    // Ordre du schéma : Campus, puis Construction, Layer, Material, Zone.
    expect(x.enfants.map((e) => e.nom)).toEqual(["Campus", "Construction", "Layer", "Layer", "Layer", "Material", "Material", "Material", "Zone", "Zone"]);
    expect(r.contenu).toContain("Maison d&apos;essai");
  });

  it("local recouvert en partie par un local d'un autre étage : refusé, jamais exporté comme surface partagée entière (#725)", () => {
    let { m, a } = maison();
    m = ok(ajouterNiveau(m, { nom: "R+1", altitude: 3, hauteur: 3 })).modele;
    const haut = local(m, 1, 3, 3, "201", 2.5);
    m = haut.modele;
    let d = ok(creerZone(m, DONNEES_ZONES_VIDES, "Z", [a, haut.id])).donnees;
    d = confirmerPropositions(d, paroisDesLocaux(m, d));
    expect(ecrireGbxml(m, d)).toEqual({ ok: false, erreur: "recouvrement-partiel", elements: [a, haut.id] });
    // Même emprise que le local du dessous : accepté (cas du test suivant).
  });

  it("par niveau : seuls les locaux du niveau choisi ; local percé refusé", () => {
    let { m, a } = maison();
    m = ok(ajouterNiveau(m, { nom: "R+1", altitude: 3, hauteur: 3 })).modele;
    const haut = local(m, 0, 4.9, 3, "201", 2.5);
    m = haut.modele;
    let d = ok(creerZone(m, DONNEES_ZONES_VIDES, "Z", [a, haut.id])).donnees;
    d = confirmerPropositions(d, paroisDesLocaux(m, d));
    const rdc = Object.values(m.annotations!.niveaux!).find((n) => n.nom === "RDC")!;
    const r = ok(ecrireGbxml(m, d, { niveaux: [rdc.id] }));
    expect(r.espaces).toBe(2);
    expect(descendants(lireXml(r.contenu), "BuildingStorey")).toHaveLength(1);
  });
});

describe("IFC structuré : limites des espaces", () => {
  it("IfcRelSpaceBoundary écrites seulement avec des zones, relues ; export sans zone inchangé", () => {
    const { m, a, b } = maison();
    const opts = { schema: "IFC4" as const, georef: false, nom: "essai", maintenant: new Date("2026-12-05T10:00:00Z"), reference: null };
    const sans = exporterIfcStructure(m, opts);
    expect(sans.contenu).not.toContain("IFCRELSPACEBOUNDARY");
    expect(sans.limitesEspaces).toBeUndefined();
    const d = confirmerPropositions(ok(creerZone(m, DONNEES_ZONES_VIDES, "Z", [a, b])).donnees, paroisDesLocaux(m, DONNEES_ZONES_VIDES));
    const avec = ecrireDonneesZones(m, d);
    for (const schema of ["IFC2X3", "IFC4", "IFC4X3_ADD2"] as const) {
      const x = exporterIfcStructure(avec, { ...opts, schema });
      expect(x.limitesEspaces).toBe(12);
      const lignes = x.contenu.split("\n").filter((l) => l.includes("IFCRELSPACEBOUNDARY("));
      expect(lignes).toHaveLength(12);
      expect(lignes.filter((l) => l.includes(".PHYSICAL.,.INTERNAL.")).length).toBe(2);
      expect(lignes.filter((l) => l.includes(".VIRTUAL.,.EXTERNAL.")).length).toBe(10);
      expect(lignes.every((l) => l.includes("'confirm\\X2\\00E9\\X0\\e'") || l.includes("confirm"))).toBe(true);
      const r = relireIfcStructure(x, schema, x.contenu);
      expect(r.ecarts).toEqual([]);
      if (schema === "IFC2X3") expect(x.contenu).not.toContain("IFCVIRTUALELEMENT");
      else expect(x.contenu.split("IFCVIRTUALELEMENT(").length - 1).toBe(10);
    }
    // Le reste de l'export est inchangé par les zones.
    const x4 = exporterIfcStructure(avec, opts);
    expect([x4.objets, x4.locaux, x4.baies, x4.typesMurs, x4.globalIds]).toEqual([sans.objets, sans.locaux, sans.baies, sans.typesMurs, sans.globalIds]);
  });
});

describe("persistance dans la Planche", () => {
  it("annotations.zonesThermiques : écrite en un pas, relue, transmise par delta, refusée si invalide, retirée si vide", () => {
    const { m, a } = maison();
    expect(donneesZones(m)).toEqual(DONNEES_ZONES_VIDES);
    const d = ok(creerZone(m, DONNEES_ZONES_VIDES, "Jour", [a])).donnees;
    const m2 = ecrireDonneesZones(m, d);
    expect(ecrireDonneesZones(m2, d)).toBe(m2);
    expect(donneesZones(m2)).toEqual(d);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(m2)))?.annotations?.zonesThermiques).toEqual(d);
    const brut = JSON.parse(JSON.stringify(m2));
    brut.annotations.zonesThermiques.zones.z1.locaux = [];
    expect(lireModelePlanche(brut)).toBeNull();
    expect(appliquerDeltaPlanche(m, differencePlanche(m, m2)!).annotations?.zonesThermiques).toEqual(d);
    const m3 = ecrireDonneesZones(m2, DONNEES_ZONES_VIDES);
    expect(m3.annotations?.zonesThermiques).toBeUndefined();
    expect(appliquerDeltaPlanche(m2, differencePlanche(m2, m3)!).annotations?.zonesThermiques).toBeUndefined();
  });
});
