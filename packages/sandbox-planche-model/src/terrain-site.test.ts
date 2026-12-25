import { describe, expect, it } from "vitest";
import { ajouterTriangles, contexte, grouper, eclater, effacerEntites, modeleVide, verrouillerOccurrences } from "./geometrie-libre.js";
import { exporterIfc } from "./echanges-ifc.js";
import { exporterObj, exporterStl, exporterStlImpression } from "./echanges.js";
import { lireIfcComplet } from "./echanges-ifc-lecture.js";
import { importerIfc, rapportExport, texteRapport } from "./echanges-l6.js";
import { donneesPourImpression } from "./representation.js";
import { v3 } from "./vecteur.js";
import { ecrireVisionneuse } from "./visionneuse.js";
import { dxfVue } from "./dxf-feuilles.js";
import { exporterIfcStructure, importerIfcStructure, lireIfcStructure, relireIfcStructure } from "./ifc-structure.js";
import { creditsLus, creditsNonRepris, mentionsTerrainSite, pireMotif } from "./origine-objets.js";
import { projeterPlan, svgPlan } from "./plan-vectoriel.js";
import { texteCote, valeurCote } from "./cotes.js";
import { exporterGltf } from "./echanges-gltf.js";
import { ajouterFenetre, composerFeuille, creerFeuille, type LibellesFeuille } from "./feuilles.js";
import { decomposerGlb, preparerScenePresentation } from "./scene-presentation.js";
import {
  PLAFOND_POINTS_TERRAIN_SITE,
  altitudeTerrainSite,
  construireTerrainSite,
  controlerReferences,
  creditTerrainAReprendre,
  depuisDessin,
  planTerrainSite,
  replierMention,
  poserGrilleCotesTerrain,
  poserTerrainSite,
  terrainSiteDe,
  versDessin,
  type PointTerrainLu,
  type SourceTerrainLue,
} from "./terrain-site.js";

const EMPL = { latitude: 46.5191, longitude: 6.6323, nord: 30 };
const SOURCE: SourceTerrainLue = { versionId: "v1", titre: "MNT d'essai", produit: "MNT", pas: { metres: 1 }, referenceVerticale: { statut: "declaree", code: "EPSG:5720", libelle: "NGF-IGN69" } };
/** Terrain d'essai : un plan incliné connu (aucune donnée réelle). */
const alt = (x: number, y: number) => 412 + 0.05 * x - 0.02 * y;

/** Simule GeoData : chaque profil est échantillonné aux abscisses du plan, altitude lue sur le plan d'essai. */
function profils(largeur: number, profondeur: number, pas: number, trou?: (x: number, y: number) => boolean): PointTerrainLu[][] {
  const xs: number[] = [];
  for (let k = 0; k * pas < largeur - 1e-9; k++) xs.push(k * pas);
  xs.push(largeur);
  const ys: number[] = [];
  for (let k = 0; k * pas < profondeur - 1e-9; k++) ys.push(k * pas);
  ys.push(profondeur);
  return ys.map((yy) =>
    xs.map((xx) => {
      const x = xx - largeur / 2;
      const y = yy - profondeur / 2;
      const [lon, lat] = depuisDessin(EMPL, x, y);
      return { lon, lat, altitude: trou?.(x, y) ? null : alt(x, y), source: "v1" };
    }),
  );
}

describe("terrain du site depuis GeoData (cas 4, C3, étape 1)", () => {
  it("convertit le dessin en WGS 84 et retour, nord vrai compris", () => {
    for (const [x, y] of [[0, 0], [60, -40], [-25.5, 33.3]] as const) {
      const [lon, lat] = depuisDessin(EMPL, x, y);
      const r = versDessin(EMPL, lon, lat);
      expect(r.x).toBeCloseTo(x, 9);
      expect(r.y).toBeCloseTo(y, 9);
    }
    // Avec un nord à 0°, l'axe vert pointe vers le nord : la latitude monte, la longitude ne bouge pas.
    const [lon, lat] = depuisDessin({ ...EMPL, nord: 0 }, 0, 100);
    expect(lon).toBeCloseTo(EMPL.longitude, 12);
    expect((lat - EMPL.latitude) * 111_000).toBeGreaterThan(99);
  });

  it("prépare un profil par rang et refuse sans Emplacement, réglage faux ou grille trop grande", () => {
    const p = planTerrainSite(EMPL, { largeur: 120, profondeur: 80, pas: 2, produit: "MNT" });
    expect(p.ok && [p.nx, p.ny, p.points, p.triangles, p.lignes.length]).toEqual([61, 41, 2501, 4800, 41]);
    expect(planTerrainSite(null, { largeur: 120, profondeur: 80, pas: 2, produit: "MNT" })).toEqual({ ok: false, erreur: "emplacement" });
    expect(planTerrainSite(EMPL, { largeur: 120, profondeur: 80, pas: 0, produit: "MNT" })).toEqual({ ok: false, erreur: "reglage" });
    const trop = planTerrainSite(EMPL, { largeur: 1000, profondeur: 1000, pas: 1, produit: "MNT" });
    expect(!trop.ok && trop.erreur).toBe("trop-grand");
    expect(!trop.ok && (trop.points ?? 0) > PLAFOND_POINTS_TERRAIN_SITE).toBe(true);
    // Un pas minuscule est refusé par le compte, sans allouer les abscisses (200 millions de points ici).
    const minuscule = planTerrainSite(EMPL, { largeur: 120, profondeur: 80, pas: 0.000001, produit: "MNT" });
    expect(!minuscule.ok && minuscule.erreur).toBe("trop-grand");
    expect(!minuscule.ok && (minuscule.points ?? 0) > 9e15).toBe(true);
    // Le compte suit les abscisses, bout compris, pour un pas qui ne tombe pas juste.
    const p3 = planTerrainSite(EMPL, { largeur: 10, profondeur: 7, pas: 3, produit: "MNT" });
    expect(p3.ok && [p3.nx, p3.ny, p3.points]).toEqual([5, 4, 20]);
  });

  it("refuse une source dont la référence verticale n'est pas celle du ±0,00", () => {
    expect(controlerReferences([SOURCE], "NGF-IGN69")).toBeNull();
    expect(controlerReferences([SOURCE], "epsg:5720")).toBeNull();
    expect(controlerReferences([SOURCE], undefined)).toBe("vertical-absent");
    expect(controlerReferences([SOURCE], "EGM2008")).toBe("vertical-different");
    expect(controlerReferences([{ ...SOURCE, referenceVerticale: { statut: "non-declaree" } }], "NGF-IGN69")).toBe("vertical-different");
  });

  it("triangule en cotes relatives au ±0,00, laisse les lacunes en trous et lit l'altitude au point", () => {
    const rangs = profils(40, 20, 5, (x, y) => Math.abs(x - 10) < 1e-6 && Math.abs(y) < 1e-6);
    expect(construireTerrainSite(EMPL, rangs, null)).toEqual({ ok: false, erreur: "zero" });
    const t = construireTerrainSite(EMPL, rangs, 410);
    if (!t.ok) throw new Error("terrain refusé");
    expect(t.points).toBe(45);
    expect(t.lacunes).toBe(1);
    // 8 × 4 mailles, 2 triangles chacune, moins les 6 triangles qui touchent le point manquant.
    expect(t.faces.length).toBe(64 - 6);
    const info = { produit: "MNT" as const, largeur: 40, profondeur: 20, pas: 5, zero: 410, referenceVerticale: "NGF-IGN69 (EPSG:5720)", sources: [SOURCE], points: t.points, lacunes: t.lacunes, triangles: t.faces.length, charge: "2026-11-29T20:00:00Z" };
    const r = poserTerrainSite(modeleVide(), t.faces, info, "Terrain naturel · GeoData");
    expect(r.remplace).toBe(false);
    const o = r.modele.racine.occurrences[r.occurrence]!;
    expect(o.verrouille).toBe(true);
    // Diagonales adoucies (une par maille gardée : 32 − 2 mailles vides autour du trou), grille tracée.
    const aretes = Object.values(contexte(r.modele, r.occurrence).aretes);
    expect(aretes.filter((a) => a.adoucie).length).toBe(30);
    expect(aretes.filter((a) => !a.adoucie).length).toBeGreaterThan(0);
    expect(terrainSiteDe(r.modele)?.info.lacunes).toBe(1);
    // Le plan d'essai est retrouvé exactement (cote relative = altitude − 410), le trou n'a pas d'altitude.
    const a = altitudeTerrainSite(r.modele, -12.3, 4.1);
    expect(a?.z).toBeCloseTo(alt(-12.3, 4.1) - 410, 6);
    expect(altitudeTerrainSite(r.modele, 10, 0.5)).toBeNull();
    expect(altitudeTerrainSite(r.modele, 300, 0)).toBeNull();
    // Recharger remplace le terrain GeoData (un seul groupe), jamais autre chose.
    // X-377 : posé avant le crédit entier, à reprendre ; un nouveau chargement suffit ; sans relief, rien à dire.
    expect(creditTerrainAReprendre(modeleVide())).toBe(false);
    expect(creditTerrainAReprendre(r.modele)).toBe(true);
    expect(creditTerrainAReprendre(poserTerrainSite(r.modele, t.faces, { ...info, creditEntier: true }, "Terrain naturel · GeoData").modele)).toBe(false);
    const r2 = poserTerrainSite(r.modele, t.faces, info, "Terrain naturel · GeoData");
    expect(r2.remplace).toBe(true);
    expect(Object.values(r2.modele.racine.occurrences).length).toBe(1);
  });

  it("pose une grille de cotes NGF et la remplace quand le pas change", () => {
    const t = construireTerrainSite(EMPL, profils(40, 20, 5, (x, y) => Math.abs(x - 10) < 1e-6 && Math.abs(y) < 1e-6), 410);
    if (!t.ok) throw new Error("terrain refusé");
    const info = { produit: "MNT" as const, largeur: 40, profondeur: 20, pas: 5, zero: 410, referenceVerticale: "NGF-IGN69", sources: [SOURCE], points: t.points, lacunes: t.lacunes, triangles: t.faces.length, charge: "2026-11-29T20:00:00Z" };
    const m = poserTerrainSite(modeleVide(), t.faces, info, "Terrain").modele;
    expect(poserGrilleCotesTerrain(modeleVide(), 10)).toEqual({ ok: false, erreur: "terrain" });
    const g = poserGrilleCotesTerrain(m, 10);
    if (!g.ok) throw new Error("grille refusée");
    // Points (−20…20 pas 10) × (−10…10 pas 10) = 15 ; celui en (10, 0) tombe dans la lacune.
    expect([g.cotes, g.omises]).toEqual([14, 1]);
    const cotes = Object.values(g.modele.annotations?.cotes ?? {});
    expect(cotes.length).toBe(14);
    expect(cotes.every((c) => c.genre === "niveau" && c.reference === "ngf")).toBe(true);
    const g2 = poserGrilleCotesTerrain(g.modele, 20);
    if (!g2.ok) throw new Error("grille refusée");
    expect(Object.values(g2.modele.annotations?.cotes ?? {}).length).toBe(g2.cotes);
    expect(terrainSiteDe(g2.modele)?.info.pasCotes).toBe(20);
  });
});

describe("terrain du site : écarts de la recette F09 sur données réelles (4 décembre 2026)", () => {
  /** Comme `profils`, mais un rang sur deux porte au bout un point presque confondu (profil mesuré dans la projection de GeoData). */
  function profilsAvecDoublons(largeur: number, profondeur: number, pas: number): PointTerrainLu[][] {
    return profils(largeur, profondeur, pas).map((rang, j) => {
      if (j % 2) return rang;
      const bout = rang[rang.length - 1]!;
      const [lon, lat] = depuisDessin(EMPL, largeur / 2 + 0.0002, (j * pas) - profondeur / 2);
      return [...rang.slice(0, -1), { ...bout }, { ...bout, lon, lat }];
    });
  }

  it("un point presque confondu au bout d'un rang est écarté : les comptes du chargement égalent ceux du plan", () => {
    const plan = planTerrainSite(EMPL, { largeur: 120, profondeur: 80, pas: 2, produit: "MNS" });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const rangs = profilsAvecDoublons(120, 80, 2);
    expect(rangs.reduce((n, r) => n + r.length, 0)).toBeGreaterThan(plan.points);
    const c = construireTerrainSite(EMPL, rangs, 277, 2);
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    expect(c.points).toBe(plan.points);
    expect(c.faces.length).toBe(plan.triangles);
    expect(c.lacunes).toBe(0);
  });

  it("la grille de cotes ne compte aucun point « dans une lacune » quand le terrain n'en a pas", () => {
    const c = construireTerrainSite(EMPL, profilsAvecDoublons(120, 80, 2), 277, 2);
    if (!c.ok) throw new Error("terrain");
    const info = { produit: "MNS" as const, largeur: 120, profondeur: 80, pas: 2, zero: 277, referenceVerticale: "EGM2008 (EPSG:3855)", systemeVertical: "EGM2008", sources: [SOURCE], points: c.points, lacunes: 0, triangles: c.faces.length, charge: "2026-12-04T12:00:00Z" };
    const m = poserTerrainSite(modeleVide(), c.faces, info, "Sursol · GeoData").modele;
    const g = poserGrilleCotesTerrain(m, 20);
    expect(g.ok).toBe(true);
    if (!g.ok) return;
    expect(g.omises).toBe(0);
    expect(g.cotes).toBe(7 * 5);
  });

  it("les cotes de la grille lisent le zéro et le système vertical du terrain, pas l'Emplacement ni « NGF »", () => {
    const c = construireTerrainSite(EMPL, profils(20, 20, 2), 277, 2);
    if (!c.ok) throw new Error("terrain");
    const info = { produit: "MNS" as const, largeur: 20, profondeur: 20, pas: 2, zero: 277, referenceVerticale: "EGM2008 (EPSG:3855)", systemeVertical: "EGM2008", sources: [SOURCE], points: c.points, lacunes: 0, triangles: c.faces.length, charge: "2026-12-04T12:00:00Z" };
    const m = poserTerrainSite(modeleVide(), c.faces, info, "Sursol · GeoData").modele;
    const g = poserGrilleCotesTerrain(m, 10);
    if (!g.ok) throw new Error("grille");
    const cotes = Object.values(g.modele.annotations?.cotes ?? {});
    expect(cotes.length).toBeGreaterThan(0);
    const centre = cotes.find((k) => k.genre === "niveau" && Math.abs(k.point.x) < 1e-6 && Math.abs(k.point.y) < 1e-6)!;
    // Aucun Emplacement déclaré dans le modèle : la cote lit tout de même le zéro du terrain.
    expect(valeurCote(g.modele, centre)).toBeCloseTo(alt(0, 0), 6);
    const tx = texteCote(g.modele, centre, 2, ",");
    expect(tx.texte).toMatch(/EGM2008$/);
    expect(tx.texte).not.toMatch(/NGF/);
  });
});

describe("crédits du relief hors de la Planche (F7R-004)", () => {
  const MENTION = "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.";
  const avecRelief = (attribution?: string) => {
    const t = construireTerrainSite(EMPL, profils(40, 20, 5), 410);
    if (!t.ok) throw new Error("terrain refusé");
    const info = { produit: "MNT" as const, largeur: 40, profondeur: 20, pas: 5, zero: 410, referenceVerticale: "NGF-IGN69", sources: [{ ...SOURCE, ...(attribution ? { attribution } : {}) }, { ...SOURCE, versionId: "v2", ...(attribution ? { attribution } : {}) }], points: t.points, lacunes: t.lacunes, triangles: t.faces.length, charge: "2026-12-22T20:00:00Z" };
    return poserTerrainSite(modeleVide(), t.faces, info, "Terrain").modele;
  };
  const texteFeuille = (m: ReturnType<typeof avecRelief>) => {
    const f = creerFeuille(m, { numero: "A1", nom: "Site" });
    if (!f.ok) throw new Error(f.erreur);
    const v = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 200, coupe: null, x: 40, y: 30 });
    if (!v.ok) throw new Error(v.erreur);
    const c = composerFeuille(v.modele, v.modele.annotations!.feuilles![f.id]!, L);
    return { texte: c.primitives.flatMap((p) => (p.genre === "texte" ? [p.texte] : [])).join(" "), c };
  };
  const L = { projet: "Projet", phase: "Phase", titre: "Titre", echelles: "Échelles", date: "Date", numero: "N°", vueDessus: "Vue de dessus" } as LibellesFeuille;

  it("rend chaque crédit une fois, et rien sans relief, sans crédit ou relief masqué", () => {
    const m = avecRelief(MENTION);
    expect(mentionsTerrainSite(m)).toEqual([MENTION]);
    expect(mentionsTerrainSite(modeleVide())).toEqual([]);
    expect(mentionsTerrainSite(avecRelief())).toEqual([]);
    const o = terrainSiteDe(m)!.occurrence;
    const masque = { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [o]: { ...m.racine.occurrences[o]!, masquee: true } } } };
    expect(mentionsTerrainSite(masque)).toEqual([]);
  });

  it("replie sans rien couper", () => {
    const l = replierMention(MENTION, 60);
    expect(l.every((x) => x.length <= 60)).toBe(true);
    expect(l.join(" ")).toBe(MENTION);
  });

  it("écrit le crédit sur la feuille, dans le glTF et dans les deux versions de la présentation", () => {
    const m = avecRelief(MENTION);
    const { texte, c } = texteFeuille(m);
    expect(texte).toContain(MENTION);
    for (const p of c.primitives) if (p.genre === "texte" && MENTION.includes(p.texte)) expect(p.y).toBeLessThan(c.hauteur - 10);
    expect(texteFeuille(avecRelief()).texte).not.toContain("Copernicus");
    const credit = (o: Uint8Array) => (decomposerGlb(o).json as { asset: { copyright?: string } }).asset.copyright;
    expect(credit(exporterGltf(m).octets)).toBe(MENTION);
    expect(credit(exporterGltf(avecRelief()).octets)).toBeUndefined();
    const p = preparerScenePresentation(m);
    for (const v of [p.complete, p.allegee]) expect((v.json as { asset: { copyright?: string } }).asset.copyright).toBe(MENTION);
  });

  it("le relief éclaté, puis regroupé, garde son crédit ; le relief effacé ne le porte plus", () => {
    const m = avecRelief(MENTION);
    const id = terrainSiteDe(m)!.occurrence;
    const eclate = eclater(verrouillerOccurrences(m, [id], false).modele, id);
    expect(terrainSiteDe(eclate.modele)).toBeNull();
    expect(mentionsTerrainSite(eclate.modele)).toEqual([MENTION]);
    const faces = Object.keys(eclate.modele.racine.faces);
    expect(faces.length).toBeGreaterThan(0);
    const groupe = grouper(eclate.modele, faces, { nom: "Sol" });
    expect(mentionsTerrainSite(groupe.modele)).toEqual([MENTION]);
    expect(mentionsTerrainSite(effacerEntites(eclate.modele, [...faces, ...Object.keys(eclate.modele.racine.aretes)]).modele)).toEqual([]);
  });

  it("écrit le crédit dans l'IFC, le DXF, l'OBJ et le plan SVG, et rien sans crédit", () => {
    const options = { georef: false, nom: "Essai", maintenant: new Date("2026-12-22T20:00:00Z"), reference: null };
    const fichiers = (m: ReturnType<typeof avecRelief>) => {
      const f = creerFeuille(m, { numero: "A1", nom: "Site" });
      if (!f.ok) throw new Error(f.erreur);
      const v = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 200, coupe: null, x: 40, y: 30 });
      if (!v.ok) throw new Error(v.erreur);
      const feuille = v.modele.annotations!.feuilles![f.id]!;
      const plan = projeterPlan(m, { direction: { x: 0, y: 0, z: -1 }, haut: { x: 0, y: 1, z: 0 } });
      return {
        ifc: exporterIfc(m).contenu, ifc4: exporterIfcStructure(m, { ...options, schema: "IFC4" }).contenu, ifc2x3: exporterIfcStructure(m, { ...options, schema: "IFC2X3" }).contenu,
        obj: exporterObj(m).contenu, dxf: dxfVue(v.modele, feuille, feuille.fenetres[0]!.id)!,
        svg: svgPlan(plan, m, { echelle: 200, traits: { vu: 0.18, coupe: 0.5, cache: 0.13 }, cachees: "masquees" }),
      };
    };
    const avec = fichiers(avecRelief(MENTION)), sans = fichiers(avecRelief());
    for (const [nom, texte] of Object.entries(avec)) expect(texte, nom).toContain("WorldDEM-30");
    for (const [nom, texte] of Object.entries(sans)) expect(texte, nom).not.toMatch(/WorldDEM|Fadi_CreditsRelief|id="credits"/);
    expect(avec.ifc4).toContain("'Fadi_CreditsRelief'");
  });

  it("la visionneuse hors ligne montre le crédit sans rien ouvrir, texte échappé ; sans relief, rien", () => {
    const o = { nom: "Essai", balises: false, scenes: [], maintenant: new Date("2026-12-25T10:00:00Z") };
    const ligne = (m: ReturnType<typeof avecRelief>) => /<p class="credits" data-credits>(.*?)<\/p>/.exec(ecrireVisionneuse(m, o).html)?.[1];
    expect(ligne(avecRelief(MENTION))).toBe(MENTION);
    expect(ligne(avecRelief())).toBeUndefined();
    const piege = ecrireVisionneuse(avecRelief('</p><script>alert("x")</script>'), o).html;
    expect(piege).toContain("&lt;/p&gt;&lt;script&gt;");
    expect(piege).not.toContain('<script>alert("x")');
  });

  it("un crédit lu dans un fichier est un texte borné", () => {
    expect(creditsLus([3, true, null, " ", " © A ", "© A"])).toEqual(["© A"]);
    expect(creditsLus(["x".repeat(200_000)])[0]).toHaveLength(1000);
    expect(creditsLus(Array.from({ length: 50 }, (_, i) => `© ${i}`))).toHaveLength(20);
    // Au-delà de vingt sur un objet : comptés une fois, sauf si un autre objet les reprend.
    const cinquante = Array.from({ length: 50 }, (_, i) => `© ${i}`);
    expect([[], [cinquante.slice(0, 20)], [cinquante, cinquante], [cinquante, ["© 49", "© 48"]]].map(creditsNonRepris)).toEqual([0, 0, 30, 28]);
  });

  it("un IFC à plus de vingt crédits sur un objet : l'import dit combien ne sont pas repris", () => {
    const base = avecRelief(MENTION), [id, o] = Object.entries(base.racine.occurrences)[0]!, credits = Array.from({ length: 24 }, (_, i) => `© Témoin ${i}`);
    const m = { ...base, racine: { ...base.racine, occurrences: { [id]: { ...o, donnees: { ...o.donnees, "origine-objets": { objet: [{ credits }] } } } } } };
    const x = exporterIfcStructure(m, { georef: false, nom: "Essai", maintenant: new Date("2026-12-22T20:00:00Z"), reference: null, schema: "IFC4" });
    expect(lireIfcStructure(x.contenu).creditsNonRepris).toBe(5);
    const simple = lireIfcComplet(exporterIfc(m).contenu);
    expect(simple.creditsNonRepris).toBe(5);
    expect(importerIfc(modeleVide(), simple, "recu.ifc", "25.12.2026").rapport.creditsNonRepris).toBe(5);
    expect(lireIfcComplet(exporterIfc(base).contenu)).not.toHaveProperty("creditsNonRepris");
  });

  it("un IFC réimporté garde le crédit sur le relief seul, l'éclater et le réexporter aussi", () => {
    const m = ajouterTriangles(avecRelief(MENTION), [[v3(100, 0, 0), v3(101, 0, 0), v3(100, 1, 0)]]);
    const mur = grouper(m.modele, m.rapport.crees, { nom: "Mur" }).modele;
    const options = { georef: false, nom: "Essai", maintenant: new Date("2026-12-22T20:00:00Z"), reference: null, schema: "IFC4" as const };
    const x = exporterIfcStructure(mur, options);
    expect(relireIfcStructure(x, "IFC4", x.contenu).ecarts).toEqual([]);
    const structure = importerIfcStructure(modeleVide(), lireIfcStructure(x.contenu), { niveaux: false, trame: false, georef: false }, "recu.ifc").modele;
    const simple = importerIfc(modeleVide(), lireIfcComplet(exporterIfc(mur).contenu), "recu.ifc", "25.12.2026").modele;
    for (const relu of [structure, simple]) {
      expect(mentionsTerrainSite(relu)).toEqual([MENTION]);
      const porteurs = Object.values(relu.definitions).filter((d) => JSON.stringify(d.donnees ?? {}).includes("credits"));
      expect(porteurs).toHaveLength(1);
      expect(porteurs[0]!.nom).not.toBe("Mur");
      expect(JSON.stringify(relu)).not.toContain("Fadi_CreditsRelief");
      const encore = exporterIfcStructure(relu, options);
      expect(relireIfcStructure(encore, "IFC4", encore.contenu).ecarts).toEqual([]);
      expect(mentionsTerrainSite(importerIfcStructure(modeleVide(), lireIfcStructure(encore.contenu), { niveaux: false, trame: false, georef: false }, "encore.ifc").modele)).toEqual([MENTION]);
    }
    // Le crédit ne dit rien de l'origine : un ouvrage qui le porte reste un ouvrage.
    expect(pireMotif([{ credits: [MENTION] }, { classes: ["IFCSLAB"], parents: [], batiment: true }])).toBeNull();
    const id = Object.keys(structure.racine.occurrences).find((o) => structure.definitions[structure.racine.occurrences[o]!.definition]!.donnees!["origine-objets"])!;
    expect(mentionsTerrainSite(eclater(structure, id).modele)).toEqual([MENTION]);
  });

  it("le STL porte un crédit court dans son en-tête ; trop long, il est rendu à part et écrit dans le rapport", () => {
    const court = exporterStl(avecRelief("© Témoin 2026"), "Essai"), long = exporterStl(avecRelief(MENTION), "Essai");
    expect(court.contenu.split("\n")[0]).toBe("solid Essai © Témoin 2026");
    expect(court.creditsHorsFichier).toBeUndefined();
    expect(long.contenu.split("\n")[0]).toBe("solid Essai");
    expect(long.creditsHorsFichier).toEqual([MENTION]);
    expect(texteRapport(rapportExport("stl", "Essai.stl", long, 0, "25.12.2026", { unite: "m", repere: "modèle" }))).toContain(MENTION);
    expect(exporterStl(avecRelief(), "Essai").contenu.split("\n")[0]).toBe("solid Essai");
    const m = avecRelief(MENTION), donnees = donneesPourImpression(m, "tout");
    expect(donnees.credits).toEqual([MENTION]);
    expect(exporterStlImpression(donnees, 100, true)).toMatchObject({ ok: true, export: { creditsHorsFichier: [MENTION] } });
    expect(donneesPourImpression(m, []).credits).toBeUndefined();
  });
});
