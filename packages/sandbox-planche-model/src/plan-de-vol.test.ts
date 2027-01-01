/**
 * Cas 4, lot C2, volet P, étape 1 : plan de vol de la présentation 3D (« C2 Note 1 », accord du 29.11.2026, 22 h 31).
 * Plan calculé depuis le modèle (arrivée, porte d'entrée, locaux par niveau, passage d'étage, vue d'ensemble), scènes
 * sautées et motifs, progression et caméra, réglages du brouillon, enregistrement en un pas, aller-retour du delta.
 */
import { describe, expect, it } from "vitest";
import { poserBaie, type SaisieBaie } from "./baies.js";
import { appliquerDeltaPlanche, differencePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { type Modele, ajouterRectangle, modeleVide } from "./geometrie-libre.js";
import { creerLocal } from "./locaux.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
import {
  AVERTISSEMENT_SCENES,
  HAUTEUR_YEUX,
  PART_MINIMALE,
  accepterPlanDeVol,
  amortir,
  cameraALaProgression,
  deplacerStation,
  estPlanDeVol,
  instantsDesStations,
  plagesDuPlan,
  planALaProgression,
  planDeVolDe,
  plansOrphelins,
  poserTextePlan,
  progressionVoisine,
  proposerPlanDeVol,
  reglerSeparation,
  trajectoire,
  viserStation,
} from "./plan-de-vol.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const nouvelles = (avant: Modele, apres: Modele) => Object.keys(apres.racine.faces).filter((f) => !avant.racine.faces[f]);
function local(m: Modele, numero: string, nom: string, x: number, y: number, l: number, p: number, z: number): Modele {
  const r = ajouterRectangle(m, v3(x, y, z), v3(l, 0, 0), v3(0, p, 0)).modele;
  return ok(creerLocal(r, nouvelles(m, r)[0]!, { numero, nom })).modele;
}
const porte: SaisieBaie = { genre: "porte", distance: 1, largeur: 0.9, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" };

/** Maison d'essai : RDC (Entrée, Séjour) et R+1 (Chambre), mur sud 12 m en y = 0 avec une porte. */
function maison(portes = 1): Modele {
  let m = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele;
  m = ok(ajouterNiveau(m, { nom: "R+1", altitude: 3, hauteur: 3 })).modele;
  m = local(m, "0.02", "Séjour", 3, 0, 9, 5, 0);
  m = local(m, "0.01", "Entrée", 0, 0, 3, 5, 0);
  m = local(m, "1.01", "Chambre", 0, 0, 6, 5, 3);
  const w = ok(poserMurs(m, [[v3(0, 0, 0), v3(12, 0, 0)]], { epaisseur: 0.2, hauteur: 2.8, reference: "axe" }));
  m = w.modele;
  for (let i = 0; i < portes; i++) m = ok(poserBaie(m, w.ids[0]!, { ...porte, distance: 1 + i * 3 })).modele;
  return m;
}

describe("plan de vol : proposition calculée depuis le modèle", () => {
  it("arrivée, entrée, locaux du RDC dans l'ordre des numéros, passage au R+1, chambre, vue d'ensemble", () => {
    const m = maison();
    const { plan, sautes } = proposerPlanDeVol(m);
    const locaux = m.annotations!.locaux!;
    const noms = plan.plans.map((p) => (p.nature === "local" ? locaux[p.ref!]!.nom : p.nature === "niveau" ? m.annotations!.niveaux![p.ref!]!.nom : p.nature));
    expect(noms).toEqual(["arrivee", "entree", "Entrée", "Séjour", "R+1", "Chambre", "ensemble"]);
    expect(sautes).toEqual([]);
  });

  it("caméra d'un local : dans la pièce, à hauteur des yeux, visée à travers le centre", () => {
    const { plan } = proposerPlanDeVol(maison());
    const sejour = plan.plans[3]!;
    expect(sejour.position.x).toBeGreaterThan(3);
    expect(sejour.position.x).toBeLessThan(12);
    expect(sejour.position.y).toBeGreaterThan(0);
    expect(sejour.position.y).toBeLessThan(5);
    expect(sejour.position.z).toBeCloseTo(HAUTEUR_YEUX, 9);
    // La visée est le symétrique de la station par le centre (7,5 ; 2,5).
    expect(sejour.position.x + sejour.cible.x).toBeCloseTo(15, 9);
    expect(sejour.position.y + sejour.cible.y).toBeCloseTo(5, 9);
    const chambre = plan.plans[5]!;
    expect(chambre.position.z).toBeCloseTo(3 + HAUTEUR_YEUX, 9);
  });

  it("entrée : devant la porte, côté extérieur (loin du centre du dessin), visée sur la porte", () => {
    const { plan } = proposerPlanDeVol(maison());
    const e = plan.plans[1]!;
    expect(e.entree).toBeDefined();
    expect(e.position.y).toBeLessThan(-5);
    expect(e.cible.x).toBeCloseTo(1.45, 6);
    expect(e.cible.y).toBeCloseTo(0, 6);
  });

  it("sans porte ou avec plusieurs portes : l'entrée est sautée et dite ; une porte désignée est retenue", () => {
    expect(proposerPlanDeVol(maison(0)).sautes).toEqual([{ nature: "entree", motif: "sans-porte" }]);
    const m = maison(2);
    const r = proposerPlanDeVol(m);
    expect(r.sautes).toEqual([{ nature: "entree", motif: "plusieurs-portes" }]);
    expect(r.plan.plans.some((p) => p.nature === "entree")).toBe(false);
    const w = Object.values(m.annotations!.murs!)[0]!;
    const deuxieme = w.baies![1]!;
    const d = proposerPlanDeVol(m, { entree: { mur: w.id, baie: deuxieme.id } });
    expect(d.sautes).toEqual([]);
    expect(d.plan.plans[1]!.cible.x).toBeCloseTo(4.45, 6);
  });

  it("local au contour ouvert : scène sautée et listée avec son motif, jamais inventée", () => {
    let m = maison();
    const id = Object.values(m.annotations!.locaux!).find((l) => l.nom === "Chambre")!.id;
    const l = m.annotations!.locaux![id]!;
    m = { ...m, annotations: { ...m.annotations!, locaux: { ...m.annotations!.locaux!, [id]: { ...l, face: "f99999" } } } };
    const r = proposerPlanDeVol(m);
    expect(r.sautes).toEqual([{ nature: "local", ref: id, motif: "contour-ouvert" }]);
    // Plus de local au R+1 : pas de passage d'étage.
    expect(r.plan.plans.map((p) => p.nature)).toEqual(["arrivee", "entree", "local", "local", "ensemble"]);
  });

  it("modèle vide : aucun plan", () => {
    expect(proposerPlanDeVol(modeleVide()).plan.plans).toEqual([]);
  });

  it("au-delà de 20 scènes : le seuil d'avertissement est celui de la décision du 29.11.2026", () => {
    expect(AVERTISSEMENT_SCENES).toBe(20);
  });
});

describe("plan de vol : progression et caméra", () => {
  const { plan } = proposerPlanDeVol(maison());

  it("plages contiguës de 0 à 1, proportionnelles aux durées", () => {
    const p = plagesDuPlan(plan);
    expect(p[0]!.debut).toBe(0);
    expect(p[p.length - 1]!.fin).toBeCloseTo(1, 12);
    for (let i = 1; i < p.length; i++) expect(p[i]!.debut).toBeCloseTo(p[i - 1]!.fin, 12);
    const total = plan.plans.reduce((s, x) => s + x.duree, 0);
    expect(p[0]!.fin - p[0]!.debut).toBeCloseTo(plan.plans[0]!.duree / total, 12);
  });

  it("la caméra passe exactement par chaque station à son instant ; départ et arrivée aux extrémités", () => {
    const k = instantsDesStations(plan);
    expect(k[0]).toBe(0);
    expect(k[k.length - 1]).toBe(1);
    k.forEach((t, i) => {
      const c = cameraALaProgression(plan, t)!;
      expect(c.position.x).toBeCloseTo(plan.plans[i]!.position.x, 9);
      expect(c.position.y).toBeCloseTo(plan.plans[i]!.position.y, 9);
      expect(c.position.z).toBeCloseTo(plan.plans[i]!.position.z, 9);
      expect(c.cible.x).toBeCloseTo(plan.plans[i]!.cible.x, 9);
    });
    expect(planALaProgression(plan, 0)).toBe(0);
    expect(planALaProgression(plan, 1)).toBe(plan.plans.length - 1);
  });

  it("mouvement continu : pas de saut entre deux instants voisins", () => {
    let avant = cameraALaProgression(plan, 0)!.position;
    for (let i = 1; i <= 400; i++) {
      const c = cameraALaProgression(plan, i / 400)!.position;
      expect(Math.hypot(c.x - avant.x, c.y - avant.y, c.z - avant.z)).toBeLessThan(2);
      avant = c;
    }
    expect(trajectoire(plan).length).toBe((plan.plans.length - 1) * 24 + 1);
  });

  it("entre deux stations : jamais plus bas que la plus basse ni plus haut que la plus haute, à l'écran comme sur le tracé", () => {
    const k = instantsDesStations(plan);
    const pas = 40;
    const trace = trajectoire(plan, pas);
    plan.plans.slice(1).forEach((b, i) => {
      const a = plan.plans[i]!;
      for (let j = 0; j <= pas; j++)
        for (const p of [cameraALaProgression(plan, k[i]! + ((k[i + 1]! - k[i]!) * j) / pas)!.position, trace[i * pas + j]!]) {
          expect(p.z).toBeGreaterThanOrEqual(Math.min(a.position.z, b.position.z) - 1e-9);
          expect(p.z).toBeLessThanOrEqual(Math.max(a.position.z, b.position.z) + 1e-9);
        }
    });
  });

  it("entre deux pièces d'un même étage, encadrées de vues lointaines : la caméra reste à hauteur des yeux, près du trajet", () => {
    const loin = { nature: "niveau" as const, position: v3(4, -60, 90), cible: v3(4, 2, 0), duree: 1.5 };
    const piece = (x: number) => ({ nature: "local" as const, position: v3(x, 2, 1.55), cible: v3(x, 4, 1.1), duree: 1 });
    const vol = { champDeVision: 50, plans: [loin, piece(0), piece(8), loin] };
    const k = instantsDesStations(vol);
    for (let j = 0; j <= 60; j++) {
      const p = cameraALaProgression(vol, k[1]! + ((k[2]! - k[1]!) * j) / 60)!.position;
      expect(p.z).toBeCloseTo(1.55, 12); // aucune dalle traversée
      expect(Math.abs(p.y - 2)).toBeLessThanOrEqual(8 / 4 + 1e-9);
      expect(p.x).toBeGreaterThan(-8 / 4);
      expect(p.x).toBeLessThan(8 + 8 / 4);
    }
  });

  it("précédent / suivant : d'une station à l'autre ; bornes 0 et 1", () => {
    const k = instantsDesStations(plan);
    expect(progressionVoisine(plan, 0, 1)).toBeCloseTo(k[1]!, 12);
    expect(progressionVoisine(plan, k[1]!, 1)).toBeCloseTo(k[2]!, 12);
    expect(progressionVoisine(plan, k[2]!, -1)).toBeCloseTo(k[1]!, 12);
    expect(progressionVoisine(plan, 0, -1)).toBe(0);
    expect(progressionVoisine(plan, 1, 1)).toBe(1);
  });

  it("lissage : la valeur rejoint la visée, indépendamment de la cadence", () => {
    expect(amortir(0, 1, 0)).toBe(0);
    expect(amortir(0, 1, 10)).toBeCloseTo(1, 9);
    // Deux pas de 1/60 s valent un pas de 1/30 s.
    expect(amortir(amortir(0, 1, 1 / 60), 1, 1 / 60)).toBeCloseTo(amortir(0, 1, 1 / 30), 12);
  });
});

describe("plan de vol : réglages et enregistrement", () => {
  const m = maison();
  const { plan } = proposerPlanDeVol(m);

  it("déplacer une station : la visée suit ; viser : seule la visée change", () => {
    const p = deplacerStation(plan, 3, v3(5, 1, 1.55));
    const d = { x: 5 - plan.plans[3]!.position.x, y: 1 - plan.plans[3]!.position.y };
    expect(p.plans[3]!.cible.x).toBeCloseTo(plan.plans[3]!.cible.x + d.x, 12);
    expect(p.plans[2]).toBe(plan.plans[2]);
    const q = viserStation(p, 3, v3(9, 4, 1.1));
    expect(q.plans[3]!.position).toEqual(p.plans[3]!.position);
    expect(q.plans[3]!.cible).toEqual(v3(9, 4, 1.1));
  });

  it("séparation de la frise : deux durées changent, le reste et le total non ; part minimale tenue", () => {
    const avant = plagesDuPlan(plan);
    const p = reglerSeparation(plan, 3, avant[3]!.debut + 0.05);
    const apres = plagesDuPlan(p);
    expect(apres[3]!.debut).toBeCloseTo(avant[3]!.debut + 0.05, 12);
    expect(apres[2]!.debut).toBeCloseTo(avant[2]!.debut, 12);
    expect(apres[4]!.debut).toBeCloseTo(avant[4]!.debut, 12);
    const serre = plagesDuPlan(reglerSeparation(plan, 3, 0));
    expect(serre[2]!.fin - serre[2]!.debut).toBeCloseTo(PART_MINIMALE, 12);
    expect(reglerSeparation(plan, 0, 0.5)).toBe(plan);
  });

  it("texte libre : court, facultatif, retiré s'il est vide", () => {
    const p = poserTextePlan(plan, 3, "  Grande baie plein sud  ");
    expect(p.plans[3]!.texte).toBe("Grande baie plein sud");
    expect("texte" in poserTextePlan(p, 3, " ").plans[3]!).toBe(false);
    expect(poserTextePlan(plan, 3, "x".repeat(400)).plans[3]!.texte!.length).toBe(280);
  });

  it("accepter : un pas, relu tel quel ; delta aller-retour ; plan vide = retiré", () => {
    const m2 = accepterPlanDeVol(m, plan);
    expect(planDeVolDe(m2)).toEqual(plan);
    expect(planDeVolDe(m)).toBeNull();
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(m2)));
    expect(relu && planDeVolDe(relu)).toEqual(plan);
    const d = differencePlanche(m, m2)!;
    expect(estDeltaPlanche(JSON.parse(JSON.stringify(d)))).toBe(true);
    expect(planDeVolDe(appliquerDeltaPlanche(m, d))).toEqual(plan);
    const retire = accepterPlanDeVol(m2, { ...plan, plans: [] });
    expect(planDeVolDe(retire)).toBeNull();
    expect(planDeVolDe(appliquerDeltaPlanche(m2, differencePlanche(m2, retire)!))).toBeNull();
  });

  it("lecture validée : un plan mal formé est refusé", () => {
    expect(estPlanDeVol(plan)).toBe(true);
    expect(estPlanDeVol({ ...plan, champDeVision: 0 })).toBe(false);
    expect(estPlanDeVol({ ...plan, plans: [{ ...plan.plans[0]!, duree: -1 }] })).toBe(false);
    expect(estPlanDeVol({ ...plan, plans: [{ ...plan.plans[0]!, nature: "autre" }] })).toBe(false);
  });

  it("objet disparu : le plan est signalé orphelin, jamais corrigé seul", () => {
    const id = plan.plans[3]!.ref!;
    const { [id]: _parti, ...reste } = m.annotations!.locaux!;
    const sans = { ...m, annotations: { ...m.annotations!, locaux: reste } };
    expect(plansOrphelins(sans, plan)).toEqual([3]);
    expect(plansOrphelins(m, plan)).toEqual([]);
  });
});
