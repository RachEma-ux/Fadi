/** Cote qui perd l'objet qu'elle suivait (O72) : dernier point gardé, une alerte par extrémité, point inexistant refusé. */
import { describe, expect, it } from "vitest";
import { CONTRAT_COMMANDES, appliquerLot, type Commande } from "./commandes/index.js";
import { modeleVide, type ModeleAtelier, type Occurrence } from "./modele.js";
import { extremitesCotation, propositionsReparation, referenceExtremite } from "./references.js";
import { m, pt } from "./unites.js";

let n = 0;
const lot = (commands: Commande[]) => ({ requestId: `r${++n}`, baseRevision: 0, contract: CONTRAT_COMMANDES, label: "Essai", commands });
const jouer = (etat: ModeleAtelier, ...commands: Commande[]) => appliquerLot(etat, lot(commands)).etat;
const mur = (id: string, x: number): Commande => ({ type: "mur.tracer", params: { id, niveauId: "n", a: pt(0, 0), b: pt(x, 0), epaisseur: m(0.2), hauteur: m(3) } });
const [A, B] = [referenceExtremite("c", "a"), referenceExtremite("c", "b")];
/** Cote posée sur un mur de 5 m, mur allongé ensuite à 8 m. */
const base = () => jouer(jouer(modeleVide(),
  { type: "niveau.creer", params: { id: "n", nom: "RDC", elevation: 0, hauteur: 3 } }, mur("w", 5),
  { type: "cotation.creer", params: { id: "c", niveauId: "n", a: pt(0, 0), b: pt(5, 0), decalage: m(1) } },
  { type: "cotation.rattacher", params: { id: "c", referenceId: A, objetId: "w", caracteristique: "arete-debut" } },
  { type: "cotation.rattacher", params: { id: "c", referenceId: B, objetId: "w", caracteristique: "arete-fin" } }),
{ type: "mur.modifier", params: { id: "w", params: { b: pt(8, 0) } } });
const signalements = (e: ModeleAtelier) => Object.values(e.problemes).filter((p) => p.type === "reference-a-reparer" && p.objetId === "c").length;
const supprimer: Commande = { type: "objet.supprimer", params: { id: "w" } };

describe("cote dont l'objet a été supprimé (O72)", () => {
  it("garde son dernier point, pas celui de sa création, et l'annulation rend tout", () => {
    const avant = base(), r = appliquerLot(avant, lot([supprimer]));
    expect(extremitesCotation(r.etat, "c")).toMatchObject({ a: { x: 0 }, b: { x: 8, y: 0 }, aReparer: true });
    expect(r.effets.modifies).toContain("c");
    const rendu = appliquerLot(r.etat, lot([r.inverse])).etat;
    expect(rendu.objets).toEqual(avant.objets);
    expect(rendu.references).toEqual(avant.references);
  });

  it("une cote verrouillée ne bloque pas la suppression et garde aussi son dernier point", () => {
    const e = jouer(base(), { type: "objet.verrouiller", params: { ids: ["c"], verrouille: true }, cibles: ["c"] });
    expect(extremitesCotation(jouer(e, supprimer), "c")!.b.x).toBe(8);
  });

  it("réparer ou laisser libre une extrémité ne lève que son alerte", () => {
    const perdu = jouer(base(), supprimer, mur("w2", 8));
    expect(signalements(perdu)).toBe(2);
    const repare = jouer(perdu, { type: "reference.reparer", params: { referenceId: B, objetId: "w2", caracteristique: "arete-fin" } });
    expect([signalements(repare), repare.references[A]!.etat, repare.references[B]!.etat]).toEqual([1, "a-reparer", "ok"]);
    expect(Object.values(repare.problemes)[0]!.message).toContain("arete-debut");
    const libre = jouer(repare, { type: "reference.reparer", params: { referenceId: A, detacher: true } });
    expect([signalements(libre), libre.references[A]!.etat, extremitesCotation(libre, "c")!.aReparer]).toEqual([0, "libre", false]);
  });

  it("refuse un point qui n'existe pas sur l'objet", () => {
    const perdu = jouer(base(), supprimer, mur("w2", 8));
    for (const caracteristique of ["sommet[3]", "inconnue"]) {
      expect(() => jouer(perdu, { type: "reference.reparer", params: { referenceId: B, objetId: "w2", caracteristique } })).toThrow(/n'a pas de point/);
    }
  });

  it("propose les objets dessinés après la suppression, du plus proche au plus loin, à moins de 1 m", () => {
    const e = jouer(base(), supprimer, mur("w2", 8.4), mur("w3", 8));
    const o = e.objets["c"] as Occurrence<"cotation">;
    const p = propositionsReparation(e, e.references[B]!, o.params.b, "n");
    expect(p[0]).toMatchObject({ objetId: "w3", caracteristique: "arete-fin", distance: 0 });
    expect(p.every((x) => x.distance <= 1)).toBe(true);
    expect(p.map((x) => x.distance)).toEqual([...p.map((x) => x.distance)].sort((u, v) => u - v));
  });

  it("mur scindé : ses deux moitiés sont proposées, même loin", () => {
    const e = jouer(base(), { type: "mur.scinder", params: { id: "w", t: 0.5 } });
    const o = e.objets["c"] as Occurrence<"cotation">;
    expect(o.params.b.x).toBe(8);
    expect(new Set(propositionsReparation(e, e.references[B]!, o.params.b, "n").map((x) => x.objetId)).size).toBe(2);
  });
});
