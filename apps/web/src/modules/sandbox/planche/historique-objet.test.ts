import { describe, expect, it } from "vitest";
import { ajouterRectangle, deplacer, grouper, modeleVide, peindreOccurrences, pousserTirer, v3, type Modele } from "@parcours/sandbox-planche-model";
import { historiqueObjet } from "./historique-objet";

const boite = (m: Modele, x: number, nom: string): Modele => {
  const r = ajouterRectangle(m, v3(x, 0, 0), v3(x + 2, 0, 0), v3(x, 2, 0)).modele;
  const neuves = Object.keys(r.racine.faces).filter((f) => !Object.keys(m.racine.faces).includes(f));
  const b = pousserTirer(r, neuves[0]!, 1).modele;
  return grouper(b, [...Object.keys(b.racine.faces), ...Object.keys(b.racine.aretes)], { nom, genre: "groupe" }).modele;
};
const vide = modeleVide();
const m1 = boite(vide, 0, "Abri");
const abri = Object.keys(m1.racine.occurrences)[0]!;
const m2 = boite(m1, 5, "Remise"); // l'abri ne change pas
const m3 = peindreOccurrences(m2, [abri], "m1").modele;
const m4 = deplacer(m3, [abri], v3(0, 2, 0)).modele;

describe("F19, lot 2 : historique d'un objet", () => {
  it("cette séance : une ligne par pas qui change l'objet, le plus récent d'abord ; le dernier est l'état actuel", () => {
    const h = historiqueObjet(abri, { present: m4, seance: [{ modele: vide, operation: null }, { modele: m1, operation: "Grouper" }, { modele: m2, operation: "Grouper" }, { modele: m3, operation: "Peindre" }, { modele: m4, operation: "Déplacer" }], jalons: [] });
    expect(h.lignes.map((l) => [l.operation, l.changement, l.actuel])).toEqual([["Déplacer", ["geometrie"], true], ["Peindre", ["matiere"], false], ["Grouper", "ajoute", false]]);
    expect(h.nonDisponibleAvant).toBe("");
  });

  it("session : auteur, date, les siennes marquées ; la séance locale n'est pas reprise", () => {
    const ops = [
      { seq: 1, auteurId: "u1", auteur: "Anne D.", libelle: "Peindre", creeLe: "2026-11-30T16:12:00.000Z" },
      { seq: 2, auteurId: "u2", auteur: "Roch", libelle: "Déplacer", creeLe: "2026-11-30T16:20:00.000Z" },
    ];
    const h = historiqueObjet(abri, { present: m4, seance: [{ modele: m2, operation: null }, { modele: m4, operation: "x" }], session: { etats: [m2, m3, m4], operations: ops, moi: "u2" }, jalons: [] });
    expect(h.lignes.map((l) => [l.source, l.auteur, l.moi, l.quand])).toEqual([["session", "Roch", true, "2026-11-30T16:20:00.000Z"], ["session", "Anne D.", false, "2026-11-30T16:12:00.000Z"]]);
  });

  it("jalons : changements entre jalons, « objet ajouté » quand un jalon plus ancien ne l'a pas", () => {
    const h = historiqueObjet(abri, { present: m4, jalons: [{ id: "j1", nom: "Vide", date: "2026-11-28T10:00:00.000Z", modele: vide }, { id: "j3", nom: "Peint", date: "2026-11-30T10:00:00.000Z", modele: m3 }, { id: "j2", nom: "Dépôt", date: "2026-11-29T10:00:00.000Z", modele: m2 }] });
    expect(h.lignes.map((l) => [l.operation, l.changement])).toEqual([["Peint", ["matiere"]], ["Dépôt", "ajoute"]]);
    expect(h.nonDisponibleAvant).toBeNull();
  });

  it("plus ancien jalon où l'objet figure déjà : « non disponible » au-delà", () => {
    const h = historiqueObjet(abri, { present: m4, jalons: [{ id: "j2", nom: "Dépôt", date: "2026-11-29T10:00:00.000Z", modele: m2 }, { id: "j3", nom: "Peint", date: "2026-11-30T10:00:00.000Z", modele: m3 }] });
    expect(h.lignes.map((l) => [l.operation, l.changement])).toEqual([["Peint", ["matiere"]], ["Dépôt", "present"]]);
    expect(h.nonDisponibleAvant).toBe("2026-11-29T10:00:00.000Z");
  });
});
