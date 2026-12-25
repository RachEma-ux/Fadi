import { describe, expect, it } from "vitest";
import { apercuReductionContenu } from "./maillage-reduction.js";
import { uvDuPlacement, type CalageFichier } from "./calage-texture.js";
import { construireScene, lireGltfJson, poserScene, type LectureScene } from "./formats-3d.js";
import { deplacer, modeleVide, transformerCalage, type Modele } from "./geometrie-libre.js";
import { geometrieVisible } from "./inference.js";
import { exporterGltf } from "./echanges-gltf.js";
import { decomposerGlb, lireAccesseurs, preparerScenePresentation, glbDeScene } from "./scene-presentation.js";
import { presentationSansPosition } from "./presentation-sans-position.js";
import { ambiancePubliee } from "./publication-presentation.js";
import { lireMatiereGltf } from "./matieres-gltf.js";
import { estSurfaceMatiere } from "./surface-matiere.js";
import { differencePlanche, estDeltaPlanche } from "./delta.js";
import type { Vec3 } from "./vecteur.js";

type Json = Record<string, unknown>;
const TRANSFORMATION = (x: object) => ({ extensions: { KHR_texture_transform: x } });
const lire = (m: Json, g: Json = {}) => lireMatiereGltf({ textures: [{ source: 4 }, { source: 5 }, { source: 6 }, { source: 7 }], ...g }, m);

describe("images des matières d'un glTF (X-398)", () => {
  it("lit chaque image à sa place, et laisse non évalué ce que le fichier ne déclare pas", () => {
    const m = lire({ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, baseColorFactor: [0.5, 1, 1, 1], metallicRoughnessTexture: { index: 1 }, roughnessFactor: 0.8, metallicFactor: 0 }, normalTexture: { index: 2, scale: 0.6 }, occlusionTexture: { index: 1, strength: 0.5 } });
    expect(m.images).toEqual({ couleur: { image: 4, facteur: [0.5, 1, 1] }, rugosite: { image: 5, facteur: 0.8 }, relief: { image: 6, echelle: 0.6 }, creux: { image: 5, force: 0.5 } });
    expect([m.rugosite, m.metal, m.omis]).toEqual([undefined, 0, []]);
    expect(lire({ pbrMetallicRoughness: {} })).toMatchObject({ images: {}, omis: [] });
    expect(lire({})).not.toHaveProperty("rugosite");
    expect(lire({})).not.toHaveProperty("metal");
    // Une valeur déclarée seule : l'autre, omise, vaut 1 (règle du format).
    expect(lire({ pbrMetallicRoughness: { roughnessFactor: 0.3 } })).toMatchObject({ rugosite: 0.3, metal: 1 });
    expect(lire({ pbrMetallicRoughness: { metallicFactor: 0 } })).toMatchObject({ rugosite: 1, metal: 0 });
  });

  it("une image à un autre pas garde le sien ; une rotation propre ou un autre jeu de coordonnées n'est pas lu, et c'est dit", () => {
    const base = { baseColorTexture: { index: 0, ...TRANSFORMATION({ offset: [-3, 3], scale: [7, 7] }) } };
    const autrePas = lire({ pbrMetallicRoughness: base, normalTexture: { index: 2, ...TRANSFORMATION({ offset: [-0.5, 0.5], scale: [2, 2] }) } });
    const p = autrePas.images.relief!.placement!;
    // Au sommet (u, v) = (0,3 ; 0,4) du fichier : couleur en 7u − 3, 7v + 3 ; relief en 2u − 0,5, 2v + 0,5.
    expect(p.decalage[0] + p.echelle[0] * (7 * 0.3 - 3)).toBeCloseTo(0.1, 5);
    expect(p.decalage[1] + p.echelle[1] * (7 * 0.4 + 3)).toBeCloseTo(1.3, 5);
    expect(autrePas.omis).toEqual([]);
    for (const x of [{ index: 2, ...TRANSFORMATION({ rotation: 0.5 }) }, { index: 2, texCoord: 1 }]) {
      const m = lire({ pbrMetallicRoughness: base, normalTexture: x });
      expect([m.images.relief, m.omis]).toEqual([undefined, ["images-placement"]]);
    }
  });

  it("dit la lumière émise, les effets et les formats non lus", () => {
    expect(lire({ emissiveTexture: { index: 0 }, extensions: { KHR_materials_transmission: {} } }).omis).toEqual(["images-autres", "effets-matiere"]);
    expect(lire({ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }, { textures: [{ extensions: { EXT_texture_webp: { source: 0 } } }] })).toMatchObject({ images: {}, omis: ["images-format"] });
  });
});

/** Cylindre ouvert de `n` pans : l'image en fait le tour, avec une couture où u repasse de 1 à 0. */
function cylindre(n: number, etages: number, plus: Json = {}): LectureScene {
  const f: number[] = [], uv: number[] = [], i: number[] = [];
  for (let k = 0; k <= etages; k++) for (let j = 0; j <= n; j++) {
    const a = (2 * Math.PI * j) / n;
    f.push(Math.cos(a), (2 * k) / etages, -Math.sin(a));
    uv.push(j / n, 1 - k / etages);
  }
  const s = (j: number, k: number) => k * (n + 1) + j;
  for (let k = 0; k < etages; k++) for (let j = 0; j < n; j++) i.push(s(j, k), s(j + 1, k), s(j + 1, k + 1), s(j, k), s(j + 1, k + 1), s(j, k + 1));
  const [a, b, c] = [new Float32Array(f), new Float32Array(uv), new Uint32Array(i)];
  const bin = new Uint8Array([...new Uint8Array(a.buffer), ...new Uint8Array(b.buffer), ...new Uint8Array(c.buffer)]);
  const nb = f.length / 3;
  return lireGltfJson({
    asset: { version: "2.0", copyright: "Essai CC0" },
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: a.byteLength }, { buffer: 0, byteOffset: a.byteLength, byteLength: b.byteLength }, { buffer: 0, byteOffset: a.byteLength + b.byteLength, byteLength: c.byteLength }],
    accessors: [{ bufferView: 0, componentType: 5126, count: nb, type: "VEC3" }, { bufferView: 1, componentType: 5126, count: nb, type: "VEC2" }, { bufferView: 2, componentType: 5125, count: i.length, type: "SCALAR" }],
    images: [{}], textures: [{ source: 0 }], materials: [{ name: "Étiquette", pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }], ...plus,
  }, bin, "glb");
}
/** (u, v) attendus au point `p` du cylindre dressé, v vers le haut ; la couture accepte 0 et 1. */
const ecart = (k: CalageFichier, p: Vec3, dx = 0): number => {
  const u = ((Math.atan2(p.y, p.x - dx) / (2 * Math.PI)) + 1) % 1, [x, y] = uvDuPlacement(k, p);
  return Math.max(Math.min(Math.abs(x - u), Math.abs(x - u - 1), Math.abs(x - u + 1)), Math.abs(y - p.z / 2));
};
const verifier = (m: Modele): number => {
  let n = 0;
  for (const f of geometrieVisible(m).faces) for (const p of f.exterieur) (n++, expect(ecart(f.calage as CalageFichier, p)).toBeLessThan(2e-4));
  return n;
};

describe("placement des images sur l'objet posé", () => {
  const l = cylindre(24, 6);
  it("chaque sommet garde sa place exacte ; deux triangles d'un pan plan ne font qu'une face", () => {
    const s = construireScene(l, 1, "y"), m = poserScene(modeleVide(), s, 1).modele;
    expect(l.licence).toBe("Essai CC0");
    // Les six étages d'un pan sont coplanaires et leur image se suit : une face par pan.
    expect(Object.keys(s.objets[0]!.contenu.contenu.faces)).toHaveLength(24);
    expect(verifier(m)).toBeGreaterThanOrEqual(96);
    expect(s.motifs!["g0"]!.hauteur).toBeCloseTo(2, 3);
    expect(s.motifs!["g0"]!.largeur).toBeCloseTo(24 * 2 * Math.sin(Math.PI / 24), 3);
  });

  it("déplacé, agrandi, exporté : l'image suit la matière", () => {
    const s = construireScene(l, 1, "y"), pose = poserScene(modeleVide(), s, 1);
    const m = deplacer(pose.modele, [pose.occurrences[0]!], { x: 100, y: 0, z: 0 }).modele;
    for (const f of geometrieVisible(m).faces) for (const p of f.exterieur) expect(ecart(f.calage as CalageFichier, p, 100)).toBeLessThan(3e-4);
    const k = Object.values(s.objets[0]!.contenu.contenu.faces)[0]!.calage as CalageFichier;
    const double = transformerCalage([2, 0, 0, 5, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1], k) as CalageFichier;
    const p = { x: 0.3, y: 0.4, z: 0.5 };
    uvDuPlacement(double, { x: 5.6, y: 0.8, z: 1 }).forEach((x, i) => expect(x).toBeCloseTo(uvDuPlacement(k, p)[i]!, 6));
    expect(estDeltaPlanche(JSON.parse(JSON.stringify(differencePlanche(modeleVide(), m))))).toBe(true);
  });

  it("allégé : moins de triangles, et chaque sommet gardé garde sa place, couture comprise", () => {
    // Un flanc bombé, dont aucune face n'est coplanaire à sa voisine.
    const fin = cylindre(48, 24);
    const s = construireScene({ ...fin, objets: fin.objets.map((o) => ({ ...o, positions: o.positions.map((x, i) => (i % 3 === 1 ? x : x * (1 + 0.2 * Math.sin((Math.PI * o.positions[i - (i % 3) + 1]!) / 2)))) })) }, 1, "y");
    const c = s.objets[0]!.contenu, r = apercuReductionContenu(c.contenu, c.nom, { part: 0.4, ecartMax: 0.05, angleVif: 30 });
    if (!r.ok) throw new Error(r.erreur);
    expect(r.trianglesApres).toBeLessThan(r.trianglesAvant * 0.6);
    for (const f of Object.values(r.contenu.faces)) for (const id of f.exterieur) expect(ecart(f.calage as CalageFichier, r.contenu.sommets[id]!.position)).toBeLessThan(1e-3);
  });
});

describe("métal et pas propre dans la présentation", () => {
  const h = (c: string) => ({ empreinte: c.repeat(64), largeurPx: 8, hauteurPx: 8, type: "image/jpeg" as const });
  const placement = { decalage: [0.25, -0.5], echelle: [2, 2] } as const;
  const surface = { rugosite: 0.4, metal: 0.7, imageMetal: h("b"), imageRelief: { ...h("c"), placement }, sensRelief: "opengl" as const };
  const m = poserScene(modeleVide(), construireScene(cylindre(8, 1), 1, "y"), 1, undefined, { g0: { nom: "Étiquette", couleur: "#808080", texture: { ...h("a"), largeur: 2, hauteur: 2, licence: "CC0" }, surface } }).modele;

  it("surface bien formée ; valeurs et pas hors bornes refusés", () => {
    expect(estSurfaceMatiere(surface)).toBe(true);
    expect([{ metal: 2 }, { imageMetal: { ...h("b"), placement: { decalage: [0, 0], echelle: [0, 1] } } }, { imageMetal: { ...h("b"), placement: { decalage: [0], echelle: [1, 1] } } }].map(estSurfaceMatiere)).toEqual([false, false, false]);
  });

  it("écrits dans le fichier, gardés par la copie sans position ; la valeur de rugosité reste avec une image de métal seule", () => {
    const id = Object.keys(m.annotations!.materiaux)[0]!;
    const jpeg = (n: number) => ({ octets: Uint8Array.of(0xff, 0xd8, 0xff, 0xdb, 0, 3, n, 0xff, 0xda, 0, 3, n, 5, 0xff, 0xd9), type: "image/jpeg" as const });
    const x = { ...jpeg(1), surface: { rugositeEtCreux: { ...jpeg(2), rugosite: false, creux: false, metal: true }, relief: { ...jpeg(3), placement } } };
    const s = preparerScenePresentation(m, { nom: "Essai", images: new Map([[id, { complete: x, allegee: x }]]) });
    const attendre = ({ json, bin }: { json: Json; bin: Uint8Array }) => {
      // Chaque emplacement montre bien sa propre image (le septième octet distingue les trois).
      const marque = (t: { index: number }) => bin[(json["bufferViews"] as { byteOffset?: number }[])[(json["images"] as { bufferView: number }[])[(json["textures"] as { source: number }[])[t.index]!.source]!.bufferView]!.byteOffset! + 6];
      const mat = (json["materials"] as Json[]).find((k) => k["normalTexture"])!;
      expect(mat["pbrMetallicRoughness"]).toMatchObject({ metallicFactor: 1, roughnessFactor: 0.4, metallicRoughnessTexture: {} });
      const pbr = mat["pbrMetallicRoughness"] as Record<string, { index: number }>;
      expect([pbr["baseColorTexture"]!, pbr["metallicRoughnessTexture"]!, mat["normalTexture"] as { index: number }].map(marque)).toEqual([1, 2, 3]);
      expect(mat["normalTexture"]).toMatchObject({ extensions: { KHR_texture_transform: { offset: [0.25, -0.5], scale: [2, 2] } } });
      expect(json["extensionsUsed"]).toEqual(["KHR_texture_transform"]);
    };
    attendre(s.complete);
    const r = presentationSansPosition({ nom: "Essai", scenes: { complete: glbDeScene(s.complete), allegee: glbDeScene(s.allegee) }, ambiance: ambiancePubliee(undefined), sons: {} });
    if (!r.ok) throw new Error(r.motif);
    attendre(decomposerGlb(r.scenes.complete));
    expect(lireAccesseurs(s.complete).length).toBeGreaterThan(0);
  });

  it("une matière sans métal déclaré reste non métallique", () => {
    const metal = (x: Modele) => (decomposerGlb(exporterGltf(x).octets).json["materials"][0] as { pbrMetallicRoughness: { metallicFactor: number } }).pbrMetallicRoughness.metallicFactor;
    expect(metal(m)).toBe(0.7);
    expect(metal(poserScene(modeleVide(), construireScene(cylindre(8, 1), 1, "y"), 1).modele)).toBe(0);
  });
});
