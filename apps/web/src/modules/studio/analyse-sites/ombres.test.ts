import { estMasque } from "@parcours/core-geometry";
import type { ObstacleSolaire, OmbresEtude } from "@parcours/domain-model";
import { describe, expect, it } from "vitest";
import { blocObstacle, coinsObstacle, lireMetres, lireOmbres, masqueOmbres, obstaclesDevant, ombreAuNiveau, saisieDepuisOmbres, SAISIE_OMBRES_VIDE, type SaisieOmbres } from "./ombres";

const mur: ObstacleSolaire = { id: "mur", nom: "Mur sud", est: 0, nord: -10, largeur: 8, profondeur: 2, rotation: 0, bas: 0, haut: 10 };
const tour: ObstacleSolaire = { id: "tour", nom: "Tour est", est: 20, nord: 3, largeur: 6, profondeur: 10, rotation: 30, bas: 0, haut: 25 };
const ombres: OmbresEtude = { repereVertical: "Repère fictif", recepteur: { est: 0, nord: 0, altitude: 0 }, obstacles: [mur, tour] };
const saisie: SaisieOmbres = saisieDepuisOmbres(ombres, ",");
const avec = (partie: Partial<SaisieOmbres["obstacles"][number]>): SaisieOmbres => ({ ...saisie, obstacles: [{ ...saisie.obstacles[0]!, ...partie }] });

describe("lecture de la saisie", () => {
  it("un champ vide n'est jamais zéro ; la virgule, le point et le signe moins typographique se lisent", () => {
    expect(["", " ", "1e3", "12 m", "1,5", "1.5", "−2", "+3"].map(lireMetres)).toEqual([null, null, null, null, 1.5, 1.5, -2, 3]);
  });
  it("rend l'étude enregistrée à l'identique, et rien quand rien n'est saisi", () => {
    expect(lireOmbres(saisie)).toEqual({ etat: "lue", ombres });
    expect(lireOmbres(SAISIE_OMBRES_VIDE)).toEqual({ etat: "vide" });
    expect(saisieDepuisOmbres(undefined, ",")).toBe(SAISIE_OMBRES_VIDE);
    expect(saisieDepuisOmbres({ ...ombres, recepteur: { est: 1.5, nord: 0, altitude: 0 } }, ".").est).toBe("1.5");
  });
  it("dit ce qui manque, et sur quel obstacle", () => {
    expect(lireOmbres({ ...saisie, altitude: "" })).toEqual({ etat: "refusee", motif: "incomplet" });
    expect(lireOmbres(avec({ nom: " " }))).toEqual({ etat: "refusee", motif: "incomplet" });
    expect(lireOmbres(avec({ haut: "0" }))).toEqual({ etat: "refusee", motif: "hauteur", obstacle: "mur" });
    expect(lireOmbres({ ...avec({ nord: "0" }), altitude: "4" })).toEqual({ etat: "refusee", motif: "dedans", obstacle: "mur" });
  });
});

describe("masque et ombre", () => {
  it("la rotation suit le sens horaire depuis le nord", () => {
    const [so] = coinsObstacle({ ...mur, est: 0, nord: 0, rotation: 90 });
    expect(so!.x).toBeCloseTo(-1); expect(so!.y).toBeCloseTo(4);
  });
  it("chaque face du bloc est tournée vers l'extérieur", () => {
    const { sommets, faces } = blocObstacle(tour);
    const milieu = { x: tour.est, y: tour.nord, z: 12.5 };
    for (const { indices: [a, b, c] } of faces) {
      const [p, q, r] = [sommets[a!]!, sommets[b!]!, sommets[c!]!];
      const u = [q.x - p.x, q.y - p.y, q.z - p.z] as const, v = [r.x - p.x, r.y - p.y, r.z - p.z] as const;
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const;
      expect(n[0] * (p.x - milieu.x) + n[1] * (p.y - milieu.y) + n[2] * (p.z - milieu.z)).toBeGreaterThan(0);
    }
  });
  it("cache le soleil derrière le mur, pas au-dessus ni à côté, et nomme l'obstacle", () => {
    // Bord proche du mur à 9 m, haut de 10 m : caché sous 45° plein sud (bord éloigné : 42,3°).
    const { silhouette } = masqueOmbres(ombres);
    expect(estMasque(silhouette, 180, 30)).toBe(true);
    expect(estMasque(silhouette, 180, 60)).toBe(false);
    expect(estMasque(silhouette, 270, 10)).toBe(false);
    expect(obstaclesDevant(ombres, 180, 30).map(o => o.nom)).toEqual(["Mur sud"]);
    expect(obstaclesDevant(ombres, 270, 10)).toEqual([]);
  });
  it("l'ombre dessinée et le masque disent la même chose du récepteur", () => {
    const dedans = (poly: readonly { x: number; y: number }[]) => poly.length > 2 && poly.every((p, i) => {
      const q = poly[(i + 1) % poly.length]!;
      return (q.x - p.x) * -p.y - (q.y - p.y) * -p.x >= 0;
    });
    let caches = 0;
    for (const o of [mur, tour]) for (let azimut = 1; azimut < 360; azimut += 7) for (let hauteur = 4; hauteur < 80; hauteur += 9) {
      const cache = obstaclesDevant({ ...ombres, obstacles: [o] }, azimut, hauteur).length === 1;
      // La silhouette est échantillonnée : près d'un bord, les deux peuvent différer d'un pas.
      const autour = [-3, 0, 3].flatMap(a => [-2, 0, 2].map(h => dedans(ombreAuNiveau(o, 0, azimut + a, hauteur + h))));
      if (autour.every(Boolean) || !autour.some(Boolean)) expect({ o: o.id, azimut, hauteur, cache }).toEqual({ o: o.id, azimut, hauteur, cache: autour[4] });
      if (cache) caches++;
    }
    expect(caches).toBeGreaterThan(20);
  });
  it("aucune ombre la nuit, ni d'un bloc entièrement sous le récepteur", () => {
    expect(ombreAuNiveau(mur, 0, 180, 0)).toEqual([]);
    expect(ombreAuNiveau(mur, 10, 180, 30)).toEqual([]);
  });
  it("l'empreinte change avec les obstacles et avec le récepteur, chacun la sienne", () => {
    const a = masqueOmbres(ombres), b = masqueOmbres({ ...ombres, recepteur: { ...ombres.recepteur, est: 1 } });
    expect(b.revisionObstacles).toBe(a.revisionObstacles);
    expect(b.revisionRecepteur).not.toBe(a.revisionRecepteur);
    expect(masqueOmbres({ ...ombres, obstacles: [mur] }).revisionObstacles).not.toBe(a.revisionObstacles);
  });
});
