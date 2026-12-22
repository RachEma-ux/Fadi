import { describe, expect, it } from "vitest";
import { ajouterSegments, appliquer, copier, grouper, inverserMatrice, modeleVide, modifierAnnotations, rattacherOccurrencesNiveau, transformer, verrouillerOccurrences, type Id, type Modele } from "./geometrie-libre.js";
import { importerFond, versPlan } from "./fonds.js";
import { ajouterNiveau } from "./niveaux.js";
import { detecterMursScan, groupesSourcesScan, preparerLotMursScan, type PropositionScan, type ReglagesLotMursScan } from "./murs-scan.js";
import { poserMurs } from "./murs.js";
import type { Vec3 } from "./vecteur.js";

const POSE = { x: 8.85, y: 4.2, echelle: 0.021, rotation: 0.41 };
const ALTITUDE = 4.2;
const p = (u: number, v: number, z = ALTITUDE): Vec3 => ({ ...versPlan(POSE, { u, v }), z });
const prop = (id: Id, v: number, baies: PropositionScan["baies"] = []): PropositionScan => ({
  id, a: { u: 0, v }, b: { u: 300, v }, epaisseur: 0.24, longueur: 6.3, ecart: 0.001, baies,
});
const TRANSFO = [0, -2, 0, 1.3, 2, 0, 0, 2.7, 0, 0, 1, -0.4, 0, 0, 0, 1] as const;
const groupe = (m: Modele, nom: string, s: readonly (readonly [Vec3, Vec3])[]) => {
  const inverse = inverserMatrice(TRANSFO)!;
  const r = ajouterSegments(m, s.map(([a, b]) => [appliquer(inverse, a), appliquer(inverse, b)]));
  const g = grouper(r.modele, r.rapport.crees, { nom });
  return { id: g.occurrence, modele: transformer(g.modele, [g.occurrence], TRANSFO).modele };
};

function fixture() {
  const n0 = ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 4.2 });
  if (!n0.ok) throw new Error(n0.erreur);
  const n = ajouterNiveau(n0.modele, { nom: "R+1", altitude: ALTITUDE, hauteur: 3.7 });
  if (!n.ok) throw new Error(n.erreur);
  const fond = importerFond(n.modele, { nom: "relevé", image: "data:image/png;base64,AAAA", largeurPx: 400, hauteurPx: 200, altitude: ALTITUDE });
  if (!fond.ok) throw new Error(fond.erreur);
  const m = modifierAnnotations(fond.modele, (a) => { a.fonds[fond.id] = { ...a.fonds[fond.id]!, cale: true, pose: POSE }; }).modele;
  const q: ReglagesLotMursScan = { niveau: n.id, hauteur: 3.5, vantaux: 2, cotesScan: {}, dxf: [] };
  return { m, q, fond: fond.id, rdc: n0.id, n1: n.id };
}

describe("F07.R-b : lot d’étage et ouvertures qualifiées depuis les calques DXF", () => {
  it("ajoute deux ouvertures de calques distincts transformés, déduplique le témoin raster et rapporte les écarts", () => {
    const { m, fond, q, n1 } = fixture();
    const portes = groupe(m, "DXF A-PORTES", [
      [p(45, 20), p(95, 20)], // vrai ajout
      [p(150, 20), p(190, 20)], // porte déjà reconnue par le raster
      [p(100, 140), p(140, 140)], // hors de tout mur, mais position connue
      [p(200, 50), p(200, 90)], // perpendiculaire aux deux murs
    ]);
    const fenetres = groupe(portes.modele, "DXF A-FENÊTRES", [
      [p(85, 75), p(158, 75)],
    ]);
    const initial = fenetres.modele;
    const json = JSON.stringify(initial);
    expect(groupesSourcesScan(initial)).toEqual([{ id: portes.id, nom: "DXF A-PORTES" }, { id: fenetres.id, nom: "DXF A-FENÊTRES" }]);
    const r = preparerLotMursScan(initial, fond, [prop("m1", 20, [{ genre: "porte", distance: 3.15, largeur: 0.84 }]), prop("m2", 75)], {
      ...q, dxf: [{ groupe: portes.id, genre: "porte", hauteur: 2.14, allege: 0 }, { groupe: fenetres.id, genre: "fenetre", hauteur: 1.7, allege: 0.8 }],
      traces: [{ id: "trace-v-2", motif: "trait-non-repris", pixel: { u: 210, v: 170 } }],
      rejetes: [prop("m3", 130)],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(JSON.stringify(initial)).toBe(json);
    expect(Object.keys(r.murs).sort()).toEqual(["m1", "m2"]);
    expect(r.baies).toHaveLength(3);
    expect(r.ouvertures).toHaveLength(2);
    expect(r.rapport.map((l) => l.motif).sort()).toEqual(["doublon-raster", "rejet-volontaire", "repris", "repris", "sans-mur", "sans-mur", "trait-non-repris"]);
    expect(r.rapport.find((l) => l.motif === "sans-mur")).toMatchObject({ source: "dxf", calque: "DXF A-PORTES", genre: "porte", position: { x: expect.any(Number), y: expect.any(Number) } });
    expect(r.modele.racine.occurrences[portes.id]).toEqual(initial.racine.occurrences[portes.id]);
    expect(r.modele.racine.occurrences[fenetres.id]).toEqual(initial.racine.occurrences[fenetres.id]);
    const w1 = r.modele.annotations!.murs![r.murs.m1!]!;
    const w2 = r.modele.annotations!.murs![r.murs.m2!]!;
    expect(r.modele.racine.occurrences[w1.occurrence]?.niveau).toBe(n1);
    expect(r.modele.racine.occurrences[w2.occurrence]?.niveau).toBe(n1);
    // L'ouverture vue par les deux sources n'est posée qu'une fois, aux cotes qualifiées du DXF.
    expect(w1.baies?.map((b) => [b.hauteur, b.allege])).toEqual([[2.14, 0], [2.14, 0]]);
    const porte = w1.baies!.find((b) => b.distance < 2)!;
    expect(porte.genre).toBe("porte");
    expect(porte.largeur).toBeCloseTo(1.05);
    expect(porte.distance).toBeCloseTo(0.945);
    const fenetre = w2.baies?.[0]!;
    expect(fenetre).toMatchObject({ genre: "fenetre", hauteur: 1.7, allege: 0.8 });
    expect(fenetre.largeur).toBeCloseTo(1.533);
    expect(w2.axe[0]!.z).toBe(ALTITUDE);
  });

  it("dit que la hauteur du DXF et celle du scan se contredisent, et ne pose rien ; égales, une seule baie", () => {
    const { m, fond, q } = fixture();
    const portes = groupe(m, "Portes", [[p(150, 20), p(190, 20)]]);
    const ps = [prop("m1", 20, [{ genre: "porte", distance: 3.15, largeur: 0.84 }])];
    const lot = (scan?: number) => preparerLotMursScan(portes.modele, fond, ps, {
      ...q, cotesScan: scan === undefined ? {} : { porte: { hauteur: scan, allege: 0 } }, dxf: [{ groupe: portes.id, genre: "porte", hauteur: 2.04, allege: 0 }],
    });
    const conflit = lot(2.3);
    expect(conflit).toMatchObject({ ok: false, rapport: [{ source: "dxf", motif: "cotes-contradictoires", cotes: { dxf: { hauteur: 2.04, allege: 0 }, scan: { hauteur: 2.3, allege: 0 } } }] });
    expect(conflit).not.toHaveProperty("modele");
    for (const scan of [undefined, 2.04]) {
      const r = lot(scan);
      if (!r.ok) throw new Error("le DXF qualifie l'ouverture");
      expect(r.rapport.map((l) => l.motif)).toEqual(["doublon-raster"]);
      expect(r.modele.annotations!.murs![r.murs.m1!]!.baies).toEqual([expect.objectContaining({ hauteur: 2.04, allege: 0 })]);
    }
  });

  it("une ouverture vue par le scan seul attend sa hauteur : sans saisie, le mur reste plein et le rapport le dit", () => {
    const { m, fond, q } = fixture();
    const ps = [prop("m1", 20, [{ genre: "porte", distance: 1, largeur: 0.9 }, { genre: "fenetre", distance: 3, largeur: 1.2 }])];
    const r = preparerLotMursScan(m, fond, ps, { ...q, cotesScan: { fenetre: { hauteur: 1.2, allege: 0.9 } } });
    if (!r.ok) throw new Error("le mur est posé");
    expect(r.rapport).toEqual([{ source: "raster", id: "m1/1", genre: "porte", motif: "cotes-scan-absentes", position: expect.any(Object) }]);
    expect(r.rapport[0]!.position!.x).toBeCloseTo(p(1.45 / POSE.echelle, 20).x, 9);
    expect(r.modele.annotations!.murs![r.murs.m1!]!.baies).toEqual([expect.objectContaining({ genre: "fenetre", hauteur: 1.2, allege: 0.9 })]);
  });

  it("deux traits DXF pour une même ouverture du scan : aucun ne la qualifie", () => {
    const { m, fond, q } = fixture();
    const portes = groupe(m, "Portes", [[p(150, 20), p(190, 20)], [p(150, 21), p(190, 21)]]);
    const r = preparerLotMursScan(portes.modele, fond, [prop("m1", 20, [{ genre: "porte", distance: 3.15, largeur: 0.84 }])], {
      ...q, dxf: [{ groupe: portes.id, genre: "porte", hauteur: 2.04, allege: 0 }],
    });
    expect(r).toMatchObject({ ok: true, baies: [] });
    expect(r.rapport.map((l) => l.motif)).toEqual(["chevauchement", "chevauchement", "cotes-scan-absentes"]);
  });

  it("compose deux insertions d’un même bloc DXF sous le calque sans confondre leurs arêtes partagées", () => {
    const { m, fond, q } = fixture();
    const lignes = ajouterSegments(m, [[p(45, 20), p(91, 20)]]);
    const bloc = grouper(lignes.modele, lignes.rapport.crees, { genre: "composant", nom: "DXF bloc de baie" });
    const decalage = p(120, 20), origine = p(45, 20);
    const deux = copier(bloc.modele, [bloc.occurrence], { x: decalage.x - origine.x, y: decalage.y - origine.y, z: 0 });
    const calque = grouper(deux.modele, [bloc.occurrence, ...deux.rapport.crees], { nom: "CALQUE-INSERTIONS", origine: "coin" });
    const r = preparerLotMursScan(calque.modele, fond, [prop("m1", 20)], { ...q, dxf: [{ groupe: calque.occurrence, genre: "fenetre", hauteur: 1.3, allege: 0.9 }] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const repris = r.rapport.filter((l) => l.motif === "repris");
    expect(repris).toHaveLength(2);
    expect(new Set(repris.map((l) => l.id)).size).toBe(2);
    const baies = r.modele.annotations!.murs![r.murs.m1!]!.baies!;
    expect(baies[0]!.distance).toBeCloseTo(0.945);
    expect(baies[1]!.distance).toBeCloseTo(2.52);
    expect(baies[0]!.largeur).toBeCloseTo(0.966);
    expect(baies[1]!.largeur).toBeCloseTo(0.966);
  });

  it("n’invente pas le mur hôte si deux axes peuvent contenir le marqueur", () => {
    const { m, fond, q } = fixture();
    const g = groupe(m, "FN", [[p(45, 22), p(90, 22)]]);
    const r = preparerLotMursScan(g.modele, fond, [prop("m1", 20), prop("m2", 24)], { ...q, dxf: [{ groupe: g.id, genre: "fenetre", hauteur: 1, allege: 1 }] });
    expect(r).toMatchObject({ rapport: [expect.objectContaining({ motif: "mur-ambigu", calque: "FN" })], ouvertures: [] });
    if (!r.ok) throw new Error("les deux murs raster restent des propositions valides");
    expect(r.baies).toHaveLength(0);
  });

  it("reconnaît le mur natif déjà créé au niveau choisi, exclut un mur homologue d'un autre niveau et ne déplace aucun des deux", () => {
    const { m, fond, q, n1, rdc } = fixture();
    const r0 = poserMurs(m, [[p(0, 20, 0), p(300, 20, 0)], [p(0, 20), p(300, 20)]], { epaisseur: 0.24, hauteur: 3, reference: "axe" });
    if (!r0.ok) throw new Error(r0.erreur);
    const [w0, w1] = r0.ids.map((id) => r0.modele.annotations!.murs![id]!);
    const n0 = rattacherOccurrencesNiveau(r0.modele, [w0!.occurrence], rdc).modele;
    const n = rattacherOccurrencesNiveau(n0, [w1!.occurrence], n1).modele;
    const g = groupe(n, "F", [[p(45, 20), p(90, 20)]]);
    const r = preparerLotMursScan(g.modele, fond, [], { ...q, dxf: [{ groupe: g.id, genre: "fenetre", hauteur: 1.1, allege: 0.85 }] });
    expect(r).toMatchObject({ ok: true, murs: {}, baies: [expect.any(String)], ouvertures: [expect.objectContaining({ a: expect.objectContaining({ z: ALTITUDE }), genre: "fenetre" })] });
    if (!r.ok) return;
    expect(r.modele.annotations!.murs![w0!.id]).toEqual(w0);
    expect(r.modele.annotations!.murs![w1!.id]!.baies?.[0]).toMatchObject({ genre: "fenetre", hauteur: 1.1, allege: 0.85 });
    expect(r.modele.annotations!.murs![w1!.id]!.axe).toEqual(w1!.axe);
    expect(r.modele.racine.occurrences[r.modele.annotations!.murs![w1!.id]!.occurrence]?.niveau).toBe(n1);
  });

  it("refuse de rejouer un axe natif du même niveau sans refuser le raccord perpendiculaire ni un étage voisin", () => {
    const { m, fond, q, n1, rdc } = fixture();
    const ps = prop("m1", 30);
    const initial = poserMurs(m, [[p(0, 30, 0), p(300, 30, 0)]], { epaisseur: 0.24, hauteur: 3, reference: "axe" });
    if (!initial.ok) throw new Error(initial.erreur);
    const w0 = initial.modele.annotations!.murs![initial.ids[0]!]!;
    const avecRdc = rattacherOccurrencesNiveau(initial.modele, [w0.occurrence], rdc).modele;
    const r1 = preparerLotMursScan(avecRdc, fond, [ps], q);
    if (!r1.ok) throw new Error("l’étage voisin n’est pas un doublon");
    const rejoue = preparerLotMursScan(r1.modele, fond, [ps], q);
    expect(rejoue).toMatchObject({ ok: false, rapport: [{ source: "raster", id: "m1", motif: "mur-deja-present" }] });
    expect(rejoue).not.toHaveProperty("modele");
    const partiel = preparerLotMursScan(r1.modele, fond, [{ ...ps, a: { u: 220, v: 30 }, b: { u: 380, v: 30 } }], q);
    expect(partiel).toMatchObject({ ok: false, rapport: [{ motif: "mur-deja-present" }] });
    const te = preparerLotMursScan(r1.modele, fond, [{ ...prop("m2", 30), a: { u: 130, v: 30 }, b: { u: 130, v: 160 } }], q);
    expect(te).toMatchObject({ ok: true, murs: { m2: expect.any(String) } });
    if (!te.ok) return;
    expect(te.modele.racine.occurrences[te.modele.annotations!.murs![te.murs.m2!]!.occurrence]?.niveau).toBe(n1);
  });

  it("refuse un précontrôle incomplet et n'expose pas une pose partielle si la baie ne tient pas", () => {
    const { m, fond, q, rdc } = fixture();
    const g = groupe(m, "F", [[p(50, 75), p(110, 75)]]);
    const ps = [prop("m1", 20), prop("m2", 75)];
    const initial = JSON.stringify(g.modele);
    expect(preparerLotMursScan(g.modele, fond, ps, { ...q, niveau: rdc })).toMatchObject({ ok: false, rapport: [{ motif: "niveau" }] });
    expect(preparerLotMursScan(g.modele, fond, ps, { ...q, hauteur: 6 })).toMatchObject({ ok: false, rapport: [{ motif: "hauteur-mur" }] });
    expect(preparerLotMursScan(g.modele, fond, ps, { ...q, dxf: [{ groupe: "introuvable", genre: "fenetre", hauteur: 1.1, allege: 0.85 }] })).toMatchObject({ ok: false, rapport: [{ motif: "groupe-absent" }] });
    expect(preparerLotMursScan(g.modele, fond, ps, { ...q, dxf: [{ groupe: g.id, genre: "fenetre", hauteur: 0, allege: 0.8 }] })).toMatchObject({ ok: false, rapport: [{ motif: "cotes" }] });
    const r = preparerLotMursScan(g.modele, fond, ps, { ...q, dxf: [{ groupe: g.id, genre: "fenetre", hauteur: 3.4, allege: 0.8 }] });
    expect(r).toMatchObject({ ok: false, rapport: [expect.objectContaining({ motif: "baie-refusee", detail: "trop-haute", id: "m2" })] });
    expect(r).not.toHaveProperty("modele");
    expect(JSON.stringify(g.modele)).toBe(initial);
  });

  it("refuse une baie native sur un mur verrouillé sans publier les nouvelles propositions", () => {
    const { m, fond, q, n1 } = fixture();
    const r0 = poserMurs(m, [[p(0, 20), p(300, 20)]], { epaisseur: 0.24, hauteur: 3, reference: "axe" });
    if (!r0.ok) throw new Error(r0.erreur);
    const w = r0.modele.annotations!.murs![r0.ids[0]!]!;
    const n = rattacherOccurrencesNiveau(r0.modele, [w.occurrence], n1).modele;
    const g = groupe(verrouillerOccurrences(n, [w.occurrence], true).modele, "F", [[p(45, 20), p(90, 20)]]);
    const r = preparerLotMursScan(g.modele, fond, [prop("m1", 90)], { ...q, dxf: [{ groupe: g.id, genre: "fenetre", hauteur: 1.1, allege: 0.85 }] });
    expect(r).toMatchObject({ ok: false, rapport: [expect.objectContaining({ motif: "mur-verrouille" })] });
    expect(r).not.toHaveProperty("modele");
  });

  it("relève uniquement un trait long mesurable non repris, pas la tache ni un mur reconnu", () => {
    const largeur = 220, hauteur = 150;
    const gris = new Uint8Array(largeur * hauteur).fill(255);
    const barre = (x0: number, x1: number, y0: number, y1: number) => {
      for (let y = y0; y <= y1; y++) gris.fill(20, largeur * y + x0, largeur * y + x1 + 1);
    };
    barre(15, 190, 30, 43);
    barre(60, 125, 108, 108);
    barre(60, 62, 120, 122);
    const reglages = { epaisseurMin: 0.08, epaisseurMax: 0.5, longueurMin: 0.5 };
    const normal = detecterMursScan({ largeur, hauteur, gris }, 0.02, reglages);
    const lot = detecterMursScan({ largeur, hauteur, gris }, 0.02, reglages, true);
    expect(normal).not.toHaveProperty("traces");
    expect(lot).toEqual({ ...normal, traces: [{ id: "trace-h-2", motif: "trait-non-repris", pixel: { u: 93, v: 108.5 } }] });
  });
});
