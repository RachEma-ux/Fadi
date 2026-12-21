import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appliquerDeltaPlanche, differencePlanche, empreintePlanche, lireModelePlanche } from "./delta.js";
import { sourceEscalierP118, type DeclarationEscalier } from "./escaliers-supports.js";
import { appliquer, contexte, effacerEntites, matriceMonde, modeleVide, volume } from "./geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { modifierObjetEscalierV2, ouvrirObjetEscalierV2, poserObjetEscalierV2 } from "./objet-escalier-v2.js";
import { v3 } from "./vecteur.js";

function ok<T extends { readonly ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}

describe("Correspondance documentaire P.118", () => {
  it("isole les cinq liaisons A sans proposer de pièces, de pose ni de liaison par défaut", () => {
    const doc = JSON.parse(readFileSync(new URL("../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8"));
    const sources = [["ss","rdc"], ["rdc","mezz"], ["mezz","r1"], ["r1","r2"], ["r2","r3"]].map(
      ([bas, haut]) => ok(sourceEscalierP118(doc, "A", bas!, haut!)).source);
    expect(new Set(sources.flatMap(s => s.volees.map(v => v.id))).size).toBe(15);
    expect(sources[0]).toEqual({
      document: "p118-demo-v819", version: "8.19.0", groupe: "A", depart: "ss", arrivee: "rdc",
      volees: [7,9,7].map((contremarches, i) => ({ id: "EX118-ss-V818-A-S" + (i+1), revision: "8.18", contremarches })),
    });
    expect(sourceEscalierP118(doc, "A", "ss", "mezz").ok).toBe(false);
    expect(sourceEscalierP118(doc, "B-bas", "ss", "rdc").ok).toBe(false);
    delete doc.sourceVersion;
    expect(sourceEscalierP118(doc, "A", "ss", "rdc").ok).toBe(false);
  });
});

// Données d'essai indépendantes du témoin documentaire.
const p = { hauteurM: 3, contremarches: 10, gironM: .30, largeurM: 1, epaisseurM: .10, materiau: "bois",
  contexte: "interieur", type: "l", sens: "gauche", contremarchesAvantPalier: 5, profondeurPalierM: 1, videCentralM: 0 } as const;
const appui = { id: "socle", role: "appui", cible: { palier: 5 },
  profilM: [v3(1.2,0,0), v3(1.4,0,0), v3(1.4,.3,0), v3(1.2,.3,0)], extrusionM: v3(0,0,1.4) } as const;
const limon = { id: "rive", role: "limon", cible: { volee: "bas" },
  profilM: [v3(0,-.5,0), v3(1.2,-.5,1.2), v3(1.2,-.5,1.4), v3(0,-.5,.2)], extrusionM: v3(0,.08,0) } as const;
const declaration: DeclarationEscalier = {
  repere: "local-escalier-m",
  source: { document: "essai", version: "v1", groupe: "test", depart: "origine", arrivee: "destination",
    volees: [{ id: "X", revision: "r2", contremarches: 5 }, { id: "Y", revision: "r1", contremarches: 5 }] },
  volees: [{ id: "bas", source: "Y", rangs: [1,2,3,4,5] }, { id: "haut", source: "X", rangs: [6,7,8,9] }],
  supports: [appui, limon],
};
function fixture() {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "A", altitude: 1, hauteur: 3 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "B", altitude: 4, hauteur: 3 }));
  const m = ok(modifierSolFini(ok(modifierSolFini(b.modele,a.id,0)).modele,b.id,0)).modele;
  return { m, brut: b.modele, pose: { depart: a.id, arrivee: b.id, xM: 2, yM: 4, angleRad: Math.PI/2 } };
}

describe("Appuis et limons déclarés", () => {
  it("conserve les solides, les liens et la pose après relecture et annulation", () => {
    const { m, pose } = fixture();
    const avant = empreintePlanche(m);
    const r = ok(poserObjetEscalierV2(m,p,pose,2,undefined,declaration));
    expect(empreintePlanche(m)).toBe(avant);
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!;
    expect(!!relu).toBe(true);
    const lecture = ouvrirObjetEscalierV2(relu,r.occurrence)!;
    expect(lecture.supports).toBe("geometrie-declaree");
    const lien = lecture.objet.liaison!;
    expect(lien.declaration).toEqual(declaration);
    expect(lien.surfaces.find(s => s.rang === 5)?.role).toBe("palier");
    expect(lien.surfaces).toHaveLength(9);
    const a = lien.pieces.find(s => s.id === "socle")!.occurrence;
    const b = lien.pieces.find(s => s.id === "rive")!.occurrence;
    expect(volume(relu,a)).toBeCloseTo(.2 * .3 * 1.4, 8);
    expect(volume(relu,b)).toBeCloseTo(1.2 * .2 * .08, 8);
    const monde = matriceMonde(relu,a)!;
    const points = Object.values(contexte(relu,a).sommets).map(s => appliquer(monde,s.position));
    expect(Math.min(...points.map(v => v.x))).toBeCloseTo(1.7);
    expect(Math.max(...points.map(v => v.y))).toBeCloseTo(5.4);
    expect(Math.max(...points.map(v => v.z))).toBeCloseTo(2.4);
    const annule = appliquerDeltaPlanche(relu,differencePlanche(relu,m)!);
    expect(empreintePlanche(annule)).toBe(avant);
    expect(empreintePlanche(appliquerDeltaPlanche(annule,differencePlanche(m,relu)!))).toBe(empreintePlanche(relu));
  });

  it("réédite à identité constante, remplace les pièces et restaure l'état précédent", () => {
    const { m, pose } = fixture();
    const r = ok(poserObjetEscalierV2(m,p,pose,2,undefined,declaration));
    const avant = ouvrirObjetEscalierV2(r.modele,r.occurrence)!.objet;
    const changement = { ...declaration, supports: [appui, { ...limon, extrusionM: v3(0,.12,0) }] };
    const edit = ok(modifierObjetEscalierV2(r.modele,r.id,p,avant.signature,changement));
    expect([edit.id,edit.occurrence]).toEqual([r.id,r.occurrence]);
    expect(edit.modele.racine.occurrences[r.occurrence]).toEqual(r.modele.racine.occurrences[r.occurrence]);
    const apres = ouvrirObjetEscalierV2(edit.modele,r.occurrence)!;
    expect(apres.geometrie).toBe("intacte");
    expect(apres.objet.liaison!.declaration).toEqual(changement);
    expect(apres.objet.signature).not.toBe(avant.signature);
    expect(volume(edit.modele,apres.objet.liaison!.pieces[1]!.occurrence)).toBeCloseTo(1.2 * .2 * .12, 8);
    expect(modifierObjetEscalierV2(edit.modele,r.id,p,avant.signature,declaration).ok).toBe(false);
    const retour = appliquerDeltaPlanche(edit.modele,differencePlanche(edit.modele,r.modele)!);
    expect(empreintePlanche(retour)).toEqual(empreintePlanche(r.modele));
  });

  it("refuse la perte de liaison, le doublon, le verrou et la rupture de référence", () => {
    const { m, pose } = fixture();
    const r = ok(poserObjetEscalierV2(m,p,pose,2,undefined,declaration));
    const avant = empreintePlanche(r.modele);
    const objet = ouvrirObjetEscalierV2(r.modele,r.occurrence)!.objet;
    const signature = objet.signature;
    expect(poserObjetEscalierV2(r.modele,p,{ ...pose, xM: 42 },2,undefined,declaration)).toMatchObject({ ok: false, erreur: "non-evaluee" });
    expect(modifierObjetEscalierV2(r.modele,r.id,p,signature).ok).toBe(false);
    const autre = { ...declaration, source: { ...declaration.source, document: "autre" } };
    expect(modifierObjetEscalierV2(r.modele,r.id,p,signature,autre).ok).toBe(false);
    const copie = JSON.parse(JSON.stringify(r.modele));
    const duplique = copie.annotations.escaliersV2;
    duplique.autre = { ...duplique[r.id], id: "autre", occurrence: "autre" };
    expect(ouvrirObjetEscalierV2(copie,r.occurrence)?.geometrie).toBe("modifiee");
    delete duplique.autre;
    duplique[r.id].pose.xM += 1;
    expect(ouvrirObjetEscalierV2(copie,r.occurrence)?.geometrie).toBe("modifiee");
    const fige = JSON.parse(JSON.stringify(r.modele));
    fige.racine.occurrences[r.occurrence].verrouille = true;
    expect(modifierObjetEscalierV2(fige,r.id,p,signature,declaration).ok).toBe(false);
    const casse = effacerEntites(r.modele,[objet.liaison!.pieces[0]!.occurrence],{ dans: r.occurrence }).modele;
    expect(ouvrirObjetEscalierV2(casse,r.occurrence)).toMatchObject({ geometrie: "modifiee", supports: "non-evalues" });
    expect(modifierObjetEscalierV2(casse,r.id,p,signature,declaration).ok).toBe(false);
    const modifie = JSON.parse(JSON.stringify(r.modele));
    const lien = modifie.annotations.escaliersV2[r.id].liaison;
    lien.declaration.source.version = "v2";
    expect(ouvrirObjetEscalierV2(modifie,r.occurrence)?.geometrie).toBe("modifiee");
    lien.pieces[0].occurrence = lien.surfaces[0].occurrence;
    expect(lireModelePlanche(modifie)).toBeNull();
    expect(empreintePlanche(r.modele)).toBe(avant);
  });

  it("ne laisse aucune pièce partielle en cas d'incohérence ou de profil absent, croisé ou non plan", () => {
    const { m, brut, pose } = fixture();
    const avant = empreintePlanche(m);
    const [a,b,c,d] = limon.profilM;
    const [bas,haut] = declaration.volees;
    const cas: unknown[] = [
      { repere: "monde" }, { supports: [] }, { supports: [appui,appui] },
      { supports: [appui, { ...limon, profilM: undefined }] },
      { supports: [appui, { ...limon, profilM: [a,c,b,d] }] },
      { supports: [appui, { ...limon, profilM: [a,b,c,v3(0,0,.2)] }] },
      { supports: [appui, { ...limon, extrusionM: v3(0,0,0) }] },
      { supports: [{ ...appui, cible: { palier: 1 } }] },
      { supports: [{ ...limon, cible: { volee: "inconnue" } }] },
      { volees: [bas, { ...haut, source: "Y" }] },
      { volees: [bas, { ...haut, rangs: [5,7,8,9] }] },
      { volees: [{ ...bas, rangs: [1,2,3,4,6] }, { ...haut, rangs: [5,7,8,9] }] },
    ];
    for (const modification of cas) {
      const invalide = Object.assign({},declaration,modification);
      const r = poserObjetEscalierV2(m,p,pose,2,undefined,invalide);
      expect(r).toMatchObject({ ok: false, erreur: "non-evaluee", motif: expect.any(String) });
      expect("modele" in r).toBe(false);
    }
    expect(poserObjetEscalierV2(brut,p,pose,2,undefined,declaration)).toMatchObject({ ok: false, erreur: "non-evaluee", motif: expect.any(String) });
    expect(empreintePlanche(m)).toBe(avant);
  });

  it("relit une pose sans déclaration sans lui attribuer de supports", () => {
    const { m, pose } = fixture();
    const r = ok(poserObjetEscalierV2(m,p,pose,2));
    const lecture = ouvrirObjetEscalierV2(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!,r.occurrence)!;
    expect(lecture.objet.liaison).toBeUndefined();
    expect(lecture.supports).toBe("non-evalues");
    expect(lecture.geometrie).toBe("intacte");
  });
});
