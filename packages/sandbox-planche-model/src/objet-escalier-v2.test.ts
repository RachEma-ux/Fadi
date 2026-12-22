/** F07.4 P4 : réédition à identité constante des formes natives hélicoïdale et courbe sur tracé. */
import { describe, expect, it } from "vitest";
import { ajouterCourbeControlee, effacerEntites, modeleVide, modifierAnnotations, modifierCourbe, peindreOccurrences, type Modele } from "./geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { lireModelePlanche } from "./delta.js";
import { echantillonner } from "./courbes-libres.js";
import { concevoirEscalierV2, type ParametresTypologieEscalierV2 } from "./escaliers-typologies-v2.js";
import { modifierObjetEscalierV2, ouvrirObjetEscalierV2, poserObjetEscalierV2 } from "./objet-escalier-v2.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(x: T) => { if (!x.ok) throw Error(JSON.stringify(x)); return x as Extract<T, { ok: true }>; };
const relire = (m: Modele) => lireModelePlanche(JSON.parse(JSON.stringify(m)))!;
const base = { hauteurM: 3, contremarches: 16, gironM: .27, largeurM: .9, epaisseurM: .12, materiau: "beton", contexte: "interieur" } as const;

function niveaux() {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "R+1", altitude: 3, hauteur: 3 }));
  const m = ok(modifierSolFini(ok(modifierSolFini(b.modele, a.id, 0)).modele, b.id, 0)).modele;
  const couleur = modifierAnnotations(m, an => { an.materiaux["m-essai"] = { id: "m-essai", nom: "Témoin", couleur: "#4835c0" }; }).modele;
  return { m: couleur, depart: a.id, arrivee: b.id };
}

/** Deux rééditions successives, chacune relue depuis le JSON enregistré : l'identité ne bouge pas. */
function deuxEditions(m: Modele, id: string, editions: readonly ParametresTypologieEscalierV2[]) {
  const initial = m.annotations!.escaliersV2![id]!;
  const occ = m.racine.occurrences[initial.occurrence]!;
  const etats: Modele[] = [m];
  let courant = m;
  for (const p of editions) {
    const avant = courant.annotations!.escaliersV2![id]!;
    const figé = JSON.stringify(courant);
    const r = ok(modifierObjetEscalierV2(courant, id, p, avant.signature));
    expect(JSON.stringify(courant)).toBe(figé);
    expect([r.id, r.occurrence]).toEqual([id, initial.occurrence]);
    courant = relire(r.modele);
    const apres = courant.annotations!.escaliersV2![id]!;
    expect(apres).toMatchObject({ id, version: 2, occurrence: initial.occurrence, pose: initial.pose });
    expect(apres.parametres).toEqual(p);
    expect(apres.signature).not.toBe(avant.signature);
    expect(courant.racine.occurrences[initial.occurrence]).toEqual({ ...occ, materiau: "m-essai" });
    expect(Object.keys(courant.annotations!.escaliersV2!)).toEqual([id]);
    expect(ouvrirObjetEscalierV2(courant, initial.occurrence)?.geometrie).toBe("intacte");
    etats.push(courant);
  }
  return etats;
}

describe("F07.4 P4 : réédition à identité constante", () => {
  it("hélicoïdal : deux rééditions relues, même objet, même occurrence, même définition, même pose", () => {
    const { m, depart, arrivee } = niveaux();
    const p: ParametresTypologieEscalierV2 = { ...base, type: "helicoidal", rayonInterieurM: .4, sens: "gauche", fouleeM: .45, degagementEntreToursM: 2.1 };
    const pose = ok(poserObjetEscalierV2(m, p, { depart, arrivee, xM: 3, yM: 2, angleRad: .4 }, 2));
    const peint = relire(peindreOccurrences(pose.modele, [pose.occurrence], "m-essai").modele);
    const etats = deuxEditions(peint, pose.id, [
      { ...p, largeurM: 1, rayonInterieurM: .5 },
      { ...p, largeurM: 1, rayonInterieurM: .5, contremarches: 17, fouleeM: .55 },
    ]);
    const dernier = etats[2]!;
    expect(Object.keys(dernier.racine.occurrences)).toEqual(Object.keys(peint.racine.occurrences));
    expect(dernier.racine.occurrences[pose.occurrence]!.definition).toBe(peint.racine.occurrences[pose.occurrence]!.definition);
    const marches = Object.keys(dernier.definitions[dernier.racine.occurrences[pose.occurrence]!.definition]!.contenu.occurrences);
    expect(marches).toHaveLength(16);
    expect(dernier.annotations!.escaliersV2![pose.id]!.sourceCourbe).toBeUndefined();
  });

  it("courbe sur tracé : l'instantané survit à la modification puis à la suppression de la courbe d'origine", () => {
    const { m, depart, arrivee } = niveaux();
    const controle = { type: "bezier", fermee: false, ancres: [
      { point: v3(.55, 1.25, 0) }, { point: v3(2.4, 1.4, 0) }, { point: v3(3.5, 2.2, 0) },
    ] } as const;
    const trace = ajouterCourbeControlee(m, controle, 48).modele;
    const courbe = Object.keys(trace.racine.courbes)[0]!;
    const points = echantillonner(controle, 96), o = points[0]!;
    const trajetM = points.map(q => [q.x - o.x, q.y - o.y] as const);
    const p: ParametresTypologieEscalierV2 = { ...base, contremarches: 12, largeurM: 1, type: "courbe", sens: "gauche", fouleeM: .5, trajetM };
    const pose = ok(poserObjetEscalierV2(trace, p, { depart, arrivee, xM: o.x, yM: o.y, angleRad: 0 }, 2, courbe));
    const peint = relire(peindreOccurrences(pose.modele, [pose.occurrence], "m-essai").modele);
    const instantane = JSON.stringify(peint.annotations!.escaliersV2![pose.id]!.parametres);
    // Réédition 1, puis la courbe d'origine est modifiée ; réédition 2, puis elle est supprimée.
    const [, un] = deuxEditions(peint, pose.id, [{ ...p, largeurM: 1.1 }]);
    const nouveau = { ...controle, ancres: [controle.ancres[0], { point: v3(2, 3, 0) }, controle.ancres[2]] };
    const modifiee = modifierCourbe(un!, courbe, nouveau);
    const retracee = modifiee.courbe!;
    const deplacee = relire(modifiee.modele);
    expect(deplacee.racine.courbes[retracee]?.controle).toEqual(nouveau);
    expect(ouvrirObjetEscalierV2(deplacee, pose.occurrence)?.geometrie).toBe("intacte");
    const [, deux] = deuxEditions(deplacee, pose.id, [{ ...p, largeurM: 1.1, fouleeM: .45, contremarches: 13 }]);
    const efface = relire(effacerEntites(deux!, deux!.racine.courbes[retracee]!.aretes).modele);
    expect(Object.keys(efface.racine.courbes)).toEqual([]);
    const lu = ouvrirObjetEscalierV2(efface, pose.occurrence)!;
    expect(lu.geometrie).toBe("intacte");
    expect(lu.objet.sourceCourbe).toBe(courbe);
    expect(lu.objet.parametres.type === "courbe" && lu.objet.parametres.trajetM).toEqual(JSON.parse(instantane).trajetM);
    expect(Object.keys(lu.objet.parametres).sort()).toEqual(Object.keys(p).sort());
    expect("rayonInterieurM" in lu.objet.parametres).toBe(false);
    // Les marches posées suivent l'instantané, pas la courbe déplacée.
    const calcul = concevoirEscalierV2(lu.objet.parametres);
    if (!calcul.ok) throw Error("conception attendue");
    const definition = efface.definitions[efface.racine.occurrences[pose.occurrence]!.definition]!;
    expect(Object.keys(definition.contenu.occurrences)).toHaveLength(calcul.conception.surfaces.length);
    // Troisième réédition après suppression : toujours possible, toujours depuis l'instantané.
    const [, trois] = deuxEditions(efface, pose.id, [{ ...p, largeurM: 1.2 }]);
    expect(trois!.annotations!.escaliersV2![pose.id]!.parametres).toMatchObject({ trajetM: JSON.parse(instantane).trajetM, largeurM: 1.2 });
  });

  it("refuse de changer de type ou de remplacer le tracé par un arc, sans rien modifier", () => {
    const { m, depart, arrivee } = niveaux();
    const trajetM = [[0, 0], [2, 0], [3, 1.5]] as const;
    const p: ParametresTypologieEscalierV2 = { ...base, contremarches: 12, largeurM: 1, type: "courbe", sens: "gauche", fouleeM: .5, trajetM };
    const pose = ok(poserObjetEscalierV2(m, p, { depart, arrivee, xM: 1, yM: 1, angleRad: 0 }, 2));
    const objet = pose.modele.annotations!.escaliersV2![pose.id]!;
    const fige = JSON.stringify(pose.modele);
    const arc: ParametresTypologieEscalierV2 = { ...base, contremarches: 12, largeurM: 1, type: "courbe", sens: "gauche", rayonInterieurM: 1.2 };
    const helice: ParametresTypologieEscalierV2 = { ...base, type: "helicoidal", rayonInterieurM: .4, sens: "gauche", degagementEntreToursM: 2.1 };
    for (const q of [arc, helice]) expect(modifierObjetEscalierV2(pose.modele, pose.id, q, objet.signature).ok).toBe(false);
    expect(JSON.stringify(pose.modele)).toBe(fige);
  });
});
