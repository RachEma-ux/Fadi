import { describe, expect, it } from "vitest";
import { anneauxObservateur, COTES_ANNEAU, lireDistancesAnneaux, lireHauteurObservateur, pointGeodesique } from "./anneaux-observateur.js";
import { distanceM } from "./mesures.js";
import { espacementMetrique } from "./terrain/analyse.js";

const p = (lon: number, lat: number) => ({ repere: "geographic" as const, lon, lat });

describe("observateur (GWS-237)", () => {
  it("la hauteur va de 1 à 300 m, bornes comprises ; hors bornes elle est refusée avec un motif, jamais corrigée", () => {
    for (const [t, v] of [["1", 1], ["300", 300], [" 1,6 ", 1.6], ["1.6 m", 1.6], ["120", 120]] as const) expect(lireHauteurObservateur(t)).toEqual({ ok: true, valeur: v });
    for (const t of ["0", "0,99", "300,01", "-5", "1 000"]) expect(lireHauteurObservateur(t), t).toEqual({ ok: false, motif: "hauteur-hors-bornes" });
    for (const t of ["abc", "1,250", "1e2", "2 3", "Infinity", "1,6,2"]) expect(lireHauteurObservateur(t), t).toEqual({ ok: false, motif: "hauteur-illisible" });
    expect(lireHauteurObservateur("  ")).toBeNull();
  });

  it("les distances sont triées et sans doublon ; une écriture ambiguë ou hors limites est refusée", () => {
    expect(lireDistancesAnneaux("500 ; 100;250 m; 100")).toEqual({ ok: true, valeur: [100, 250, 500] });
    expect(lireDistancesAnneaux("1 250 ; 12,5")).toEqual({ ok: true, valeur: [12.5, 1250] });
    expect(lireDistancesAnneaux(" ; ")).toBeNull();
    for (const t of ["1,250", "100, 250", "100 ; a", "100 25"]) expect(lireDistancesAnneaux(t), t).toEqual({ ok: false, motif: "distance-illisible" });
    for (const t of ["0", "100 ; -5", "100001"]) expect(lireDistancesAnneaux(t), t).toEqual({ ok: false, motif: "distance-hors-bornes" });
    expect(lireDistancesAnneaux("1;2;3;4;5;6;7;8;9")).toEqual({ ok: false, motif: "distances-trop-nombreuses" });
  });

  it("cas calculés à la main : à l'équateur, plein est, l'angle vaut distance / demi-grand axe", () => {
    // 100 000 m / 6 378 137 m = 0,015 678 559 rad = 0,898 315 284 degré.
    expect(pointGeodesique(p(0, 0), 90, 100_000).lon).toBeCloseTo(0.898315284, 9);
    expect(pointGeodesique(p(0, 0), 90, 100_000).lat).toBeCloseTo(0, 12);
  });

  it("mêmes points que PostGIS (ST_Project sur geography, WGS 84), à moins d'un dixième de millimètre", () => {
    for (const [d, az, lon, lat] of [
      [1000, 0, -7.62, 33.5990159063], [1000, 90, -7.6092271875, 33.5899995311],
      [5000, 45, -7.5818983409, 33.6218701181], [100_000, 200, -7.9849099277, 32.7421841597],
    ] as const) {
      const r = pointGeodesique(p(-7.62, 33.59), az, d);
      expect(Math.abs(r.lon - lon), `${d} m, ${az}°`).toBeLessThan(1e-9);
      expect(Math.abs(r.lat - lat), `${d} m, ${az}°`).toBeLessThan(1e-9);
    }
  });

  it("tous les sommets d'un anneau sont à la distance dite, à toute latitude", () => {
    for (const lat of [0, 33.59, -33.59, 60, 80]) {
      const r = anneauxObservateur(p(-7.62, lat), [250]);
      if (!r.ok) throw new Error(r.motif);
      const { ligne } = r.valeur[0]!;
      expect(ligne).toHaveLength(COTES_ANNEAU + 1);
      expect(ligne[0]).toEqual(ligne.at(-1));
      for (const [lon, la] of ligne) {
        // Contrôle indépendant : rayons de courbure de l'ellipsoïde à mi-latitude, exact au millimètre sur 250 m.
        const { pasX, pasY } = espacementMetrique((lat + la) / 2, lon + 7.62, la - lat);
        expect(Math.abs(Math.hypot(pasX, pasY) - 250), `latitude ${lat}`).toBeLessThan(0.001);
      }
    }
  });

  it("traverse l'antiméridien sans saut de longitude ; un anneau qui entoure un pôle est refusé", () => {
    const r = anneauxObservateur(p(179.99, -17), [5000]);
    if (!r.ok) throw new Error(r.motif);
    const lons = r.valeur[0]!.ligne.map(([lon]) => lon);
    expect(Math.max(...lons)).toBeGreaterThan(180);
    expect(Math.max(...lons.slice(1).map((l, i) => Math.abs(l - lons[i]!)))).toBeLessThan(0.01);
    expect(distanceM(p(179.99, -17), p(Math.max(...lons) - 360, -17))).toBeGreaterThan(4900);
    for (const lat of [89.9, -89.9]) expect(anneauxObservateur(p(10, lat), [50_000])).toEqual({ ok: false, motif: "pole" });
    expect(anneauxObservateur(p(10, 89.9), [5000]).ok).toBe(true);
  });
});
