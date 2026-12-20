import { describe, expect, it } from "vitest";
import { empreintePlanche } from "./delta.js";
import { poserEscalier } from "./escaliers.js";
import { decomposerEscalier, verifierDecomposition } from "./escaliers-ifc.js";
import type { DeclarationEscalier } from "./escaliers-supports.js";
import { modeleVide } from "./geometrie-libre.js";
import { exporterEscalierIfcDecompose, lireIfcStructure } from "./ifc-structure.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { modifierObjetEscalierV2, poserObjetEscalierV2 } from "./objet-escalier-v2.js";
import { v3 } from "./vecteur.js";

function ok<T extends { ok: boolean }>(r: T): Extract<T,{ ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T,{ ok: true }>;
}

function jeu() {
  const a = ok(ajouterNiveau(modeleVide(),{ nom: "Bas", altitude: 1, hauteur: 3 }));
  const b = ok(ajouterNiveau(a.modele,{ nom: "Haut", altitude: 4, hauteur: 3 }));
  const m = ok(modifierSolFini(ok(modifierSolFini(b.modele,a.id,.1)).modele,b.id,.1)).modele;
  return { m, pose: { depart: a.id, arrivee: b.id, xM: 7, yM: -4, angleRad: Math.PI/2 } };
}

const p = { type: "l", sens: "gauche", hauteurM: 3, contremarches: 10, contremarchesAvantPalier: 5,
  largeurM: 1, gironM: .30, epaisseurM: .10, materiau: "bois", contexte: "interieur" } as const;
const declaration: DeclarationEscalier = {
  repere: "local-escalier-m",
  source: { document: "essai", version: "v1", groupe: "A", depart: "B", arrivee: "H",
    volees: [{ id: "X", revision: "r1", contremarches: 5 }, { id: "Y", revision: "r1", contremarches: 5 }] },
  volees: [{ id: "haut", source: "Y", rangs: [6,7,8,9] }, { id: "bas", source: "X", rangs: [1,2,3,4,5] }],
  supports: [{ id: "appui", role: "appui", cible: { palier: 5 },
    profilM: [v3(1.2,0,0),v3(1.4,0,0),v3(1.4,.2,0),v3(1.2,.2,0)], extrusionM: v3(0,0,1.4) }],
};
const options = { nom: "Escalier", maintenant: new Date("2026-01-01T00:00:00Z") };

describe.each(["IFC2X3","IFC4"] as const)("Escalier décomposé %s", schema => {
  const o = { ...options, schema };
  it("relit le droit sans doubler le corps", () => {
    const { m, pose } = jeu();
    const a = ok(poserEscalier(m,v3(0,0,0),v3(4,0,0),{ depart: pose.depart, arrivee: pose.arrivee, largeur: 1, contremarches: 16, paillasse: .18 }));
    const e = a.modele.annotations!.escaliers![a.id]!;
    const r = ok(exporterEscalierIfcDecompose(a.modele,e.occurrence,o));
    expect(r.export.classes).toEqual({ IfcStair: 1, IfcStairFlight: 1 });
    expect(lireIfcStructure(r.export.contenu).schema).toBe(schema);
  });
  it.each(["l","u","palier"] as const)("relit les deux volées et le palier de %s, en coordonnées monde", type => {
    const { m, pose } = jeu();
    const a = ok(poserObjetEscalierV2(m,{ ...p,type },pose,2,undefined,declaration));
    const avant = empreintePlanche(a.modele);
    const r = ok(exporterEscalierIfcDecompose(a.modele,a.occurrence,o));
    expect(r.export.classes).toEqual({ IfcStair: 1, IfcStairFlight: 2, IfcSlab: 1 });
    expect(r.limites.join(" ")).toContain("appui");
    expect(r.parties.map(v => v.occurrences.length)).toEqual([4,4,1]);
    expect(lireIfcStructure(r.export.contenu).schema).toBe(schema);
    expect(empreintePlanche(a.modele)).toBe(avant);
    const source = ok(decomposerEscalier(a.modele,a.occurrence)).escalier;
    const faux = r.export.contenu.replace(".LANDING.",".FLOOR.");
    expect(verifierDecomposition(faux,lireIfcStructure(faux),source)).toBe(false);
    const signature = a.modele.annotations!.escaliersV2![a.id]!.signature;
    const b = ok(modifierObjetEscalierV2(a.modele,a.id,{ ...p,type, largeurM: 1.1 },signature,declaration));
    const re = ok(exporterEscalierIfcDecompose(b.modele,b.occurrence,o));
    expect(re.export.globalIds).toEqual(r.export.globalIds);
    expect(re.export.contenu).not.toBe(r.export.contenu);
  });
  it("n'ajoute aucun palier aux formes qui en sont dépourvues", () => {
    const { m, pose } = jeu();
    const commun = { hauteurM: 3, contremarches: 10, gironM: .32, largeurM: 1,
      epaisseurM: .10, materiau: "bois", contexte: "interieur", sens: "gauche" } as const;
    const d: DeclarationEscalier = {
      ...declaration, source: { ...declaration.source, volees: [{ id: "V", revision: "r1", contremarches: 10 }] },
      volees: [{ id: "unique", source: "V", rangs: [1,2,3,4,5,6,7,8,9] }],
      supports: [{ ...declaration.supports[0]!, cible: { volee: "unique" } }],
    };
    for (const parametres of [
      { ...commun, type: "balance", contremarchesAvantPalier: 4 },
      { ...commun, type: "courbe", trajetM: [[0,0],[3,0],[3,2]], fouleeM: .5 },
      { ...commun, type: "helicoidal", rayonInterieurM: .35, degagementEntreToursM: 2 },
    ] as const) {
      const a = ok(poserObjetEscalierV2(m,parametres,pose,2,undefined,d));
      const r = ok(exporterEscalierIfcDecompose(a.modele,a.occurrence,o));
      expect(r.export.classes).toEqual({ IfcStair: 1, IfcStairFlight: 1 });
      expect(r.parties[0]!.occurrences).toHaveLength(9);
      expect(lireIfcStructure(r.export.contenu).schema).toBe(schema);
    }
  });
  it("refuse la correspondance absente ou rompue", () => {
    const { m, pose } = jeu();
    const a = ok(poserObjetEscalierV2(m,p,pose,2));
    expect(exporterEscalierIfcDecompose(a.modele,a.occurrence,o)).toMatchObject({ ok: false, erreur: "non-evaluee" });
    const b = ok(poserObjetEscalierV2(m,p,pose,2,undefined,declaration));
    const faux = JSON.parse(JSON.stringify(b.modele));
    faux.annotations.escaliersV2[b.id].liaison.surfaces[0].occurrence = "absente";
    expect(exporterEscalierIfcDecompose(faux,b.occurrence,o).ok).toBe(false);
  });
});
