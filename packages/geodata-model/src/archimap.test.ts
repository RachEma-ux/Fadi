/**
 * Matrice ArchiMap (V01) : un essai par fonction, sur son critère écrit, pour la part qui se juge sans serveur.
 * Un essai titré « manque » constate l'absence de la fonction : la ligne reste « partiel » dans
 * docs/workstreams/geodata/V01-MATRICE-CLOTURE.tsv, avec son motif. Quand la fonction arrive, l'essai échoue et la ligne se
 * relit. Aucune parité n'est déduite de ces essais. Suite : packages/sandbox-planche-model/src/archimap-fabrication.test.ts,
 * apps/api/src/lib/geodata/archimap-glb.test.ts et apps/web/e2e/geodata-archimap.mjs.
 * Témoins synthétiques : aucune donnée réelle.
 */
import { describe, expect, it } from "vitest";
import { classer, COULEUR_ABSENTE, legende } from "./classification.js";
import { COMPOSITION_INITIALE, validerComposition } from "./composition.js";
import { composerPlanDiagramme, encoderExportDiagramme, type CalqueExport } from "./export-diagramme.js";
import { distanceM } from "./mesures.js";
import { decalagesEclates } from "./presentation-diagramme.js";
import { couleurPixel, validerDeclarationRaster } from "./raster.js";
import { ligneDeVisee, type SceneG14, type VolumeG14 } from "./visibilite.js";

const octetsEnTexte = (octets: Uint8Array) => Array.from(octets, (c) => String.fromCharCode(c)).join("");

const zone = { id: "zone-t", revision: 1, geometrie: { type: "Polygon", coordinates: [[[6.6, 46.5], [6.61, 46.5], [6.61, 46.51], [6.6, 46.51], [6.6, 46.5]]] } };
const batiments: CalqueExport = {
  coucheId: "batiments", versionId: "v1", titre: "Bâtiments (synthétique)", opacite: 1,
  objets: [{ code: "b1", couleur: "#cc7711", geometrie: { type: "Polygon", coordinates: [[[6.602, 46.502], [6.606, 46.502], [6.606, 46.506], [6.602, 46.506], [6.602, 46.502]]] } }],
  legende: [{ libelle: "Bâtiments (synthétique)", couleur: "#cc7711" }], attribution: "Jeu témoin", licence: "Essai",
};
const eau: CalqueExport = {
  coucheId: "eau", versionId: "v3", titre: "Eau (synthétique)", opacite: 0.5,
  objets: [{ code: "e1", couleur: "#2563eb", geometrie: { type: "LineString", coordinates: [[6.6, 46.505], [6.61, 46.505]] } }],
  legende: [{ libelle: "Eau (synthétique)", couleur: "#2563eb" }], attribution: "Jeu témoin", licence: "Essai",
};
const composer = (calques: readonly CalqueExport[]) => {
  const r = composerPlanDiagramme({
    diagramme: { id: "gdd_essai", revision: 1, nom: "Témoin" }, zone, cadre: "rectangle",
    traces: [{ type: "contour", visible: true, opacite: 1 }], calques, decisionExportId: "gdxd_1", calqueSeul: null,
  });
  if (!r.ok) throw new Error(r.motif);
  return r.plan;
};

describe("C03 · remplissage, trait, épaisseur et hachures", () => {
  const avec = (style: unknown, opacite = 0.4) => validerComposition(JSON.parse(JSON.stringify({
    ...COMPOSITION_INITIALE, couches: [{ coucheId: "batiments", versionId: "v1", visible: true, opacite, style, filtre: null }],
  })));

  it("couleur et opacité du remplissage changent séparément et se relisent sans perte", () => {
    for (const [couleur, opacite] of [["#cc7711", 0.4], ["#2563eb", 0.4], ["#2563eb", 0.9]] as const) {
      const r = avec({ mode: "simple", couleur }, opacite);
      expect(r.ok && r.composition.couches[0]).toMatchObject({ opacite, style: { mode: "simple", couleur } });
    }
  });

  it("manque : ni couleur de trait, ni épaisseur, ni hachure ne survivent à une composition relue", () => {
    const r = avec({ mode: "simple", couleur: "#cc7711", couleurTrait: "#000000", epaisseur: 3, hachure: "diagonale" });
    expect(r.ok && r.composition.couches[0]!.style).toEqual({ mode: "simple", couleur: "#cc7711" });
  });
});

describe("T03 · bandes altimétriques", () => {
  // Cinq altitudes connues (m), bornes 100, 200 et 300 m.
  const altitudes = [40, 100, 199.9, 250, 620], bornes = [100, 200, 300], palette = ["#ffffcc", "#a1dab4", "#41b6c4", "#253494"];

  it("bornes et palette posées sur un indicateur d'altitude : classe, couleur et légende attendues", () => {
    expect(altitudes.map((z) => classer({ valeur: z, motifAbsence: null }, bornes))).toEqual([0, 1, 1, 2, 3]);
    const entrees = legende(altitudes.map((valeur) => ({ valeur, motifAbsence: null })), bornes, palette, (x) => `${x} m`);
    expect(entrees.map((e) => [e.libelle, e.couleur, e.effectif])).toEqual([
      ["< 100 m", "#ffffcc", 1], ["100 m – < 200 m", "#a1dab4", 2], ["200 m – < 300 m", "#41b6c4", 1], ["≥ 300 m", "#253494", 1],
      ["Valeur absente", COULEUR_ABSENTE, 0],
    ]);
  });

  it("manque : le relief se colore en dégradé continu ; une classe y vaut une valeur exacte, jamais une bande", () => {
    const degrade = { palette: "relief", min: 0, max: 400, classes: null } as const;
    expect(couleurPixel(110, degrade)).not.toEqual(couleurPixel(190, degrade));
    const classes = [{ valeur: 100, libelle: "100 à 200 m", couleur: "#a1dab4" }];
    expect(couleurPixel(100, { ...degrade, classes })).toEqual([0xa1, 0xda, 0xb4, 255]);
    expect(couleurPixel(150, { ...degrade, classes })).toEqual([0, 0, 0, 0]);
    // Une bande déclarée avec ses bornes n'est pas une classe du contrat.
    expect(validerDeclarationRaster({ unite: "m", grandeur: "altitude", palette: "relief", classes: [{ min: 100, max: 200, libelle: "bande", couleur: "#a1dab4" }] }).ok).toBe(false);
  });
});

describe("V02 · visibilité en trois dimensions", () => {
  const p = (x: number, y: number, z = 0) => ({ repere: "local" as const, x, y, z });
  const boite = (id: string, x: number, X: number, haut: number): VolumeG14 =>
    ({ id, contour: [p(x, -10), p(X, -10), p(X, 10), p(x, 10)], bas: 0, haut });
  // Œil à 1,60 m ; bâtiment bas de 6 m à 20 m ; bâtiment haut de 30 m à 60 m.
  const scene: SceneG14 = { revision: "essai", observateur: p(0, 0, 1.6), rayonCouvertM: 200, volumes: [boite("bas", 20, 30, 6), boite("haut", 60, 80, 30)] };
  // Rayon rasant le bord proche du toit bas : hauteur vue à 60 m = 1,6 + (6 − 1,6) × 60 / 20 = 14,8 m.
  const vueSur = (z: number) => ligneDeVisee(scene, p(60, 0, z)).valeur;

  it("le haut du grand bâtiment se voit derrière le petit, à partir de la hauteur calculée à la main", () => {
    expect(vueSur(14)).toMatchObject({ libre: false, obstacle: "bas" });
    expect(vueSur(15.5)).toMatchObject({ libre: true, obstacle: null });
    expect(vueSur(30)).toMatchObject({ libre: true, obstacle: null });
  });

  it("manque : aucune ligne d'horizon n'est rendue par le module de visibilité", async () => {
    expect(Object.keys(await import("./visibilite.js")).sort()).toEqual(["fractionCielVisible", "isovisteHorizontale", "ligneDeVisee"]);
  });
});

describe("D04 · projections à un et deux points de fuite", () => {
  it("manque : une vue enregistrée ne garde qu'un centre, un zoom et un cap ; aucune projection ne s'y sauve", () => {
    const r = validerComposition({ ...COMPOSITION_INITIALE, camera: { lon: 6.6, lat: 46.5, zoom: 15, cap: 30, projection: "deux-points", inclinaison: 45 } });
    expect(r.ok && r.composition.camera).toEqual({ lon: 6.6, lat: 46.5, zoom: 15, cap: 30 });
  });
});

describe("K01 · vues enregistrées", () => {
  it("centre, zoom et cap se relisent exactement", () => {
    const camera = { lon: -7.588123456, lat: 33.573987654, zoom: 14.25, cap: 211.5 };
    const r = validerComposition(JSON.parse(JSON.stringify({ ...COMPOSITION_INITIALE, camera })));
    expect(r.ok && r.composition.camera).toEqual(camera);
  });

  it("manque : ni inclinaison, ni miniature ne sont gardées avec la vue", () => {
    const r = validerComposition({ ...COMPOSITION_INITIALE, miniature: "octets", camera: { lon: 0, lat: 0, zoom: 3, cap: 0, inclinaison: 60 } });
    expect(r.ok && Object.keys(r.composition).sort()).toEqual(["camera", "couches", "fond", "format"]);
    expect(r.ok && Object.keys(r.composition.camera).sort()).toEqual(["cap", "lat", "lon", "zoom"]);
  });
});

describe("D07 · empilement de plans", () => {
  it("chaque plan garde son style et son échelle, seul ou empilé", () => {
    const ensemble = composer([batiments, eau]);
    for (const calque of [batiments, eau]) {
      const seul = composer([calque]);
      expect(ensemble.barreMetres).toBe(seul.barreMetres);
      const groupe = (plan: typeof ensemble) => plan.groupes.find((g) => g.id === `calque-${calque.coucheId}`);
      expect(groupe(seul)).toBeDefined();
      expect(groupe(ensemble)).toEqual(groupe(seul));
    }
    // L'empilement n'est qu'une translation verticale par rang : il ne touche ni au style ni à l'échelle.
    expect(decalagesEclates([0, 1, 2], 12.5)).toEqual([0, 12.5, 25]);
  });
});

describe("X03 · SVG vectoriel du diagramme", () => {
  const plan = composer([batiments, eau]);
  const svg = octetsEnTexte(encoderExportDiagramme(plan, "svg").octets);

  it("formes éditables : une courbe fermée par polygone, une ouverte par ligne, aucune image", () => {
    const groupe = (id: string) => svg.slice(svg.indexOf(`id="calque-${id}"`)).split("</g>")[0]!;
    expect(groupe("batiments").match(/<path /g)).toHaveLength(1);
    expect(groupe("batiments")).toMatch(/ d="M[^"]*Z"/);
    expect(groupe("eau")).not.toMatch(/ d="M[^"]*Z"/);
    expect(svg).not.toMatch(/<image|<foreignObject|data:image/);
  });

  it("dimensions : le côté tracé du bâtiment, ramené en mètres par la barre d'échelle, vaut sa longueur au sol", () => {
    const d = svg.slice(svg.indexOf('id="calque-batiments"')).match(/ d="M([^"]*)Z"/)![1]!;
    const points = [...d.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
    const cote = Math.hypot(points[1]![0] - points[0]![0], points[1]![1] - points[0]![1]);
    const auSol = distanceM({ repere: "geographic", lon: 6.602, lat: 46.502 }, { repere: "geographic", lon: 6.606, lat: 46.502 });
    // La barre fait 50 unités. Le plan est écrit au centième d'unité ; l'écart vient de la sphère contre l'ellipsoïde.
    expect(Math.abs(cote * plan.barreMetres / 50 - auSol) / auSol).toBeLessThan(0.004);
  });

  it("manque : le fichier n'annonce aucune taille en millimètres", () => {
    expect(svg.match(/<svg [^>]*>/)![0]).not.toMatch(/(width|height)="[\d.]+mm"/);
  });
});

describe("X04 · PDF vectoriel du diagramme", () => {
  const plan = composer([batiments, eau]);
  const pdf = octetsEnTexte(encoderExportDiagramme(plan, "pdf").octets);

  it("vecteurs conservés, textes en vraies lettres et échelle de la page vérifiée", () => {
    expect(pdf).not.toMatch(/\/Subtype ?\/Image/);
    expect(pdf).toMatch(/\/Subtype ?\/Type1/);
    expect(pdf).toContain("(Eau \\(synth\xe9tique\\)) Tj");
    // La barre fait 50 unités d'un plan de 220 unités tracé sur 180 mm : 40,9 mm sur la page, en points de 1/72 de pouce.
    const [, x0, , , , x1] = pdf.match(/([\d.]+) ([\d.]+) m \1 ([\d.]+) l (([\d.]+)) \3 l \4 \2 l S/)!;
    expect((Number(x1) - Number(x0)) * 25.4 / 72).toBeCloseTo(50 * 180 / 220, 2);
  });

  it("manque : la police n'est pas incorporée, l'échelle reste dite approximative", () => {
    expect(pdf).not.toMatch(/\/FontFile/);
    expect(plan.cartouche.find((l) => l.nature === "echelle")!.texte).toMatch(/approx|environ|≈/i);
  });
});
