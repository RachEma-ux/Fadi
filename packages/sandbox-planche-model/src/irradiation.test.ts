/**
 * Famille F17, lot 6 : irradiation depuis un fichier météo EPW. Tous les fichiers sont **synthétiques**, fabriqués ici
 * (valeurs inventées pour le test, lieu fictif) : aucun vrai fichier météo n'est dans le dépôt.
 */
import { describe, expect, it } from "vitest";
import type { FaceAnalyse } from "./analyse-solaire.js";
import { ECART_LIEU_PROPOSE_KM, HEURES_EPW, type DemandeIrradiation, calculerIrradiation, csvIrradiation, distanceKm, irradiation, lireEpw, partCielVue, tableCiel } from "./irradiation.js";
import { type MaillageMasques, positionSoleil, silhouetteMasques } from "./soleil-l5.js";
import { type Vec3, v3 } from "./vecteur.js";

const JOURS_MOIS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Fichier EPW synthétique : en-tête de 8 lignes, puis 8 760 lignes de 35 colonnes ; `ray(m, j, h)` donne [GHI, DNI, DHI]. */
function epw(o: { lat?: number; lon?: number; tz?: number; ray?: (m: number, j: number, h: number) => [number, number, number]; heures?: number } = {}): string {
  const { lat = 45, lon = 0, tz = 0, ray = () => [0, 0, 0] } = o;
  const l = [
    `LOCATION,Lieu fictif,XX,Pays fictif,Fichier synthétique de test,000000,${lat},${lon},${tz},400`,
    "DESIGN CONDITIONS,0",
    "TYPICAL/EXTREME PERIODS,0",
    "GROUND TEMPERATURES,0",
    "HOLIDAYS/DAYLIGHT SAVINGS,No,0,0,0",
    "COMMENTS 1,Fichier fabriqué par le test : valeurs inventées",
    "COMMENTS 2,",
    "DATA PERIODS,1,1,Data,Sunday, 1/ 1,12/31",
  ];
  for (let m = 1; m <= 12; m++)
    for (let j = 1; j <= JOURS_MOIS[m - 1]!; j++)
      for (let h = 1; h <= 24; h++) {
        const [g, n, d] = ray(m, j, h);
        l.push([2001, m, j, h, 60, "?9?9?9?9E0?9?9?9?9?9?9?9?9?9?9?9?9?9?9?9*9*9?9?9?9", 10, 5, 70, 96000, 0, 0, 300, g, n, d, 0, 0, 0, 0, 180, 2, 5, 5, 20, 77777, 9, "999999999", 0, 0.1, 0, 88, 0.2, 0, 0].join(","));
      }
  if (o.heures !== undefined) return [...l.slice(0, 8), ...l.slice(8, 8 + o.heures)].join("\n");
  return l.join("\r\n");
}

/** Face carrée 2 × 2 m, posée en (0, 0, z0), normale donnée (horizontale vers le haut ou verticale plein sud). */
function carre(normale: "haut" | "sud", z0 = 0): FaceAnalyse {
  const ext: Vec3[] = normale === "haut" ? [v3(0, 0, z0), v3(2, 0, z0), v3(2, 2, z0), v3(0, 2, z0)] : [v3(0, 0, z0), v3(0, 0, z0 + 2), v3(2, 0, z0 + 2), v3(2, 0, z0)];
  return { cle: normale, face: normale, chemin: [], objet: null, exterieur: ext, trous: [], normale: normale === "haut" ? v3(0, 0, 1) : v3(0, -1, 0), aire: 4 };
}

const LIEU = { annee: 2026, latitude: 45, longitude: 0, nord: 0 };
const ANNEE = { du: { mois: 1, jour: 1 }, au: { mois: 12, jour: 31 } };

function demande(texte: string, x: Partial<DemandeIrradiation> = {}): DemandeIrradiation {
  const r = lireEpw(texte);
  if (!r.ok) throw new Error(r.detail);
  return { faces: [carre("haut")], maillages: [], pas: 2, periode: ANNEE, lieu: LIEU, meteo: r.meteo, source: "Fichier synthétique du test (fictif)", ecartMaxKm: ECART_LIEU_PROPOSE_KM, albedo: null, ciel: "isotrope", ...x };
}

describe("F17, lot 6 — lecture du fichier EPW", () => {
  it("lit le lieu (LOCATION) et les 8 760 heures, rayonnements en Wh/m²", () => {
    const r = lireEpw(epw({ lat: 46.25, lon: 6.13, tz: 1, ray: (m, j, h) => (m === 6 && j === 21 && h === 13 ? [800, 700, 100] : [0, 0, 0]) }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.meteo.lieu).toMatchObject({ nom: "Lieu fictif", pays: "Pays fictif", sourceFichier: "Fichier synthétique de test", latitude: 46.25, longitude: 6.13, fuseau: 1, altitude: 400 });
    expect(r.meteo.heures).toHaveLength(HEURES_EPW);
    expect(r.meteo.heures.find((h) => h.mois === 6 && h.jour === 21 && h.heure === 13)).toEqual({ mois: 6, jour: 21, heure: 13, ghi: 800, dni: 700, dhi: 100 });
  });

  it("refus motivés : pas un EPW, heures en nombre incorrect, valeur manquante 9999, lieu illisible", () => {
    expect(lireEpw("")).toMatchObject({ ok: false, refus: "illisible" });
    expect(lireEpw("a;b;c\n1;2;3")).toMatchObject({ ok: false, refus: "illisible" });
    expect(lireEpw(epw({ heures: 8759 }))).toMatchObject({ ok: false, refus: "heures", detail: "8759 heures trouvées, 8760 attendues" });
    expect(lireEpw(epw({ ray: (m, j, h) => (m === 3 && j === 2 && h === 9 ? [9999, 0, 0] : [0, 0, 0]) }))).toMatchObject({ ok: false, refus: "manquantes" });
    expect(lireEpw(epw({ ray: (m, j, h) => (m === 3 && j === 2 && h === 9 ? [0, 0, 9999] : [0, 0, 0]) }))).toMatchObject({ ok: false, refus: "manquantes" });
    expect(lireEpw(epw({ ray: () => [0, -5, 0] }))).toMatchObject({ ok: false, refus: "manquantes" });
    expect(lireEpw(epw().replace("LOCATION,Lieu fictif,XX,Pays fictif,Fichier synthétique de test,000000,45,0", "LOCATION,Lieu fictif,XX,Pays fictif,Fichier synthétique de test,000000,,0"))).toMatchObject({ ok: false, refus: "lieu" });
    // Heures hors d'ordre (deux lignes permutées).
    const lignes = epw().split("\r\n");
    [lignes[20], lignes[21]] = [lignes[21]!, lignes[20]!];
    expect(lireEpw(lignes.join("\r\n"))).toMatchObject({ ok: false, refus: "heures" });
  });

  it("distance entre deux lieux : 1° de latitude ≈ 111,2 km", () => {
    expect(distanceKm(45, 0, 46, 0)).toBeCloseTo(111.19, 1);
    expect(distanceKm(45, 6, 45, 6)).toBe(0);
  });
});

describe("F17, lot 6 — irradiation, cas calculables à la main", () => {
  it("face horizontale sans masque, diffus seul : 100 Wh/m² chaque heure → 876 kWh/m² sur l'année", () => {
    const r = irradiation(demande(epw({ ray: () => [100, 0, 100] })));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const f = r.resultat.faces[0]!;
    expect(f.diffus).toBeCloseTo(876, 9);
    expect(f.direct).toBe(0);
    expect(f.moyenne).toBeCloseTo(876, 9);
    expect(f.min).toBeCloseTo(876, 9);
    expect(f.max).toBeCloseTo(876, 9);
    expect(f.energie).toBeCloseTo(876 * 4, 6);
    expect(f.reflechi).toBeNull();
    expect(r.resultat.annee).toBe(true);
    expect(r.resultat.jours).toBe(365);
    expect(r.resultat.heures).toBe(8760);
    expect(r.resultat.conformite).toBe("non-evaluee");
  });

  it("face horizontale, direct seul une heure : DNI × sin(hauteur du soleil au milieu de l'heure)", () => {
    // 21 juin, ligne de 13 h (12 h à 13 h UTC, fuseau 0, longitude 0) : soleil pris à 12 h 30 ; hauteur ≈ 90 − 45 + 23,44.
    const r = irradiation(demande(epw({ ray: (m, j, h) => (m === 6 && j === 21 && h === 13 ? [0, 1000, 0] : [0, 0, 0]) })));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const s = positionSoleil({ annee: 2026, mois: 6, jour: 21, heure: 12.5, decalageMinutes: 0, latitude: 45, longitude: 0 });
    expect(Math.abs(s.hauteur - (90 - 45 + 23.44))).toBeLessThan(3); // contrôle à la main : midi solaire à 12 h 02 UTC
    expect(r.resultat.faces[0]!.direct).toBeCloseTo((1000 * Math.sin(s.hauteur * Math.PI / 180)) / 1000, 9);
    expect(r.resultat.faces[0]!.partMasquee).toBe(0);
  });

  it("face verticale sud : diffus × 1/2 ; réfléchi seulement avec un albédo saisi et sa source", () => {
    const sans = irradiation(demande(epw({ ray: () => [200, 0, 100] }), { faces: [carre("sud")] }));
    expect(sans.ok && sans.resultat.faces[0]!.diffus).toBeCloseTo(438, 9);
    expect(sans.ok && sans.resultat.faces[0]!.reflechi).toBeNull();
    expect(sans.ok && sans.resultat.reflechiEvalue).toBe(false);
    const avec = irradiation(demande(epw({ ray: () => [200, 0, 100] }), { faces: [carre("sud")], albedo: { valeur: 0.2, source: "Mesure saisie (fictive)" } }));
    // 0,2 × 200 Wh/m² × 8 760 h × (1 − 0) / 2 = 175,2 kWh/m².
    expect(avec.ok && avec.resultat.faces[0]!.reflechi).toBeCloseTo(175.2, 9);
    expect(avec.ok && avec.resultat.faces[0]!.moyenne).toBeCloseTo(438 + 175.2, 9);
  });

  it("période partielle : jours et heures comptés, pas de valeur par an (jamais d'extrapolation)", () => {
    const r = irradiation(demande(epw({ ray: () => [100, 0, 100] }), { periode: { du: { mois: 12, jour: 31 }, au: { mois: 1, jour: 1 } } }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.resultat.jours).toBe(2);
    expect(r.resultat.heures).toBe(48);
    expect(r.resultat.faces[0]!.moyenne).toBeCloseTo(4.8, 9);
    expect(r.resultat.annee).toBe(false);
    expect(csvIrradiation(r.resultat)).toContain(";non évalué;");
  });

  it("masque : un mur haut au sud de la face horizontale coupe le direct de midi", () => {
    // Mur de 40 m de haut, 200 m de large, à 5 m au sud du point (hauteur vue ≈ 83°) : le soleil de midi est caché.
    const mur: MaillageMasques = { positions: [-100, -5, 0, 100, -5, 0, 100, -5, 40, -100, -5, 40], triangles: [0, 1, 2, 0, 2, 3] };
    const r = irradiation(demande(epw({ ray: (m, j, h) => (m === 6 && j === 21 && h === 13 ? [0, 1000, 0] : [0, 0, 0]) }), { maillages: [mur] }));
    expect(r.ok && r.resultat.faces[0]!.direct).toBe(0);
    expect(r.ok && r.resultat.faces[0]!.partMasquee).toBe(1);
  });
});

describe("F17, lot 6 — diffus isotrope et part du ciel vue", () => {
  it("ciel libre : l'intégrale vaut (1 + cos β) / 2 (horizontale 1, verticale 1/2, inclinée à 30°)", () => {
    const libre = silhouetteMasques(v3(0, 0, 0), []);
    expect(partCielVue(tableCiel(v3(0, 0, 1)), libre)).toBeCloseTo(1, 3);
    expect(partCielVue(tableCiel(v3(0, -1, 0)), libre)).toBeCloseTo(0.5, 3);
    const b = 30 * Math.PI / 180;
    expect(partCielVue(tableCiel(v3(0, -Math.sin(b), Math.cos(b))), libre)).toBeCloseTo((1 + Math.cos(b)) / 2, 3);
  });

  it("ciel masqué : un mur déduit sa part du diffus ; sans masque, les deux modèles donnent le même résultat", () => {
    const mur: MaillageMasques = { positions: [-100, -5, 0, 100, -5, 0, 100, -5, 40, -100, -5, 40], triangles: [0, 1, 2, 0, 2, 3] };
    const texte = epw({ ray: () => [100, 0, 100] });
    const libre = irradiation(demande(texte, { ciel: "isotrope-masques" }));
    expect(libre.ok && libre.resultat.faces[0]!.diffus).toBeCloseTo(876, 0);
    const masque = irradiation(demande(texte, { ciel: "isotrope-masques", maillages: [mur] }));
    const sansDeduire = irradiation(demande(texte, { ciel: "isotrope", maillages: [mur] }));
    expect(sansDeduire.ok && sansDeduire.resultat.faces[0]!.diffus).toBeCloseTo(876, 9);
    // Un mur long et haut au sud cache près de la moitié du ciel pondéré.
    const d = masque.ok ? masque.resultat.faces[0]!.diffus : 0;
    expect(d).toBeGreaterThan(400);
    expect(d).toBeLessThan(560);
    expect(masque.ok && masque.resultat.hypotheses.some((h) => h.includes("directions masquées déduites"))).toBe(true);
  });
});

describe("F17, lot 6 — refus motivés et non évaluée", () => {
  const texte = epw({ ray: () => [100, 0, 100] });
  it("sans fichier : « meteo » (irradiation non évaluée) ; sans source saisie : « source »", () => {
    expect(irradiation(demande(texte, { meteo: null }))).toEqual({ ok: false, refus: "meteo" });
    expect(irradiation(demande(texte, { source: "  " }))).toEqual({ ok: false, refus: "source" });
  });
  it("sans Emplacement ou sans longitude : « emplacement »", () => {
    expect(irradiation(demande(texte, { lieu: null }))).toEqual({ ok: false, refus: "emplacement" });
    expect(irradiation(demande(texte, { lieu: { annee: 2026, latitude: 45 } }))).toEqual({ ok: false, refus: "emplacement" });
  });
  it("lieu du fichier trop loin de l'Emplacement : « ecart », avec la distance", () => {
    const r = irradiation(demande(texte, { lieu: { ...LIEU, latitude: 46 } }));
    expect(r).toMatchObject({ ok: false, refus: "ecart" });
    expect(!r.ok && r.distanceKm).toBeCloseTo(111.19, 1);
    // L'utilisateur peut élargir l'écart admis : le calcul passe.
    expect(irradiation(demande(texte, { lieu: { ...LIEU, latitude: 46 }, ecartMaxKm: 150 })).ok).toBe(true);
  });
  it("albédo sans source ou hors de 0 à 1 : « albedo » ; dates invalides : « dates » ; aucune face : « faces »", () => {
    expect(irradiation(demande(texte, { albedo: { valeur: 0.2, source: "" } }))).toEqual({ ok: false, refus: "albedo" });
    expect(irradiation(demande(texte, { albedo: { valeur: 1.5, source: "x" } }))).toEqual({ ok: false, refus: "albedo" });
    expect(irradiation(demande(texte, { periode: { du: { mois: 2, jour: 29 }, au: { mois: 3, jour: 1 } } }))).toEqual({ ok: false, refus: "dates" });
    expect(irradiation(demande(texte, { faces: [] }))).toEqual({ ok: false, refus: "faces" });
  });
});

describe("F17, lot 6 — calcul découpé et CSV", () => {
  it("avancement point par point, résultat seulement à la fin", () => {
    const g = calculerIrradiation(demande(epw({ ray: () => [100, 0, 100] }), { pas: 1 }));
    const pas: number[] = [];
    let r = g.next();
    while (!r.done) {
      pas.push(r.value.faits);
      r = g.next();
    }
    expect(pas).toEqual([1, 2, 3, 4]);
    expect(r.value.ok).toBe(true);
  });

  it("CSV : fichier et source, hypothèses, conformité non évaluée, une ligne par face", () => {
    const r = irradiation(demande(epw({ ray: () => [100, 0, 100] }), { faces: [carre("haut"), carre("sud")] }));
    if (!r.ok) throw new Error(r.refus);
    const csv = csvIrradiation(r.resultat);
    const lignes = csv.trimEnd().split("\r\n");
    expect(lignes[0]).toBe("# Irradiation solaire par face");
    expect(csv).toContain("# Source saisie : Fichier synthétique du test (fictif)");
    expect(csv).toContain("Lieu fictif, XX, Pays fictif");
    expect(csv).toContain("Réfléchi par le sol : non évalué");
    expect(csv).toContain("# Conformité : non évaluée");
    expect(lignes.filter((l) => !l.startsWith("#"))).toHaveLength(3);
    const haut = lignes.find((l) => l.startsWith("haut;"))!.split(";");
    expect(haut[6]).toBe("876,0");
    expect(haut[11]).toBe("non évalué");
    expect(haut[13]).toBe("876,0");
  });
});
