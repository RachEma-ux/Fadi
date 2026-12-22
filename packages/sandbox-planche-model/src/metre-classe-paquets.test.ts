import { describe, expect, it } from "vitest";
import { ajouterRectangle, copier, echelle, grouper, modeleVide, modifierAnnotations, pousserTirer, transformer, type Id, type Modele } from "./geometrie-libre.js";
import { calculerMetreClasse, ecrireClassementMetre } from "./metre-classe.js";
import { BUDGET_METRE_CLASSE, inventorierOccurrencesMetrees, preparerMesuresClassees } from "./metres.js";
import { v3 } from "./vecteur.js";

const tout = { portee: "tout" } as const;
/** Même modèle, contenus neufs : aucune mesure gardée ne peut lui servir. */
const neuf = (m: Modele): Modele => JSON.parse(JSON.stringify(m)) as Modele;
const etapes = (m: Modele, limite?: number): number => [...preparerMesuresClassees(m, limite)].length;

function boites(n: number): { m: Modele; ids: Id[] } {
  const face = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1.1, 0, 0), v3(0, 0.7, 0)).modele;
  const volume = pousserTirer(face, Object.keys(face.racine.faces)[0]!, 2.3).modele;
  let m = grouper(volume, Object.keys(volume.racine.faces), { nom: "Boîte", genre: "composant" }).modele;
  const premier = Object.keys(m.racine.occurrences)[0]!;
  for (let i = 1; i < n; i++) m = copier(m, [premier], v3(3 * i, 0, 0)).modele;
  return { m, ids: Object.keys(m.racine.occurrences) };
}

describe("métré classé : mesures gardées et premier calcul par paquets", () => {
  it("une mesure gardée ne sert jamais à un autre cas : chaque changement donne le résultat d'un modèle jamais mesuré", () => {
    const { m, ids } = boites(4);
    const [a, b, c, d] = ids as [Id, Id, Id, Id];
    const verifier = (x: Modele): Modele => {
      const attendu = inventorierOccurrencesMetrees(neuf(x), tout);
      expect(attendu.ok).toBe(true);
      for (let i = 0; i < 2; i++) expect(inventorierOccurrencesMetrees(x, tout)).toEqual(attendu);
      return x;
    };
    let x = verifier(m);
    x = verifier(transformer(x, [a], echelle(v3(0, 0, 0), v3(2, 3, 1))).modele);
    x = verifier(copier(x, [b], v3(0, 7, 0)).modele);
    const parent = grouper(x, [c, d], { nom: "Parent" });
    x = verifier(parent.modele);
    // Échelle posée sur le parent : les objets rangés dedans changent de mesure sans changer de contenu.
    x = verifier(transformer(x, [parent.occurrence], echelle(v3(0, 0, 0), v3(1, 1, 4))).modele);
    const volumes = (y: Modele) => { const r = inventorierOccurrencesMetrees(y, tout); return r.ok ? r.objets.filter(o => o.chemin.length === 2).map(o => o.volume) : null; };
    expect(volumes(x)).toEqual([expect.closeTo(1.1 * 0.7 * 2.3 * 4, 9), expect.closeTo(1.1 * 0.7 * 2.3 * 4, 9)]);
  });

  it("matière et balise héritées du parent se relisent à chaque fois, mesures gardées ou non", () => {
    const { m, ids } = boites(1);
    const g = grouper(m, ids, { nom: "Parent" });
    const annote = modifierAnnotations(g.modele, (n) => {
      n.materiaux["m1"] = { id: "m1", nom: "Un", couleur: "#ffffff" };
      n.materiaux["m2"] = { id: "m2", nom: "Deux", couleur: "#000000" };
      n.balises["b1"] = { id: "b1", nom: "Balise", visible: true } as never;
    }).modele;
    const avec = (materiau: Id, balise?: Id): Modele => {
      const o = annote.racine.occurrences[g.occurrence]!;
      return { ...annote, racine: { ...annote.racine, occurrences: { ...annote.racine.occurrences, [g.occurrence]: { ...o, materiau, ...(balise ? { balise } : {}) } } } };
    };
    const enfant = (x: Modele) => { const r = inventorierOccurrencesMetrees(x, tout); const o = r.ok ? r.objets.find(y => y.chemin.length === 2) : undefined; return [o?.matiere, o?.balise]; };
    expect(enfant(avec("m1"))).toEqual(["m1", undefined]);
    expect(enfant(avec("m2", "b1"))).toEqual(["m2", "b1"]);
    expect(enfant(avec("m1"))).toEqual(["m1", undefined]);
  });

  it("le premier calcul se coupe en paquets ; mesuré, le modèle se parcourt sans pause, et un objet ajouté ne remesure que lui", () => {
    const { m } = boites(200);
    expect(etapes(m)).toBeGreaterThan(3);
    expect(etapes(m)).toBe(0);
    const r = calculerMetreClasse(m, tout);
    expect(r).toEqual(calculerMetreClasse(neuf(m), tout));
    expect(etapes(copier(m, [Object.keys(m.racine.occurrences)[0]!], v3(0, 50, 0)).modele)).toBe(0);
  });

  it("un composant posé plus de 512 fois se garde en entier ; déplacer une pose ne remesure qu'elle", () => {
    const { m, ids } = boites(700);
    expect(etapes(m)).toBeGreaterThan(3);
    expect(etapes(m)).toBe(0);
    let x = m;
    for (let i = 1; i <= 4; i++) {
      x = transformer(x, [ids[0]!], echelle(v3(0, 0, 0), v3(1, 1, 1 + i))).modele;
      expect(etapes(x)).toBe(0);
      expect(inventorierOccurrencesMetrees(x, tout).ok).toBe(true);
    }
    expect(inventorierOccurrencesMetrees(x, tout)).toEqual(inventorierOccurrencesMetrees(neuf(x), tout));
  });

  it("la garde compte pareil, mesures gardées ou non ; préparer un modèle trop grand s'arrête sans rien annoncer", () => {
    const { m } = boites(20);
    let limite = 1;
    while (!inventorierOccurrencesMetrees(neuf(m), tout, limite).ok) limite++;
    expect(inventorierOccurrencesMetrees(m, tout, limite).ok).toBe(true);
    for (const x of [m, neuf(m)]) expect(inventorierOccurrencesMetrees(x, tout, limite - 1)).toEqual({ ok: false, motif: "budget_metres_depasse" });
    expect(() => etapes(neuf(m), 50)).not.toThrow();
    expect(calculerMetreClasse(m, tout, limite - 1)).toEqual({ ok: false, motif: "budget_metres_depasse" });
    expect(BUDGET_METRE_CLASSE).toBe(1_000_000);
  });

  it("le classement se relit sur des mesures gardées", () => {
    const { m, ids } = boites(3);
    calculerMetreClasse(m, tout);
    const categorie = { id: "c", lot: "Lot", codeOuvrage: "V", libelle: "Volumes", unite: "m³" as const };
    const classe = ecrireClassementMetre(m, { version: 1, categories: [categorie], regles: [], affectations: ids.slice(0, 2).map(id => ({ chemin: [id], categorieId: "c" })) })!;
    const r = calculerMetreClasse(classe, tout);
    expect(r).toEqual(calculerMetreClasse(neuf(classe), tout));
    expect(r.ok && r.lots[0]!.lignes[0]!.objets).toHaveLength(2);
  });
});
