/**
 * Cas 4, lot C1, étape 4c (D4-F5-053) : escalier droit repris de l'Atelier. Hauteur lue entre niveaux finis, contremarche et
 * giron calculés, volée solide, trémie proposée dans la dalle d'arrivée, modification, document.
 */
import { describe, expect, it } from "vitest";
import { appliquerDeltaPlanche, differencePlanche } from "./delta.js";
import { modifierDalle, poserDalle } from "./dalles.js";
import { type ParametresEscalier, calculEscalier, dalleDArrivee, empreinteEscalier, escalierDeOccurrence, escalierIntact, estEscalier, hauteurAFranchir, lireContexteEscalierDroit, modifierEscalier, poserEscalier, profilVolee, tremiePercee } from "./escaliers.js";
import { boiteOccurrence, deplacer, estSolide, modeleVide, modifierAnnotations, verrouillerOccurrences, volume, type Modele } from "./geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { signatureGroupe } from "./murs.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

function deuxNiveaux(solFini = true): { m: Modele; r1: string; r2: string } {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "R+1", altitude: 2.9, hauteur: 3 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "R+2", altitude: 5.9, hauteur: 3 }));
  let m = b.modele;
  if (solFini) {
    m = ok(modifierSolFini(m, a.id, 0.03)).modele;
    m = ok(modifierSolFini(m, b.id, 0.03)).modele;
  }
  return { m, r1: a.id, r2: b.id };
}
const P = (depart: string, arrivee: string) => ({ depart, arrivee, largeur: 1, contremarches: 16, paillasse: 0.18 });

describe("escaliers", () => {
  it("hauteur lue entre niveaux finis ; 16 contremarches de 0,1875, 15 girons ; volée solide rattachée au départ", () => {
    const { m, r1, r2 } = deuxNiveaux();
    expect(hauteurAFranchir(m, r1, r2)).toBeCloseTo(3, 9);
    const r = ok(poserEscalier(m, v3(0, 0, 0), v3(4.2, 0, 0), P(r1, r2)));
    const e = r.modele.annotations!.escaliers![r.id]!;
    expect(r.id.startsWith("e")).toBe(true);
    const c = calculEscalier(r.modele, e)!;
    expect(c.contremarche).toBeCloseTo(0.1875, 9);
    expect(c.giron).toBeCloseTo(0.28, 9);
    expect(estSolide(r.modele, e.occurrence)).toBe(true);
    const b = boiteOccurrence(r.modele, e.occurrence)!;
    expect(b.min.z).toBeCloseTo(2.93, 9);
    // Dernier giron à 15 × 0,1875 au-dessus du départ ; la 16ᵉ contremarche est le nez de la dalle d'arrivée.
    expect(b.max.z).toBeCloseTo(2.93 + 15 * 0.1875, 9);
    expect(b.min.y).toBeCloseTo(-0.5, 9);
    expect(b.max.y).toBeCloseTo(0.5, 9);
    expect(r.modele.racine.occurrences[e.occurrence]!.niveau).toBe(r1);
    const prof = profilVolee(4.2, 3, 16, 0.18)!;
    const aire = Math.abs(prof.reduce((s, p, i) => s + p.s * prof[(i + 1) % prof.length]!.z - prof[(i + 1) % prof.length]!.s * p.z, 0)) / 2;
    expect(volume(r.modele, e.occurrence)!).toBeCloseTo(aire * 1, 6);
    expect(escalierIntact(r.modele, e)).toBe(true);
    expect(escalierDeOccurrence(r.modele, e.occurrence)?.id).toBe(r.id);
  });

  it("niveau sans sol fini : hauteur non évaluée, escalier non posé ; refus nommés", () => {
    const { m, r1, r2 } = deuxNiveaux(false);
    expect(hauteurAFranchir(m, r1, r2)).toBeNull();
    expect(poserEscalier(m, v3(0, 0, 0), v3(4, 0, 0), P(r1, r2))).toEqual({ ok: false, erreur: "non-evaluee" });
    const n = deuxNiveaux();
    expect(poserEscalier(n.m, v3(0, 0, 0), v3(4, 0, 0), P(n.r1, n.r1))).toEqual({ ok: false, erreur: "niveaux" });
    expect(poserEscalier(n.m, v3(0, 0, 0), v3(4, 0, 0), P(n.r2, n.r1))).toEqual({ ok: false, erreur: "niveaux" });
    expect(poserEscalier(n.m, v3(0, 0, 0), v3(0, 0, 0), P(n.r1, n.r2))).toEqual({ ok: false, erreur: "longueur" });
    expect(poserEscalier(n.m, v3(0, 0, 0), v3(4, 0, 0), { ...P(n.r1, n.r2), contremarches: 1 })).toEqual({ ok: false, erreur: "contremarches" });
    expect(poserEscalier(n.m, v3(0, 0, 0), v3(4, 0, 0), { ...P(n.r1, n.r2), paillasse: 3 })).toEqual({ ok: false, erreur: "paillasse" });
  });

  it("trémie proposée dans la dalle d'arrivée, percée seulement à la demande", () => {
    const { m, r1, r2 } = deuxNiveaux();
    const carre = [v3(-2, -3, 0), v3(8, -3, 0), v3(8, 3, 0), v3(-2, 3, 0)];
    const d = ok(poserDalle(m, carre, [], { epaisseur: 0.2, usage: "plancher", decalage: 0 }, m.annotations!.niveaux![r2]!));
    const r = ok(poserEscalier(d.modele, v3(0, 0, 0), v3(4.2, 0, 0), P(r1, r2)));
    const e = r.modele.annotations!.escaliers![r.id]!;
    const dalle = dalleDArrivee(r.modele, e)!;
    expect(dalle.id).toBe(d.id);
    expect(tremiePercee(dalle, e)).toBe(false);
    const percee = ok(modifierDalle(r.modele, dalle.id, { tremies: [...dalle.tremies, empreinteEscalier(e, 0)] }));
    expect(tremiePercee(percee.modele.annotations!.dalles![d.id]!, e)).toBe(true);
  });

  it("modifie contremarches et largeur sous le même identifiant ; document", () => {
    const { m, r1, r2 } = deuxNiveaux();
    const r = ok(poserEscalier(m, v3(0, 0, 0), v3(4.2, 0, 0), P(r1, r2)));
    const e = ok(modifierEscalier(r.modele, r.id, { contremarches: 17, largeur: 1.2 }));
    const x = e.modele.annotations!.escaliers![r.id]!;
    expect(Object.keys(e.modele.annotations!.escaliers!)).toEqual([r.id]);
    expect(x.contremarches).toBe(17);
    const origine = r.modele.annotations!.escaliers![r.id]!.occurrence;
    expect(x.occurrence).toBe(origine);
    expect(e.modele.racine.occurrences[origine]).toEqual(r.modele.racine.occurrences[origine]);
    const deuxieme = ok(modifierEscalier(e.modele, r.id, { largeur: 1.1 }, x.signature));
    expect(deuxieme.modele.annotations?.escaliers?.[r.id]?.occurrence).toBe(origine);
    expect(boiteOccurrence(e.modele, x.occurrence)!.max.y).toBeCloseTo(0.6, 9);
    const delta = differencePlanche(modeleVide(), e.modele)!;
    expect(appliquerDeltaPlanche(modeleVide(), delta)?.annotations?.escaliers?.[r.id]).toEqual(x);
    expect(estEscalier(r.id, x)).toBe(true);
    expect(estEscalier(r.id, { ...x, contremarches: 1.5 })).toBe(false);
  });

  it("refuse un modèle non natif, une empreinte périmée, un groupe partagé ou verrouillé, ou une face modifiée", () => {
    const { m, r1, r2 } = deuxNiveaux();
    const r = ok(poserEscalier(m, v3(0, 0, 0), v3(4.2, 0, 0), P(r1, r2)));
    const m1 = r.modele;
    const esc = m1.annotations!.escaliers![r.id]!;
    const occ = m1.racine.occurrences[esc.occurrence]!;
    const def = m1.definitions[occ.definition]!;
    const cleFace = Object.keys(def.contenu.faces)[0]!;
    const face = def.contenu.faces[cleFace]!;
    const change = { largeur: 1.2 };
    expect(modifierEscalier(m1, occ.id, change)).toEqual({ ok: false, erreur: "absent" });
    expect(modifierEscalier(m1, r.id, change, "ancienne-signature")).toEqual({ ok: false, erreur: "construction" });
    expect(modifierEscalier(verrouillerOccurrences(m1, [occ.id], true).modele, r.id, change)).toEqual({ ok: false, erreur: "construction" });
    const partage = { ...m1, racine: { ...m1.racine, occurrences: { ...m1.racine.occurrences, copie: { ...occ, id: "copie" } } } };
    expect(modifierEscalier(partage, r.id, change)).toEqual({ ok: false, erreur: "construction" });
    const faceMasquee = { ...m1, definitions: { ...m1.definitions, [def.id]: { ...def, contenu: { ...def.contenu, faces: { ...def.contenu.faces, [cleFace]: { ...face, masquee: true } } } } } };
    expect(escalierIntact(faceMasquee, esc)).toBe(true); // L’empreinte historique ne voit pas cet attribut.
    expect(modifierEscalier(faceMasquee, r.id, change)).toEqual({ ok: false, erreur: "construction" });
    expect(ok(modifierEscalier(m1, r.id, {}, esc.signature)).modele).toBe(m1);
    expect(modifierEscalier(m1, r.id, { contremarches: 201 })).toEqual({ ok: false, erreur: "contremarches" });
  });


  it("réédite après un changement de sol fini à l’arrivée puis au départ, sans remplacer la définition", () => {
    const { m, r1, r2 } = deuxNiveaux();
    const r = ok(poserEscalier(m, v3(0, 0, 0), v3(4.2, 0, 0), P(r1, r2)));
    const e = r.modele.annotations!.escaliers![r.id]!;
    const occurrence = r.modele.racine.occurrences[e.occurrence]!;
    const arrivee = ok(modifierSolFini(r.modele, r2, 0.19)).modele;
    expect(escalierIntact(arrivee, e)).toBe(true);
    const r2Fini = ok(modifierEscalier(arrivee, e.id, { contremarches: 17 }, e.signature));
    const e2 = r2Fini.modele.annotations!.escaliers![e.id]!;
    expect(r2Fini.modele.racine.occurrences[e2.occurrence]).toEqual(occurrence);
    expect(boiteOccurrence(r2Fini.modele, e2.occurrence)!.max.z).toBeCloseTo(e2.a.z + 16 * 3.16 / 17, 9);

    const depart = ok(modifierSolFini(r2Fini.modele, r1, 0.12)).modele;
    expect(escalierIntact(depart, e2)).toBe(true);
    const r1Fini = ok(modifierEscalier(depart, e.id, { largeur: 1.1 }, e2.signature));
    const e3 = r1Fini.modele.annotations!.escaliers![e.id]!;
    expect(r1Fini.modele.racine.occurrences[e3.occurrence]).toEqual(occurrence);
    expect(e3.a.z).toBeCloseTo(3.02, 9);
    expect(e3.b.z).toBeCloseTo(3.02, 9);
    expect(boiteOccurrence(r1Fini.modele, e3.occurrence)!.min.z).toBeCloseTo(3.02, 9);
    expect(boiteOccurrence(r1Fini.modele, e3.occurrence)!.max.z).toBeCloseTo(3.02 + 16 * 3.07 / 17, 9);
    expect(ok(modifierEscalier(r1Fini.modele, e.id, { contremarches: 18 }, e3.signature)).modele.annotations?.escaliers?.[e.id]?.occurrence).toBe(occurrence.id);
  });


  it("préserve la transformation d’une occurrence authentifiée et garde les refus après changement de niveau", () => {
    const { m, r1, r2 } = deuxNiveaux();
    const r = ok(poserEscalier(m, v3(1, 2, 0), v3(5.2, 2, 0), P(r1, r2)));
    const id = r.modele.annotations!.escaliers![r.id]!.occurrence;
    const modifieLibrement = deplacer(r.modele, [id], v3(6, -2, 0)).modele;
    expect(modifierEscalier(modifieLibrement, r.id, { largeur: 1.1 })).toEqual({ ok:false, erreur:"construction" });
    // Une transformation déjà attestée et enregistrée n’est pas une modification libre.
    const atteste = modifierAnnotations(modifieLibrement, (an) => {
      an.escaliers[r.id] = { ...an.escaliers[r.id]!, signature: signatureGroupe(modifieLibrement,id)! };
    }).modele;
    const niveau = ok(modifierSolFini(atteste, r2, 0.20)).modele;
    const occurrence = niveau.racine.occurrences[id]!;
    const def = niveau.definitions[occurrence.definition]!;
    const face = Object.values(def.contenu.faces)[0]!;
    const masquee = { ...niveau, definitions: { ...niveau.definitions, [def.id]: { ...def, contenu: { ...def.contenu, faces: { ...def.contenu.faces, [face.id]: { ...face, masquee:true } } } } } };
    expect(escalierIntact(masquee, niveau.annotations!.escaliers![r.id]!)).toBe(true);
    expect(modifierEscalier(masquee, r.id, { largeur:1.1 })).toEqual({ ok:false, erreur:"construction" });
    expect(modifierEscalier(verrouillerOccurrences(niveau, [id], true).modele, r.id, { largeur:1.1 })).toEqual({ ok:false, erreur:"construction" });

    const r2Fini = ok(modifierEscalier(niveau,r.id,{ largeur:1.1 }));
    expect(r2Fini.modele.racine.occurrences[id]).toEqual(occurrence);
    expect(boiteOccurrence(r2Fini.modele,id)!.min.x).toBeCloseTo(7,9);
  });

  it("garde sources, matière de projet et déclarations facultatives au document/delta et à la modification native", () => {
    const { m: brut, r1, r2 } = deuxNiveaux();
    const m: Modele = { ...brut, annotations: { ...brut.annotations!, materiaux: { ma9: { id:"ma9", nom:"Chêne du projet", couleur:"#bd9738" } } } };
    const contexteV2 = { format:"fadi-escalier-contexte/1", materiau:"ma9", usage:"enseignement", exposition:"exterieur-abrite" } as const;
    const pose = (p: ParametresEscalier = P(r1,r2)) => poserEscalier(m, v3(0,0,0), v3(4.2,0,0), p);
    const r = ok(pose({ ...P(r1,r2), contexteV2 }));
    const annotation = r.modele.annotations!.escaliers![r.id]!;
    expect(r.modele.racine.occurrences[annotation.occurrence]?.materiau).toBeUndefined();
    const relu = appliquerDeltaPlanche(m, JSON.parse(JSON.stringify(differencePlanche(m, r.modele)!)))!;
    const e = relu.annotations!.escaliers![r.id]!;
    expect(e.contexteV2).toEqual(contexteV2);
    expect(lireContexteEscalierDroit(relu,e)).toEqual({
      depart:{id:r1,nom:"R+1",solFiniM:2.9 + 0.03}, arrivee:{id:r2,nom:"R+2",solFiniM:5.9 + 0.03},
      materiau:{id:"ma9",nom:"Chêne du projet"}, usage:"enseignement", exposition:"exterieur-abrite",
    });
    const modifie = ok(modifierEscalier(relu, r.id, {contremarches:17}, e.signature));
    expect(modifie.modele.annotations?.escaliers?.[r.id]).toMatchObject({ occurrence:e.occurrence, contexteV2 });
    expect(estEscalier(r.id,{ ...e, contexteV2:{...contexteV2,exposition:"supposee"} })).toBe(false);
    expect(estEscalier(r.id,{ ...e, contexteV2:{...contexteV2,couleur:"#000000"} })).toBe(false);
    expect(pose({ ...P(r1,r2), contexteV2:{...contexteV2,materiau:"inexistant"} })).toEqual({ok:false,erreur:"construction"});
    const niveauAbs = { ...relu, annotations:{ ...relu.annotations!, niveaux:{}, materiaux:{} } };
    expect(lireContexteEscalierDroit(niveauAbs,e)).toMatchObject({depart:{id:r1,nom:null,solFiniM:null}, materiau:{id:"ma9",nom:null}});
    const ancien = ok(pose());
    const sans = ancien.modele.annotations!.escaliers![ancien.id]!;
    expect(estEscalier(sans.id,sans)).toBe(true);
    expect(Object.hasOwn(sans, "contexteV2")).toBe(false);
    expect(lireContexteEscalierDroit(ancien.modele,sans)).toMatchObject({materiau:null,usage:null,exposition:null});
  });

});
