import { describe, expect, it } from "vitest";
import { classeurIfc } from "./ifc-structure.js";
import { ajouterNiveau, niveauxTries } from "./niveaux.js";
import { ajouterRectangle, ajouterSegment, boiteOccurrence, composer, creerGroupeDepuisFaces, grouper, modeleVide, rotation, transformer, translation, volume, type Modele } from "./geometrie-libre.js";
import { apercuVolumeBatiment, creerBatimentDepuisVolume, type ParametresVolumeBatiment } from "./volume-batiment.js";
import { v3 } from "./vecteur.js";

const P: ParametresVolumeBatiment = { hauteurEtage: 4.2, epaisseurDalles: 0.31, epaisseurMurs: 0.2, coteMurs: "interieur", premierNom: "R", premiereAltitude: 0 };

function esquisse(m = modeleVide()) {
  const b = [v3(0, 0, 0), v3(10, 0, 0), v3(10, 8, 0), v3(0, 8, 0)];
  const h = b.map((x) => ({ ...x, z: 8.4 }));
  return creerGroupeDepuisFaces(m, [
    [[...b].reverse()], [h], ...b.map((v, i) => [[v, b[(i + 1) % 4]!, h[(i + 1) % 4]!, h[i]!]]),
  ]);
}

function calque(m: Modele, x: number, y: number, nom: string, ouvert = false) {
  const trace = ouvert
    ? ajouterSegment(m, v3(x, y, 0), v3(x + 1, y, 0)).modele
    : ajouterRectangle(m, v3(x, y, 0), v3(0.5, 0, 0), v3(0, 0.8, 0)).modele;
  const ids = [...Object.keys(trace.racine.aretes).filter((id) => !m.racine.aretes[id]), ...Object.keys(trace.racine.faces).filter((id) => !m.racine.faces[id])];
  return grouper(trace, ids, { nom });
}

describe("F07.R-b 5a : poteaux natifs, rapport et instantanés", () => {
  it("propose un poteau transformé dans un calque imbriqué, signale un tracé ouvert, et n’altère pas l’original", () => {
    const e = esquisse();
    const c = calque(e.modele, 0, 0, "Bloc P-1");
    // Une insertion tournée d'un bloc DXF, enveloppée par son calque ; le groupe sélectionné est celui de la racine.
    const emis = transformer(c.modele, [c.occurrence], composer(translation(v3(4, 2, 0)), rotation(v3(0, 0, 0), v3(0, 0, 1), Math.PI / 2)));
    const source = grouper(emis.modele, [c.occurrence], { nom: "Calque Poteaux bas" });
    const ouvert = calque(source.modele, 6, 5, "Trait relevé haut", true);
    const m = ouvert.modele;
    const p = { ...P, sourcesPoteaux: [{ groupe: source.occurrence, niveau: "R" }, { groupe: ouvert.occurrence, niveau: "R+1" }] };
    const avant = JSON.stringify(m);
    const a = apercuVolumeBatiment(m, e.occurrence, p);
    expect(JSON.stringify(m)).toBe(avant);
    if (!a.ok) throw new Error(a.erreur);
    expect(a.poteauxBloquants).toBe(false);
    expect(a.etages.map((x) => [x.nom, x.altitude, x.hauteur, x.dalles, x.murs, x.poteaux])).toEqual([["R", 0, 4.2, 1, 4, 1], ["R+1", 4.2, 4.2, 1, 4, 0]]);
    expect(a.etages[0]!.propositionsPoteaux[0]!.contour.every((v) => v.z === 0.31)).toBe(true);
    expect(a.rapportPoteaux).toMatchObject([{ calque: "Trait relevé haut", motif: "ouvert", position: { x: 6, y: 5, z: 0 } }]);

    const r = creerBatimentDepuisVolume(m, e.occurrence, p);
    expect(JSON.stringify(m)).toBe(avant);
    if (!r.ok) throw new Error(r.erreur);
    expect(r.rapportPoteaux).toEqual(a.rapportPoteaux);
    expect(r.poteaux).toHaveLength(1);
    const [id] = r.poteaux;
    expect(classeurIfc(r.modele)(id!).classe).toBe("IfcColumn");
    expect(volume(r.modele, id!)).toBeCloseTo(0.5 * 0.8 * 3.89, 8);
    const boite = boiteOccurrence(r.modele, id!)!;
    expect(boite.min.x).toBeCloseTo(3.2, 8);
    expect(boite.max.x).toBeCloseTo(4, 8);
    expect(boite.min.y).toBeCloseTo(2, 8);
    expect(boite.max.y).toBeCloseTo(2.5, 8);
    expect(boite.min.z).toBeCloseTo(0.31, 8);
    expect(boite.max.z).toBeCloseTo(4.2, 8);
    expect(r.modele.racine.occurrences[id!]!.niveau).toBe(r.niveaux[0]);

    const [bas, haut] = r.etapes;
    expect(bas!.niveau).toBe(r.niveaux[0]);
    expect(bas!.modele.racine.occurrences[e.occurrence]!.masquee).toBeFalsy();
    expect(bas!.modele.racine.occurrences[id!]!.niveau).toBe(bas!.niveau);
    expect(niveauxTries(bas!.modele).map((n) => n.nom)).toEqual(["R"]);
    expect(haut!.modele).toBe(r.modele);
    expect(haut!.modele.racine.occurrences[e.occurrence]!.masquee).toBe(true);
    expect(haut!.modele.racine.occurrences[source.occurrence]).toEqual(m.racine.occurrences[source.occurrence]);
  });

  it("rejette les poteaux superposés et ceux près d’un mur, mais n’invente pas de poteaux de coin", () => {
    const e = esquisse();
    const c1 = calque(e.modele, 2, 2, "P1");
    const c2 = calque(c1.modele, 2.2, 2.2, "P2");
    const c3 = calque(c2.modele, 0.15, 1, "Dans le mur");
    const p = { ...P, sourcesPoteaux: [c1, c2, c3].map((c) => ({ groupe: c.occurrence, niveau: "R" })) };
    const a = apercuVolumeBatiment(c3.modele, e.occurrence, p);
    if (!a.ok) throw new Error(a.erreur);
    expect(a.etages.map((x) => x.poteaux)).toEqual([0, 0]);
    expect(a.rapportPoteaux.map((r) => [r.calque, r.motif])).toEqual([["Dans le mur", "hors-emprise"], ["P1", "conflit"], ["P2", "conflit"]]);
  });

  it("refuse globalement une affectation disparue, sans publier le niveau valide ni toucher au niveau existant", () => {
    const existant = ajouterNiveau(modeleVide(), { nom: "Voisin", altitude: -2, hauteur: 1.8 });
    if (!existant.ok) throw new Error(existant.erreur);
    const e = esquisse(existant.modele);
    const c = calque(e.modele, 3, 3, "Racine");
    const p = { ...P, sourcesPoteaux: [{ groupe: c.occurrence, niveau: "R" }, { groupe: "supprime", niveau: "R+1" }] };
    const avant = JSON.stringify(c.modele);
    const a = apercuVolumeBatiment(c.modele, e.occurrence, p);
    expect(a).toMatchObject({ ok: true, poteauxBloquants: true, rapportPoteaux: [{ id: "supprime", motif: "source" }] });
    expect(creerBatimentDepuisVolume(c.modele, e.occurrence, p)).toEqual({ ok: false, erreur: "source-poteaux" });
    expect(JSON.stringify(c.modele)).toBe(avant);
    const autre = apercuVolumeBatiment(c.modele, e.occurrence, { ...P, premierNom: "Autres", sourcesPoteaux: p.sourcesPoteaux.slice(0, 1) });
    expect(autre).toMatchObject({ ok: true, poteauxBloquants: true, rapportPoteaux: [{ motif: "niveau" }] });
  });

  it("sans source de poteau : conversion historique préservée ; étage infinitésimal refusé", () => {
    const e = esquisse();
    const r = creerBatimentDepuisVolume(e.modele, e.occurrence, P);
    expect(r).toMatchObject({ ok: true, poteaux: [], rapportPoteaux: [] });
    expect(apercuVolumeBatiment(e.modele, e.occurrence, { ...P, hauteurEtage: 1e-12 })).toEqual({ ok: false, erreur: "reglage" });
  });
});
