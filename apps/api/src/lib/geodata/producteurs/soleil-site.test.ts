import { describe, expect, it } from "vitest";
import { distancesHorizon, energieParMois, horizon, jourSoleil, perteRelief, pointsHorizon, type RayonnementHoraire } from "./soleil-site.js";

const LIEU = { lon: -7.5, lat: 33.5 };
const D = distancesHorizon(50, 20_000);
/** Horizon d'un relief décrit par son altitude au point (est, nord). */
type Altitude = (e: number, n: number) => number | null;
const relief = (altitude: Altitude, distances = D, limite = false, site = 100) => ({ site, distances, limite, altitudes: pointsHorizon(distances).map(([e, n]) => altitude(e, n)) });
const vu = (altitude: Altitude) => horizon([relief(altitude)]);
const silhouette = (altitude: (e: number, n: number) => number) => { const h = vu(altitude); if (h.etat !== "lu") throw new Error(h.etat); return h.silhouette; };
const plat = silhouette(() => 100);
const heureUtc = (t: number) => new Date(t).toISOString().slice(11, 16);
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const rayonnement = (heure: (h: number) => boolean): RayonnementHoraire => {
  const v = (x: number) => Array.from({ length: 288 }, (_, i) => heure(i % 24) ? x : 0);
  return { global: v(500), diffus: v(100) };
};

describe("horizon du relief", () => {
  it("un relief plat ou plus bas laisse l'horizon libre, courbure comprise ; un mur se lit à son angle", () => {
    expect(plat.hauteurs.every((h) => h === 0)).toBe(true);
    const mur = silhouette((e) => e >= 1000 ? 1100 : 100);
    // Vers l'est, le mur commence au premier point lu au-delà de 1 000 m : 45° à une lecture près.
    expect(mur.hauteurs[45]).toBeGreaterThan(43);
    expect(mur.hauteurs[45]).toBeLessThanOrEqual(45);
    expect(mur.hauteurs[135]).toBe(0);
    // Une crête de 1 m au-dessus du site, à 20 km, passe sous l'horizon : la Terre s'abaisse de 31 m.
    expect(silhouette((e, n) => Math.hypot(e, n) > 19_000 ? 120 : 100).hauteurs.every((h) => h === 0)).toBe(true);
  });

  it("un trou n'est jamais un horizon libre ; un relief qui s'arrête dit jusqu'où il est lu", () => {
    expect(vu((e) => e > 2000 && e < 3000 ? null : 100).etat).toBe("trou");
    expect(vu((e) => e > 800 ? null : 100).etat).toBe("court");
    expect(vu(() => null).etat).toBe("court");
    const h = vu((e) => e > 5000 ? null : 100);
    expect(h).toMatchObject({ etat: "lu" });
    if (h.etat === "lu") { expect(h.distanceMin).toBeGreaterThan(4800); expect(h.distanceMin).toBeLessThanOrEqual(5000); expect(h.distanceMax).toBeGreaterThan(19_500); }
  });
});

describe("relief fin prolongé par un relief d'ensemble", () => {
  // Montagne de 1 100 m à l'est, à partir de 3 km ; la lecture d'un relief fin s'arrête à 1 400 cellules.
  const montagne: Altitude = (e) => e >= 3000 ? 1200 : 100;
  const ensemble = relief(montagne);
  it.each([[2, 2800], [1, 1400], [0.5, 700]])("au pas de %d m, la montagne à 3 km reste vue", (pas, borne) => {
    const fin = relief(montagne, distancesHorizon(pas, borne), true);
    const h = horizon([fin, ensemble]), seul = horizon([ensemble]);
    expect(h).toMatchObject({ etat: "lu", utilises: [0, 1], limite: false });
    if (h.etat !== "lu" || seul.etat !== "lu") throw new Error(h.etat);
    expect(h.silhouette).toEqual(seul.silhouette);
    expect(h.distanceMin).toBeGreaterThan(19_500);
    // Seul, il dit que la lecture s'arrête, et ne donne rien s'il n'atteint pas 1 km.
    expect(horizon([fin])).toMatchObject(borne < 1000 ? { etat: "limite" } : { etat: "lu", limite: true });
  });

  it("un relief fin de petite étendue ou troué se poursuit sur l'autre ; un trou commun ferme toujours", () => {
    const fines = distancesHorizon(1, 1400);
    expect(horizon([relief((e, n) => Math.hypot(e, n) > 300 ? null : 100, fines, true)]).etat).toBe("court");
    expect(horizon([relief((e, n) => Math.hypot(e, n) > 300 ? null : 100, fines, true), ensemble])).toMatchObject({ etat: "lu", utilises: [0, 1] });
    const trouee = relief((e) => e > 500 && e < 600 ? null : 100, fines, true);
    expect(horizon([trouee]).etat).toBe("trou");
    expect(horizon([trouee, ensemble]).etat).toBe("lu");
    expect(horizon([trouee, relief((e) => e > 400 && e < 2000 ? null : 100)]).etat).toBe("trou");
  });

  it("chaque relief garde sa référence verticale : un écart de 50 m entre les deux ne crée aucun horizon", () => {
    const h = horizon([relief(() => 100, distancesHorizon(1, 1400), true), relief(() => 150, D, false, 150)]);
    expect(h.etat === "lu" && h.silhouette.hauteurs.every((x) => x === 0)).toBe(true);
  });
});

describe("soleil visible", () => {
  // Lever et coucher géométriques (hauteur 0°, sans réfraction) d'un calcul indépendant (XEphem), à deux minutes près.
  it.each([[3, "06:37", "18:38"], [6, "05:26", "19:38"], [12, "07:35", "17:21"]] as const)("mois %i, horizon libre", (mois, lever, coucher) => {
    const j = jourSoleil(LIEU, plat, 2026, mois, 21);
    expect(Math.abs(minutes(heureUtc(j.debut!.utc)) - minutes(lever))).toBeLessThanOrEqual(2);
    expect(Math.abs(minutes(heureUtc(j.fin!.utc)) - minutes(coucher))).toBeLessThanOrEqual(2);
    // L'heure solaire vraie est symétrique autour de midi.
    expect(Math.abs(j.debut!.solaire + j.fin!.solaire - 24)).toBeLessThan(0.05);
    expect(j.minutes).toBe((j.fin!.utc - j.debut!.utc) / 60_000 + 1);
  });

  it("un mur à l'est retarde le premier soleil et laisse le soir ; un puits n'a aucun soleil", () => {
    const libre = jourSoleil(LIEU, plat, 2026, 3, 21), mur = jourSoleil(LIEU, silhouette((e) => e >= 1000 ? 600 : 100), 2026, 3, 21);
    expect(mur.debut!.utc).toBeGreaterThan(libre.debut!.utc + 60 * 60_000);
    expect(mur.fin).toEqual(libre.fin);
    expect(jourSoleil(LIEU, silhouette(() => 1e6), 2026, 6, 21)).toEqual({ minutes: 0, debut: null, fin: null });
  });
});

describe("journée coupée", () => {
  it("un sommet au sud cache le milieu de journée : la durée est plus courte que l'intervalle", () => {
    const j = jourSoleil(LIEU, silhouette((e, n) => n < -1000 && Math.abs(e) < -n * 0.2 ? 5000 : 100), 2026, 12, 21);
    expect((j.fin!.utc - j.debut!.utc) / 60_000 + 1 - j.minutes).toBeGreaterThan(60);
  });
});

describe("irradiation perdue", () => {
  it("rien n'est perdu sans relief ; tout le direct l'est dans un puits, jamais le diffus", () => {
    const r = rayonnement((h) => h >= 9 && h < 15);
    const total = (v: readonly number[]) => energieParMois(v).reduce((a, b) => a + b, 0);
    expect(total(r.global)).toBeCloseTo(500 * 6 * 365.25 / 1000, 6);
    expect(perteRelief(LIEU, plat, r, 0, 2026)).toBe(0);
    expect(perteRelief(LIEU, silhouette(() => 1e6), r, 0, 2026)).toBeCloseTo(total(r.global) - total(r.diffus), 6);
  });

  it("un mur à l'est coupe le matin, pas l'après-midi ; un diffus au-dessus du global ne crée pas de perte", () => {
    const est = silhouette((e) => e >= 1000 ? 1100 : 100);
    expect(perteRelief(LIEU, est, rayonnement((h) => h === 8), 0, 2026)).toBeGreaterThan(0);
    expect(perteRelief(LIEU, est, rayonnement((h) => h === 15), 0, 2026)).toBe(0);
    // Même heure lue dans un fuseau de l'ouest : le soleil de 8 h y est celui de 15 h UTC.
    expect(perteRelief(LIEU, est, rayonnement((h) => h === 8), -7, 2026)).toBe(0);
    const r = rayonnement((h) => h === 8);
    expect(perteRelief(LIEU, est, { global: r.diffus, diffus: r.global }, 0, 2026)).toBe(0);
  });
});
