import { describe, expect, it } from "vitest";
import { concevoirEscalierV2, type ParametresTypologieEscalierV2 } from "./escaliers-typologies-v2.js";

const base = { hauteurM: 3.2, contremarches: 16, gironM: 0.30, largeurM: 1, epaisseurM: 0.1,
  materiau: "bois", contexte: "interieur", gardeCorps: { cote: "deux", hauteurM: 1 } } as const;
const courbe = { ...base, type: "courbe", rayonInterieurM: 1.5, sens: "gauche" } as const;
const helicoidal = { ...base, type: "helicoidal", hauteurM: 4.8, contremarches: 24, gironM: 0.32,
  rayonInterieurM: 0.35, sens: "droite", degagementEntreToursM: 2 } as const;
const divergent = { ...base, type: "divergent", contremarchesAvantPalier: 8, profondeurPalierM: 1.25 } as const;

const etudier = (p: ParametresTypologieEscalierV2) => {
  const r = concevoirEscalierV2(p);
  if (!r.ok) throw Error(r.erreur);
  return r.conception;
};

describe("conception pure des nouvelles typologies d'escalier Planche", () => {
  it.each([courbe, helicoidal, divergent])("repère, unités et fermeture des surfaces : $type", (p) => {
    const c = etudier(p);
    expect(c.unite).toBe("m");
    expect(c.departM).toEqual({ x: 0, y: 0, z: 0 });
    expect(c.arriveesM.every(q => q.z === p.hauteurM)).toBe(true);
    expect(c.hauteurMarcheM * p.contremarches).toBeCloseTo(p.hauteurM);
    expect(c.materiau).toBe(p.materiau);
    expect(c.contexte).toBe(p.contexte);
    for (const m of c.surfaces) {
      expect(m.contourM.length).toBeGreaterThanOrEqual(4);
      expect(new Set(m.contourM.map(q => JSON.stringify(q))).size).toBe(m.contourM.length);
      const aireDouble = m.contourM.reduce((aire, [x,y], i) => {
        const [xx, yy] = m.contourM[(i + 1) % m.contourM.length]!;
        return aire + x * yy - xx * y;
      }, 0);
      expect(aireDouble).toBeGreaterThan(0);
      expect(m.dessusM - m.dessousM).toBeCloseTo(p.epaisseurM);
      expect(m.dessusM).toBeLessThan(p.hauteurM);
    }
  });

  it("un arc partage exactement ses nez de marches, respecte le giron médian et se retourne", () => {
    const a = etudier(courbe), b = etudier({ ...courbe, sens: "droite" });
    expect(a.surfaces).toHaveLength(courbe.contremarches - 1);
    for (let i = 1; i < a.surfaces.length; i++) {
      const avant = a.surfaces[i-1]!, apres = a.surfaces[i]!;
      expect(avant.contourM.filter(q => apres.contourM.some(r => q[0] === r[0] && q[1] === r[1]))).toHaveLength(2);
    }
    const q = a.arriveesM[0]!, inverse = b.arriveesM[0]!;
    const r = courbe.rayonInterieurM + courbe.largeurM/2;
    expect(Math.atan2(q.x, r - q.y) * r).toBeCloseTo((courbe.contremarches - 1) * courbe.gironM);
    expect(inverse).toEqual({ x: q.x, y: -q.y, z: q.z });
    expect(a.axesGardeCorps).toHaveLength(2);
    expect(a.axesGardeCorps.every(axe => axe.pointsM.at(-1)?.z === courbe.hauteurM + base.gardeCorps.hauteurM)).toBe(true);
  });

  it("dessine réellement un tour complet et mesure le dégagement déclaré avant de l'accepter", () => {
    const c = etudier(helicoidal);
    const bord = c.axesGardeCorps[0]!.pointsM;
    const angles = bord.map(q => Math.atan2(q.x, (helicoidal.rayonInterieurM+helicoidal.largeurM/2) + q.y));
    const avance = angles.slice(1).reduce((a, v, i) => a + ((v - angles[i]! + 2*Math.PI) % (2*Math.PI)), 0);
    expect(avance).toBeGreaterThan(2 * Math.PI);
    expect(concevoirEscalierV2({ ...helicoidal, degagementEntreToursM: 4 })).toEqual({ ok: false, erreur: "degagement" });
    expect(concevoirEscalierV2({ ...helicoidal, rayonInterieurM: 10 })).toEqual({ ok: false, erreur: "rotation" });
    expect(concevoirEscalierV2({ ...helicoidal, type: "courbe" })).toEqual({ ok: false, erreur: "rotation" });
  });

  it("relie deux sorties et ne met aucune barre en travers du seuil ou des passages", () => {
    const c = etudier({ ...divergent, gardeCorps: { cote: "deux", hauteurM: 1.15 } });
    expect(c.arriveesM).toHaveLength(2);
    expect(c.arriveesM[0]!.y).toBeCloseTo(-c.arriveesM[1]!.y);
    const k = divergent.contremarchesAvantPalier;
    const palier = c.surfaces.filter(q => q.role === "palier");
    expect(palier).toHaveLength(1);
    expect(palier[0]!.dessusM).toBeCloseTo(k * c.hauteurMarcheM);
    for (const volee of ["gauche", "droite"] as const) {
      const marches = c.surfaces.filter(q => q.volee === volee);
      expect(marches.map(q => q.rang)).toEqual([9,10,11,12,13,14,15]);
      const frontiere = volee === "gauche" ? base.largeurM / 2 : -base.largeurM / 2;
      expect(marches[0]!.contourM.filter(q => q[1] === frontiere)).toHaveLength(2);
      const rails = c.axesGardeCorps.filter(a => a.volee === volee);
      expect(rails).toHaveLength(2);
      expect(rails.every(a => a.pointsM[0]?.y === frontiere && a.pointsM.at(-1)?.z === divergent.hauteurM + 1.15)).toBe(true);
    }
    const [minX, maxX] = [Math.min, Math.max].map(f => f(...palier[0]!.contourM.map(q => q[0])));
    const axesPalier = c.axesGardeCorps.filter(q => q.volee === "palier");
    expect(axesPalier).toHaveLength(4);
    for (const a of axesPalier) {
      expect(a.pointsM.every(q => q.x === maxX || (q.x >= minX! && q.x <= maxX! - base.largeurM))).toBe(true);
    }
  });

  it("permet zéro, un ou deux axes latéraux sans changer la géométrie", () => {
    const { gardeCorps: _garde, ...sansGarde } = courbe;
    const sans = etudier(sansGarde);
    const gauche = etudier({ ...courbe, gardeCorps: { cote: "gauche", hauteurM: 0.95 } });
    expect(sans.axesGardeCorps).toEqual([]);
    expect(gauche.axesGardeCorps.map(q => q.cote)).toEqual(["gauche"]);
    expect(gauche.surfaces).toEqual(sans.surfaces);
  });

  it("rejette l'entrée ambiguë ou dégénérée et n'invente pas une typologie", () => {
    expect(concevoirEscalierV2({ ...courbe, largeurM: Infinity })).toEqual({ ok: false, erreur: "dimensions" });
    expect(concevoirEscalierV2({ ...courbe, hauteurM: 0.2 })).toEqual({ ok: false, erreur: "dimensions" });
    expect(concevoirEscalierV2({ ...courbe, contremarches: 15.5 })).toEqual({ ok: false, erreur: "hauteurs" });
    expect(concevoirEscalierV2({ ...courbe, rayonInterieurM: 0 })).toEqual({ ok: false, erreur: "rayon" });
    expect(concevoirEscalierV2({ ...divergent, profondeurPalierM: 0.5 })).toEqual({ ok: false, erreur: "palier" });
    expect(concevoirEscalierV2({ ...divergent, contremarchesAvantPalier: 15 })).toEqual({ ok: false, erreur: "palier" });
    expect(concevoirEscalierV2({ ...courbe, gardeCorps: { cote: "droite", hauteurM: 0 } })).toEqual({ ok: false, erreur: "garde-corps" });
    const inconnu = { ...courbe, type: "autre" } as unknown as ParametresTypologieEscalierV2;
    expect(concevoirEscalierV2(inconnu)).toEqual({ ok: false, erreur: "typologie" });
  });
});

it("V3 : la foulée explicite modifie la géométrie et ne peut sortir de la largeur",()=>{
 const initial=etudier(courbe);
 const modifie=etudier({...courbe,fouleeM:0.8});
 expect(modifie.arriveesM).not.toEqual(initial.arriveesM);
 expect(concevoirEscalierV2({...courbe,fouleeM:2}).ok).toBe(false);
});

describe("foulée de la confirmation native", () => {
  const vol = { hauteurM: 3, contremarches: 14, largeurM: 1, gironM: .27, epaisseurM: .1,
    materiau: "bois", contexte: "interieur" } as const;

  it.each(["palier", "l", "u", "balance"] as const)("rejoint les deux seuils dans les deux sens · %s", type => {
    const p = { ...vol, type, contremarchesAvantPalier: 6, profondeurPalierM: 1.3, videCentralM: .2 };
    const gauche = etudier({ ...p, sens: "gauche" });
    const droite = etudier({ ...p, sens: "droite" });
    const ligne = gauche.ligneFouleeM!;
    expect(ligne[0]).toEqual([0, 0]);
    expect(ligne.at(-1)).toEqual([gauche.arriveesM[0]!.x, gauche.arriveesM[0]!.y]);
    expect(ligne).toHaveLength({ palier: 2, l: 3, u: 4, balance: 6 }[type]);
    ligne.forEach(([x,y], i) => {
      expect(droite.ligneFouleeM![i]![0]).toBeCloseTo(x);
      expect(droite.ligneFouleeM![i]![1]).toBeCloseTo(-y);
    });
    if (type === "u") expect(ligne[1]![0]).toBeCloseTo(5 * vol.gironM + .65);
  });

  it.each(["gauche", "droite"] as const)("respecte le décalage et les onglets du tracé · %s", sens => {
    const c = etudier({ ...vol, type: "courbe", sens, fouleeM: .23, trajetM: [[0,0],[2,0],[4,.5],[6,1.5]] });
    const ligne = c.ligneFouleeM!;
    expect(ligne[0]![1]).toBeCloseTo(sens === "gauche" ? -.23 : .23);
    const longueur = ligne.slice(1).reduce((s,[x,y],i) =>
      s + Math.hypot(x-ligne[i]![0],y-ligne[i]![1]), 0);
    expect(longueur).toBeCloseTo(c.gironFouleeM! * c.surfaces.length, 9);
  });

  it("utilise le rayon de foulée saisi et les subdivisions des marches hélicoïdales", () => {
    const c = etudier({ ...helicoidal, fouleeM: .4 });
    const ligne = c.ligneFouleeM!;
    expect(ligne).toHaveLength(1 + c.surfaces.reduce((n,s) => n + s.contourM.length/2 - 1, 0));
    for (const [x,y] of ligne) expect(Math.hypot(x, y + .85)).toBeCloseTo(.75);
    expect(etudier(divergent).ligneFouleeM).toBeUndefined();
  });
});
