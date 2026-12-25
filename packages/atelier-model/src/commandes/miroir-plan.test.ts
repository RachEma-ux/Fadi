/** Miroir par un plan (X-071) : le volume dessiné est l'image exacte de l'original, ou l'objet est refusé avec sa raison. */
import { describe, expect, it } from "vitest";
import { BORNE_COORDONNEE } from "../bornes.js";
import { volumeMaillage, type V3 } from "../geometrie-3d.js";
import { modeleVide, type ModeleAtelier, type Occurrence } from "../modele.js";
import { maillageObjet } from "../projection/maillage.js";
import { m, pt } from "../unites.js";
import type { Commande } from "./base.js";
import { appliquerLot, CONTRAT_COMMANDES } from "./index.js";
import { analyserMiroirPlan, planDeSymetrie, type PlanMiroir } from "./miroir-plan.js";

let n = 0;
const lot = (etat: ModeleAtelier, ...commands: Commande[]) => appliquerLot(etat, { requestId: `mp${++n}`, baseRevision: 0, contract: CONTRAT_COMMANDES, label: "essai", commands });
const carre = (x: number, y: number, c: number) => [pt(x, y), pt(x + c, y), pt(x + c, y + c), pt(x, y + c)];
const pose = { niveauId: "n1", contour: carre(1, 2, 3), trous: [] };
// Le niveau n'est pas à zéro : l'altitude saisie est celle du projet, pas celle du niveau.
const depart = lot(modeleVide(), { type: "niveau.creer", params: { id: "n1", nom: "R+1", elevation: 3, hauteur: 3 } }, ...["structure", "timber", "mep"].map((nom) => ({ type: "ontologie.activer", params: { nom } }))).etat;
const section = (forme: string) => ({ forme, largeur: m(0.1), hauteur: m(0.2), epaisseur: m(0.01), epaisseurAile: m(0.015) });
const poutre = (forme: string, rotation = 0): Commande => ({ type: "poutre.creer", params: { id: "o", niveauId: "n1", a: pt(0, 1), b: pt(4, 3), za: 1, zb: 2.2, section: section(forme), rotation: { value: rotation, unit: "deg" }, materiau: "acier" } });
const surface: Commande = { type: "surfaceLibre.creer", params: { id: "o", niveauId: "n1", niveaux: 0, ferme: true, sommets: [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0], [0.5, 1, 2]].map(([x, y, z]) => ({ x, y, z })), faces: [[3, 2, 1, 0], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]] } };
const reseau = (forme: "circulaire" | "rectangulaire"): Commande => ({ type: "segmentReseau.creer", params: { id: "o", niveauId: "n1", systeme: "gaine", sommets: [{ x: 0, y: 0, z: 1 }, { x: 3, y: 1, z: 1 }, { x: 3, y: 1, z: 2 }], section: forme === "circulaire" ? { forme, diametre: m(0.2), epaisseur: null } : { forme, largeur: m(0.4), hauteur: m(0.2) } } });
const importe: Commande = { type: "objetImporte.creer", params: { id: "o", niveauId: "n1", ifcClasse: "IfcBeam", globalId: "g", maillage: { positions: [0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 3], indices: [0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3] }, empreinte: [pt(0, 0), pt(2, 0), pt(0, 1)] } };

const horizontal: PlanMiroir = { type: "horizontal", altitude: 4.3 };
const incline: PlanMiroir = { type: "points", points: [[0, 0, 4], [2, 0, 5], [0, 3, 3.5]] };
const miroir = (plan: PlanMiroir, copie = false, cibles = ["o"]): Commande => ({ type: "transformer.miroirPlan", params: { copie, plan: plan.type === "horizontal" ? plan : { type: "points", points: plan.points.map(([x, y, z]) => ({ x, y, z })) } }, cibles });

function reflechir(plan: PlanMiroir, positions: readonly number[]): V3[] {
  const s = planDeSymetrie(plan);
  if ("refus" in s) throw new Error(s.refus);
  const out: V3[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    const q = [positions[i]!, positions[i + 1]!, positions[i + 2]!];
    const d = 2 * q.reduce((t, v, k) => t + (v - s.point[k]!) * s.normale[k]!, 0);
    out.push(q.map((v, k) => v - d * s.normale[k]!) as V3);
  }
  return out;
}
const triplets = (p: readonly number[]) => Array.from({ length: p.length / 3 }, (_, i) => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!] as V3);
const manquants = (a: V3[], b: V3[]) => a.filter((q) => !b.some((r) => Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2]) < 1e-6));

/** Contrôle indépendant du calcul : les sommets dessinés après sont les images des sommets dessinés avant, et le volume est le même. */
function verifier(creer: Commande, plan: PlanMiroir): Occurrence {
  const avant = lot(depart, creer).etat;
  const r = lot(avant, miroir(plan));
  const [ma, mb] = [maillageObjet(avant, avant.objets["o"]!)!, maillageObjet(r.etat, r.etat.objets["o"]!)!];
  const attendus = reflechir(plan, ma.positions);
  expect(manquants(attendus, triplets(mb.positions))).toEqual([]);
  expect(manquants(triplets(mb.positions), attendus)).toEqual([]);
  // Même signe : les faces regardent toujours dehors.
  expect(volumeMaillage(mb)).toBeCloseTo(volumeMaillage(ma), 6);
  // Deux fois le même miroir ramène l'original ; l'annulation aussi.
  const retour = maillageObjet(r.etat, lot(r.etat, miroir(plan)).etat.objets["o"]!)!;
  expect(manquants(triplets(ma.positions), triplets(retour.positions))).toEqual([]);
  expect(lot(r.etat, r.inverse).etat).toEqual(avant);
  return r.etat.objets["o"] as Occurrence;
}

const PLATS: [string, Commande][] = [
  ["dalle", { type: "dalle.creer", params: { id: "o", ...pose, epaisseur: m(0.2), decalageBase: m(0.4) } }],
  ["dalle vers le bas", { type: "dalle.creer", params: { id: "o", ...pose, epaisseur: m(0.2), decalageBase: m(0.4), sens: "bas" } }],
  ["toiture plate", { type: "toiture.creer", params: { id: "o", ...pose, type: "plate", epaisseur: m(0.3), decalageBase: m(0.1) } }],
  ["solide", { type: "objet.creer", params: { id: "o", classe: "solide", niveauId: "n1", params: { contour: pose.contour, trous: [], ferme: true, hauteur: m(0.7), decalageBase: m(0.2) } } }],
  ["plafond", { type: "plafond.creer", params: { id: "o", ...pose, hauteur: m(0.8), epaisseur: m(0.05) } }],
  ["plaque", { type: "plaque.creer", params: { id: "o", ...pose, epaisseur: m(0.02), z: 0.5, materiau: "acier" } }],
  ["réservation", { type: "reservation.creer", params: { id: "o", ...pose, z: 0.5, hauteur: m(0.3) } }],
];
const LIBRES: [string, Commande][] = [["surface libre", surface], ["objet importé", importe], ["segment rond", reseau("circulaire")], ["poutre en I", poutre("I")], ["poutre en I tournée", poutre("I", 30)], ["poutre en T", poutre("T", 20)], ["poutre en U", poutre("U", -50)], ["tube", poutre("tube", 12)], ["pièce de bois", { type: "elementBois.creer", params: { id: "o", niveauId: "n1", role: "montant", a: pt(0, 0), b: pt(0, 0), za: 0, zb: 2.4, section: { largeur: m(0.045), hauteur: m(0.145) }, rotation: { value: 25, unit: "deg" } } }]];

describe("miroir par un plan", () => {
  it.each([...PLATS, ...LIBRES, ["gaine rectangulaire", reseau("rectangulaire")] as [string, Commande]])("plan horizontal : %s", (_, c) => { verifier(c, horizontal); });
  it.each(LIBRES.filter(([nom]) => nom !== "segment rond"))("plan incliné : %s", (_, c) => { verifier(c, incline); });

  it("plan incliné : l'axe d'un segment rond et l'emprise d'un objet importé suivent", () => {
    const e = lot(depart, reseau("circulaire")).etat;
    const p = (x: ModeleAtelier) => (x.objets["o"] as Occurrence<"segment-reseau">).params.sommets.flatMap((q) => [q.x, q.y, q.z + 3]);
    expect(manquants(reflechir(incline, p(e)), triplets(p(lot(e, miroir(incline)).etat)))).toEqual([]);
    const o = verifier(importe, incline) as Occurrence<"objet-importe">;
    const xs = o.params.maillage.positions.filter((_, i) => i % 3 === 0);
    expect(Math.max(...o.params.empreinte.map((q) => q.x))).toBeCloseTo(Math.max(...xs), 6);
  });

  it("trois points à la même altitude donnent le plan horizontal, dalle comprise", () => {
    const e = lot(depart, PLATS[0]![1]).etat;
    const plan: PlanMiroir = { type: "points", points: [[0, 0, 4.3], [1, 5, 4.3], [-2, 3, 4.3]] };
    expect(lot(e, miroir(plan)).etat.objets).toEqual(lot(e, miroir(horizontal)).etat.objets);
  });

  it("garder l'original : une copie symétrique naît, l'original ne bouge pas, même verrouillé", () => {
    const e = lot(depart, PLATS[0]![1], { type: "objet.verrouiller", params: { ids: ["o"], verrouille: true } }).etat;
    const r = lot(e, miroir(horizontal, true));
    expect(r.etat.objets["o"]).toBe(e.objets["o"]);
    expect(r.effets.crees).toHaveLength(1);
    const copie = r.etat.objets[r.effets.crees[0]!] as Occurrence<"dalle">;
    expect(copie.params.decalageBase.value).toBeCloseTo(2 * 1.3 - 0.6, 9);
    expect(copie.verrouille).toBeUndefined();
    expect(() => lot(e, miroir(horizontal))).toThrow(/verrouillé/);
  });

  it("un objet qui ne peut pas suivre est nommé avec sa raison, les autres restent proposés ; la commande refuse tout le lot", () => {
    const e = lot(depart, PLATS[0]![1], { type: "poteau.creer", params: { id: "p", niveauId: "n1", point: pt(0, 0), formeId: "rectangulaire", largeur: m(0.3), profondeur: m(0.3), hauteur: m(3) } }).etat;
    const plan = planDeSymetrie(horizontal);
    if ("refus" in plan) throw new Error(plan.refus);
    const b = analyserMiroirPlan(e, [e.objets["o"]!, e.objets["p"]!], plan, true);
    expect(b.images.map((o) => o.id)).toEqual(["o"]);
    expect(b.refus).toEqual([{ id: "p", raison: "Un poteau reste debout sur son niveau." }]);
    expect(() => lot(e, miroir(horizontal, true, ["o", "p"]))).toThrow(/p : Un poteau reste debout/);
  });

  it("refus motivés : section sans symétrie, gaine qui tournerait, dalle au plan incliné, dalle inclinée", () => {
    const raison = (c: Commande, plan: PlanMiroir) => () => lot(lot(depart, c).etat, miroir(plan));
    expect(raison(poutre("L"), horizontal)).toThrow(/pas d'axe de symétrie/);
    expect(raison(reseau("rectangulaire"), incline)).toThrow(/tournerait sur elle-même/);
    expect(raison(PLATS[0]![1], incline)).toThrow(/ne suit qu'un plan horizontal/);
    expect(raison({ type: "dalle.creer", params: { id: "o", ...pose, epaisseur: m(0.2), pente: { angle: { value: 10, unit: "deg" }, direction: { value: 0, unit: "deg" } } } }, horizontal)).toThrow(/inclinée/);
  });

  it("une contrainte verticale tient l'objet : refus en place, copie libre", () => {
    const e = lot(depart, PLATS[0]![1], { type: "dalle.creer", params: { id: "q", ...pose, epaisseur: m(0.1) } }, { type: "pose.ajouter", params: { genre: "pose-sur", porteId: "o", porteurId: "q" } }).etat;
    expect(() => lot(e, miroir(horizontal))).toThrow(/contrainte verticale/);
    expect(lot(e, miroir(horizontal, true)).effets.crees).toHaveLength(1);
  });

  it("plans refusés : points alignés ou confondus, plan vertical, valeur absente ou hors borne", () => {
    const refus = (p: PlanMiroir) => (planDeSymetrie(p) as { refus?: string }).refus;
    expect(refus({ type: "points", points: [[0, 0, 0], [1, 1, 1], [2, 2, 2]] })).toMatch(/alignés/);
    expect(refus({ type: "points", points: [[0, 0, 0], [0, 0, 0], [2, 2, 2]] })).toMatch(/alignés/);
    expect(refus({ type: "points", points: [[0, 0, 0], [1, 0, 0], [0, 0, 2]] })).toMatch(/vertical/);
    expect(refus({ type: "horizontal", altitude: Number.NaN })).toMatch(/renseigné/);
    expect(refus({ type: "horizontal", altitude: BORNE_COORDONNEE + 1 })).toMatch(/hors borne/);
    expect(refus(incline)).toBeUndefined();
  });

  it("borne des coordonnées : une image trop loin est refusée, altitudes sans unité et maillages compris", () => {
    for (const c of [PLATS[0]![1], PLATS[4]![1], PLATS[5]![1], surface, importe, poutre("I")]) {
      expect(() => lot(lot(depart, c).etat, miroir({ type: "horizontal", altitude: BORNE_COORDONNEE - 1 })), c.type).toThrow(/hors borne/);
    }
  });
});
