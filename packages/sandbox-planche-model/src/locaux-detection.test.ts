import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { creerLocauxDetectes, trouverPieces } from "./locaux-detection.js";
import { empreintePlanche, lireModelePlanche } from "./delta.js";
import { ajouterRectangle, deplacer, modeleVide, type Modele } from "./geometrie-libre.js";
import { creerLocal, tableauLocaux } from "./locaux.js";
import { empreinteMur, mursDuModele, poserMurs } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const fixture = JSON.parse(readFileSync(new URL("./fixtures/planche-f11-5-niveaux.json", import.meta.url), "utf8")) as { modele: unknown; niveau: string; etageTemoin: string };
const modele = lireModelePlanche(fixture.modele)!;
const P = { epaisseur: 0.2, hauteur: 2.5, reference: "axe" as const };
const pt = (x: number, y: number) => v3(x, y, 0);
const nord = [pt(0, 0), pt(6, 0), pt(4, 5), pt(-1, 4), pt(0, 0)];
const niveauVide = () => ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
const uneSalle = (m: Modele) => ok(poserMurs(m, [nord], P)).modele;

describe("F11.5 : détection dans les nus intérieurs raccordés", () => {
  it("deux pièces raccordées en T, l'ouverture avec ses deux bouts, sans inclure l'étage témoin", () => {
    const avant = empreintePlanche(modele);
    const r = trouverPieces(modele, fixture.niveau);
    expect(r.pieces).toHaveLength(2);
    expect(r.pieces[0]!.surface).toBeCloseTo(3.8 * 4.8, 8);
    expect(r.pieces[1]!.surface).toBeCloseTo(4.8 * 4.8, 8);
    expect(r.ouvertures).toEqual([pt(14, 0), pt(16, 0)]);
    expect(r.ecarts).toEqual([]);
    expect(trouverPieces(modele, fixture.etageTemoin).pieces.map(p => p.contour[0]!.z)).toEqual([3]);
    expect(empreintePlanche(modele)).toBe(avant);
  });
  it("tracé non orthogonal en quatre murs ou anneau inversé : le même nu intérieur, non la surface à l'axe", () => {
    const n = niveauVide();
    const simple = uneSalle(n.modele);
    const ref = trouverPieces(simple, n.id).pieces[0]!;
    const walls = mursDuModele(simple);
    expect(empreinteMur(walls[0]!, walls).boucles).toHaveLength(2);
    const variantes = [ok(poserMurs(n.modele, [[...nord].reverse()], P)).modele,
      ok(poserMurs(n.modele, nord.slice(1).map((p, i) => [nord[i]!, p]), P)).modele];
    expect(ref.surface).toBeGreaterThan(20);
    expect(ref.surface).toBeLessThan(25);
    for (const m of variantes) {
      const r = trouverPieces(m, n.id);
      expect(r.pieces).toHaveLength(1);
      expect(r.pieces[0]!.surface).toBeCloseTo(ref.surface, 8);
      expect(r.ouvertures).toEqual([]);
    }
  });
  it("ne ferme jamais un U ; deux extrémités ouvertes et aucun local", () => {
    const n = niveauVide();
    const m = ok(poserMurs(n.modele, [[pt(0, 0), pt(4, 0), pt(4, 3), pt(0, 3)]], P)).modele;
    const r = trouverPieces(m, n.id);
    expect(r.pieces).toHaveLength(0);
    expect(r.ouvertures).toEqual([pt(0, 0), pt(0, 3)]);
  });
  it("un îlot de mur au milieu d'une pièce fait refuser le contour non simple", () => {
    const n = niveauVide();
    const m = ok(poserMurs(uneSalle(n.modele), [[pt(1, 2), pt(2, 2)]], P)).modele;
    const r = trouverPieces(m, n.id);
    expect(r.pieces).toHaveLength(0);
    expect(r.ecarts.length).toBeGreaterThanOrEqual(1);
  });
  it("un mur altéré ne sert pas à fermer un contour", () => {
    const n = niveauVide();
    const m = uneSalle(n.modele);
    const mur = mursDuModele(m)[0]!;
    const m2 = deplacer(m, [mur.occurrence], v3(1, 0, 0)).modele;
    const r = trouverPieces(m2, n.id);
    expect(r.pieces).toHaveLength(0);
    expect(r.ecarts).toHaveLength(1);
  });
  it("niveau absent : aucune proposition et aucun marqueur arbitraire", () => {
    expect(trouverPieces(modele, "inconnu")).toEqual({ pieces: [], ouvertures: [], ecarts: [], limite: false });
  });
  it("refus explicite avant calcul pour une scène au-delà du plafond", () => {
    const n = niveauVide();
    const m = uneSalle(n.modele);
    const mur = mursDuModele(m)[0]!;
    const abus = { ...m, annotations: { ...m.annotations!, murs: { [mur.id]: { ...mur, axe: Array.from({ length: 301 }, (_, i) => pt(i, 1)) } } } };
    expect(trouverPieces(abus, n.id).limite).toBe(true);
  });
  it("sélection partielle, nom saisi, surface native relue et pas de doublon", () => {
    const [p, autre] = trouverPieces(modele, fixture.niveau).pieces;
    const r = ok(creerLocauxDetectes(modele, fixture.niveau, [{ id: p!.id, nom: " Bureau " }]));
    const [l] = tableauLocaux(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!).lignes;
    expect(l!.local).toMatchObject({ numero: "1", nom: "Bureau" });
    expect(l!.local.usage).toBeUndefined();
    expect(l!.niveau?.id).toBe(fixture.niveau);
    expect(l!.surface).toBeCloseTo(p!.surface, 8);
    expect(Object.keys(modele.annotations?.locaux ?? {})).toEqual([]);
    expect(trouverPieces(r.modele, fixture.niveau).pieces.map(p => p.id)).toEqual([autre!.id]);
  });
  it("les deux pièces prennent les numéros qui suivent les locaux existants", () => {
    const avecFace = ajouterRectangle(modele, v3(50, 0, 0), v3(3, 0, 0), v3(0, 2, 0)).modele;
    const face = Object.keys(avecFace.racine.faces)[0]!;
    const existe = ok(creerLocal(avecFace, face, { numero: "10", nom: "Existant" })).modele;
    const choix = trouverPieces(existe, fixture.niveau).pieces.map((p, i) => ({ id: p.id, nom: `Choix ${i}` }));
    const r = ok(creerLocauxDetectes(existe, fixture.niveau, choix));
    expect(tableauLocaux(r.modele).lignes.map(l => l.local.numero)).toEqual(["10", "11", "12"]);
    expect(r.modele.racine.faces[face]).toBe(existe.racine.faces[face]);
  });
  it("lot tout ou rien si un choix est périmé, en double ou sans nom saisi", () => {
    const p = trouverPieces(modele, fixture.niveau).pieces[0]!, avant = empreintePlanche(modele);
    const tout = { id: p.id, nom: "Choix" };
    expect(creerLocauxDetectes(modele, fixture.niveau, [tout, { ...tout, id: "Périmé" }]).ok).toBe(false);
    expect(creerLocauxDetectes(modele, fixture.niveau, [tout, tout]).ok).toBe(false);
    expect(creerLocauxDetectes(modele, fixture.niveau, [{ ...tout, nom: "  " }])).toEqual({ ok: false, erreur: "nom" });
    expect(empreintePlanche(modele)).toBe(avant);
  });
});
