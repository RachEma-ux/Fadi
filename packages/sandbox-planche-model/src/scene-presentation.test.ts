/**
 * Cas 4, lot C2, volet P, étape 2 : scène de présentation (point 58 du 29.11.2026). Caméras du plan de vol accepté,
 * étiquettes des locaux, extras du format, version allégée au budget de triangles et à l'écart admis, reproductibilité.
 */
import { describe, expect, it } from "vitest";
import { IDENTITE, type Modele, ajouterRectangle, construireMaillageImporte, modeleVide, modifierAnnotations, peindreFacesCote, poserObjetsImportes } from "./geometrie-libre.js";
import { creerLocal } from "./locaux.js";
import { ajouterNiveau } from "./niveaux.js";
import { accepterPlanDeVol, proposerPlanDeVol } from "./plan-de-vol.js";
import { coordonneesCalees } from "./calage-texture.js";
import { exporterGltf } from "./echanges-gltf.js";
import { FORMAT_SCENE_PRESENTATION, type ImagesMatiere, decomposerGlb, echellesMaillages, glbDeScene, matieresTextureesDeLaScene, lireAccesseurs, preparerScenePresentation } from "./scene-presentation.js";
import { travailSurfaces } from "./scene-surfaces.js";
import { type Vec3, v3 } from "./vecteur.js";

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

/** Pavé fermé, normales vers l'extérieur. */
function pave(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): (readonly [Vec3, Vec3, Vec3])[] {
  const q = (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => [[a, b, c], [a, c, d]] as const;
  return [
    ...q(v3(x0, y0, z0), v3(x0, y1, z0), v3(x1, y1, z0), v3(x1, y0, z0)),
    ...q(v3(x0, y0, z1), v3(x1, y0, z1), v3(x1, y1, z1), v3(x0, y1, z1)),
    ...q(v3(x0, y0, z0), v3(x1, y0, z0), v3(x1, y0, z1), v3(x0, y0, z1)),
    ...q(v3(x0, y1, z0), v3(x0, y1, z1), v3(x1, y1, z1), v3(x1, y1, z0)),
    ...q(v3(x0, y0, z0), v3(x0, y0, z1), v3(x0, y1, z1), v3(x0, y1, z0)),
    ...q(v3(x1, y0, z0), v3(x1, y1, z0), v3(x1, y1, z1), v3(x1, y0, z1)),
  ];
}

/** Pavés posés comme des objets, matière « Béton » : [x0, x1, y0, y1, z0, z1]. */
const dalles = (m: Modele, l: readonly (readonly [number, number, number, number, number, number])[]) =>
  poserObjetsImportes(
    m,
    l.map(([x0, x1, y0, y1, z0, z1]) => ({ genre: "groupe" as const, matiere: "beton", poses: [IDENTITE], contenu: construireMaillageImporte("Dalle", pave(x0, y0, z0, x1, y1, z1)) })),
    { beton: { nom: "Béton", couleur: "#909090" } },
  ).modele;

describe("scène de présentation", () => {
  it("un .glb lu d'un Buffer de Node a son propre contenu, jamais une vue sur la mémoire d'un autre fichier", () => {
    const glb = glbDeScene(preparerScenePresentation(grille(1)).complete);
    // Un petit Buffer est pris dans une réserve que Node partage entre toutes ses petites lectures.
    const { bin } = decomposerGlb(Buffer.from(glb));
    expect(bin.buffer.byteLength).toBe(bin.byteLength);
    expect(bin.slice().buffer.byteLength).toBe(bin.byteLength);
    expect([...bin]).toEqual([...decomposerGlb(glb).bin]);
  });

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

  describe("matières texturées", () => {
    const image = (n: number): ImagesMatiere => ({ complete: { octets: Uint8Array.of(0xff, 0xd8, n, 1, 2), type: "image/jpeg" }, allegee: { octets: Uint8Array.of(0xff, 0xd8, n), type: "image/jpeg" } });
    const texture = (e: string) => ({ empreinte: e.repeat(64), largeur: 0.5, hauteur: 0.25, licence: "Essai", largeurPx: 8, hauteurPx: 4, type: "image/png" as const });
    /** Deux carreaux de 1 m : l'un en bois (texturé), l'autre en verre texturé (translucide). */
    const pavage = (relief = 0, n = 2) => {
      let m = grille(n, relief);
      const faces = Object.keys(m.racine.faces);
      m = modifierAnnotations(m, (a) => {
        a.materiaux["bois"] = { id: "bois", nom: "Bois", couleur: "#805030", texture: texture("a") };
        a.materiaux["verre"] = { id: "verre", nom: "Verre", couleur: "#a0c0d0", opacite: 0.4, texture: texture("b") };
        a.materiaux["inutile"] = { id: "inutile", nom: "Inutile", couleur: "#000000", texture: texture("c") };
      }).modele;
      return peindreFacesCote(peindreFacesCote(m, faces.slice(1), "recto", "bois").modele, faces.slice(0, 1), "recto", "verre").modele;
    };
    const lire = (s: ReturnType<typeof preparerScenePresentation>["complete"]) => {
      const j = s.json, mat = (j["materials"] as { name: string; pbrMetallicRoughness: { baseColorFactor: number[]; baseColorTexture?: { index: number } }; extras?: unknown }[]).find((x) => x.name === "Bois")!;
      const t = mat.pbrMetallicRoughness.baseColorTexture, v = t && j["bufferViews"][j["images"][j["textures"][t.index].source].bufferView];
      return { mat, octets: v && [...s.bin.subarray(v.byteOffset, v.byteOffset + v.byteLength)] };
    };

    it("seules les matières opaques posées demandent leur image", () => {
      expect(matieresTextureesDeLaScene(pavage())).toEqual(["bois"]);
      expect(matieresTextureesDeLaScene(maison())).toEqual([]);
    });

    it("chaque version porte son image et les coordonnées du motif à sa taille réelle", () => {
      const m = pavage();
      const s = preparerScenePresentation(m, { images: new Map([["bois", image(7)]]) });
      expect(s.rapport).toMatchObject({ textures: 1, texturesAbsentes: 0 });
      expect(lire(s.complete).octets).toEqual([0xff, 0xd8, 7, 1, 2]);
      expect(lire(s.allegee).octets).toEqual([0xff, 0xd8, 7]);
      expect(lire(s.complete).mat.pbrMetallicRoughness.baseColorFactor).toEqual([1, 1, 1, 1]);
      expect(lire(s.complete).mat.extras).toBeUndefined();
      // Le motif va deux fois dans 1 m en largeur, quatre fois en hauteur.
      const relue = decomposerGlb(glbDeScene(s.complete)), prim = (relue.json["meshes"] as { primitives: { attributes: Record<string, number> }[] }[]).flatMap((x) => x.primitives).find((p) => p.attributes["TEXCOORD_0"] !== undefined)!;
      const a = relue.json["accessors"][prim.attributes["TEXCOORD_0"]!], v = relue.json["bufferViews"][a.bufferView];
      const uv = new Float32Array(relue.bin.slice(v.byteOffset, v.byteOffset + v.byteLength).buffer);
      expect([a.type, uv.length]).toEqual(["VEC2", a.count * 2]);
      const etendue = (k: number) => { const x = [...uv.slice(0, 8)].filter((_, i) => i % 2 === k); return Math.max(...x) - Math.min(...x); };
      expect([etendue(0), etendue(1)]).toEqual([2, 4]);
    });

    it("image introuvable : la matière garde sa couleur, comptée ; l'export glTF ordinaire ne change pas", () => {
      const m = pavage(), s = preparerScenePresentation(m);
      expect(s.rapport).toMatchObject({ textures: 0, texturesAbsentes: 1 });
      expect(s.complete.json["images"]).toBeUndefined();
      expect(lire(s.complete).mat.pbrMetallicRoughness.baseColorFactor.slice(0, 3)).not.toEqual([1, 1, 1]);
      expect(JSON.stringify(decomposerGlb(exporterGltf(m).octets).json)).not.toContain("TEXCOORD_0");
    });

    it("calage d'une géométrie ramenée près de l'origine : même motif que dans la vue", () => {
      // Au-delà de 1 000 m, l'export décale les sommets ; le calage reste écrit dans le contexte d'origine.
      let m = ajouterRectangle(modeleVide(), v3(5000.3, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
      const f = Object.values(m.racine.faces)[0]!;
      const calage = { projection: "plane" as const, origine: v3(5000, 0.1, 0), axeU: v3(1, 0, 0) };
      m = modifierAnnotations(m, (a) => void (a.materiaux["bois"] = { id: "bois", nom: "Bois", couleur: "#805030", texture: texture("a") })).modele;
      m = { ...m, racine: { ...m.racine, faces: { [f.id]: { ...f, materiauRecto: "bois", calage } } } };
      const s = preparerScenePresentation(m, { images: new Map([["bois", image(1)]]) }).complete;
      const pr = s.json["meshes"][0].primitives[0], a = s.json["accessors"][pr.attributes.TEXCOORD_0], v = s.json["bufferViews"][a.bufferView];
      const uv = new Float32Array(s.bin.slice(v.byteOffset, v.byteOffset + v.byteLength).buffer);
      const points = f.exterieur.map((id) => m.racine.sommets[id]!.position);
      const vue = coordonneesCalees(points, f.normale, texture("a"), calage, points)!;
      const ecart = (x: number) => Math.abs(x - Math.round(x));
      points.forEach((_, i) => {
        expect(ecart(uv[2 * i]! - vue[2 * i]!)).toBeLessThan(1e-4);
        expect(ecart(uv[2 * i + 1]! + vue[2 * i + 1]!)).toBeLessThan(1e-4);
      });
    });

    it("version allégée : une surface texturée garde ses sommets, et c'est compté", () => {
      const s = preparerScenePresentation(pavage(0.1, 6), { budget: 10, ecartMax: 1, images: new Map([["bois", image(1)]]) });
      const n = (x: typeof s.complete) => (x.json["accessors"] as { type: string; count: number }[]).filter((a) => a.type === "VEC2").map((a) => a.count);
      expect(n(s.allegee)).toEqual(n(s.complete));
      expect(s.rapport.maillagesGardes).toBeGreaterThan(0);
    });
  });

  describe("surfaces en double", () => {
    const aires = (s: ReturnType<typeof preparerScenePresentation>["complete"]) => {
      const n = (s.json["nodes"] as { name: string; mesh?: number; extras?: unknown }[]).find((x) => x.name === "Géométrie libre" && !x.extras);
      let a = 0;
      if (n?.mesh === undefined) return 0;
      for (const p of s.json["meshes"][n.mesh].primitives as { attributes: { POSITION: number }; indices: number }[]) {
        const lire = (i: number, T: typeof Float32Array | typeof Uint32Array) => { const x = s.json["accessors"][i], v = s.json["bufferViews"][x.bufferView]; return new T(s.bin.slice(v.byteOffset, v.byteOffset + v.byteLength).buffer); };
        const q = lire(p.attributes.POSITION, Float32Array), idx = lire(p.indices, Uint32Array);
        for (let t = 0; t < idx.length; t += 3) {
          const [A, B, C] = [0, 1, 2].map((k) => [q[3 * idx[t + k]!]!, q[3 * idx[t + k]! + 1]!] as const) as [readonly [number, number], readonly [number, number], readonly [number, number]];
          a += Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) / 2;
        }
      }
      return a;
    };

    it("la face d'un local posée sur le dessus d'une dalle part de la scène, pas du dessin", () => {
      const m = dalles(maison(), [[-1, 7, -1, 5, -0.25, 0]]);
      const avant = JSON.stringify(m);
      expect(aires(preparerScenePresentation(m).complete)).toBe(0);
      expect(JSON.stringify(m)).toBe(avant);
      // L'étiquette du local, elle, reste.
      expect(preparerScenePresentation(m).rapport.etiquettes).toBe(1);
    });

    /** Surface écrite : celle qui reste, plus au plus 2 mm de débord sous l'ouvrage le long de chaque découpe (`bords`, en m). */
    const attendre = (lue: number, reste: number, bords: number) => {
      expect(lue).toBeGreaterThan(reste - 1e-4);
      expect(lue).toBeLessThan(reste + 0.002 * bords + 1e-4);
    };

    it("recouverte en partie : seule la part hors de la dalle reste, à 2 mm de débord", () => {
      // Deux dalles couvrent 6 × 4 m sauf une bande de 1,5 m de large.
      const s = preparerScenePresentation(dalles(maison(), [[-1, 3, -1, 5, -0.25, 0], [4.5, 7, -1, 5, -0.25, 0]])).complete;
      attendre(aires(s), 1.5 * 4, 4 * 4);
    });

    it("une dalle 1 cm plus bas, ou à côté, ne retire rien", () => {
      expect(aires(preparerScenePresentation(dalles(maison(), [[-1, 7, -1, 5, -0.25, -0.01]])).complete)).toBeCloseTo(24, 4);
      expect(aires(preparerScenePresentation(dalles(maison(), [[6, 9, -1, 5, -0.25, 0]])).complete)).toBeCloseTo(24, 4);
    });

    it("deux faces libres nues qui se recouvrent : la part commune n'est écrite qu'une fois", () => {
      let m = maison();
      const objet = ajouterRectangle(modeleVide(), v3(4, 0, 0), v3(4, 0, 0), v3(0, 4, 0)).modele.racine;
      const prefixe = <T extends { id: string }>(o: Readonly<Record<string, T>>, f: (x: T) => T) => Object.fromEntries(Object.values(o).map((x) => [`z${x.id}`, { ...f(x), id: `z${x.id}` }]));
      m = { ...m, racine: { ...m.racine,
        sommets: { ...m.racine.sommets, ...prefixe(objet.sommets, (x) => x) },
        faces: { ...m.racine.faces, ...prefixe(objet.faces, (x) => ({ ...x, exterieur: x.exterieur.map((i) => `z${i}`) })) } } };
      attendre(aires(preparerScenePresentation(m).complete), 8 * 4, 4 * 4);
    });

    it("un dessin chargé se prépare sans attente : le travail suit les surfaces qui se touchent, pas leur nombre au carré", { timeout: 60_000 }, () => {
      /** Faces libres carrées de 0,5 m posées en grille de n × n, en un seul contexte. */
      const carreaux = (n: number, pas: number): Modele => {
        const m = modeleVide(), sommets: Record<string, { id: string; position: ReturnType<typeof v3> }> = {}, faces: Record<string, (typeof m.racine.faces)[string]> = {};
        const base = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele.racine, f = Object.values(base.faces)[0]!;
        for (let i = 0; i < n * n; i++) {
          const x = (i % n) * pas, y = Math.floor(i / n) * pas;
          const ids = f.exterieur.map((s, k) => {
            const q = base.sommets[s]!.position, id = `s${i}-${k}`;
            sommets[id] = { id, position: v3(x + q.x / 2, y + q.y / 2, 0) };
            return id;
          });
          faces[`f${i}`] = { ...f, id: `f${i}`, exterieur: ids };
        }
        return { ...m, racine: { ...m.racine, sommets, faces } };
      };
      const mesurer = (m: Modele) => {
        const avant = travailSurfaces.lectures, s = preparerScenePresentation(m, { budget: 1e6 });
        return { travail: travailSurfaces.lectures - avant, aire: aires(s.complete), laissees: s.rapport.doublesLaissees };
      };
      // 1 600 faces libres dans un même plan, qui se recouvrent de moitié avec leurs voisines : union de 40 × 40 pas de 0,25 m.
      const a = mesurer(carreaux(40, 0.25));
      attendre(a.aire, (40 * 0.25 + 0.25) ** 2, 1600 * 4);
      // 4 000 socles posés sur une même face de 40 × 40 m.
      const sol = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(40, 0, 0), v3(0, 40, 0)).modele;
      const b = mesurer(dalles(sol, Array.from({ length: 4000 }, (_, i) => [0.1 + (i % 64) * 0.6, 0.4 + (i % 64) * 0.6, 0.1 + Math.floor(i / 64) * 0.6, 0.4 + Math.floor(i / 64) * 0.6, 0, 0.5] as const)));
      attendre(b.aire, 1600 - 4000 * 0.09, 4000 * 8);
      expect([a.laissees, b.laissees]).toEqual([0, 0]);
      // Le travail est compté, pas chronométré : 640 et 1 120 lectures par face ou socle ; 6 800 et 50 000 sans la grille.
      expect(a.travail / 1600).toBeLessThan(2500);
      expect(b.travail / 4000).toBeLessThan(2500);
    });

    it("une face peinte passe 3 mm devant l'ouvrage du même plan, dans la scène seulement", () => {
      let m = maison();
      m = modifierAnnotations(m, (a) => void (a.materiaux["bois"] = { id: "bois", nom: "Bois", couleur: "#805030" })).modele;
      m = peindreFacesCote(m, Object.keys(m.racine.faces), "recto", "bois").modele;
      const hauteurs = (x: Modele) => {
        const s = preparerScenePresentation(x).complete, n = s.json["nodes"].find((k: { name: string; extras?: unknown }) => k.name === "Géométrie libre" && !k.extras);
        const p = lireAccesseurs(s)[s.json["meshes"][n.mesh].primitives[0].attributes.POSITION]!;
        return new Set(Array.from(p).filter((_, i) => i % 3 === 2).map((z) => Math.round(z * 1e4) / 1e4));
      };
      // Dessus d'une dalle : au-dessus. Dessous d'un plafond : en dessous. Rien dans ce plan : la face ne bouge pas.
      expect([...hauteurs(dalles(m, [[-1, 7, -1, 5, -0.25, 0]]))]).toEqual([0.003]);
      expect([...hauteurs(dalles(m, [[-1, 7, -1, 5, 0, 0.25]]))]).toEqual([-0.003]);
      expect([...hauteurs(dalles(m, [[-1, 7, -1, 5, -0.25, -0.01]]))]).toEqual([0]);
    });

    it("une face libre qui porte une matière n'est jamais retirée, même recouverte", () => {
      let m = maison();
      m = modifierAnnotations(m, (a) => void (a.materiaux["bois"] = { id: "bois", nom: "Bois", couleur: "#805030" })).modele;
      m = peindreFacesCote(m, Object.keys(m.racine.faces), "recto", "bois").modele;
      expect(aires(preparerScenePresentation(dalles(m, [[-1, 7, -1, 5, -0.25, 0]])).complete)).toBeCloseTo(24, 4);
    });
  });

  describe("coupe d'un étage", () => {
    /** Trois niveaux de 3 m, plancher de 6 × 4 m, plan de vol accepté : passages à R+1 (0 à 3 m) et à R+2, le RDC est au sous-sol. */
    const etages = (l: Parameters<typeof dalles>[1]) => {
      let m = modeleVide();
      for (const [nom, z] of [["RDC", -3], ["R+1", 0], ["R+2", 3]] as const) {
        m = ok(ajouterNiveau(m, { nom, altitude: z, hauteur: 3 })).modele;
        const avant = new Set(Object.keys(m.racine.faces));
        const r = ajouterRectangle(m, v3(0, 0, z), v3(6, 0, 0), v3(0, 4, 0)).modele;
        m = ok(creerLocal(r, Object.keys(r.racine.faces).find((f) => !avant.has(f))!, { numero: `${z}.01`, nom: `Séjour ${nom}` })).modele;
      }
      m = dalles(m, l);
      return accepterPlanDeVol(m, proposerPlanDeVol(m).plan);
    };
    const coupes = (m: Modele) => Object.fromEntries((preparerScenePresentation(m).complete.json["scenes"][0].extras.fadi.plans as { nature: string; nom?: string; coupe?: number }[]).filter((p) => p.nature === "niveau").map((p) => [p.nom, p.coupe]));
    const SOL = [0, 6, 0, 4, -0.2, 0] as const;

    it("passe sous la sous-face réelle de la dalle suivante ; sans dalle au-dessus, la hauteur du niveau reste", () => {
      const c = coupes(etages([SOL, [0, 6, 0, 4, 2.7, 3]]));
      expect(c["R+1"]).toBeCloseTo(2.69, 6);
      expect(c["R+2"]).toBe(6);
    });

    it("un grand terrain au niveau de l'étage n'est pas pris pour son plancher, avec ou sans local", () => {
      const terrain = (m: Modele) => ajouterRectangle(m, v3(-10, -10, 0), v3(30, 0, 0), v3(0, 30, 0)).modele;
      const m = etages([SOL, [0, 6, 0, 4, 2.7, 3], [0, 0.2, 0, 4, 0, 3], [5.8, 6, 0, 4, 0, 3]]);
      expect(coupes(terrain(m))["R+1"]).toBeCloseTo(2.69, 6);
      const sansLocaux = modifierAnnotations(terrain(m), (a) => void (a.locaux = {})).modele;
      expect(coupes(sansLocaux)["R+1"]).toBeCloseTo(2.69, 6);
    });

    it("dalles de hauteurs différentes : la plus basse qui couvre l'étage, jamais un palier isolé", () => {
      // Une dalle épaisse couvre 40 % du plancher, 40 cm plus bas ; un palier de 2 m² est plus bas encore.
      const c = coupes(etages([SOL, [2.4, 6, 0, 4, 2.7, 3], [0, 2.4, 0, 4, 2.3, 3], [0, 2, 0, 1, 1.8, 3]]));
      expect(c["R+1"]).toBeCloseTo(2.29, 6);
      // Le palier seul ne ferme pas l'étage.
      expect(coupes(etages([SOL, [0, 2, 0, 1, 1.8, 3]]))["R+1"]).toBe(3);
    });
  });
});
