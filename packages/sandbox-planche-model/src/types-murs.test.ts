/**
 * Cas 4, suite du lot C1, point 2 (D4-F5-004, D4-F5-123) : types de murs en couches, une couche changée pour tous les murs
 * du type, remplacement du type d'un mur en gardant axe, baies, niveau et repère.
 */
import { describe, expect, it } from "vitest";
import { poserBaie } from "./baies.js";
import { exporterIfc } from "./echanges-ifc.js";
import { appliquerDeltaPlanche, differencePlanche, lireModelePlanche } from "./delta.js";
import { type Modele, contexte, effacerEntites, modeleVide, rattacherOccurrencesNiveau } from "./geometrie-libre.js";

/** Modifie un mur en couches à la main : une couche (sous-groupe) effacée. */
const toucher = (m: Modele, occ: string): Modele => effacerEntites(m, [Object.keys(contexte(m, occ).occurrences)[0]!], { dans: occ }).modele;
import { modifierCouchesMur, mursDuModele, poserMurs } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
import { creerTypeMur, dupliquerTypeMur, epaisseurType, estTypeMur, modifierTypeMur, murConformeAuType, mursDuType, remplacerTypeMurs, supprimerTypeMur, typeDepuisMur, typesMursTries } from "./types-murs.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const BRIQUE = [{ nom: "enduit extérieur", epaisseur: 0.02 }, { nom: "brique", epaisseur: 0.14 }, { nom: "isolant", epaisseur: 0.1 }, { nom: "enduit intérieur", epaisseur: 0.02 }];
const BETON = [{ nom: "enduit", epaisseur: 0.02 }, { nom: "béton", epaisseur: 0.12 }, { nom: "isolant", epaisseur: 0.13 }, { nom: "plâtre", epaisseur: 0.02 }];

function deuxTypes() {
  const a = ok(creerTypeMur(modeleVide(), "Mur ext. brique 28", BRIQUE));
  const b = ok(creerTypeMur(a.modele, "Mur ext. béton 29", BETON));
  return { m: b.modele, brique: a.id, beton: b.id };
}

describe("types de murs", () => {
  it("création : nom unique, couches valides, épaisseur lue (somme) ; refus nommés ; aucun type fourni", () => {
    const { m, brique } = deuxTypes();
    expect(brique.startsWith("y")).toBe(true);
    expect(epaisseurType(m.annotations!.typesMurs![brique]!)).toBeCloseTo(0.28, 9);
    expect(typesMursTries(modeleVide())).toEqual([]);
    expect(creerTypeMur(m, "mur EXT. brique 28", BRIQUE)).toEqual({ ok: false, erreur: "nom-pris" });
    expect(creerTypeMur(m, "  ", BRIQUE)).toEqual({ ok: false, erreur: "nom" });
    expect(creerTypeMur(m, "Vide", [])).toEqual({ ok: false, erreur: "couches" });
    expect(creerTypeMur(m, "Négatif", [{ nom: null, epaisseur: -0.1 }])).toEqual({ ok: false, erreur: "couches" });
    expect(estTypeMur(brique, m.annotations!.typesMurs![brique])).toBe(true);
    expect(estTypeMur(brique, { id: brique, nom: "x", couches: [{ nom: null, epaisseur: 0.1, autre: 1 }] })).toBe(false);
  });

  it("type depuis un mur ; une couche changée reconstruit tous les murs du type en un pas, côté de référence gardé", () => {
    let m = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.28, hauteur: 2.5, reference: "interieur", couches: BRIQUE })).modele;
    const [w1] = mursDuModele(m);
    const t = ok(typeDepuisMur(m, w1!.id, "Mur ext. brique 28"));
    m = t.modele;
    m = ok(poserMurs(m, [[v3(0, 3, 0), v3(4, 3, 0)]], { epaisseur: 0.28, hauteur: 2.5, reference: "interieur", couches: BRIQUE, type: t.id })).modele;
    expect(mursDuType(m, t.id)).toHaveLength(2);
    const couches = BRIQUE.map((c) => (c.nom === "brique" ? { ...c, epaisseur: 0.15 } : c));
    const r = modifierTypeMur(m, t.id, { couches });
    if (!r.ok) throw new Error(r.erreur);
    expect(r.reconstruits).toHaveLength(2);
    expect(r.nonReconstruits).toEqual([]);
    for (const w of mursDuType(r.modele, t.id)) {
      expect(w.epaisseur).toBeCloseTo(0.29, 9);
      expect(w.reference).toBe("interieur");
      expect(murConformeAuType(r.modele, w)).toBe(true);
    }
    // Axe inchangé : le côté de référence reste en place.
    expect(mursDuModele(r.modele).find((w) => w.id === w1!.id)!.axe).toEqual(w1!.axe);
    // Renommer seul : aucun mur reconstruit.
    const n = modifierTypeMur(r.modele, t.id, { nom: "Mur brique 29" });
    if (!n.ok) throw new Error(n.erreur);
    expect(n.reconstruits).toEqual([]);
  });

  it("mur du type modifié à la main : pas reconstruit, listé ; couches changées à la main : le mur quitte son type", () => {
    const { m: base, brique } = deuxTypes();
    let m = ok(poserMurs(base, [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.28, hauteur: 2.5, reference: "axe", couches: BRIQUE, type: brique })).modele;
    m = ok(poserMurs(m, [[v3(0, 3, 0), v3(4, 3, 0)]], { epaisseur: 0.28, hauteur: 2.5, reference: "axe", couches: BRIQUE, type: brique })).modele;
    const [a, b] = mursDuModele(m);
    m = toucher(m, b!.occurrence);
    const r = modifierTypeMur(m, brique, { couches: BETON });
    if (!r.ok) throw new Error(r.erreur);
    expect(r.reconstruits).toEqual([a!.id]);
    expect(r.nonReconstruits).toEqual([b!.id]);
    const seul = ok(modifierCouchesMur(r.modele, a!.id, [{ nom: null, epaisseur: 0.2 }])).modele;
    expect(seul.annotations!.murs![a!.id]!.type).toBeUndefined();
  });

  it("remplacer le type : axe, baie, niveau et repère gardés, un pas ; mur modifié : tout refusé", () => {
    const { m: base, brique, beton } = deuxTypes();
    const n = ok(ajouterNiveau(base, { nom: "RDC", altitude: 0, hauteur: 2.85 }));
    const pose = ok(poserMurs(n.modele, [[v3(0, 0, 0), v3(5, 0, 0)]], { epaisseur: 0.28, hauteur: 2.5, reference: "exterieur", couches: BRIQUE, type: brique }));
    const id = pose.ids[0]!;
    let m = rattacherOccurrencesNiveau(pose.modele, [pose.modele.annotations!.murs![id]!.occurrence], n.id).modele;
    m = ok(poserBaie(m, id, { genre: "fenetre", distance: 1, largeur: 1.2, hauteur: 1.35, allege: 0.95, vantaux: 2, main: "gauche", cote: "gauche" })).modele;
    const avant = m.annotations!.murs![id]!;
    const r = ok(remplacerTypeMurs(m, [id], beton));
    const apres = r.modele.annotations!.murs![id]!;
    expect(apres.type).toBe(beton);
    expect(apres.epaisseur).toBeCloseTo(0.29, 9);
    expect(apres.axe).toEqual(avant.axe);
    expect(apres.reference).toBe("exterieur");
    expect(apres.baies).toEqual(avant.baies);
    expect(r.modele.racine.occurrences[apres.occurrence]!.niveau).toBe(n.id);
    // Tout ou rien.
    const w = r.modele.annotations!.murs![id]!;
    const modifie = toucher(r.modele, w.occurrence);
    expect(remplacerTypeMurs(modifie, [id], brique)).toMatchObject({ ok: false, erreur: "modifie", murs: [id] });
  });

  it("supprimer : refusé tant qu'un mur l'utilise ; dupliquer ; delta et relecture du document", () => {
    const { m: base, brique } = deuxTypes();
    const m = ok(poserMurs(base, [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.28, hauteur: 2.5, reference: "axe", couches: BRIQUE, type: brique })).modele;
    expect(supprimerTypeMur(m, brique)).toMatchObject({ ok: false, erreur: "utilise" });
    const d = ok(dupliquerTypeMur(m, brique));
    expect(d.modele.annotations!.typesMurs![d.id]!.nom).toBe("Mur ext. brique 28 (copie)");
    const s = ok(supprimerTypeMur(d.modele, d.id));
    expect(s.modele.annotations!.typesMurs![d.id]).toBeUndefined();
    const delta = differencePlanche(base, m)!;
    expect(JSON.stringify(appliquerDeltaPlanche(base, delta).annotations!.typesMurs)).toBe(JSON.stringify(m.annotations!.typesMurs));
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(m)));
    expect(relu?.annotations?.murs?.[mursDuModele(m)[0]!.id]?.type).toBe(brique);
  });
  it("export IFC : un mur typé devient IfcWall de son IfcWallType, couches en IfcMaterialLayerSet ; un mur sans type reste générique", () => {
    const { m: base, brique } = deuxTypes();
    let m = ok(poserMurs(base, [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.28, hauteur: 2.5, reference: "axe", couches: BRIQUE, type: brique })).modele;
    m = ok(poserMurs(m, [[v3(0, 3, 0), v3(4, 3, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" })).modele;
    const ifc = exporterIfc(m, "Essai", new Date("2026-11-29T12:00:00Z")).contenu;
    expect(ifc.match(/=IFCWALL\(/g)).toHaveLength(1);
    expect(ifc.match(/=IFCBUILDINGELEMENTPROXY\(/g)).toHaveLength(1);
    expect(ifc).toMatch(/IFCWALLTYPE\('[^']+',\$,'Mur ext\. brique 28'/);
    expect(ifc.match(/=IFCMATERIALLAYER\(/g)).toHaveLength(4);
    expect(ifc).toMatch(/IFCMATERIALLAYER\(#\d+,0\.14,\$,'brique'/);
    expect(ifc).toContain("IFCRELDEFINESBYTYPE(");
    expect(ifc).toContain("IFCRELASSOCIATESMATERIAL(");
    // Le type sans mur n'est pas exporté.
    expect(ifc.match(/=IFCWALLTYPE\(/g)).toHaveLength(1);
  });

  it("deux murs du type raccordés en L : la couche changée les reconstruit tous les deux (voisin relu après régénération)", () => {
    const { m: base, brique } = deuxTypes();
    let m = ok(poserMurs(base, [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.28, hauteur: 2.5, reference: "axe", couches: BRIQUE, type: brique })).modele;
    m = ok(poserMurs(m, [[v3(4, 0, 0), v3(4, 3, 0)]], { epaisseur: 0.28, hauteur: 2.5, reference: "axe", couches: BRIQUE, type: brique })).modele;
    const r = modifierTypeMur(m, brique, { couches: BETON });
    if (!r.ok) throw new Error(r.erreur);
    expect(r.reconstruits).toHaveLength(2);
    expect(r.nonReconstruits).toEqual([]);
    for (const w of mursDuType(r.modele, brique)) expect(w.epaisseur).toBeCloseTo(0.29, 9);
  });

  it("type depuis un mur avec des couches changées dans l'éditeur : le type les prend et le mur est reconstruit avec elles", () => {
    let m = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.28, hauteur: 2.5, reference: "axe", couches: BRIQUE })).modele;
    const [w] = mursDuModele(m);
    const t = ok(typeDepuisMur(m, w!.id, "Béton", BETON));
    m = t.modele;
    expect(m.annotations!.typesMurs![t.id]!.couches.map((c) => c.nom)).toEqual(BETON.map((c) => c.nom));
    const apres = m.annotations!.murs![w!.id]!;
    expect(apres.type).toBe(t.id);
    expect(apres.epaisseur).toBeCloseTo(0.29, 9);
    expect(murConformeAuType(m, apres)).toBe(true);
  });

  it("export IFC : un mur du type resté sur ses anciennes couches (non reconstruit) n'est pas déclaré de ce type", () => {
    const { m: base, brique } = deuxTypes();
    let m = ok(poserMurs(base, [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.28, hauteur: 2.5, reference: "axe", couches: BRIQUE, type: brique })).modele;
    m = ok(poserMurs(m, [[v3(0, 3, 0), v3(4, 3, 0)]], { epaisseur: 0.28, hauteur: 2.5, reference: "axe", couches: BRIQUE, type: brique })).modele;
    const [, b] = mursDuModele(m);
    m = toucher(m, b!.occurrence);
    const r = modifierTypeMur(m, brique, { couches: BETON });
    if (!r.ok) throw new Error(r.erreur);
    const ifc = exporterIfc(r.modele, "Essai", new Date("2026-11-29T12:00:00Z")).contenu;
    expect(ifc.match(/=IFCWALL\(/g)).toHaveLength(1);
    expect(ifc.match(/=IFCBUILDINGELEMENTPROXY\(/g)).toHaveLength(1);
    expect(ifc).toMatch(/IFCMATERIALLAYER\(#\d+,0\.13,\$,'isolant'/);
  });
});
