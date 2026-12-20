import { describe, expect, it } from "vitest";
import { ENTREE_DEUX_TEMPS, normaliserRaccourci, secondTemps } from "./catalogue-outils.js";
import { lireModelePlanche } from "./delta.js";
import { type Id, ajouterSegments, grouperVide, modeleVide } from "./geometrie-libre.js";
import { positionsReference, precisionReference, recevoirPositionsReference, trianglesAuProjet, afficherReference, ajouterReference, formatReferencePrisEnCharge, controlerRecolement, deplacerReference, distancePointTriangle, estReference, planchesReferencees, rechargerReference, referencesDe, sommetsDuDessin, reglerTolerance, supprimerReference, verrouillerReference, versProjet } from "./references.js";

const F = { id: "sbxref_123e4567-e89b-12d3-a456-426614174000", empreinte: "a".repeat(64), taille: 1234 };
const ajout = () => {
  const r = ajouterReference(modeleVide(), { nom: "releve.ifc", format: "ifc", fichier: F, echelle: 1, triangles: 12, date: "2026-11-27" });
  if (!r.ok) throw new Error(r.erreur);
  return r;
};

describe("Références verrouillées", () => {
  it("lecteur de compatibilité : une fiche d'un format plus récent (ici USDZ, E57 : FBX et LAZ sont lus depuis F15.5 et F15.7) garde la Planche lisible, intacte et non dessinée", () => {
    const { modele, id } = ajout();
    const r = modele.annotations!.references![id]!;
    // Fiches écrites par une version plus récente, relues par celle-ci (retour d'image).
    const fbx = { ...r, id: "u90", format: "usdz" };
    const laz = { ...r, id: "u91", format: "e57", nuage: { points: 1200 } };
    const doc = JSON.parse(JSON.stringify({ ...modele, annotations: { ...modele.annotations, references: { ...modele.annotations!.references, u90: fbx, u91: laz } } }));
    const lu = lireModelePlanche(doc);
    expect(lu).not.toBeNull();
    expect(lu!.annotations!.references!["u90"]).toEqual(fbx);
    expect(lu!.annotations!.references!["u91"]).toEqual(laz);
    expect(formatReferencePrisEnCharge(lu!.annotations!.references!["u90"]!)).toBe(false);
    expect(formatReferencePrisEnCharge(r)).toBe(true);
    // Forme toujours contrôlée : format vide ou étranger à la forme d'un format, nuage mal formé.
    expect(estReference("u90", { ...fbx, format: "" })).toBe(false);
    expect(estReference("u90", { ...fbx, format: "USDZ!" })).toBe(false);
    expect(estReference("u91", { ...laz, nuage: { points: 0 } })).toBe(false);
    // Recharger une fiche de format inconnu exige un fichier d'un format lu ici.
    const m2 = lireModelePlanche(doc)!;
    expect(rechargerReference(m2, "u90" as Id, { nom: "x", fichier: { ...F, empreinte: "b".repeat(64) }, echelle: 1, triangles: 3, date: "2026-12-07" })).toEqual({ ok: false, erreur: "fichier" });
    // Revue #771 (Codex B) : la paire format/nuage est contrôlée AVANT d'écrire. Un nuage E57 rechargé en LAS reste lisible ;
    // en OBJ marqué nuage, refus typé (sinon la réouverture refuserait la Planche).
    const nouveau = { ...F, empreinte: "c".repeat(64) };
    const las = rechargerReference(m2, "u91" as Id, { nom: "releve.las", format: "las", fichier: nouveau, echelle: 1, triangles: 0, date: "2026-12-07", nuage: { points: 900 } });
    if (!las.ok) throw new Error(las.erreur);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(las.modele)))).not.toBeNull();
    expect(rechargerReference(m2, "u91" as Id, { nom: "releve.obj", format: "obj", fichier: nouveau, echelle: 1, triangles: 0, date: "2026-12-07", nuage: { points: 900 } })).toEqual({ ok: false, erreur: "fichier" });
    expect(ajouterReference(modeleVide(), { nom: "x.obj", format: "obj", fichier: F, echelle: 1, triangles: 0, date: "2026-12-07", nuage: { points: 5 } })).toEqual({ ok: false, erreur: "fichier" });
  });

  it("ajoutée verrouillée, visible, à l'origine, v1 ; relue par le document ; forme fautive refusée", () => {
    const { modele, id } = ajout();
    const r = modele.annotations!.references![id]!;
    expect(r).toMatchObject({ verrouille: true, visible: true, version: 1, tolerance: null, placement: { x: 0, y: 0, z: 0, rotation: 0 } });
    expect(lireModelePlanche(JSON.parse(JSON.stringify(modele)))!.annotations!.references![id]).toEqual(r);
    expect(estReference(id, { ...r, fichier: { ...F, id: "x" } })).toBe(false);
    expect(estReference(id, { ...r, tolerance: 0 })).toBe(false);
    expect(ajouterReference(modeleVide(), { nom: "x", format: "obj", fichier: F, echelle: 0, triangles: 1, date: "2026-11-27" })).toEqual({ ok: false, erreur: "echelle" });
  });

  it("verrouillée : déplacement refusé ; déverrouillée : déplacée ; rechargée : version +1, placement gardé, même fichier refusé", () => {
    let { modele: m, id } = ajout();
    const p = { x: 2, y: 3, z: 0.5, rotation: 0.1 };
    expect(deplacerReference(m, id, p)).toEqual({ ok: false, erreur: "verrouille" });
    const v = verrouillerReference(m, id, false);
    if (!v.ok) throw new Error();
    const d = deplacerReference(v.modele, id, p);
    if (!d.ok) throw new Error();
    m = d.modele;
    expect(rechargerReference(m, id, { nom: "releve.ifc", fichier: F, echelle: 1, triangles: 12, date: "2026-11-28" })).toEqual({ ok: false, erreur: "fichier" });
    const r = rechargerReference(m, id, { nom: "releve-v2.ifc", fichier: { ...F, empreinte: "b".repeat(64) }, echelle: 1, triangles: 20, date: "2026-11-28" });
    if (!r.ok) throw new Error(r.erreur);
    expect(r.modele.annotations!.references![id]).toMatchObject({ version: 2, placement: p, triangles: 20, chargeLe: "2026-11-28", nom: "releve-v2.ifc" });
  });

  it("masquée, tolérance bornée, supprimée", () => {
    const { modele, id } = ajout();
    const a = afficherReference(modele, id, false);
    expect(a.ok && a.modele.annotations!.references![id]!.visible).toBe(false);
    expect(reglerTolerance(modele, id, -1)).toEqual({ ok: false, erreur: "tolerance" });
    const t = reglerTolerance(modele, id, 0.02);
    expect(t.ok && t.modele.annotations!.references![id]!.tolerance).toBe(0.02);
    const s = supprimerReference(modele, id);
    expect(s.ok && referencesDe(s.modele)).toEqual([]);
    expect(supprimerReference(modele, "u999" as Id)).toEqual({ ok: false, erreur: "absent" });
  });

  it("placement : échelle, rotation autour de la verticale, translation", () => {
    const [x, y, z] = versProjet({ echelle: 0.01, placement: { x: 10, y: 0, z: 1, rotation: Math.PI / 2 } }, 100, 0, 100);
    expect(x).toBeCloseTo(10, 9);
    expect(y).toBeCloseTo(1, 9);
    expect(z).toBeCloseTo(2, 9);
  });
});

describe("Contrôle de récolement", () => {
  it("rechargée dans un autre format : le format suit le nouveau fichier", () => {
    const { modele, id } = ajout();
    const r = rechargerReference(modele, id, { nom: "releve.stl", format: "stl", fichier: { ...F, empreinte: "c".repeat(64) }, echelle: 1, triangles: 4, date: "2026-11-28" });
    expect(r.ok && r.modele.annotations!.references![id]!.format).toBe("stl");
  });

  it("sommets du dessin : arêtes sans face d'un groupe visible comprises, dans le repère monde composé", () => {
    const g = grouperVide(modeleVide());
    const s = ajouterSegments(g.modele, [[{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }]], { dans: g.occurrence });
    const o = s.modele.racine.occurrences[g.occurrence]!;
    const T = [1, 0, 0, 5, 0, 1, 0, 7, 0, 0, 1, 0, 0, 0, 0, 1];
    const m = { ...s.modele, racine: { ...s.modele.racine, occurrences: { [g.occurrence]: { ...o, transformation: T } } } };
    const p = sommetsDuDessin(m).map((v) => v.map((c) => Math.round(c * 1e6) / 1e6).join(";")).sort();
    expect(p).toEqual(["5;7;0", "6;7;0"]);
    const masque = { ...m, racine: { ...m.racine, occurrences: { [g.occurrence]: { ...o, transformation: T, masquee: true } } } };
    expect(sommetsDuDessin(masque)).toEqual([]);
  });

  it("distance point-triangle : au-dessus, sur une arête, à un sommet", () => {
    const a = [0, 0, 0] as const, b = [1, 0, 0] as const, c = [0, 1, 0] as const;
    expect(distancePointTriangle([0.2, 0.2, 0.5], a, b, c)).toBeCloseTo(0.5, 12);
    expect(distancePointTriangle([0.5, -1, 0], a, b, c)).toBeCloseTo(1, 12);
    expect(distancePointTriangle([-3, -4, 0], a, b, c)).toBeCloseTo(5, 12);
  });

  it("grille exacte : mêmes écarts qu'une recherche brute ; hors tolérance triés ; sans tolérance rien n'est jugé", () => {
    // Sol de 10 × 10 m en 200 triangles, points au-dessus et à côté.
    const t: number[] = [];
    for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) t.push(i, j, 0, i + 1, j, 0, i, j + 1, 0, i + 1, j, 0, i + 1, j + 1, 0, i, j + 1, 0);
    const points = [[5, 5, 0.01], [2.5, 7.5, 0.05], [12, 5, 0], [-1, -1, 3], [9.9, 0.1, 0.002]] as const;
    const brute = points.map((p) => {
      let d = Infinity;
      for (let k = 0; k < t.length; k += 9) d = Math.min(d, distancePointTriangle(p, [t[k]!, t[k + 1]!, t[k + 2]!], [t[k + 3]!, t[k + 4]!, t[k + 5]!], [t[k + 6]!, t[k + 7]!, t[k + 8]!]));
      return d;
    });
    const r = controlerRecolement(points, t, 0.02);
    expect(r.max).toBeCloseTo(Math.max(...brute), 12);
    expect(r.moyen).toBeCloseTo(brute.reduce((s, x) => s + x, 0) / brute.length, 12);
    expect(r.horsTolerance!.map((x) => x.point)).toEqual([3, 2, 1]);
    expect(controlerRecolement(points, t, null).horsTolerance).toBeNull();
    expect(controlerRecolement([], t, 0.02)).toEqual({ points: 0, max: null, moyen: null, horsTolerance: [] });
  });
});

describe("Raccourcis en deux temps", () => {
  it("forme canonique et seconde touche", () => {
    expect(normaliserRaccourci("shift+ctrl+space,r")).toBe("Ctrl+Maj+Espace, R");
    expect(secondTemps("Ctrl+Maj+Espace, Maj+r")).toBe("Maj+R");
    expect(secondTemps("Ctrl+Maj+R")).toBeNull();
    expect(secondTemps("Ctrl+Espace, R")).toBeNull();
    expect(ENTREE_DEUX_TEMPS).toBe("Ctrl+Maj+Espace");
  });
});

describe("F19, lot 3 : Planche du compte prise en référence", () => {
  const source = { planche: "p1abc", version: 7, modifieLe: "2026-11-30T15:40:00.000Z" };
  const fichierP = { id: "sbxref_00000000-0000-4000-8000-000000000002", empreinte: "b".repeat(64), taille: 4096 };
  it("format « planche » avec sa source ; validée à la relecture ; listée", () => {
    const r = ajouterReference(modeleVide(), { nom: "Maison Morel", format: "planche", fichier: fichierP, echelle: 1, triangles: 12, date: "2026-11-30", source });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const ref = r.modele.annotations!.references![r.id]!;
    expect(ref.source).toEqual(source);
    expect(estReference(r.id, JSON.parse(JSON.stringify(ref)))).toBe(true);
    expect(estReference(r.id, { ...ref, source: undefined })).toBe(false);
    expect(planchesReferencees(r.modele)).toEqual(["p1abc"]);
  });
  it("source et format vont ensemble", () => {
    expect(ajouterReference(modeleVide(), { nom: "X", format: "planche", fichier: fichierP, echelle: 1, triangles: 1, date: "2026-11-30" }).ok).toBe(false);
    expect(ajouterReference(modeleVide(), { nom: "X", format: "stl", fichier: fichierP, echelle: 1, triangles: 1, date: "2026-11-30", source }).ok).toBe(false);
  });
  it("recharger : la même Planche, version plus récente, placement gardé", () => {
    const r = ajouterReference(modeleVide(), { nom: "Maison Morel", format: "planche", fichier: fichierP, echelle: 1, triangles: 12, date: "2026-11-30", source, placement: { x: 1, y: 2, z: 0, rotation: 0 } });
    if (!r.ok) throw new Error();
    const f2 = { ...fichierP, empreinte: "c".repeat(64) };
    const ok = rechargerReference(r.modele, r.id, { nom: "Maison Morel", fichier: f2, echelle: 1, triangles: 20, date: "2026-11-30", source: { ...source, version: 9 } });
    expect(ok.ok && ok.modele.annotations!.references![r.id]!.source!.version).toBe(9);
    expect(ok.ok && ok.modele.annotations!.references![r.id]!.placement.x).toBe(1);
    expect(rechargerReference(r.modele, r.id, { nom: "X", fichier: f2, echelle: 1, triangles: 1, date: "2026-11-30", source: { ...source, version: 7 } }).ok).toBe(false);
    expect(rechargerReference(r.modele, r.id, { nom: "X", fichier: f2, echelle: 1, triangles: 1, date: "2026-11-30", source: { ...source, planche: "autre", version: 9 } }).ok).toBe(false);
    expect(rechargerReference(r.modele, r.id, { nom: "X", fichier: f2, echelle: 1, triangles: 1, date: "2026-11-30" }).ok).toBe(false);
  });
});

describe("Précision des références au transfert",()=>{
  const plate=[500000,0,0,500000.001,0,0,500000,1,0];
  const exacte=[0,0,0,1,0,0,0,1,0];
  const fine=[500000.1,0,0,500001,0,0,500000,1,0];
  it("n’alloue pas de doubles pour une face rejetée suivie d’une face exacte",()=>{
    const r=positionsReference([{positions:[...plate,...exacte],triangles:[0,1,2,3,4,5]}]);
    expect([...r.positions]).toEqual(exacte);
    expect(precisionReference(r.positions)).toEqual({precision:"exacte",source:null});
  });
  it("compacte les deux tableaux dans le même ordre et préserve les coordonnées avant et après la face rejetée",()=>{
    const r=positionsReference([{positions:[...exacte,...fine,...plate,...exacte],triangles:[0,1,2,3,4,5,6,7,8,9,10,11]}]);
    const contenu=precisionReference(r.positions);
    expect(contenu.precision).toBe("double");
    const message=structuredClone({...r,...contenu});
    const positions=recevoirPositionsReference(message)!;
    const ref={echelle:1,placement:{x:0,y:0,z:0,rotation:0}};
    expect([...trianglesAuProjet(ref,positions)]).toEqual([...exacte,...fine,...exacte]);
    positions[9]=0;
    expect(trianglesAuProjet(ref,positions)[9]).toBe(0);
  });
});
