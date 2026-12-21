import { describe, expect, it } from "vitest";
import { poserDalle } from "./dalles.js";
import { differencePlanche, appliquerDeltaPlanche, empreintePlanche, lireModelePlanche } from "./delta.js";
import { controlerCollisionEscalier } from "./escaliers-collisions.js";
import type { DeclarationEscalier } from "./escaliers-supports.js";
import type { ParametresTypologieEscalierV2 } from "./escaliers-typologies-v2.js";
import { modeleVide, volume } from "./geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { modifierObjetEscalierV2, ouvrirObjetEscalierV2, poserObjetEscalierV2 } from "./objet-escalier-v2.js";
import { v3 } from "./vecteur.js";

/** F07.4 P3 : témoins des formes radiales (courbe sur tracé, hélicoïdal) pour supports et collisions. */
function ok<T extends { ok: boolean }>(r: T): Extract<T,{ ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T,{ ok: true }>;
}
const commun = { hauteurM: 3, contremarches: 16, gironM: .30, largeurM: 1, epaisseurM: .10, materiau: "bois", contexte: "interieur" } as const;
const FORMES: [string, ParametresTypologieEscalierV2][] = [
  ["courbe sur tracé", { ...commun, type: "courbe", trajetM: [[0,0],[3,0],[3,2]], fouleeM: .5, sens: "gauche" }],
  ["hélicoïdal", { ...commun, type: "helicoidal", rayonInterieurM: .35, sens: "droite", degagementEntreToursM: 2 }],
];
const rect = (x: number,y: number,X: number,Y: number,z: number) => [v3(x,y,z),v3(X,y,z),v3(X,Y,z),v3(x,Y,z)];
function jeu() {
  const a = ok(ajouterNiveau(modeleVide(),{ nom: "Bas", altitude: 0, hauteur: 3 }));
  const b = ok(ajouterNiveau(a.modele,{ nom: "Haut", altitude: 3, hauteur: 3 }));
  const m = ok(modifierSolFini(ok(modifierSolFini(b.modele,a.id,0)).modele,b.id,0)).modele;
  return { m, pose: { depart: a.id, arrivee: b.id, xM: 0, yM: 0, angleRad: 0 } };
}
const declaration: DeclarationEscalier = {
  repere: "local-escalier-m",
  source: { document: "essai", version: "v1", groupe: "R", depart: "B", arrivee: "H", volees: [{ id: "V", revision: "r1", contremarches: 16 }] },
  volees: [{ id: "unique", source: "V", rangs: Array.from({ length: 15 }, (_, i) => i + 1) }],
  supports: [{ id: "noyau", role: "appui", cible: { volee: "unique" },
    profilM: [v3(-.1,-.1,0),v3(.1,-.1,0),v3(.1,.1,0),v3(-.1,.1,0)], extrusionM: v3(0,0,2.5) }],
};

describe.each(FORMES)("F07.4 P3 · %s", (_nom, parametres) => {
  it("appui déclaré : liaison des 15 marches, relecture, réédition à identité constante et annulation", () => {
    const { m, pose } = jeu();
    const avant = empreintePlanche(m);
    const r = ok(poserObjetEscalierV2(m,parametres,pose,2,undefined,declaration));
    expect(empreintePlanche(m)).toBe(avant);
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!;
    const lecture = ouvrirObjetEscalierV2(relu,r.occurrence)!;
    expect(lecture.supports).toBe("geometrie-declaree");
    const lien = lecture.objet.liaison!;
    expect(lien.surfaces).toHaveLength(15);
    expect(lien.surfaces.every(s => s.role === "marche" && s.volee === "principale")).toBe(true);
    expect(volume(relu,lien.pieces[0]!.occurrence)).toBeCloseTo(.2 * .2 * 2.5, 8);
    const edite = ok(modifierObjetEscalierV2(relu,r.id,{ ...parametres, largeurM: .9 },lecture.objet.signature,declaration));
    expect([edite.id,edite.occurrence]).toEqual([r.id,r.occurrence]);
    const apres = ouvrirObjetEscalierV2(edite.modele,r.occurrence)!;
    expect(apres.geometrie).toBe("intacte");
    expect(apres.objet.signature).not.toBe(lecture.objet.signature);
    expect(modifierObjetEscalierV2(edite.modele,r.id,parametres,lecture.objet.signature,declaration).ok).toBe(false);
    expect(apres.objet.parametres.largeurM).toBe(.9);
    expect(apres.objet.liaison!.surfaces).toHaveLength(15);
    expect(empreintePlanche(appliquerDeltaPlanche(relu,differencePlanche(relu,m)!))).toBe(avant);
  });

  it("refuse une déclaration qui ne couvre pas toutes les marches, sans résultat partiel", () => {
    const { m, pose } = jeu();
    const avant = empreintePlanche(m);
    const incomplete = { ...declaration, volees: [{ ...declaration.volees[0]!, rangs: declaration.volees[0]!.rangs.slice(1) }] };
    expect(poserObjetEscalierV2(m,parametres,pose,2,undefined,incomplete).ok).toBe(false);
    expect(empreintePlanche(m)).toBe(avant);
  });

  it("collisions : traversée d'une dalle à mi-hauteur, séparation au-dessus, trémie qui dégage", () => {
    const { m, pose } = jeu();
    const r = ok(poserObjetEscalierV2(m,parametres,pose,2));
    const controle = (contour: ReturnType<typeof rect>, trous: ReturnType<typeof rect>[] = []) => {
      const d = ok(poserDalle(r.modele,contour,trous,{ epaisseur: .2, decalage: 0, usage: null },null));
      const avant = empreintePlanche(d.modele);
      const analyse = controlerCollisionEscalier(d.modele,r.occurrence,d.modele.annotations!.dalles![d.id]!.occurrence);
      expect(empreintePlanche(d.modele)).toBe(avant);
      return ok(analyse);
    };
    const traverse = controle(rect(-6,-6,6,6,1.5));
    expect(traverse.etat).toBe("collision");
    expect(traverse.traversees.length).toBeGreaterThan(0);
    expect(controle(rect(-6,-6,6,6,8)).etat).toBe("separes");
    expect(controle(rect(-6,-6,6,6,1.5),[rect(-5,-5,5,5,1.5)]).etat).toBe("separes");
  });
});
