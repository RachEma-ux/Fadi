import { describe, expect, it } from "vitest";
import { auPole, courseSolaire, estFuseauLieu, positionSoleil } from "./soleil-l5.js";
import { calculerOmbre } from "./ombres-capturees.js";

const JUIN = { annee: 2026, mois: 6, jour: 21, heure: 12 };
describe("Soleil : pôles et fuseaux ambigus", () => {
  it("l'azimut n'existe pas à un pôle ; la hauteur reste la déclinaison", () => {
    const nord = positionSoleil({ ...JUIN, latitude: 90 }), sud = positionSoleil({ ...JUIN, latitude: -90 });
    expect([nord.azimut, sud.azimut]).toEqual([null, null]);
    expect(nord.hauteur).toBeCloseTo(23.4, 0);
    expect(sud.hauteur).toBeCloseTo(-23.4, 0);
    expect(positionSoleil({ ...JUIN, latitude: 89.99 }).azimut).not.toBeNull();
    expect([90, -90, 89.99, 0].map(auPole)).toEqual([true, true, false, false]);
  });
  it("aucune course ni ombre n'est tracée à un pôle", () => {
    const c = courseSolaire({ point: { x: 0, y: 0, z: 0 }, maillages: [], annee: 2026, latitude: 90, longitude: 0, nord: 0, decalages: null, journee: { mois: 6, jour: 21 } });
    expect(c.courses.every((x) => x.points.length === 0)).toBe(true);
    const lieu = { annee: 2026, latitude: 90, longitude: 0 };
    expect(calculerOmbre({ face: null, maillages: [], lieu, date: { mois: 6, jour: 21 }, heure: 12 })).toEqual({ ok: false, refus: "pole" });
  });
  it("un fuseau est un lieu : ni abréviation, ni décalage signé", () => {
    for (const z of ["Africa/Casablanca", "America/Argentina/Buenos_Aires", "America/Port-au-Prince", "UTC"]) expect(estFuseauLieu(z), z).toBe(true);
    for (const z of ["", "CST", "IST", "EST5EDT", "UTC+1", "+05:30", "-0500", "Etc/GMT+5", "etc/UTC"]) expect(estFuseauLieu(z), z).toBe(false);
  });
});
