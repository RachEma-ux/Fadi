import { describe, expect, it } from "vitest";
import { ajouterRectangle, deplacer, effacerEntites, grouper, modeleVide, pousserTirer, type Modele } from "../geometrie-libre.js";
import { fluidesDuModele } from "../commandes-fluides.js";
import { bilanFluides } from "../fluides.js";
import { COMPOSANT_DECLARE_ABSENT, suivreConduits } from "../trace-conduits.js";
import { normalize, sub, v3 } from "../vecteur.js";
import { controleFluides } from "../controle-fluides.js";
import { composantDeclarable, machineConduit, type EtatConduit } from "./conduit-fluide.js";
import type { ContexteOutil } from "./machine.js";

/** Cube de 1 m posé en x = `x`, en composant ou en groupe. */
function cube(m: Modele, x: number, nom: string, genre: "composant" | "groupe" = "composant") {
  const avant = new Set([...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes), ...Object.keys(m.racine.occurrences)]);
  const base = ajouterRectangle(m, v3(x, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const face = Object.keys(base.racine.faces).find(id => !avant.has(id))!;
  const haut = pousserTirer(base, face, 1).modele;
  const neufs = [...Object.keys(haut.racine.faces), ...Object.keys(haut.racine.aretes)].filter(id => !avant.has(id));
  const r = grouper(haut, neufs, { nom, genre }).modele;
  return { m: r, id: Object.keys(r.racine.occurrences).find(id => !avant.has(id))! };
}
const ctx = (modele: Modele, plus: Partial<ContexteOutil> = {}): ContexteOutil => ({ modele, selection: [], separateurDecimal: ",", ...plus });
const vertical = (x: number, y: number) => ({ genre: "clic" as const, tolerance: 0.02, rayon: { origine: v3(x, y, 10), direction: v3(0, 0, -1) } });
const regler = (e: EtatConduit, c: ContexteOutil, option: string, v: unknown) =>
  machineConduit.configurer!(e, option, typeof v === "string" ? v : JSON.stringify(v), c);
const commencer = (m: Modele, id: string) => regler(machineConduit.initial(), ctx(m), "declarer", id).etat;

describe("F21.5 · composant du dessin déclaré comme équipement", () => {
  const a = cube(modeleVide(), 0, "Pompe");
  const deux = cube(a.m, 4, "Cuve");

  it("lit la place et l'altitude du port sur le composant, en un seul pas à la validation", () => {
    let e = commencer(a.m, a.id);
    e = machineConduit.traiter(e, vertical(0.3, 0.4), ctx(a.m)).etat;
    e = machineConduit.traiter(e, vertical(0.7, 0.4), ctx(a.m)).etat;
    expect(e.declaration?.ports.map(p => [p.id, p.x, p.y, p.z])).toEqual([["A", 0.3, 0.4, 1], ["B", 0.7, 0.4, 1]]);
    e = regler(e, ctx(a.m), "port", { rang: 0, nom: "Départ" }).etat;
    e = regler(e, ctx(a.m), "port", { rang: 0, section: "42,5" }).etat;
    const r = regler(e, ctx(a.m), "valider", "");
    expect(r.operation).toBe("Déclarer un équipement");
    expect(fluidesDuModele(r.modele!).equipements).toEqual([{
      id: expect.any(String), numero: 1, origine: { genre: "composant", instance: a.id }, ports: [
        { id: "Départ", x: 0.3, y: 0.4, z: 1, section: { forme: "tuyau", diametre: 42.5 } },
        { id: "B", x: 0.7, y: 0.4, z: 1, section: null },
      ],
    }]);
    expect(r.modele!.racine).toEqual(a.m.racine);
    expect(composantDeclarable(r.modele!, a.id)).toBe("deja");
  });

  it("refuse un point hors du composant, y compris sur un autre objet du dessin", () => {
    const e = commencer(deux.m, a.id);
    for (const [x, y] of [[2.5, 0.5], [4.5, 0.5]] as const) {
      const r = machineConduit.traiter(e, vertical(x, y), ctx(deux.m)).etat;
      expect(r.declaration?.ports).toEqual([]);
      expect(r.erreur).toBe("Ce point n’est pas sur le composant.");
      expect(machineConduit.traiter(r, { ...vertical(0.5, 0.5), genre: "survol" }, ctx(deux.m)).etat.erreur).toBeNull();
    }
  });

  it("n'accroche pas une arête cachée derrière la face visée, mais accroche une arête visible", () => {
    // Le rayon passe par le dessus du cube, exactement devant l'arête verticale du fond (x = 1, y = 1).
    const oeil = v3(-1, -1, 3), e = commencer(a.m, a.id);
    const vers = (x: number, y: number, z: number) => ({ genre: "clic" as const, tolerance: 0.02, rayon: { origine: oeil, direction: normalize(sub(v3(x, y, z), oeil)) } });
    const cache = machineConduit.traiter(e, vers(1, 1, 0.5), ctx(a.m)).etat.declaration!.ports[0]!;
    expect(cache.z).toBeCloseTo(1, 9);
    expect(cache.x).toBeCloseTo(0.6, 9);
    const visible = machineConduit.traiter(e, vers(0.3, 0, 1), ctx(a.m)).etat.declaration!.ports[0]!;
    expect([visible.y, visible.z]).toEqual([0, 1]);
    const fond = machineConduit.traiter(e, vers(1, 0.3, 1), ctx(a.m)).etat.declaration!.ports[0]!;
    expect([fond.x, fond.z]).toEqual([1, 1]);
  });

  it("refuse un groupe, un objet absent, un composant déjà déclaré et un objet ouvert", () => {
    const g = cube(modeleVide(), 0, "Groupe", "groupe");
    expect(commencer(g.m, g.id).declaration).toBeNull();
    expect(commencer(a.m, "absent").erreur).toBe("Sélectionnez un composant du dessin.");
    expect(regler(machineConduit.initial(), ctx(a.m, { dans: a.id }), "declarer", a.id).etat.declaration).toBeNull();
  });

  it("n'écrit rien sans port, avec deux noms égaux, un nom vide ou une section illisible", () => {
    const c = ctx(a.m), vide = commencer(a.m, a.id);
    expect(regler(vide, c, "valider", "").modele).toBeUndefined();
    let e = machineConduit.traiter(vide, vertical(0.3, 0.4), c).etat;
    expect(machineConduit.traiter(e, vertical(0.3, 0.4), c).etat.declaration?.ports).toHaveLength(1);
    e = machineConduit.traiter(e, vertical(0.7, 0.4), c).etat;
    for (const champs of [{ rang: 1, nom: "A" }, { rang: 1, nom: " " }, { rang: 1, section: "-3" }, { rang: 1, section: "10x20" }, { rang: 1, section: "abc" }]) {
      const r = regler(regler(e, c, "port", champs).etat, c, "valider", "");
      expect(r.modele).toBeUndefined();
      expect(r.etat.erreur).not.toBeNull();
    }
    expect(regler(e, c, "port", { rang: 0, retirer: true }).etat.declaration?.ports.map(p => p.id)).toEqual(["B"]);
    expect(regler(e, c, "port", "pas du JSON").etat).toBe(e);
  });

  it("emmène les ports avec le composant, et retient un composant déclaré", () => {
    let m = deux.m;
    for (const [id, x] of [[a.id, 0.5], [deux.id, 4.5]] as const)
      m = regler(machineConduit.traiter(commencer(m, id), vertical(x, 0.5), ctx(m)).etat, ctx(m), "valider", "").modele!;
    expect(bilanFluides(fluidesDuModele(m), null).constats.map(c => c.genre)).toEqual(["port-libre", "port-libre"]);
    const suivi = suivreConduits(m, deplacer(m, [a.id], v3(0, 2, 0.5)).modele);
    expect(fluidesDuModele(suivi).equipements[0]!.ports[0]).toMatchObject({ x: 0.5, y: 2.5, z: 1.5 });
    expect(fluidesDuModele(suivi).equipements[1]).toEqual(fluidesDuModele(m).equipements[1]);
    expect(() => suivreConduits(m, effacerEntites(m, [a.id]).modele)).toThrow(COMPOSANT_DECLARE_ABSENT);
  });

  it("place un port cliqué sur un bord ou un coin à l'altitude montrée, en perspective et en projection parallèle", () => {
    const e = commencer(a.m, a.id);
    for (const [x, y] of [[0, 0.4], [1, 0.4], [0.4, 0], [0, 0], [1, 1], [1.01, 0.4], [0.99, 1.01], [0.5, 1]] as const)
      for (const hauteur of [10, 1e4]) for (const parallele of [{}, { parallele: true as const }]) {
        const r = machineConduit.traiter(e, { ...vertical(x, y), rayon: { origine: v3(x, y, hauteur), direction: v3(0, 0, -1), ...parallele } }, ctx(a.m)).etat;
        expect(r.declaration?.ports.map(p => p.z)).toEqual([1]);
      }
  });

  it("place un port sous le curseur quand la face visée est traversée par un axe du dessin", () => {
    const loin = cube(modeleVide(), -0.5, "Pompe"), e = commencer(loin.m, loin.id);
    expect(machineConduit.traiter(e, vertical(0, 0.4), ctx(loin.m)).etat.declaration!.ports[0]).toMatchObject({ x: 0, y: 0.4, z: 1 });
  });

  it("signale un port que la forme modifiée du composant a laissé, sans le déplacer", () => {
    const pose = machineConduit.traiter(commencer(a.m, a.id), vertical(0.5, 0.5), ctx(a.m)).etat;
    const m = regler(pose, ctx(a.m), "valider", "").modele!;
    const hors = (x: Modele) => controleFluides(x).filter(c => c.genre === "port-hors-composant");
    expect(hors(m)).toEqual([]);
    expect(hors(suivreConduits(m, deplacer(m, [a.id], v3(2, 0, 0)).modele))).toEqual([]);
    const def = m.definitions[m.racine.occurrences[a.id]!.definition]!;
    const dessus = Object.values(def.contenu.faces).find(f => f.exterieur.every(s => def.contenu.sommets[s]!.position.z === 1))!.id;
    const hausse = suivreConduits(m, pousserTirer(m, dessus, 0.5, { dans: a.id }).modele);
    expect(fluidesDuModele(hausse)).toEqual(fluidesDuModele(m));
    const { id, ports } = fluidesDuModele(m).equipements[0]!;
    expect(hors(hausse)).toEqual([{ genre: "port-hors-composant", bout: { equipement: id, port: ports[0]!.id } }]);
  });
});
