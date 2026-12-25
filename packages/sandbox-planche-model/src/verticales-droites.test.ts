import { describe, expect, it } from "vitest";
import { ajouterRectangle, modeleVide, pousserTirer } from "./geometrie-libre.js";
import { ajouterScenes } from "./balises-l4.js";
import { apercuPropagationScenes } from "./scenes-lots.js";
import { copieSansPosition } from "./copie-sans-position.js";
import { ajouterScenePlan } from "./designer-presentation.js";
import { cameraALaProgression, estPlanDeVol } from "./plan-de-vol.js";
import { v3, type Vec3 } from "./vecteur.js";
import { optiqueRedressee, placeRedressee } from "./verticales-droites.js";
import { SCRIPT_VISIONNEUSE } from "./visionneuse-script.js";
import { transformationPerspective } from "./vues-derivees.js";

const vue = { position: v3(34, -26, 1.7), cible: v3(14, -10, 9), champDeVision: 50 };
/** Vue plongeante de `pente` degrés, à 30 m de la cible. */
const plongeante = (pente: number) => {
  const a = (pente * Math.PI) / 180;
  return { position: v3(0, -30 * Math.cos(a), 30 * Math.sin(a)), cible: v3(0, 0, 0), champDeVision: 40 };
};
const montant = (v: typeof vue, x: number, y: number) => [0, 4, 9].map((z) => placeRedressee(v, v3(x, y, z))!.x);

describe("perspective à verticales droites (PL1-221)", () => {
  it("un montant vertical garde la même place en largeur sur toute sa hauteur", () => {
    for (const v of [vue, plongeante(30), plongeante(-20), plongeante(60)])
      for (const [x, y] of [[5, -3], [-6, 2]] as const) {
        const [a, b, c] = montant(v, x, y);
        expect(b).toBeCloseTo(a!, 9);
        expect(c).toBeCloseTo(a!, 9);
      }
  });

  it("la cible reste au centre et à la même taille", () => {
    for (const v of [vue, plongeante(45), plongeante(70)]) {
      const o = optiqueRedressee(v)!, p = placeRedressee(v, v.cible)!;
      expect(p.x).toBeCloseTo(0, 9);
      expect(p.y).toBeCloseTo(0, 9);
      const d = Math.hypot(v.cible.x - v.position.x, v.cible.y - v.position.y, v.cible.z - v.position.z);
      expect(d * o.cosinus * Math.tan((o.champ * Math.PI) / 360)).toBeCloseTo(d * Math.tan((v.champDeVision * Math.PI) / 360), 9);
    }
  });

  it("à l'horizontale rien ne change ; dès 80° la perspective ordinaire revient, sans saut entre 60° et 80°", () => {
    expect(optiqueRedressee({ ...vue, cible: v3(14, -10, 1.7) })!.decalage).toBe(0);
    expect(optiqueRedressee(plongeante(80.01))).toBeNull();
    expect(optiqueRedressee(plongeante(90))).toBeNull();
    let avant = optiqueRedressee(plongeante(59))!.decalage;
    for (let a = 59.25; a < 80; a += 0.25) {
      const o = optiqueRedressee(plongeante(a))!.decalage;
      expect(Math.abs(o - avant)).toBeLessThan(0.08);
      avant = o;
    }
    expect(Math.abs(avant)).toBeLessThan(0.01);
  });

  it("dessin vectoriel : montants droits, aller-retour exact", () => {
    const t = transformationPerspective({ ...vue, verticales: true }, 1.5, { champExact: true });
    const p = [0, 4, 9].map((z) => t.vers(v3(5, -3, z)));
    expect(p[1]!.x).toBeCloseTo(p[0]!.x, 9);
    expect(p[2]!.x).toBeCloseTo(p[0]!.x, 9);
    const q = t.depuis(t.vers(v3(5, -3, 4)));
    expect([q.x, q.y, q.z].map((x) => +x.toFixed(9))).toEqual([5, -3, 4]);
    const c = t.vers(vue.cible);
    expect(c.x).toBeCloseTo(0, 9);
    expect(c.z).toBeCloseTo(0, 9);
    // Bord haut et bas de l'image : la limite passe exactement où la vue s'arrête.
    const haut = placeRedressee(vue, v3(5, -3, 9))!.y;
    expect(Math.sign(t.limites![3]!(v3(5, -3, 9)))).toBe(Math.sign(1 - haut));
  });

  it("visionneuse hors ligne : même image que la Planche, et le point visé est celui qui est dessiné", () => {
    const bout = (nom: string, fin: string) => SCRIPT_VISIONNEUSE.slice(SCRIPT_VISIONNEUSE.indexOf(nom), SCRIPT_VISIONNEUSE.indexOf(fin));
    const calcul = new Function("canvas", "rayon", "cam", `${bout("function oeil()", "var prog = null")} return { projeter: projeter, matrice: matrice, repere: repere };`) as (canvas: unknown, rayon: number, cam: unknown) => { projeter: (m: Float32Array, p: number[]) => number[]; matrice: () => Float32Array };
    const d = [vue.position.x - vue.cible.x, vue.position.y - vue.cible.y, vue.position.z - vue.cible.z] as const, l = Math.hypot(...d);
    const f = calcul({ width: 1200, height: 800, getBoundingClientRect: () => ({ width: 1200, height: 800 }) }, 10, { cible: [vue.cible.x, vue.cible.y, vue.cible.z], distance: l, azimut: Math.atan2(d[1], d[0]), hauteur: Math.asin(d[2] / l), champ: 50, projection: "perspective", verticales: true });
    for (const p of [v3(5, -3, 0), v3(5, -3, 9), v3(10, -8, 4)] as Vec3[]) {
      const e = f.projeter(f.matrice(), [p.x, p.y, p.z]), a = placeRedressee(vue, p)!;
      expect(e[0]).toBeCloseTo(600 + a.x * 400, 1);
      expect(e[1]).toBeCloseTo(400 - a.y * 400, 1);
    }
  });

  it("la scène garde le réglage : lots, copie sans position, présentation", () => {
    const base = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const s = ajouterScenes(pousserTirer(base, Object.keys(base.racine.faces)[0]!, 3).modele, [
      { nom: "Rue", ...vue, projection: "perspective", verticales: true },
      { nom: "Autre", ...vue, projection: "perspective" },
    ]);
    const [rue, autre] = s.extra as [string, string];
    const vers = (source: string, cible: string) => {
      const r = apercuPropagationScenes(s.modele, { source, cibles: [cible], options: ["camera"] });
      return r.ok ? r.scenes[0] : null;
    };
    expect(vers(rue, autre)).toMatchObject({ verticales: true });
    expect(vers(autre, rue)).not.toHaveProperty("verticales");
    const copie = copieSansPosition(s.modele);
    expect(JSON.stringify(copie)).toContain('"verticales":true');
    const a = ajouterScenePlan(s.modele, { plans: [], champDeVision: 50 }, autre, null);
    const b = a.ok && ajouterScenePlan(s.modele, a.plan, rue, 0);
    if (!b || !b.ok) throw new Error("scènes non ajoutées");
    expect(b.plan.plans.map((p) => p.verticales)).toEqual([undefined, true]);
    expect(estPlanDeVol(b.plan)).toBe(true);
    expect(estPlanDeVol({ ...b.plan, plans: [{ ...b.plan.plans[0]!, verticales: "oui" }] })).toBe(false);
    expect(cameraALaProgression(b.plan, 0)!.verticales ?? 0).toBe(0);
    expect(cameraALaProgression(b.plan, 0.5)!.verticales).toBeGreaterThan(0);
    expect(cameraALaProgression(b.plan, 1)!.verticales).toBe(1);
  });
});
