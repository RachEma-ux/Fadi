/** Un objet situé (parcelle, voirie) posé contre un ouvrage ou une face libre ne change ni leurs sommets ni leurs triangles. */
import { describe, expect, it } from "vitest";
import { IDENTITE, type Modele, ajouterRectangle, construireMaillageImporte, modeleVide, modifierAnnotations, peindreFacesCote, poserObjetsImportes } from "./geometrie-libre.js";
import { lireAccesseurs, preparerScenePresentation } from "./scene-presentation.js";
import { type Vec3, v3 } from "./vecteur.js";

const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => [[a, b, c], [a, c, d]] as (readonly [Vec3, Vec3, Vec3])[];
const pave = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => [
  ...quad(v3(x0, y0, z0), v3(x0, y1, z0), v3(x1, y1, z0), v3(x1, y0, z0)),
  ...quad(v3(x0, y0, z1), v3(x1, y0, z1), v3(x1, y1, z1), v3(x0, y1, z1)),
  ...quad(v3(x0, y0, z0), v3(x1, y0, z0), v3(x1, y0, z1), v3(x0, y0, z1)),
  ...quad(v3(x0, y1, z0), v3(x0, y1, z1), v3(x1, y1, z1), v3(x1, y1, z0)),
  ...quad(v3(x0, y0, z0), v3(x0, y0, z1), v3(x0, y1, z1), v3(x0, y1, z0)),
  ...quad(v3(x1, y0, z0), v3(x1, y1, z0), v3(x1, y1, z1), v3(x1, y0, z1)),
];
const poser = (m: Modele, nom: string, triangles: (readonly [Vec3, Vec3, Vec3])[], situe = false): Modele => {
  const r = poserObjetsImportes(m, [{ genre: "groupe" as const, matiere: "x", poses: [IDENTITE], contenu: construireMaillageImporte(nom, triangles) }], { x: { nom: "Béton", couleur: "#909090" } }).modele;
  if (!situe) return r;
  const occurrences = Object.fromEntries(Object.entries(r.racine.occurrences).map(([k, o]) => [k, m.racine.occurrences[k] ? o : { ...o, donnees: { "terrain-geodata": {} } }]));
  return { ...r, racine: { ...r.racine, occurrences } };
};
/** Parcelle plate, à l'altitude `z`, dont un côté longe y = 0. */
const parcelle = (z: number) => quad(v3(3.123, 0, z), v3(7.456, 0, z), v3(7.456, 5, z), v3(3.123, 5, z));

type Noeud = { name: string; mesh?: number; matrix?: number[]; extras?: { situe?: boolean } };
/** Tout ce qui est écrit pour les objets qui ne sont pas situés, dans les deux versions. */
function restes(m: Modele): { readonly autres: unknown; readonly situes: Noeud[] } {
  const s = preparerScenePresentation(m), situes: Noeud[] = [];
  const autres = [s.complete, s.allegee].map((g) => {
    const t = lireAccesseurs(g);
    return (g.json["nodes"] as Noeud[]).filter((n) => n.mesh !== undefined && (n.extras?.situe ? (situes.push(n), false) : true)).map((n) => [
      n.name, n.matrix,
      (g.json["meshes"][n.mesh!].primitives as { attributes: Record<string, number>; indices: number }[]).map((p) => [...Object.values(p.attributes), p.indices].map((a) => [...t[a]!])),
    ]);
  });
  return { autres, situes };
}

describe("objets situés", () => {
  const sol = (): Modele => ajouterRectangle(modeleVide(), v3(-5, -8, 0), v3(20, 0, 0), v3(0, 20, 0)).modele;

  it("une face nue garde ses sommets ; l'objet posé dessus s'écarte de 3 mm vers le haut", () => {
    const avant = restes(sol()), apres = restes(poser(sol(), "Parcelle", parcelle(0), true));
    expect(apres.autres).toEqual(avant.autres);
    expect(apres.situes).toHaveLength(2);
    expect(apres.situes[0]!.matrix![14]).toBeCloseTo(0.003, 6);
  });

  it("une face peinte garde ses sommets et passe devant", () => {
    const m = modifierAnnotations(sol(), (a) => void (a.materiaux["pavage"] = { id: "pavage", nom: "Pavage", couleur: "#a08060" })).modele;
    const peint = peindreFacesCote(m, Object.keys(m.racine.faces), "recto", "pavage").modele;
    const avant = restes(peint), apres = restes(poser(peint, "Parcelle", parcelle(0), true));
    expect(apres.autres).toEqual(avant.autres);
    expect(apres.situes[0]!.matrix![14]).toBeCloseTo(-0.003, 6);
  });

  it("une dalle garde ses sommets quand un objet situé longe son bord ; hors contact, l'objet ne bouge pas", () => {
    const dalle = poser(modeleVide(), "Dalle", pave(0, 10, 0, 8, -0.25, 0));
    const avant = restes(dalle), apres = restes(poser(dalle, "Parcelle", parcelle(0), true));
    expect(apres.autres).toEqual(avant.autres);
    expect(apres.situes[0]!.matrix).toBeUndefined();
  });
});
