/** Lots AP-1 et AP-2 : lecture sans position du terrain, relecture stricte, contrôle, changements décochés, essais. */
import { describe, expect, it } from "vitest";
import {
  accepterPresentation, changementsPresentation, lireDemandePresentation, presentationPourAgent, restreindrePresentation, simulerPresentationAgent,
} from "./agents-presentation.js";
import { creerFilePropositionsAgents } from "./agents-propositions-pont.js";
import { type Modele, ajouterRectangle, modeleVide } from "./geometrie-libre.js";
import { creerLocal } from "./locaux.js";
import { ajouterNiveau } from "./niveaux.js";
import { accepterPlanDeVol, planDeVolDe, proposerPlanDeVol } from "./plan-de-vol.js";
import { add, v3, type Vec3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
/** Séjour de 9 × 5 m et entrée de 3 × 5 m, posés en `o` ; coordonnées fictives. */
function maison(o: Vec3 = v3(0, 0, 0)): Modele {
  let m = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: o.z, hauteur: 3 })).modele;
  for (const [numero, nom, x, l] of [["2", "Séjour", 3, 9], ["1", "Entrée", 0, 3]] as const) {
    const r = ajouterRectangle(m, add(o, v3(x, 0, 0)), v3(l, 0, 0), v3(0, 5, 0)).modele;
    m = ok(creerLocal(r, Object.keys(r.racine.faces).find((f) => !m.racine.faces[f])!, { numero, nom })).modele;
  }
  if (o.x === 0) return accepterPlanDeVol(m, proposerPlanDeVol(m).plan);
  // Même plan de vol, déplacé avec le dessin.
  const pv = planDeVolDe(maison())!;
  return accepterPlanDeVol(m, { ...pv, plans: pv.plans.map((p) => ({ ...p, position: add(p.position, o), cible: add(p.cible, o) })) });
}
const lot = (o: object = {}) => ({ versionBase: 1, demande: "Plus calme", plans: [{ plan: 1, duree: 9 }], ...o });

describe("ce que l'assistant lit", () => {
  it("ne livre aucune position du terrain : ni emplacement, ni coordonnées du pays, ni altitude", () => {
    const loin = v3(512345.678, 298765.432, 777.25);
    const m = maison(loin);
    const avec = { ...m, annotations: { ...m.annotations, emplacement: { latitude: 12.3456789, longitude: -45.6789012, altitude: 777.25, adresse: "1 rue Fictive" } } } as unknown as Modele;
    const lu = presentationPourAgent(avec), texte = JSON.stringify(lu);
    for (const interdit of ["12.3456", "45.678", "777", "51234", "29876", "Fictive", "emplacement", "latitude", "altitude", "adresse"]) expect(texte).not.toContain(interdit);
    // Le même dessin posé ailleurs donne la même lecture.
    expect(lu.plans.map((p) => [p.position, p.cible])).toEqual(presentationPourAgent(maison()).plans.map((p) => [p.position, p.cible]));
    expect(lu.plans[0]!.cible).toEqual(v3(0, 0, 0));
    expect(lu.chiffres.locaux.lignes.map((l) => [l.nom, l.surface])).toEqual(expect.arrayContaining([["Séjour", 45], ["Entrée", 15]]));
  });
  it("un dessin sans plan accepté est dit, sans plan inventé", () => {
    expect(presentationPourAgent(modeleVide())).toMatchObject({ planAccepte: false, plans: [] });
  });
});

describe("ce que l'assistant propose", () => {
  it("remet une station lue à sa place dans le dessin", () => {
    const m = maison(v3(1000, 2000, 50)), lue = presentationPourAgent(m).plans[1]!;
    const a = ok(simulerPresentationAgent(m, 1, lot({ plans: [{ plan: 1, position: { ...lue.position, x: lue.position.x + 1 } }] })));
    const avant = planDeVolDe(m)!.plans[1]!.position, p = a.demande.presentation.plans[0]!.position!;
    expect(p.x).toBeCloseTo(avant.x + 1, 3);
    expect(p.y).toBeCloseTo(avant.y, 3);
    expect(p.z).toBeCloseTo(avant.z, 3);
  });
  it("refuse un nombre inventé, un plan inconnu, une version dépassée et une proposition sans effet", () => {
    const m = maison();
    expect(simulerPresentationAgent(m, 1, lot({ plans: [{ plan: 1, texte: "Séjour de 70 m²" }] }))).toMatchObject({ raison: "refusee", problemes: [{ motif: "texte-valeur", detail: "70 m²" }] });
    expect(simulerPresentationAgent(m, 1, lot({ plans: [{ plan: 99, duree: 2 }] }))).toMatchObject({ raison: "refusee", problemes: [{ motif: "plan-inconnu" }] });
    expect(simulerPresentationAgent(m, 2, lot())).toEqual({ ok: false, raison: "perimee" });
    expect(simulerPresentationAgent(m, 1, lot({ plans: [] }))).toMatchObject({ problemes: [{ motif: "vide" }] });
    expect(simulerPresentationAgent(m, 1, lot({ plans: [{ plan: 1, texte: "Séjour de 45 m²" }] })).ok).toBe(true);
  });
  it("relit champ par champ : clé inconnue, essai déclaré, nombre démesuré, caractère caché", () => {
    expect(lireDemandePresentation(lot())).not.toBeNull();
    for (const x of [
      lot({ essai: 1 }), lot({ script: "x" }), lot({ plans: [{ plan: 1, duree: 2, ref: "o1" }] }), lot({ plans: [{ plan: 1, duree: 1e300 }] }), lot({ plans: [{ plan: -1, duree: 1 }] }),
      lot({ plans: [{ plan: 1, position: { x: 1e9, y: 0, z: 0 } }] }), lot({ plans: [{ plan: 1, cible: { x: 1, y: 0, z: 0, w: 1 } }] }), lot({ plans: "x" }),
      lot({ demande: "Calme\u202eesrevni" }), lot({ demande: "Ca\u200blme" }), lot({ plans: [{ plan: 1, texte: "a\u0000b" }] }), lot({ hypotheses: ["\u2066x"] }), lot({ hypotheses: Array(6).fill("x") }),
      lot({ ambiance: { feu: true } }), lot({ ambiance: { son: "oui" } }), JSON.parse('{"versionBase":1,"demande":"x","plans":[],"__proto__":{"a":1}}'), null, [],
    ]) expect(lireDemandePresentation(x), JSON.stringify(x)).toBeNull();
    expect(lireDemandePresentation(lot({ demande: "Ligne 1\nLigne 2, <b>gras</b>" }))!.presentation.demande).toBe("Ligne 1\nLigne 2, <b>gras</b>");
  });
});

describe("changements décochés", () => {
  const m = maison();
  const cible = planDeVolDe(m)!.plans[1]!.cible;
  const p = ok(simulerPresentationAgent(m, 1, lot({ plans: [{ plan: 1, duree: 9, texte: "Séjour de 45 m²" }], ambiance: { halo: false } }))).demande.presentation;
  const complete = { ...p, plans: [{ ...p.plans[0]!, cible: add(cible, v3(1, 0, 0)) }] };
  it("une ligne par changement réel ; écarter une ligne laisse les autres", () => {
    expect(changementsPresentation(m, complete).map((c) => c.cle)).toEqual(["plan:1:duree", "plan:1:visee", "plan:1:texte", "ambiance:halo"]);
    const r = restreindrePresentation(complete, ["plan:1:texte", "ambiance:halo"]);
    expect(changementsPresentation(m, r).map((c) => c.cle)).toEqual(["plan:1:duree", "plan:1:visee"]);
    const a = accepterPresentation(m, complete, ["plan:1:texte"])!;
    expect(planDeVolDe(a.modele)!.plans[1]).toMatchObject({ duree: 9 });
    expect(planDeVolDe(a.modele)!.plans[1]!.texte).toBeUndefined();
    expect(planDeVolDe(a.modele)!.plans[0]).toEqual(planDeVolDe(m)!.plans[0]);
  });
  it("tout écarter, ou écarter ce qui n'a pas été proposé, n'est pas un accord", () => {
    expect(accepterPresentation(m, complete, changementsPresentation(m, complete).map((c) => c.cle))).toBeNull();
    expect(accepterPresentation(m, complete, ["plan:0:duree"])).toBeNull();
  });
});

describe("ce que la personne lit", () => {
  const m = maison(), pv = planDeVolDe(m)!.plans[1]!;
  it("dit de combien un point de vue ou une visée se déplace", () => {
    const lire = (x: object) => changementsPresentation(m, { demande: "x", essai: 1, plans: [{ plan: 1, ...x }] }).map((c) => [c.genre, "distance" in c ? Number(c.distance.toFixed(6)) : null]);
    expect(lire({ position: add(pv.position, v3(3, 4, 0)) })).toEqual([["station", 5]]);
    expect(lire({ cible: add(pv.cible, v3(0, 0, 2)) })).toEqual([["visee", 2]]);
    expect(lire({ position: add(pv.position, v3(1e6, 0, 0)) })).toEqual([["station", 1e6]]);
  });
  it("refuse un texte qui ne se voit pas ou qui déborde de sa ligne ; garde les accents ordinaires", () => {
    for (const texte of ["\u3164", "\u2800\u2800", "Sé\u115fjour", "a\ufe0f", "a" + "\u0301".repeat(12), "\u0301\u0301"]) {
      expect(lireDemandePresentation(lot({ plans: [{ plan: 1, texte }] })), JSON.stringify(texte)).toBeNull();
      expect(lireDemandePresentation(lot({ demande: texte })), JSON.stringify(texte)).toBeNull();
    }
    for (const texte of ["Séjour clair", "Se\u0301jour", "Tiê\u0301ng Việt", "صالون", "客厅", ""]) expect(lireDemandePresentation(lot({ plans: [{ plan: 1, texte }] })), texte).not.toBeNull();
  });
  it("l'altitude d'un niveau n'est pas une valeur citable : rien ne la distingue d'un nombre inventé", () => {
    const haut = maison(v3(0, 0, 612.35));
    for (const texte of ["Niveau à 612,35 m", "Niveau à 612,36 m"]) expect(simulerPresentationAgent(haut, 1, lot({ plans: [{ plan: 1, texte }] }))).toMatchObject({ ok: false, raison: "refusee", problemes: [{ motif: "texte-valeur" }] });
  });
});

describe("file des présentations", () => {
  const k = { compte: "a", jeton: "j1", planche: "p1" };
  const file = () => { let i = 0; return creerFilePropositionsAgents<{ v: number }, null>({ maintenant: () => 0, id: () => String(++i), programmer: () => {} }); };
  const depot = (f: ReturnType<typeof file>, v = 1) => f.remplacer({ ...k, empreinte: "e", nomJeton: "A", base: "b", demande: { v }, bilan: null });
  it("un essai remplace le précédent ; le compte repart après une décision ou sur une autre version", () => {
    const f = file();
    const un = depot(f), deux = depot(f), trois = depot(f);
    if (!un || !deux || !trois) throw new Error("dépôt refusé");
    expect(f.lister("a", "p1").map((x) => x.id)).toEqual([trois.id]);
    expect(f.statut(k, un.id)).toBe("perimee");
    expect(f.reserver("a", "p1", deux.id, "e")).toBeNull();
    expect(f.essais(k, (d) => d.v === 1)).toBe(3);
    expect(f.essais(k, (d) => d.v === 2)).toBe(0);
    expect(f.essais({ ...k, jeton: "j2" }, () => true)).toBe(0);
    f.reserver("a", "p1", trois.id, "e")!.fermer("refusee");
    expect(f.essais(k, (d) => d.v === 1)).toBe(0);
  });
  it("jamais remplacée pendant l'accord ni avant la réconciliation ; retirée avec le jeton", () => {
    const f = file(), p = depot(f);
    if (!p) throw new Error("dépôt refusé");
    const r = f.reserver("a", "p1", p.id, "e")!;
    expect(depot(f)).toBeNull();
    r.fermer("indeterminee");
    expect(depot(f)).toBeNull();
    expect(f.lister("a", "p1").map((x) => x.id)).toEqual([p.id]);
    const g = file(), q = depot(g);
    if (!q) throw new Error("dépôt refusé");
    g.revoquer("a", "j1");
    expect(g.lister("a", "p1")).toEqual([]);
    expect(g.reserver("a", "p1", q.id, "e")).toBeNull();
  });
  it("un dépôt refusé ne fait pas perdre le précédent", () => {
    const f = file(), p = depot(f);
    if (!p) throw new Error("dépôt refusé");
    for (const planche of ["p2", "p3", "p4"]) expect(f.ajouter({ ...k, planche, empreinte: "e", nomJeton: "A", base: "b", demande: { v: 1 }, bilan: null })).not.toBeNull();
    // Limite du compte atteinte : un autre jeton n'entre plus, le même jeton remplace son essai.
    expect(f.remplacer({ ...k, jeton: "j2", empreinte: "e", nomJeton: "B", base: "b", demande: { v: 1 }, bilan: null })).toBeNull();
    expect(f.lister("a", "p1").map((x) => x.id)).toEqual([p.id]);
    const suivante = depot(f);
    if (!suivante) throw new Error("remplacement refusé");
    expect(f.lister("a", "p1").map((x) => x.id)).toEqual([suivante.id]);
    let n = 0;
    const g = creerFilePropositionsAgents<{ v: number }, null>({ maintenant: () => 0, id: () => (n++ < 2 ? "1" : "2"), programmer: () => {} }), q = depot(g);
    expect(q).not.toBeNull();
    expect(depot(g)).toBeNull();
    expect(g.statut(k, "1")).toBe("attente");
  });
});
