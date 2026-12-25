/** Contrôles d'après commande : seuls les objets de leur classe sont relus, avec le même résultat qu'une relecture entière. */
import { describe, expect, it } from "vitest";
import { appliquerLot, CONTRAT_COMMANDES, etapesLot, type Commande } from "./commandes/index.js";
import { modeleVide, type ModeleAtelier, type OccurrenceQuelconque } from "./modele.js";
import { avecObjetAjoute, objetsSuivis, relireSuivis } from "./suivis.js";
import { m, pt } from "./unites.js";

const lot = (commands: Commande[], requestId = "suivis") => ({ requestId, baseRevision: 0, contract: CONTRAT_COMMANDES, label: requestId, commands });
const mur = (id: string, y = 0): Commande => ({ type: "mur.tracer", params: { id, niveauId: "n", a: pt(0, y), b: pt(4, y), epaisseur: m(0.2), hauteur: m(3) } });
const base = (): ModeleAtelier => appliquerLot(modeleVide(), lot([{ type: "niveau.creer", params: { id: "n", nom: "Rez", elevation: 0, hauteur: 3 } }, mur("w1"), mur("w2", 5)])).etat;
const objet = (id: string, classe: string, params: Record<string, unknown>, plus: Record<string, unknown> = {}) => ({ id, classe, niveauId: "n", definitionId: null, calqueId: null, groupeId: null, phase: null, params, proprietes: {}, ...plus }) as unknown as OccurrenceQuelconque;
const avec = (e: ModeleAtelier, ...objets: OccurrenceQuelconque[]): ModeleAtelier => ({ ...e, objets: { ...e.objets, ...Object.fromEntries(objets.map((o) => [o.id, o])) } });
const carre = [pt(0, 0), pt(1, 0), pt(1, 1), pt(0, 1)];
const problemes = (e: ModeleAtelier) => Object.values(e.problemes).map((p) => `${p.type}:${p.objetId}`);

describe("table d'un lot", () => {
  it("tout identifiant se range comme une clé ordinaire, avec ou sans table du lot", () => {
    for (const id of ["w3", "7", "toString", "constructor", "__proto__"]) for (const table of [undefined, { objets: null }]) {
      const depart = base().objets, o = objet(id, "esquisse", { forme: "polyligne", points: carre, ferme: true });
      const un = avecObjetAjoute(depart, o, table), r = avecObjetAjoute(un, objet("fin", "esquisse", { forme: "polyligne", points: carre, ferme: true }), table);
      expect([Object.keys(r).sort(), Object.getPrototypeOf(r)]).toEqual([["fin", id, "w1", "w2"].sort(), Object.prototype]);
      expect(Object.getOwnPropertyDescriptor(r, id)?.value).toBe(o);
      expect(Object.keys(depart).sort()).toEqual(["w1", "w2"]);
    }
  });
});

describe("contrôles d'après commande", () => {
  it("hachures, solides, axes et cotes dont la source manque perdent leur lien ; un objet verrouillé ne suit pas", () => {
    const e = avec(base(),
      objet("h", "esquisse", { forme: "hachure", points: carre, ferme: true, sourceId: "absent" }),
      objet("hv", "esquisse", { forme: "hachure", points: carre, ferme: true, sourceId: "absent" }, { verrouille: true }),
      objet("s", "solide", { contour: carre, trous: [], sourceId: "absent" }),
      objet("a", "esquisse", { forme: "construction", points: carre.slice(0, 2), ferme: false, axeDe: { sourceId: "absent", angle: 0, debord: 0 } }),
      objet("c", "cotation", { a: pt(0, 0), b: pt(1, 0), externe: { referenceId: "absente", a: pt(0, 0), b: pt(1, 0), revisionSource: 1 } }));
    const r = appliquerLot(e, lot([mur("w3", 9)]));
    expect(r.effets.modifies).toEqual(["h", "s", "a", "c"]);
    expect(["h", "s"].map((id) => "sourceId" in r.etat.objets[id]!.params)).toEqual([false, false]);
    expect("axeDe" in r.etat.objets["a"]!.params || "externe" in r.etat.objets["c"]!.params).toBe(false);
    expect(r.etat.objets["hv"]).toBe(e.objets["hv"]);
  });

  it("liaison, support, soudure, assemblage, armature, coulage et assemblage bois dont une pièce manque : un problème chacun, une seule fois", () => {
    const e = avec(base(),
      objet("li", "liaison", { a: "absent", b: "w1" }), objet("su", "support-reseau", { porteId: "absent" }),
      objet("so", "soudure", { a: "w1", b: "absent" }), objet("as", "assemblage-structurel", { elements: ["w1", "absent"] }),
      objet("ar", "armature", { hoteId: "absent" }), objet("co", "coulage", { nom: "C1", elements: ["absent"] }),
      objet("bo", "assemblage-bois", { a: "w1", b: "absent" }), objet("ok", "assemblage-bois", { a: "w1", b: "w2" }));
    const r = appliquerLot(e, lot([mur("w3", 9), mur("w4", 12)]));
    expect(problemes(r.etat)).toEqual(["li", "so", "as", "ar", "co", "bo", "su"].map((id) => `reference-a-reparer:${id}`));
    // Une pièce supprimée par la dernière commande est vue par la même commande.
    expect(problemes(appliquerLot(r.etat, lot([{ type: "objet.supprimer", params: { id: "w2" } }], "s2")).etat)).toContain("reference-a-reparer:ok");
  });

  it("objet, groupe ou calque tenu : refus au milieu du lot, modèle de départ intact", () => {
    const e = base();
    const tenus: ModeleAtelier[] = [
      { ...e, objets: { ...e.objets, w2: { ...e.objets["w2"]!, verrouille: true } } },
      { ...e, objets: { ...e.objets, w2: { ...e.objets["w2"]!, groupeId: "g" } }, groupes: { g: { id: "g", nom: "G", verrouille: true } } },
      { ...e, objets: { ...e.objets, w2: { ...e.objets["w2"]!, calqueId: "k" } }, calques: { k: { id: "k", nom: "K", couleur: null, remplissage: null, visible: true, verrouille: false, ordre: 0, gele: true } as unknown as ModeleAtelier["calques"][string] } },
    ];
    for (const t of tenus) {
      const avant = JSON.stringify(t);
      expect(() => appliquerLot(t, lot([mur("w3", 9), { type: "objet.supprimer", params: { id: "w2" } }]))).toThrow(/commands\[1\].*(verrouill|gelé)/);
      expect(JSON.stringify(t)).toBe(avant);
    }
  });

  it("un seul lot ou une commande par lot : mêmes objets et mêmes problèmes, dans le même ordre", () => {
    const c: Commande[] = [
      { type: "objet.creer", params: { id: "src", classe: "esquisse", niveauId: "n", params: { forme: "polyligne", points: carre, ferme: true } } },
      { type: "objet.creer", params: { id: "h1", classe: "esquisse", niveauId: "n", params: { forme: "hachure", points: carre, ferme: true, motif: "horizontale", sourceId: "src" } } },
      { type: "objet.creer", params: { id: "7", classe: "esquisse", niveauId: "n", params: { forme: "hachure", points: carre, ferme: true, motif: "horizontale", sourceId: "src" } } },
      mur("w9", 20),
      { type: "transformer.deplacer", params: { dx: 2, dy: 1 }, cibles: ["src"] },
      { type: "objet.verrouiller", params: { ids: ["h1"], verrouille: true } },
      mur("w10", 24),
      { type: "objet.supprimer", params: { id: "src" } },
    ];
    const ensemble = appliquerLot(base(), lot(c)).etat;
    let un = base();
    for (const [i, x] of c.entries()) un = appliquerLot(un, lot([x], `u${i}`)).etat;
    expect(JSON.stringify(ensemble.objets)).toBe(JSON.stringify(un.objets));
    expect(ensemble.objets["h1"]!.params).toMatchObject({ sourceId: "src", points: [{ x: 2, y: 1 }, { x: 3 }, {}, {}] });
    expect("sourceId" in ensemble.objets["7"]!.params).toBe(false);
  });
});

it("les ajouts simples d'un lot, entre d'autres commandes, donnent le modèle d'une commande par lot ; le départ reste intact", () => {
  const texte = (id: string): Commande => ({ type: "texte.creer", params: { id, niveauId: "n", position: pt(0, 0), texte: id } });
  const trait = (id: string): Commande => ({ type: "esquisse.polyligne", params: { id, niveauId: "n", points: carre, ferme: true } });
  const c: Commande[] = [
    texte("t1"), trait("p1"), { type: "calque.creer", params: { id: "k", nom: "K" } }, texte("9"), texte("t2"),
    { type: "objet.creer", params: { id: "h1", classe: "esquisse", niveauId: "n", params: { forme: "hachure", points: carre, ferme: true, motif: "horizontale", sourceId: "p1" } } },
    texte("t3"), { type: "transformer.deplacer", params: { dx: 2, dy: 1 }, cibles: ["p1"] }, trait("p2"),
    { type: "groupe.creer", params: { id: "g", nom: "G", cibles: ["t1", "p2"] } }, texte("t4"),
    { type: "objet.supprimer", params: { id: "p1" } }, texte("t5"),
  ];
  const e = base();
  const avant = JSON.stringify(e);
  const r = appliquerLot(e, lot(c));
  expect(JSON.stringify(e)).toBe(avant);
  let un = base();
  for (const [i, x] of c.entries()) un = appliquerLot(un, lot([x], `u${i}`)).etat;
  expect(JSON.stringify(r.etat)).toBe(JSON.stringify(un));
  expect(JSON.stringify(appliquerLot(r.etat, lot([r.inverse], "retour")).etat.objets)).toBe(JSON.stringify(e.objets));
  // Un refus après des ajouts simples ne laisse rien dans le modèle de départ.
  expect(() => appliquerLot(e, lot([texte("t1"), texte("t2"), texte("t1")]))).toThrow(/commands\[2\].*déjà utilisé/);
  expect(JSON.stringify(e)).toBe(avant);
});

describe("rangement des objets suivis", () => {
  it("un ajout donne le même rangement qu'une relecture, identifiants entiers compris", () => {
    let objets = base().objets;
    objetsSuivis(objets);
    for (const [i, id] of ["b", "12", "a", "3", "z"].entries()) {
      objets = avecObjetAjoute(objets, i % 2 ? objet(id, "zone", { nom: id, contour: carre }) : objet(id, "liaison", { a: "w1", b: "w2" }, { verrouille: true }));
      expect(objetsSuivis(objets)).toEqual(objetsSuivis({ ...objets }));
    }
    expect(objetsSuivis(objets).zones.map((o) => o.id)).toEqual(["3", "12"]);
  });

  it("un ajout sans objet suivi ne relit pas la table", () => {
    const objets = base().objets;
    expect(objetsSuivis(avecObjetAjoute(objets, objet("w5", "mur", {})))).toBe(objetsSuivis(objets));
  });

  it("une table changée entre deux lots est relue", () => {
    const objets = { ...base().objets };
    expect(objetsSuivis(objets).verrouilles).toHaveLength(0);
    (objets["w1"] as { verrouille?: true }).verrouille = true;
    relireSuivis(objets);
    expect(objetsSuivis(objets).verrouilles.map((o) => o.id)).toEqual(["w1"]);
  });
});

it("un lot s'applique par étapes ; abandonné en route, il ne rend aucun modèle", () => {
  const e = base();
  const avant = JSON.stringify(e);
  const etapes = etapesLot(e, lot([mur("w3", 9), mur("w4", 12)]));
  expect(etapes.next()).toEqual({ done: false, value: undefined });
  etapes.return(undefined as never);
  expect(etapes.next().done).toBe(true);
  expect(JSON.stringify(e)).toBe(avant);
});
