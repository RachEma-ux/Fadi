import { describe, expect, it } from "vitest";
import { cross, dist, normalize, sub, v3 } from "../vecteur.js";
import { ajouterSegment, modeleVide } from "../geometrie-libre.js";
import { tangenteDepuisExtremite } from "./arc-2-points.js";
import { CONSIGNE_TANGENCE, MACHINE_ARC_3_POINTS, MSG_ANGLE_3P, MSG_AVANT_SECOND, MSG_PASSE_PAR, MSG_SANS_TANGENTE, MSG_TANGENCE_CONTRAIRE } from "./arc-3-points.js";
import { etape } from "./commun-formes.js";
import { aretes, clic, contientPoint, courbes, echap, faces, partie, saisie, sommets, survol, touche } from "./essais-formes.js";

const O = v3(0, 0, 0);

describe("Arc 3 points (§4.12)", () => {
  it("étapes du catalogue : Côtés 12 → Longueur → Angle", () => {
    const p = partie(MACHINE_ARC_3_POINTS);
    expect(p.vue().consigne).toBe(etape("arc-3-points", 0).consigne);
    expect(p.vue().mesures).toMatchObject({ libelle: "Côtés", valeur: "12" });
    p.jouer(clic(1, 0), survol(0.2, 0.9));
    expect(p.vue().consigne).toBe(etape("arc-3-points", 1).consigne);
    expect(p.vue().mesures?.libelle).toBe("Longueur");
    p.jouer(clic(0, 1), survol(-1, 0.3));
    expect(p.vue().consigne).toBe(etape("arc-3-points", 2).consigne);
    expect(p.vue().mesures?.libelle).toBe("Angle");
    expect(p.vue().apercu.lignes[0]).toHaveLength(13);
  });

  it("CA-A3P-1 : (1;0;0), (0;1;0), (−1;0;0) → courbe sur le cercle unité centré en (0;0;0), sans face", () => {
    const p = partie(MACHINE_ARC_3_POINTS).jouer(clic(1, 0), clic(0, 1), survol(-1, 0), clic(-1, 0));
    const s = sommets(p.modele);
    expect(s).toHaveLength(13);
    expect(s.every((q) => Math.abs(dist(q, O) - 1) < 1e-9)).toBe(true);
    expect(contientPoint(s, v3(0, 1, 0))).toBe(true);
    expect(contientPoint(s, v3(-1, 0, 0))).toBe(true);
    expect(faces(p.modele)).toHaveLength(0);
    expect(courbes(p.modele)[0]).toMatchObject({ genre: "arc" });
    expect(courbes(p.modele)[0]?.rayon).toBeCloseTo(1, 12);
  });

  it("l'arc passe par le 2e point, même pour un arc de plus de 180°", () => {
    const p = partie(MACHINE_ARC_3_POINTS).jouer(clic(1, 0), clic(0, 1), survol(0, -1), clic(0, -1));
    const s = sommets(p.modele);
    expect(s.every((q) => Math.abs(dist(q, O) - 1) < 1e-9)).toBe(true);
    expect(contientPoint(s, v3(-1, 0, 0))).toBe(true); // 270° balayés
  });

  it("angle saisi sur le cercle de l'aperçu : « 120 »", () => {
    const p = partie(MACHINE_ARC_3_POINTS).jouer(clic(1, 0), clic(0, 1), survol(-1, 0), saisie("120"));
    const s = sommets(p.modele);
    expect(s.every((q) => Math.abs(dist(q, O) - 1) < 1e-9)).toBe(true);
    expect(contientPoint(s, v3(Math.cos((2 * Math.PI) / 3), Math.sin((2 * Math.PI) / 3), 0))).toBe(true);
  });

  it("angle saisi sans aperçu : le 2e point est le milieu de l'arc", () => {
    const p = partie(MACHINE_ARC_3_POINTS).jouer(clic(1, 0), clic(0, 1), saisie("180"));
    const s = sommets(p.modele);
    expect(s.every((q) => Math.abs(dist(q, O) - 1) < 1e-9)).toBe(true);
    expect(contientPoint(s, v3(-1, 0, 0))).toBe(true);
  });

  it("longueur saisie à l'étape 2 dans la direction du curseur", () => {
    const p = partie(MACHINE_ARC_3_POINTS).jouer(clic(0, 0), survol(0.3, 0.3), saisie("2"), survol(2, 0), clic(2, 0));
    const k = courbes(p.modele)[0];
    expect(k).toBeDefined();
    // le 2e point (√2 ; √2 ; 0) est sur le cercle de l'arc
    expect(dist(k?.centre ?? O, v3(Math.SQRT2, Math.SQRT2, 0))).toBeCloseTo(k?.rayon ?? -1, 9);
    expect(contientPoint(sommets(p.modele), v3(2, 0, 0))).toBe(true);
  });

  it("« 6s » après création reconstruit l'arc (un pas) ; Ctrl ±", () => {
    const p = partie(MACHINE_ARC_3_POINTS).jouer(clic(1, 0), clic(0, 1), survol(-1, 0), clic(-1, 0), saisie("6s"));
    expect(aretes(p.modele)).toHaveLength(6);
    expect(p.historique).toHaveLength(2);
    p.jouer(touche("CtrlPlus"), clic(5, 0), clic(6, 1), survol(7, 0), clic(7, 0));
    expect(aretes(p.modele)).toHaveLength(13);
  });

  it("erreurs : angle trop petit, 0, 360, segments, points alignés", () => {
    const p = partie(MACHINE_ARC_3_POINTS).jouer(clic(1, 0), clic(0, 1), survol(-1, 0), saisie("45"));
    expect(p.vue().erreur).toBe(MSG_PASSE_PAR);
    p.jouer(saisie("0"));
    expect(p.vue().erreur).toBe(MSG_ANGLE_3P);
    p.jouer(saisie("360"));
    expect(p.vue().erreur).toBe(MSG_ANGLE_3P);
    p.jouer(saisie("1s"));
    expect(p.vue().erreur).toMatch(/entre 3 et 999/);
    p.jouer(survol(-1, 2), clic(-1, 2)); // aligné avec (1;0) et (0;1)
    expect(aretes(p.modele)).toHaveLength(0);
    expect(p.vue().consigne).toBe(etape("arc-3-points", 2).consigne);
  });

  it("Échap annule", () => {
    const p = partie(MACHINE_ARC_3_POINTS).jouer(clic(1, 0), clic(0, 1), echap);
    expect(p.vue().consigne).toBe(etape("arc-3-points", 0).consigne);
  });
});

describe("Arc 3 points : Alt verrouille la tangence (PL1-161)", () => {
  const alt = touche("Alt");
  const ligne = (...pts: [number, number][]) => pts.slice(1).reduce((m, q, i) => ajouterSegment(m, v3(...pts[i]!, 0), v3(...q, 0)).modele, modeleVide());
  /** Tangente au départ du dernier arc créé, lue sur son cercle. */
  const tangenteDuDernier = (m: ReturnType<typeof modeleVide>, depart: ReturnType<typeof v3>) => {
    const k = courbes(m).at(-1)!;
    return normalize(cross(k.normale!, sub(depart, k.centre!)));
  };

  it("sur une ligne : l'arc la prolonge, passe par le 2e point et finit dans la direction du curseur", () => {
    // Ligne (−2;0) → (0;0) ; 2e point (1;1) : cercle de centre (0;1), rayon 1.
    const p = partie(MACHINE_ARC_3_POINTS, ligne([-2, 0], [0, 0])).jouer(clic(0, 0), alt);
    expect(p.vue().consigne).toBe(`${etape("arc-3-points", 1).consigne} | ${CONSIGNE_TANGENCE}`);
    p.jouer(survol(1, 1));
    expect(p.vue().apercu.lignes[0]).toHaveLength(13);
    p.jouer(clic(1, 1), survol(0, 5));
    expect(p.vue().mesures?.valeur).toBe("~ 180.0");
    expect(p.vue().inference?.point.y).toBeCloseTo(2, 9);
    p.jouer(clic(0, 5));
    expect(courbes(p.modele)[0]!.rayon).toBeCloseTo(1, 9);
    expect(dist(courbes(p.modele)[0]!.centre!, v3(0, 1, 0))).toBeLessThan(1e-9);
    expect(dist(tangenteDuDernier(p.modele, O), v3(1, 0, 0))).toBeLessThan(1e-9);
    for (const q of [v3(1, 1, 0), v3(0, 2, 0)]) expect(contientPoint(sommets(p.modele), q)).toBe(true);
    // Figure suivante : le verrou est effacé.
    expect(p.etat.tangente).toBeNull();
    expect(p.vue().consigne).toBe(etape("arc-3-points", 0).consigne);
  });

  it("sur un arc : même tangente que l'outil Arc 2 points", () => {
    const p = partie(MACHINE_ARC_3_POINTS).jouer(clic(1, 0), clic(0, 1), clic(-1, 0));
    const t = tangenteDepuisExtremite(p.modele, v3(-1, 0, 0))!.tangente;
    p.jouer(clic(-1, 0), alt, clic(-2, -2), survol(-5, -1));
    expect(p.etat.tangente).toEqual(t);
    p.jouer(clic(-5, -1));
    expect(courbes(p.modele)).toHaveLength(2);
    expect(dist(tangenteDuDernier(p.modele, v3(-1, 0, 0)), t)).toBeLessThan(1e-9);
    expect(contientPoint(sommets(p.modele), v3(-2, -2, 0), 0.2)).toBe(true);
  });

  it("plusieurs arêtes au départ : celle que le curseur prolonge", () => {
    const m = ligne([-2, 0], [0, 0], [0, -2]);
    expect(partie(MACHINE_ARC_3_POINTS, m).jouer(clic(0, 0), survol(2, 0.5), alt).etat.tangente).toEqual(v3(1, 0, 0));
    expect(partie(MACHINE_ARC_3_POINTS, m).jouer(clic(0, 0), survol(0.5, 2), alt).etat.tangente).toEqual(v3(0, 1, 0));
  });

  it("contradictions : refus dits, rien n'est créé, l'étape ne change pas", () => {
    const m = ligne([-2, 0], [0, 0]);
    const p = partie(MACHINE_ARC_3_POINTS, m).jouer(clic(0, 0), alt, clic(2, 0));
    expect([p.vue().erreur, p.etat.etape]).toEqual([MSG_TANGENCE_CONTRAIRE, 2]);
    p.jouer(survol(2, 0), saisie("3"));
    expect([p.vue().erreur, p.etat.etape]).toEqual([MSG_TANGENCE_CONTRAIRE, 2]);
    // Verrou demandé après un 2e point aligné : refusé, et l'arc libre reste possible.
    const q = partie(MACHINE_ARC_3_POINTS, m).jouer(clic(0, 0), clic(2, 0), alt);
    expect([q.vue().erreur, q.etat.tangente]).toEqual([MSG_TANGENCE_CONTRAIRE, null]);
    // Fin placée ou saisie avant le 2e point (90°).
    const r = partie(MACHINE_ARC_3_POINTS, m).jouer(clic(0, 0), alt, clic(1, 1), clic(1, 0));
    expect(r.vue().erreur).toBe(MSG_AVANT_SECOND);
    expect(r.jouer(saisie("45")).vue().erreur).toBe(MSG_PASSE_PAR);
    expect(r.modele).toBe(m);
    // Angle saisi sans curseur : sur le cercle du verrou, pas sur l'arc de milieu.
    r.jouer(saisie("180"));
    expect(contientPoint(sommets(r.modele), v3(0, 2, 0))).toBe(true);
  });

  it("sans tangente possible : un message, aucun effet", () => {
    const vide = partie(MACHINE_ARC_3_POINTS).jouer(alt);
    expect([vide.vue().erreur, vide.etat.tangente]).toEqual([MSG_SANS_TANGENTE, null]);
    const libre = partie(MACHINE_ARC_3_POINTS).jouer(clic(0, 0), survol(1, 1)), avant = libre.etat;
    libre.jouer(alt);
    expect(libre.etat).toEqual({ ...avant, erreur: MSG_SANS_TANGENTE });
    // Milieu d'un arc : pas une extrémité.
    const arc = partie(MACHINE_ARC_3_POINTS).jouer(clic(1, 0), clic(0, 1), clic(-1, 0), clic(0, 1), alt);
    expect(arc.vue().erreur).toBe(MSG_SANS_TANGENTE);
  });

  it("refus d'Alt : encore lisible après le relâchement et un mouvement de souris, effacé au geste suivant", () => {
    const relache = touche("Alt", "relachee");
    // Sans arête au départ.
    const p = partie(MACHINE_ARC_3_POINTS).jouer(clic(0, 0), survol(1, 0), alt, relache);
    expect(p.vue().erreur).toBe(MSG_SANS_TANGENTE);
    expect(p.jouer(survol(1, 1)).vue().erreur).toBe(MSG_SANS_TANGENTE);
    expect(p.jouer(clic(2, 0)).vue().erreur).toBeNull();
    // Tangence demandée après un deuxième point aligné avec elle.
    const { modele } = ajouterSegment(modeleVide(), v3(-1, 0, 0), v3(0, 0, 0));
    const q = partie(MACHINE_ARC_3_POINTS, modele).jouer(clic(0, 0), clic(2, 0), alt, relache);
    expect(q.vue().erreur).toBe(MSG_TANGENCE_CONTRAIRE);
    expect(q.jouer(survol(3, 1)).vue().erreur).toBe(MSG_TANGENCE_CONTRAIRE);
    expect(q.etat.tangente).toBeNull();
    // Verrou pris avant : le refus du clic s'efface dès que la place visée convient.
    const r = partie(MACHINE_ARC_3_POINTS, modele).jouer(clic(0, 0), alt, relache, clic(2, 0));
    expect(r.vue().erreur).toBe(MSG_TANGENCE_CONTRAIRE);
    expect(r.jouer(survol(3, 0)).vue().erreur).toBe(MSG_TANGENCE_CONTRAIRE);
    expect(r.jouer(survol(2, 1)).vue().erreur).toBeNull();
  });

  it("double appui : même arc que sans Alt ; Échap efface le verrou", () => {
    const m = ligne([-2, 0], [0, 0]);
    const sans = partie(MACHINE_ARC_3_POINTS, m).jouer(clic(0, 0), survol(1, 1), clic(1, 1), survol(3, 0.5));
    const avec = partie(MACHINE_ARC_3_POINTS, m).jouer(clic(0, 0), survol(1, 1), alt, clic(1, 1), survol(3, 0.5));
    expect(avec.etat.apercu).not.toEqual(sans.etat.apercu);
    avec.jouer(alt);
    expect(avec.etat.apercu).toEqual(sans.etat.apercu);
    expect(avec.jouer(clic(3, 0.5)).modele).toEqual(sans.jouer(clic(3, 0.5)).modele);
    const e = partie(MACHINE_ARC_3_POINTS, m).jouer(clic(0, 0), alt, clic(1, 1), echap);
    expect([e.etat.tangente, e.vue().consigne]).toEqual([null, etape("arc-3-points", 0).consigne]);
  });
});
