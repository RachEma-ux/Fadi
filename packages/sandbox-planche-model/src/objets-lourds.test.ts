import { describe, expect, it } from "vitest";
import { type Modele, ajouterSegments, copier, grouper, modeleVide } from "./geometrie-libre.js";
import { objetsLourds } from "./objets-lourds.js";
import { type Vec3, v3 } from "./vecteur.js";

/** Un carré de côté 1 posé en (x, y) : une face. */
function carre(m: Modele, x: number, y: number): Modele {
  const P = [v3(x, y, 0), v3(x + 1, y, 0), v3(x + 1, y + 1, 0), v3(x, y + 1, 0)];
  return ajouterSegments(m, P.map((p, i) => [p, P[(i + 1) % 4]!] as [Vec3, Vec3])).modele;
}
const entites = (m: Modele, avant: Modele) => [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)].filter((id) => !avant.racine.faces[id] && !avant.racine.aretes[id]);

describe("F06, lot 4 : objets les plus lourds", () => {
  it("classe au total (occurrences comprises) ou par définition, sans rien modifier", () => {
    // Composant « Chaise » : 1 face, posé 4 fois ; groupe « Façade » : 3 faces, posé une fois.
    let m = carre(modeleVide(), 0, 0);
    const c = grouper(m, entites(m, modeleVide()), { genre: "composant", nom: "Chaise" });
    m = copier(c.modele, [c.occurrence], v3(2, 0, 0), { copies: 3 }).modele;
    const avant = m;
    for (const x of [10, 12, 14]) m = carre(m, x, 0);
    const g = grouper(m, entites(m, avant), { nom: "Façade" });
    m = g.modele;
    const total = objetsLourds(m);
    expect(total.objets.map((o) => [o.nom, o.faces, o.occurrences, o.total])).toEqual([
      ["Chaise", 1, 4, 4],
      ["Façade", 3, 1, 3],
    ]);
    expect(total.objets[0]!.racine).toHaveLength(4);
    expect(total.facesDessin).toBe(7);
    expect(objetsLourds(m, "definition").objets.map((o) => o.nom)).toEqual(["Façade", "Chaise"]);
    expect(objetsLourds(m, "total", 1).objets).toHaveLength(1);
    expect(objetsLourds(m, "total", 1).nombre).toBe(2);
  });

  it("une occurrence imbriquée compte autant de fois que son parent ; le parent compte ses faces", () => {
    let m = carre(modeleVide(), 0, 0);
    const c = grouper(m, entites(m, modeleVide()), { genre: "composant", nom: "Pied" });
    m = copier(c.modele, [c.occurrence], v3(2, 0, 0), { copies: 1 }).modele;
    const table = grouper(m, Object.keys(m.racine.occurrences), { genre: "composant", nom: "Table" });
    m = copier(table.modele, [table.occurrence], v3(0, 5, 0), { copies: 2 }).modele;
    const r = objetsLourds(m);
    const pied = r.objets.find((o) => o.nom === "Pied")!;
    const t = r.objets.find((o) => o.nom === "Table")!;
    expect([pied.faces, pied.occurrences, pied.racine.length]).toEqual([1, 6, 0]);
    expect([t.faces, t.occurrences, t.racine.length]).toEqual([2, 3, 3]);
    expect(r.facesDessin).toBe(6);
  });

  it("un dessin sans objet : classement vide", () => {
    const r = objetsLourds(carre(modeleVide(), 0, 0));
    expect(r.objets).toEqual([]);
    expect(r.facesDessin).toBe(1);
  });
});
