/** X-424 : une annulation ne rend jamais un numéro déjà servi ; coller rend l'objet copié, pas celui qui l'a remplacé. */
import { ajouterRectangle, appliquerDeltaPlanche, collerDepuisInstantane, differencePlanche, empreintePlanche, grouper, modeleVide, type Modele } from "@parcours/planche-model";
import { describe, expect, it } from "vitest";
import { annuler, enregistrer, historiqueInitial, retablir, type Historique } from "./historique";

const v = (x: number, y = 0, z = 0) => ({ x, y, z });
function composant(h: Historique, cote: number): { h: Historique; occurrence: string } {
  const trace = enregistrer(h, ajouterRectangle(h.present.modele, v(0), v(cote), v(0, cote)).modele, "Rectangle");
  const r = grouper(trace.present.modele, Object.keys(trace.present.modele.racine.faces), { genre: "composant", nom: "Composant 1" });
  return { h: enregistrer(trace, r.modele, "Créer un composant"), occurrence: r.occurrence };
}
const largeur = (m: Modele, occurrence: string) => Math.max(...Object.values(m.definitions[m.racine.occurrences[occurrence]!.definition]!.contenu.sommets).map((s) => s.position.x));
const occurrences = (m: Modele) => Object.keys(m.racine.occurrences);
const collee = (m: Modele, r: { modele: Modele }) => occurrences(r.modele).find((id) => !m.racine.occurrences[id])!;

describe("X-424 — numéros après une annulation", () => {
  it("composant copié, annulé, remplacé par un autre : coller rend l'objet copié", () => {
    const un = composant(historiqueInitial(modeleVide()), 1), source = un.h.present.modele;
    const vide = annuler(annuler(un.h)!)!;
    expect(occurrences(vide.present.modele)).toEqual([]);
    const trois = composant(vide, 3), m = trois.h.present.modele;
    // L'écran ne copie l'objet présent que si le numéro copié y est encore.
    expect(m.racine.occurrences[un.occurrence]).toBeUndefined();
    const r = collerDepuisInstantane(m, source, [un.occurrence], v(5));
    expect(largeur(r.modele, collee(m, r))).toBe(1);
    expect(largeur(r.modele, trois.occurrence)).toBe(3);
  });

  it("annuler puis rétablir rend les mêmes dessins ; la différence envoyée au serveur ne change plus le compteur", () => {
    const depart = historiqueInitial(modeleVide()), { h } = composant(depart, 1), fin = h.present.modele.prochainId;
    const a = annuler(annuler(h)!)!;
    expect([a.present.modele.prochainId, a.present.modele.racine, a.passe.length]).toEqual([fin, depart.present.modele.racine, 0]);
    const delta = differencePlanche(h.present.modele, annuler(h)!.present.modele)!;
    expect(delta).not.toHaveProperty("prochainId");
    expect(empreintePlanche(appliquerDeltaPlanche(h.present.modele, delta))).toBe(empreintePlanche(annuler(h)!.present.modele));
    expect(empreintePlanche(retablir(retablir(a)!)!.present.modele)).toBe(empreintePlanche(h.present.modele));
  });

  it("d'un dessin à l'autre, un composant de même numéro et de même nom n'est pas le même", () => {
    const un = composant(historiqueInitial(modeleVide()), 1), trois = composant(historiqueInitial(modeleVide()), 3), m = trois.h.present.modele;
    expect(trois.occurrence).toBe(un.occurrence);
    const r = collerDepuisInstantane(m, un.h.present.modele, [un.occurrence], v(5), {}, true);
    expect(largeur(r.modele, collee(m, r))).toBe(1);
    expect(largeur(r.modele, trois.occurrence)).toBe(3);
  });

  it("un composant qui en contient un autre se colle entier ; une face coupée se colle contre un dessin voisin", () => {
    const un = composant(historiqueInitial(modeleVide()), 1), g = grouper(un.h.present.modele, [un.occurrence], { genre: "composant", nom: "Contenant" });
    const r = collerDepuisInstantane(modeleVide(), g.modele, [g.occurrence], v(5));
    expect(Object.values(r.modele.definitions).map((d) => d.nom).sort()).toEqual(["Composant 1", "Contenant"]);
    // Une face de 1 m copiée puis annulée, collée à 1 m contre un carré qui touche sa place : une arête commune, aucun trou.
    const face = ajouterRectangle(modeleVide(), v(0), v(1), v(0, 1)).modele, voisin = ajouterRectangle(modeleVide(), v(2), v(1), v(0, 1)).modele;
    const c = collerDepuisInstantane(voisin, face, Object.keys(face.racine.faces), v(1)).modele.racine;
    expect([Object.keys(c.faces).length, Object.keys(c.aretes).length, Object.keys(c.sommets).length]).toEqual([2, 7, 6]);
    for (const a of Object.values(c.aretes)) expect(c.sommets[a.a] && c.sommets[a.b]).toBeTruthy();
  });
});
