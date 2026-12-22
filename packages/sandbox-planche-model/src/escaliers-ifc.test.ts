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

import { poserDalle } from "./dalles.js";
import { lireModelePlanche } from "./delta.js";
import { guidIfc } from "./echanges-ifc.js";
import { escalierIntact } from "./escaliers.js";
import { appliquerTremiesEscalier, previsualiserTremiesEscalier } from "./escaliers-tremies.js";
import { contexte, identifierOccurrencesIfc, inverserFace } from "./geometrie-libre.js";
import { classesAExporter, exporterIfcStructure } from "./ifc-structure.js";
import { lireStep, refDe } from "./ifc-step.js";
import { maillagesPlanche } from "./representation.js";

function temoinVide() {
  const { m,pose } = jeu();
  const rectangle = (x: number) => [v3(x,-2,4),v3(x+8,-2,4),v3(x+8,3,4),v3(x,3,4)];
  const dalle = (modele: typeof m,x: number) => ok(poserDalle(modele,rectangle(x),[],
    { epaisseur: .2, decalage: 0, usage: null },m.annotations!.niveaux![pose.arrivee]!));
  const hote = dalle(m,-1);
  const voisine = dalle(hote.modele,10);
  const r = ok(poserEscalier(voisine.modele,v3(0,0,0),v3(4,0,0),
    { depart: pose.depart, arrivee: pose.arrivee, largeur: 1, contremarches: 16, paillasse: .18 }));
  const e = r.modele.annotations!.escaliers![r.id]!;
  const { occurrence } = e;
  const { apercu } = ok(previsualiserTremiesEscalier(r.modele,{ occurrence,
    cibles: [{ dalle: hote.id, action: "percer", trace: "empreinte" }] }));
  const perce = ok(appliquerTremiesEscalier(r.modele,apercu,true)).modele;
  const modele = lireModelePlanche(JSON.parse(JSON.stringify(perce)))!;
  return { modele, occurrence, e, avant: r.modele };
}

describe.each(["IFC2X3","IFC4"] as const)("Vides et identité %s", schema => {
  const options = { schema, nom: "Test", maintenant: new Date("2026-01-01T00:00:00Z"), georef: false, reference: null };
  it("relie le vide à sa dalle après confirmation et relecture, sans exporter la voisine en isolé", () => {
    const { modele, occurrence, avant } = temoinVide();
    expect(ok(exporterEscalierIfcDecompose(avant,occurrence,options)).export.classes.IfcSlab).toBeUndefined();
    const isole = ok(exporterEscalierIfcDecompose(modele,occurrence,options)).export;
    const complet = exporterIfcStructure(modele,options);
    expect(isole.classes.IfcSlab).toBe(1);
    expect(complet.classes.IfcSlab).toBe(2);
    for (const x of [isole,complet]) {
      const entites = lireStep(x.contenu).entites;
      const liens = [...entites.values()].filter(e => e.type === "IFCRELVOIDSELEMENT");
      expect(liens).toHaveLength(1);
      expect(entites.get(refDe(liens[0]!.args[4])!)?.type).toBe("IFCSLAB");
      expect(entites.get(refDe(liens[0]!.args[5])!)?.type).toBe("IFCOPENINGELEMENT");
    }
  });
  it("refuse les collisions avec un étage ou une relation", () => {
    const { modele, occurrence, e } = temoinVide();
    for (const globalId of [guidIfc("niveau|"+e.depart),guidIfc("agrege-site")]) {
      const autre = identifierOccurrencesIfc(modele,{ [occurrence]: { classe: "IfcStair", globalId } }).modele;
      expect(exporterEscalierIfcDecompose(autre,occurrence,options)).toMatchObject({
        ok: false, motif: expect.stringContaining("GlobalId"),
      });
    }
  });
  it("refuse une volée dont une boucle a été inversée", () => {
    const { modele, occurrence, e } = temoinVide();
    const face = Object.keys(contexte(modele,occurrence).faces)[0]!;
    const autre = inverserFace(modele,face,{ dans: occurrence }).modele;
    expect(escalierIntact(autre,e)).toBe(false);
    expect(exporterEscalierIfcDecompose(autre,occurrence,options).ok).toBe(false);
  });
});

describe.each(["IFC2X3","IFC4"] as const)("Export général d'un escalier natif V2 %s (G2 P2)", schema => {
  // Revue de A sur #890 (P2, IFC par typologie) : l'export général écrit le L déclaré avec ses volées, comme l'export dédié.
  it("écrit le L déclaré avec ses 2 volées et son palier, autant que l'export dédié, sous le même GlobalId", () => {
    const { m, pose } = jeu();
    const a = ok(poserObjetEscalierV2(m,p,pose,2,undefined,declaration));
    const x = exporterIfcStructure(a.modele,{ ...options, schema, reference: null, georef: false });
    const lu = lireIfcStructure(x.contenu);
    const dedie = exporterEscalierIfcDecompose(a.modele,a.occurrence,{ ...options, schema });
    if (!dedie.ok) throw Error(dedie.motif);
    const luDedie = lireIfcStructure(dedie.export.contenu);
    const volees = (l: typeof lu) => l.objets.filter(o => o.classe === "IfcStairFlight").map(o => o.globalId).sort();
    expect(volees(lu)).toHaveLength(2);
    expect(volees(lu)).toEqual(volees(luDedie));
    expect(lu.objets.filter(o => o.classe === "IfcSlab").map(o => o.globalId)).toEqual(expect.arrayContaining(luDedie.objets.filter(o => o.classe === "IfcSlab").map(o => o.globalId)));
    const entites = [...lireStep(x.contenu).entites.values()];
    expect(entites.filter(e => e.type === "IFCSTAIR")).toHaveLength(1);
    expect(x.contenu).toContain(`IFCSTAIR('${guidIfc("objet|" + a.occurrence)}'`);
    expect(classesAExporter(a.modele)).toMatchObject({ escaliersSansVolees: 0, escaliersDecomposes: 1, voleesDecomposees: 2 });
    expect(classesAExporter(m).escaliersSansVolees).toBe(0);
    // Contre-revue de A (P2) : l'appui déclaré reste écrit (IfcMember agrégé) ; les pièces gardent tous les triangles
    // du corps d'un seul tenant.
    expect(lu.objets.filter(o => o.classe === "IfcMember")).toHaveLength(1);
    const corps = maillagesPlanche(a.modele).find(x => x.id === a.occurrence)!;
    const paliers = new Set(luDedie.objets.filter(o => o.classe === "IfcSlab").map(o => o.globalId));
    const pieces = lu.objets.filter(o => o.classe === "IfcStairFlight" || o.classe === "IfcMember" || paliers.has(o.globalId));
    expect(pieces.reduce((s, o) => s + o.triangles.length, 0)).toBe(corps.triangles.length);
    // Contre-revue de A (P3) : le tableau compte les produits du fichier (parent, 2 volées, palier, support).
    const c = classesAExporter(a.modele);
    const ecrits = (classe: string) => entites.filter(e => e.type === classe.toUpperCase()).length;
    for (const classe of ["IfcStair","IfcStairFlight","IfcSlab","IfcMember"]) expect(c.classes[classe]).toBe(ecrits(classe));
    expect(c.classes["IfcStairFlight"]).toBe(2);
    expect(c.total).toBe(Object.values(c.classes).reduce((s, n) => s + n, 0));
  });

  it("sans volées déclarées : IfcStair d'un seul tenant, signalé ; décomposables = déclarés seulement (revue F2, P3 IFC)", () => {
    const { m, pose } = jeu();
    const declare = ok(poserObjetEscalierV2(m,p,pose,2,undefined,declaration));
    expect(classesAExporter(declare.modele)).toMatchObject({ escaliersSansVolees: 0, escaliersDecomposables: 0, voleesDeclarees: 0, escaliersDecomposes: 1 });
    // Sans déclaration de volées, l'export dédié renvoie non-evaluee : l'export général garde un IfcStair unique.
    const sansDeclaration = ok(poserObjetEscalierV2(m,p,pose,2));
    expect(classesAExporter(sansDeclaration.modele)).toMatchObject({ escaliersSansVolees: 1, escaliersDecomposables: 0, voleesDeclarees: 0, escaliersDecomposes: 0 });
    const x = exporterIfcStructure(sansDeclaration.modele,{ ...options, schema, reference: null, georef: false });
    const lu = lireIfcStructure(x.contenu);
    expect(lu.objets.find(o => o.globalId === guidIfc("objet|" + sansDeclaration.occurrence))?.classe).toBe("IfcStair");
    expect(lu.objets.filter(o => o.classe === "IfcStairFlight")).toHaveLength(0);
    expect(exporterEscalierIfcDecompose(sansDeclaration.modele,sansDeclaration.occurrence,{ ...options, schema }).ok).toBe(false);
    expect(exporterEscalierIfcDecompose(declare.modele,declare.occurrence,{ ...options, schema }).ok).toBe(true);
  });
});
