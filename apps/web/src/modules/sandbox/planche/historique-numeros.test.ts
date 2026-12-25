/** G3-007 : une annulation ne rend jamais un numéro déjà servi ; coller rend l'objet copié, pas celui qui l'a remplacé. */
import { ajouterRectangle, collerDepuisInstantane, differencePlanche, empreintePlanche, grouper, modeleVide, type Modele } from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";
import { annuler, enregistrer, historiqueInitial, retablir, type Historique } from "./historique";

const v = (x: number, y = 0, z = 0) => ({ x, y, z });
function composant(h: Historique, cote: number): { h: Historique; occurrence: string } {
  const trace = enregistrer(h, ajouterRectangle(h.present.modele, v(0), v(cote), v(0, cote)).modele, "Rectangle");
  const r = grouper(trace.present.modele, Object.keys(trace.present.modele.racine.faces), { genre: "composant", nom: "Composant 1" });
  return { h: enregistrer(trace, r.modele, "Créer un composant"), occurrence: r.occurrence };
}
const largeur = (m: Modele, occurrence: string) =>
  Math.max(...Object.values(m.definitions[m.racine.occurrences[occurrence]!.definition]!.contenu.sommets).map((s) => s.position.x));

describe("G3-007 — numéros après une annulation", () => {
  it("composant copié, annulé, remplacé par un autre de même nom : coller rend l'objet copié", () => {
    const un = composant(historiqueInitial(modeleVide()), 1);
    const source = un.h.present.modele;
    const vide = annuler(annuler(un.h)!)!;
    expect(Object.keys(vide.present.modele.racine.occurrences)).toEqual([]);
    const trois = composant(vide, 3);
    const m = trois.h.present.modele;
    // L'écran ne copie l'objet présent que si le numéro copié y est encore.
    expect(m.racine.occurrences[un.occurrence]).toBeUndefined();
    const r = collerDepuisInstantane(m, source, [un.occurrence], v(5));
    expect(largeur(r.modele, r.selection[0]!)).toBe(1);
    expect(largeur(r.modele, trois.occurrence)).toBe(3);
  });

  it("annuler puis rétablir rend les mêmes dessins ; aucun numéro ne ressert, aucune différence de plus à envoyer", () => {
    const depart = historiqueInitial(modeleVide());
    const { h } = composant(depart, 1);
    const fin = h.present.modele.prochainId;
    const a = annuler(annuler(h)!)!;
    expect([a.present.modele.prochainId, a.present.modele.racine, a.passe.length]).toEqual([fin, depart.present.modele.racine, 0]);
    // La différence envoyée au serveur ne parle pas du compteur : elle n'en change plus.
    expect(differencePlanche(h.present.modele, annuler(h)!.present.modele)).not.toHaveProperty("prochainId");
    const r1 = retablir(a)!;
    expect(r1.present).toBe(a.futur[0]);
    const r2 = retablir(r1)!;
    expect(empreintePlanche(r2.present.modele)).toBe(empreintePlanche(h.present.modele));
    expect(r1.present.modele.prochainId).toBe(fin);
  });

  it("d'un dessin à l'autre, un composant de même numéro et de même nom n'est pas le même", () => {
    const un = composant(historiqueInitial(modeleVide()), 1), trois = composant(historiqueInitial(modeleVide()), 3);
    expect(trois.occurrence).toBe(un.occurrence);
    const r = collerDepuisInstantane(trois.h.present.modele, un.h.present.modele, [un.occurrence], v(5), {}, true);
    expect(largeur(r.modele, r.selection[0]!)).toBe(1);
    expect(largeur(r.modele, trois.occurrence)).toBe(3);
  });
});
