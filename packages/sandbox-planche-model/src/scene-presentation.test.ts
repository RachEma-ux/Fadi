/**
 * Cas 4, lot C2, volet P, étape 2 : scène de présentation (point 58 du 29.11.2026). Caméras du plan de vol accepté,
 * étiquettes des locaux, extras du format, version allégée au budget de triangles et à l'écart admis, reproductibilité.
 */
import { describe, expect, it } from "vitest";
import { type Modele, ajouterRectangle, modeleVide, modifierAnnotations, peindreFacesCote } from "./geometrie-libre.js";
import { creerLocal } from "./locaux.js";
import { ajouterNiveau } from "./niveaux.js";
import { accepterPlanDeVol, proposerPlanDeVol } from "./plan-de-vol.js";
import { FORMAT_SCENE_PRESENTATION, decomposerGlb, echellesMaillages, glbDeScene, preparerScenePresentation } from "./scene-presentation.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

/** Sol de 6 × 4 m devenu local « Séjour » au RDC, plan de vol accepté. */
function maison(): Modele {
  let m = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele;
  const r = ajouterRectangle(m, v3(0, 0, 0), v3(6, 0, 0), v3(0, 4, 0)).modele;
  m = ok(creerLocal(r, Object.keys(r.racine.faces)[0]!, { numero: "0.01", nom: "Séjour" })).modele;
  return accepterPlanDeVol(m, proposerPlanDeVol(m).plan);
}

/** Grille de n × n carreaux de 1 m (2 n² triangles) ; `relief` soulève un sommet sur deux (surface non plane). */
function grille(n: number, relief = 0): Modele {
  let m = modeleVide();
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const z = relief && (i + j) % 2 ? relief : 0;
      m = ajouterRectangle(m, v3(i, j, z), v3(1, 0, 0), v3(0, 1, 0)).modele;
    }
  return m;
}

describe("scène de présentation", () => {
  it("caméras du plan de vol accepté, étiquettes des locaux, extras du format", () => {
    const m = maison();
    const s = preparerScenePresentation(m, { nom: "Maison" });
    const plans = m.annotations!.planDeVol!.plans;
    expect(s.rapport.cameras).toBe(plans.length);
    expect(s.rapport.etiquettes).toBe(1);
    expect(s.rapport.textures).toBe(0);
    const j = s.complete.json;
    expect(j["cameras"]).toHaveLength(plans.length);
    const extras = j["scenes"][0]["extras"]["fadi"];
    expect(extras.format).toBe(FORMAT_SCENE_PRESENTATION);
    expect(extras.version).toBe("complete");
    expect(extras.plans.map((p: { nature: string }) => p.nature)).toEqual(plans.map((p) => p.nature));
    expect(extras.plans[0].debut).toBe(0);
    expect(extras.plans.at(-1).fin).toBeCloseTo(1, 12);
    // Étiquette : nœud au centre du local, surface calculée.
    const e = (j["nodes"] as { extras?: { fadi?: { etiquette?: { nom: string; surface: number; niveau: string } } }; translation?: number[] }[]).find((n) => n.extras?.fadi?.etiquette);
    expect(e?.extras?.fadi?.etiquette).toMatchObject({ nom: "Séjour", niveau: "RDC" });
    expect(e?.extras?.fadi?.etiquette?.surface).toBeCloseTo(24, 9);
    expect(e?.translation).toEqual([3, 2, 0]);
  });

  it("la caméra glTF regarde de la station vers la visée (−Z local)", () => {
    const m = maison();
    const s = preparerScenePresentation(m);
    const p = m.annotations!.planDeVol!.plans[0]!;
    const i = s.complete.json["scenes"][0]["extras"]["fadi"].plans[0].camera as number;
    const mat = s.complete.json["nodes"][i]["matrix"] as number[];
    expect(mat.slice(12, 15)).toEqual([p.position.x, p.position.y, p.position.z]);
    const f = { x: p.cible.x - p.position.x, y: p.cible.y - p.position.y, z: p.cible.z - p.position.z };
    const l = Math.hypot(f.x, f.y, f.z);
    expect(-mat[8]!).toBeCloseTo(f.x / l, 9);
    expect(-mat[9]!).toBeCloseTo(f.y / l, 9);
    expect(-mat[10]!).toBeCloseTo(f.z / l, 9);
  });

  it("sans plan de vol accepté : aucune caméra", () => {
    const s = preparerScenePresentation(grille(2));
    expect(s.rapport.cameras).toBe(0);
    expect(s.complete.json["cameras"]).toBeUndefined();
  });

  it("face sans matière : blanc mat, jamais le métal par défaut de glTF (faces à l'ombre noires) ; matière posée gardée", () => {
    const m0 = maison();
    let chene = "";
    const a = modifierAnnotations(m0, (an, id) => {
      chene = id("m");
      an.materiaux[chene] = { id: chene, nom: "Chêne", couleur: "#b08040" };
    }).modele;
    const peint = peindreFacesCote(a, [Object.keys(a.racine.faces)[0]!], "recto", chene).modele;
    for (const m of [m0, grille(2), peint])
      for (const v of [preparerScenePresentation(m).complete, preparerScenePresentation(m).allegee]) {
        const mats = v.json["materials"] as { name?: string; pbrMetallicRoughness: { metallicFactor?: number } }[];
        for (const mm of v.json["meshes"]) for (const pr of mm["primitives"]) {
          expect(pr["material"]).toBeTypeOf("number");
          expect(mats[pr["material"]]!.pbrMetallicRoughness.metallicFactor).toBe(0);
        }
      }
    const mats = preparerScenePresentation(peint).complete.json["materials"] as { name: string }[];
    expect(mats.map((x) => x.name)).toContain("Chêne");
  });

  it("sous le budget : la version allégée est la complète", () => {
    const s = preparerScenePresentation(grille(3));
    expect(s.rapport.trianglesComplete).toBe(18);
    expect(s.rapport.trianglesAllegee).toBe(18);
    expect(s.rapport.budgetAtteint).toBe(true);
    expect(s.allegee.json["scenes"][0]["extras"]["fadi"].version).toBe("allegee");
  });

  it("au-delà du budget : réduite dans l'écart admis, la complète intacte", () => {
    const s = preparerScenePresentation(grille(10), { budget: 60 });
    expect(s.rapport.trianglesComplete).toBe(200);
    expect(s.rapport.trianglesAllegee).toBeLessThanOrEqual(60);
    expect(s.rapport.budgetAtteint).toBe(true);
    expect(s.rapport.ecartAllegee).toBeLessThanOrEqual(0.02);
    expect(s.rapport.maillagesGardes).toBe(0);
    // Le .glb allégé se relit : mêmes accesseurs, moins de triangles.
    const relu = decomposerGlb(glbDeScene(s.allegee));
    const idx = relu.json["meshes"][0]["primitives"][0]["indices"] as number;
    expect(relu.json["accessors"][idx]["count"] / 3).toBe(s.rapport.trianglesAllegee);
  });

  it("écart admis dépassé : le maillage est gardé tel quel et compté, le budget non atteint est dit", () => {
    // Écart admis impossible à tenir (négatif) : aucune réduction n'est acceptée.
    const s = preparerScenePresentation(grille(10), { budget: 60, ecartMax: -1 });
    expect(s.rapport.maillagesGardes).toBeGreaterThan(0);
    expect(s.rapport.budgetAtteint).toBe(false);
    expect(s.rapport.trianglesAllegee).toBe(s.rapport.trianglesComplete);
  });

  it("budget hors d'atteinte sans dépasser l'écart : réduit autant que possible, budget non atteint dit", () => {
    const s = preparerScenePresentation(grille(6, 0.5), { budget: 10 });
    expect(s.rapport.trianglesAllegee).toBeLessThan(s.rapport.trianglesComplete);
    expect(s.rapport.budgetAtteint).toBe(false);
    expect(s.rapport.ecartAllegee).toBeLessThanOrEqual(0.02);
  });

  it("l'écart se mesure dans la scène : échelles des poses composées, la plus grande retenue par maillage", () => {
    const echelle = (k: number) => [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1];
    const json = {
      scenes: [{ nodes: [0] }],
      nodes: [{ children: [1, 2] }, { mesh: 0, matrix: echelle(100) }, { matrix: echelle(2), children: [3] }, { mesh: 0, scale: [3, 1, 1] }, { mesh: 1 }],
      meshes: [{ primitives: [] }, { primitives: [] }],
    };
    // Maillage 0 : posé à 100 et à 2 × 3 = 6, le plus grand compte ; maillage 1 hors scène : 1.
    expect(echellesMaillages(json)).toEqual([100, 1]);
  });

  it("verso omis par l'export : compté au rapport de la scène", () => {
    let mat = "";
    const a = modifierAnnotations(modeleVide(), (an, id) => {
      mat = id("m");
      an.materiaux[mat] = { id: mat, nom: "Rouge", couleur: "#c03030" };
    }).modele;
    const r = ajouterRectangle(a, v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
    expect(preparerScenePresentation(r).rapport.versoOmis).toBe(0);
    const verso = peindreFacesCote(r, [Object.keys(r.racine.faces)[0]!], "verso", mat).modele;
    expect(preparerScenePresentation(verso).rapport.versoOmis).toBe(1);
  });

  it("reproductible : même modèle, mêmes octets", () => {
    const m = maison();
    expect(glbDeScene(preparerScenePresentation(m).complete)).toEqual(glbDeScene(preparerScenePresentation(m).complete));
  });
});
