/**
 * P.118 bis, constat b : le lecteur restait au crépuscule, intérieurs très sombres, même avec le soleil réglé à 11 h.
 * Témoin : l'éclairage suit la hauteur du soleil de la vue (calculé comme la vue de la Planche, `positionSoleil`).
 */
import { describe, expect, it } from "vitest";
import { HAUTEUR_SOLEIL_JOUR, eclairageLecteur } from "./lecteur-presentation.js";
import { positionSoleil } from "./soleil-l5.js";

const soleilA = (mois: number, jour: number, heure: number) => {
  const d = positionSoleil({ annee: 2026, mois, jour, heure, latitude: 46.2 }).direction;
  return d ? { x: d.x, y: d.y, z: d.z } : null;
};

describe("P.118 bis — éclairage du lecteur selon le soleil de la vue", () => {
  it("soleil à 11 h (juin et décembre, Genève) : jour, ciel clair, soleil blanc, lumière d'ambiance plus forte, sans lampes du soir", () => {
    for (const s of [soleilA(6, 21, 11), soleilA(12, 21, 11)]) {
      expect(s).not.toBeNull();
      const e = eclairageLecteur(true, s);
      expect(e.moment).toBe("jour");
      expect(e.ciel?.[0]?.couleur).not.toBe("#1b2336");
      expect(e.soleil.couleur).not.toBe(0xffb27a);
      expect(e.hemisphere.intensite).toBeGreaterThan(eclairageLecteur(true, null).hemisphere.intensite);
      expect(e.lampes.max).toBe(0);
    }
  });
  it("soleil bas : crépuscule des maquettes p3a à p3c ; aucun soleil ou sous l'horizon : nuit", () => {
    const bas = { x: 0, y: -Math.cos((6 * Math.PI) / 180), z: Math.sin((6 * Math.PI) / 180) };
    const c = eclairageLecteur(true, bas);
    expect(c.moment).toBe("crepuscule");
    expect(c.ciel?.[0]?.couleur).toBe("#1b2336");
    expect(c.soleil).toEqual({ couleur: 0xffb27a, intensite: 2.0 });
    expect(c.lampes).toEqual({ max: 12, intensite: 4 });
    expect(eclairageLecteur(true, null).moment).toBe("nuit");
    expect(eclairageLecteur(true, { x: 0, y: 1, z: -0.2 }).moment).toBe("nuit");
    expect(eclairageLecteur(true, soleilA(12, 21, 22)).moment).toBe("nuit");
  });
  it("seuil de hauteur, et sans environnement l'éclairage neutre inchangé", () => {
    const a = (deg: number) => ({ x: Math.cos((deg * Math.PI) / 180), y: 0, z: Math.sin((deg * Math.PI) / 180) });
    expect(eclairageLecteur(true, a(HAUTEUR_SOLEIL_JOUR)).moment).toBe("jour");
    expect(eclairageLecteur(true, a(HAUTEUR_SOLEIL_JOUR - 0.5)).moment).toBe("crepuscule");
    const n = eclairageLecteur(false, a(40));
    expect(n).toMatchObject({ moment: "neutre", ciel: null, brume: null, hemisphere: { ciel: 0xffffff, sol: 0x55524c, intensite: 1.5 }, soleil: { couleur: 0xffffff, intensite: 1.6 } });
  });
});
