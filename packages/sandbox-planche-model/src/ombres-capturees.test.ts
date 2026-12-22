/** Famille F17 « Analyses », lot 4 : capturer l'ombre sur une face, série, ombres cumulées. */
import { describe, expect, it } from "vitest";
import { type FaceAnalyse, facesAnalyse, grilleFace } from "./analyse-solaire.js";
import { ajouterRectangle, modeleVide, type Modele } from "./geometrie-libre.js";
import { aireContourPlan } from "./analyse-solaire.js";
import { MESSAGES_REFUS_OMBRE, NOM_BALISE_OMBRES, calculerOmbre, maillagesOmbre, nomOmbre, ombresCumulees, poserOmbres, serieOmbres } from "./ombres-capturees.js";
import { boite } from "./outils/essais-modification.js";
import { maillagesPlanche } from "./representation.js";
import { type MaillageMasques, estMasque, positionSoleil, silhouetteMasques } from "./soleil-l5.js";
import { v3, type Vec3 } from "./vecteur.js";

/** Couleur d'une balise d'essai (la couleur n'entre pas dans le calcul). */
const COULEUR_ESSAI = "#808080";
const LIEU = { annee: 2026, latitude: 46.2, longitude: 6.15, nord: 0 };
const sol = (x0: number, y0: number, x1: number, y1: number, trous: Vec3[][] = []): FaceAnalyse => {
  const ext = [v3(x0, y0, 0), v3(x1, y0, 0), v3(x1, y1, 0), v3(x0, y1, 0)];
  return { cle: "sol", face: "sol", chemin: [], objet: null, exterieur: ext, trous, normale: v3(0, 0, 1), aire: aireContourPlan(ext) - trous.reduce((s, t) => s + aireContourPlan(t), 0) };
};
/** Poteau de 1 × 1 m, haut de 4 m, posé à l'origine. */
const POTEAU = () => maillagesPlanche(boite(1, 1, 4));
const soleil = (mois: number, jour: number, heure: number) => positionSoleil({ annee: 2026, mois, jour, heure, latitude: LIEU.latitude, longitude: LIEU.longitude });
/** Anneau horizontal flottant (4 × 4 m, trou de 2 × 2 m) à 3 m de haut, centré en (0, 0). */
const ANNEAU = (): MaillageMasques => {
  const O = [v3(-2, -2, 3), v3(2, -2, 3), v3(2, 2, 3), v3(-2, 2, 3)];
  const I = [v3(-1, -1, 3), v3(1, -1, 3), v3(1, 1, 3), v3(-1, 1, 3)];
  const positions = [...O, ...I].flatMap((p) => [p.x, p.y, p.z]);
  const triangles: number[] = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    triangles.push(i, j, 4 + j, i, 4 + j, 4 + i);
  }
  return { positions, triangles };
};

describe("F17, lot 4 — capturer l'ombre sur une face", () => {
  it("nom du groupe : « Ombre JJ.MM HH h MM »", () => {
    expect(nomOmbre({ mois: 6, jour: 21 }, 14)).toBe("Ombre 21.06 14 h 00");
    expect(nomOmbre({ mois: 12, jour: 3 }, 9.5)).toBe("Ombre 03.12 09 h 30");
  });

  it("poteau sur un sol : aire = empreinte balayée par le soleil (1 + |vx| + |vy|), calculée à la main, à midi et l'après-midi", () => {
    for (const heure of [12, 15.5]) {
      const s = soleil(6, 21, heure);
      const vx = (-s.direction.x * 4) / s.direction.z;
      const vy = (-s.direction.y * 4) / s.direction.z;
      const r = calculerOmbre({ face: sol(-20, -20, 20, 20), maillages: POTEAU(), lieu: LIEU, date: { mois: 6, jour: 21 }, heure });
      if (!r.ok) throw new Error(r.refus);
      expect(r.ombre.aire).toBeCloseTo(1 + Math.abs(vx) + Math.abs(vy), 6);
      expect(r.ombre.nom).toBe(nomOmbre({ mois: 6, jour: 21 }, heure));
      expect(r.ombre.conformite).toBe("non-evaluee");
      expect(r.ombre.segments.every(([a, b]) => Math.abs(a.z) < 1e-9 && Math.abs(b.z) < 1e-9)).toBe(true);
    }
  });

  it("l'ombre est coupée au bord de la face et ses trous sont déduits", () => {
    // Midi solaire du 21 juin : ombre au nord, longueur 4 / tan(h).
    const s = soleil(6, 21, 12);
    const L = (4 * Math.hypot(s.direction.x, s.direction.y)) / s.direction.z;
    const r = calculerOmbre({ face: sol(0, 1, 1, 3), maillages: POTEAU(), lieu: LIEU, date: { mois: 6, jour: 21 }, heure: 12 });
    expect(r.ok && r.ombre.aire).toBeCloseTo(L, 2);
    // Un trou de 0,5 × 0,5 m entièrement dans l'ombre.
    const trou = [v3(0.25, 1.2, 0), v3(0.25, 1.7, 0), v3(0.75, 1.7, 0), v3(0.75, 1.2, 0)];
    const r2 = calculerOmbre({ face: sol(0, 1, 1, 3, [trou]), maillages: POTEAU(), lieu: LIEU, date: { mois: 6, jour: 21 }, heure: 12 });
    expect(r2.ok && r2.ombre.aire).toBeCloseTo(L - 0.25, 2);
  });

  it("anneau flottant : ombre en anneau (12 m²), la zone éclairée du milieu n'est pas posée comme ombre", () => {
    const r = calculerOmbre({ face: sol(-20, -20, 20, 20), maillages: [ANNEAU()], lieu: LIEU, date: { mois: 6, jour: 21 }, heure: 11 });
    if (!r.ok) throw new Error(r.refus);
    expect(r.ombre.aire).toBeCloseTo(12, 6);
    const p = poserOmbres(modeleVide(), [r.ombre], 2026);
    expect(p.occurrences).toHaveLength(1);
    expect(p.occurrences[0]!.aire).toBeCloseTo(12, 6);
    const occ = p.modele.racine.occurrences[p.occurrences[0]!.occurrence]!;
    expect(p.modele.definitions[occ.definition]!.nom).toBe("Ombre 21.06 11 h 00");
    expect(p.modele.definitions[occ.definition]!.description).toContain("12,00 m²");
    expect(p.modele.definitions[occ.definition]!.description).toContain("Conformité : non évaluée");
    expect(p.modele.annotations?.balises[occ.balise!]!.nom).toBe(NOM_BALISE_OMBRES);
  });

  it("le contour capturé et la grille du socle (estMasque) disent la même chose, point par point", () => {
    const face = sol(-6, -6, 8, 10);
    const r = calculerOmbre({ face, maillages: POTEAU(), lieu: LIEU, date: { mois: 3, jour: 21 }, heure: 10 });
    if (!r.ok) throw new Error(r.refus);
    const s = soleil(3, 21, 10);
    const enroulement = (q: Vec3) => r.ombre.segments.reduce((a, [A, B]) => a + Math.atan2((A.x - q.x) * (B.y - q.y) - (A.y - q.y) * (B.x - q.x), (A.x - q.x) * (B.x - q.x) + (A.y - q.y) * (B.y - q.y)), 0);
    let accord = 0;
    const pts = grilleFace(face, 0.5).map((p) => ({ ...p.position, z: 0.001 }));
    for (const q of pts) {
      const dansContour = Math.abs(enroulement(q)) > Math.PI;
      const masque = estMasque(silhouetteMasques(q, POTEAU()), s.azimut!, s.hauteur);
      if (dansContour === masque) accord++;
    }
    // Les tranches de 2° du socle arrondissent le bord : accord sur presque tous les points.
    expect(accord / pts.length).toBeGreaterThan(0.98);
  });

  it("façade sud d'un bâtiment, ombre d'un auvent flottant : seul ce qui est devant la face porte ombre", () => {
    const m = boite(10, 6, 6);
    const sud = facesAnalyse(m).find((f) => f.normale.y < -0.99)!;
    // Auvent horizontal de 10 × 1 m à 5 m, collé à la façade : à midi l'ombre descend de 1 · tan(h) m.
    const auvent: MaillageMasques = { positions: [0, 0, 5, 10, 0, 5, 10, -1, 5, 0, -1, 5], triangles: [0, 1, 2, 0, 2, 3] };
    const s = soleil(6, 21, 12);
    const r = calculerOmbre({ face: sud, maillages: [...maillagesPlanche(m), auvent], lieu: LIEU, date: { mois: 6, jour: 21 }, heure: 12 });
    if (!r.ok) throw new Error(r.refus);
    const prof = s.direction.z / -s.direction.y;
    expect(r.ombre.aire).toBeCloseTo(10 * prof, 1);
  });

  it("ombres qui se recouvrent : l'aire est celle de la réunion, pas la somme ; 40 poteaux calculés en moins d'une seconde", () => {
    const decale = (mm: MaillageMasques, dx: number, dy: number): MaillageMasques => ({ triangles: mm.triangles, positions: mm.positions.map((v, i) => v + (i % 3 === 0 ? dx : i % 3 === 1 ? dy : 0)) });
    const s = soleil(6, 21, 12);
    const L = (4 * Math.hypot(s.direction.x, s.direction.y)) / s.direction.z;
    const deux = [...POTEAU(), ...POTEAU().map((mm) => decale(mm, 0, 1))];
    const r = calculerOmbre({ face: sol(-20, -20, 20, 20), maillages: deux, lieu: LIEU, date: { mois: 6, jour: 21 }, heure: 12 });
    expect(r.ok && r.ombre.aire).toBeCloseTo(2 + L, 4);
    const foret = Array.from({ length: 40 }, (_, k) => POTEAU().map((mm) => decale(mm, (k % 8) * 3 - 12, Math.floor(k / 8) * 3 - 8))).flat();
    const debut = performance.now();
    const r2 = calculerOmbre({ face: sol(-20, -20, 20, 20), maillages: foret, lieu: LIEU, date: { mois: 6, jour: 21 }, heure: 9 });
    expect(performance.now() - debut).toBeLessThan(1000);
    const s9 = soleil(6, 21, 9);
    const un = 1 + Math.abs((s9.direction.x * 4) / s9.direction.z) + Math.abs((s9.direction.y * 4) / s9.direction.z);
    expect(r2.ok && r2.ombre.aire).toBeLessThanOrEqual(40 * un + 1e-6);
    expect(r2.ok && r2.ombre.aire).toBeGreaterThan(20 * un);
  });

  it("refus motivés : pas d'Emplacement, face non choisie, soleil couché, face tournée vers le nord, rien ne porte ombre", () => {
    const d = { face: sol(-20, -20, 20, 20), maillages: POTEAU(), lieu: LIEU, date: { mois: 6, jour: 21 }, heure: 12 };
    expect(calculerOmbre({ ...d, lieu: null })).toEqual({ ok: false, refus: "emplacement" });
    expect(calculerOmbre({ ...d, face: null })).toEqual({ ok: false, refus: "face" });
    expect(calculerOmbre({ ...d, date: { mois: 2, jour: 30 } })).toEqual({ ok: false, refus: "date" });
    expect(calculerOmbre({ ...d, heure: 1 })).toEqual({ ok: false, refus: "nuit" });
    const nord = facesAnalyse(boite(4, 3, 3)).find((f) => f.normale.y > 0.99)!;
    expect(calculerOmbre({ ...d, face: nord, date: { mois: 12, jour: 21 } })).toEqual({ ok: false, refus: "dos" });
    expect(calculerOmbre({ ...d, maillages: [] })).toEqual({ ok: false, refus: "rien" });
    expect(calculerOmbre({ ...d, face: sol(-20, -20, -15, -15) })).toEqual({ ok: false, refus: "rien" });
    for (const k of ["emplacement", "face", "nuit", "dos", "rien"] as const) expect(MESSAGES_REFUS_OMBRE[k].length).toBeGreaterThan(10);
  });
});

describe("F17, lot 4 — objets qui portent ombre", () => {
  it("un objet sous une balise masquée ne porte pas ombre (comme à l'écran) ; balise visible : il en porte", () => {
    const m = boite(1, 1, 4);
    const ids = maillagesPlanche(m).map((x) => x.id);
    expect(ids.length).toBeGreaterThan(0);
    const avec = (visible: boolean): Modele => ({
      ...m,
      annotations: { ...(m.annotations ?? {}), balises: { ...(m.annotations?.balises ?? {}), b1: { id: "b1", nom: "Poteaux", couleur: COULEUR_ESSAI, visible } } },
      // La boîte d'essai est faite de faces libres à la racine : chacune reçoit la balise.
      racine: { ...m.racine, faces: Object.fromEntries(Object.entries(m.racine.faces).map(([k, f]) => [k, { ...f, balise: "b1" }])) },
    }) as Modele;
    expect(maillagesOmbre(avec(true)).map((x) => x.id)).toEqual(ids);
    expect(maillagesOmbre(avec(false))).toHaveLength(0);
    const d = { face: sol(-20, -20, 20, 20), lieu: LIEU, date: { mois: 6, jour: 21 }, heure: 15 };
    expect(calculerOmbre({ ...d, maillages: maillagesOmbre(avec(false)) })).toEqual({ ok: false, refus: "rien" });
    expect(calculerOmbre({ ...d, maillages: maillagesOmbre(avec(true)) }).ok).toBe(true);
  });
});

describe("F17, lot 4 — série d'une journée", () => {
  it("une ombre par heure où le soleil est levé ; les heures de nuit sont dites, pas posées ; un seul modèle rendu", () => {
    const r = serieOmbres({ face: sol(-20, -20, 20, 20), maillages: POTEAU(), lieu: LIEU, date: { mois: 6, jour: 21 }, de: 4, a: 20, pasMinutes: 120 });
    if (!r.ok) throw new Error(r.refus);
    expect(r.ombres.map((o) => o.heure)).toEqual([6, 8, 10, 12, 14, 16, 18]);
    expect(r.ignorees.map((x) => x.refus)).toEqual(["nuit", "nuit"]);
    const p = poserOmbres(modeleVide(), r.ombres, 2026);
    expect(p.occurrences.map((o) => o.nom)).toEqual(r.ombres.map((o) => o.nom));
    for (const [i, o] of p.occurrences.entries()) expect(o.aire).toBeCloseTo(r.ombres[i]!.aire, 4);
    // Une seule balise, même après une seconde pose ; les ombres posées ne portent pas ombre à leur tour.
    const p2 = poserOmbres(p.modele, r.ombres.slice(0, 1), 2026);
    expect(Object.values(p2.modele.annotations?.balises ?? {}).filter((b) => b.nom === NOM_BALISE_OMBRES)).toHaveLength(1);
    expect(maillagesOmbre(p2.modele)).toHaveLength(0);
  });

  it("refus de la série : pas nul, heures inversées, aucune heure avec ombre", () => {
    const d = { face: sol(-20, -20, 20, 20), maillages: POTEAU(), lieu: LIEU, date: { mois: 6, jour: 21 }, de: 8, a: 16, pasMinutes: 60 };
    expect(serieOmbres({ ...d, pasMinutes: 0 })).toEqual({ ok: false, refus: "pas" });
    expect(serieOmbres({ ...d, de: 16, a: 8 })).toEqual({ ok: false, refus: "heure" });
    expect(serieOmbres({ ...d, maillages: [] })).toEqual({ ok: false, refus: "rien" });
    expect(serieOmbres({ ...d, lieu: null })).toEqual({ ok: false, refus: "emplacement" });
  });
});

describe("F17, lot 4 — ombres cumulées (calcul du lot 3, affichage seul)", () => {
  const JOUR = (mois: number, jour: number) => ({ du: { mois, jour }, au: { mois, jour }, pasJours: 1, de: 0, a: 24, pasMinutes: 10 });
  const cour = (m: Modele) => facesAnalyse(m).filter((f) => Math.abs(f.normale.z) > 0.99 && f.exterieur.every((p) => p.y >= 2 - 1e-9 && Math.abs(p.z) < 1e-9)).map((f) => ({ ...f, normale: v3(0, 0, 1) }));
  const avecSol = (m: Modele) => ajouterRectangle(m, v3(26, 2, 0), v3(8, 0, 0), v3(0, 6, 0)).modele;

  it("cour au nord d'un mur haut le 21 décembre : 100 % à l'ombre ; sans le mur : 0 % ; heures d'ombre + heures de soleil = soleil levé", () => {
    const avec = avecSol(boite(60, 1, 30));
    const sans = avecSol(modeleVide());
    const rA = ombresCumulees({ faces: cour(avec), maillages: maillagesPlanche(avec), pas: 2, periode: JOUR(12, 21), lieu: LIEU });
    const rS = ombresCumulees({ faces: cour(sans), maillages: maillagesPlanche(sans), pas: 2, periode: JOUR(12, 21), lieu: LIEU });
    if (!rA.ok || !rS.ok) throw new Error("refus");
    expect(rA.resultat.faces[0]!.min).toBeCloseTo(1, 9);
    expect(rS.resultat.faces[0]!.max).toBeCloseTo(0, 9);
    expect(rA.resultat.heuresSoleilLeve).toBeGreaterThan(8);
    const e = rS.resultat.ensoleillement.valeurs[0]!;
    rS.resultat.heuresOmbre[0]!.forEach((h, k) => expect(h + e[k]!).toBeCloseTo(rS.resultat.heuresSoleilLeve, 9));
    expect(rA.resultat.conformite).toBe("non-evaluee");
  });

  it("refus : pas d'Emplacement ; nuit polaire (le soleil ne se lève pas sur la période)", () => {
    const m = boite(4, 3, 3);
    const fs = facesAnalyse(m).filter((f) => f.normale.z > 0.99);
    expect(ombresCumulees({ faces: fs, maillages: [], pas: 1, periode: JOUR(12, 21), lieu: null })).toEqual({ ok: false, refus: "emplacement" });
    expect(ombresCumulees({ faces: fs, maillages: [], pas: 1, periode: JOUR(12, 21), lieu: { ...LIEU, latitude: 80 } })).toEqual({ ok: false, refus: "nuit" });
  });

  it("le modèle n'est pas touché par le calcul de la carte", () => {
    const m = boite(4, 3, 3);
    const avant = JSON.stringify(m);
    ombresCumulees({ faces: facesAnalyse(m).filter((f) => f.normale.z > 0.99), maillages: maillagesPlanche(m), pas: 1, periode: JOUR(6, 21), lieu: LIEU });
    expect(JSON.stringify(m)).toBe(avant);
  });
});
