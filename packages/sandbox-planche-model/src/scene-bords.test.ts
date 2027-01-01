/**
 * Bords entre surfaces voisines de la scène de présentation (X-389) : un ouvrage au ras d'une dalle, deux ouvrages collés,
 * une arête longue contre plusieurs courtes. Le dessin et l'aspect ne changent pas ; seules partent des parts invisibles.
 */
import { describe, expect, it } from "vitest";
import { IDENTITE, type Modele, ajouterRectangle, construireMaillageImporte, modeleVide, modifierAnnotations, peindreFacesCote, poserObjetsImportes } from "./geometrie-libre.js";
import { decomposerGlb, lireAccesseurs, matieresTextureesDeLaScene, preparerScenePresentation } from "./scene-presentation.js";
import { exporterGltf } from "./echanges-gltf.js";
import { TRIANGLES_MAX, joindreAretes, retirerContacts, travailSurfaces } from "./scene-surfaces.js";
import { type Vec3, v3 } from "./vecteur.js";

type Pave = readonly [number, number, number, number, number, number];
function triangles([x0, x1, y0, y1, z0, z1]: Pave): (readonly [Vec3, Vec3, Vec3])[] {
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
const ouvrages = (l: Readonly<Record<string, Pave>>, verre: readonly string[] = [], m: Modele = modeleVide()) => {
  const pose = poserObjetsImportes(
    m,
    Object.entries(l).map(([nom, p]) => ({ genre: "groupe" as const, nom, matiere: verre.includes(nom) ? "verre" : "beton", poses: [IDENTITE], contenu: construireMaillageImporte(nom, triangles(p)) })),
    { beton: { nom: "Béton", couleur: "#909090" }, verre: { nom: "Verre", couleur: "#a0c0d0" } },
  ).modele;
  return modifierAnnotations(pose, (a) => {
    for (const x of Object.values(a.materiaux)) if (x.nom === "Verre") a.materiaux[x.id] = { ...x, opacite: 0.4 };
  }).modele;
};

type Tri = { readonly s: readonly (readonly number[])[]; readonly n: readonly number[]; readonly uv: readonly (readonly number[])[]; readonly aire: number };
/** Triangles de la scène complète, par nom d'ouvrage. */
function lire(m: Modele, images?: Parameters<typeof preparerScenePresentation>[1]): Map<string, Tri[]> {
  const s = preparerScenePresentation(m, images).complete, t = lireAccesseurs(s), r = new Map<string, Tri[]>();
  for (const n of s.json["nodes"] as { name: string; mesh?: number }[]) {
    if (n.mesh === undefined) continue;
    const l: Tri[] = [];
    for (const p of s.json["meshes"][n.mesh].primitives as { attributes: Record<string, number>; indices: number }[]) {
      const pos = t[p.attributes["POSITION"]!]!, nor = t[p.attributes["NORMAL"]!]!, uv = p.attributes["TEXCOORD_0"] === undefined ? null : t[p.attributes["TEXCOORD_0"]]!, idx = t[p.indices]!;
      for (let k = 0; k < idx.length; k += 3) {
        const ids = [idx[k]!, idx[k + 1]!, idx[k + 2]!];
        const [a, b, c] = ids.map((i) => [...pos.subarray(3 * i, 3 * i + 3)]) as [number[], number[], number[]];
        const u = b.map((v, i) => v - a[i]!), w = c.map((v, i) => v - a[i]!);
        const x = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], l2 = Math.hypot(...x);
        // Le sens du triangle reste celui de sa normale écrite.
        expect(x.reduce((z, v, i) => z + v * nor[3 * ids[0]! + i]!, 0)).toBeGreaterThan(0);
        l.push({ s: [a, b, c], n: x.map((v) => Math.round(v / l2)), uv: uv ? ids.map((i) => [...uv.subarray(2 * i, 2 * i + 2)]) : [], aire: l2 / 2 });
      }
    }
    r.set(n.name, [...(r.get(n.name) ?? []), ...l]);
  }
  return r;
}
const aire = (l: readonly Tri[] | undefined, n?: readonly number[]) => (l ?? []).filter((t) => !n || t.n.every((v, i) => v === n[i])).reduce((s, t) => s + t.aire, 0);
const haut = (l: readonly Tri[] | undefined) => Math.max(...l!.flatMap((t) => t.s.map((q) => q[2]!)));
const bas = (l: readonly Tri[] | undefined) => Math.min(...l!.flatMap((t) => t.s.map((q) => q[2]!)));

describe("bords entre surfaces voisines", () => {
  const DALLE: Pave = [0, 10, 0, 8, -0.25, 0];

  it("un mur au ras du dessus de la dalle qu'il traverse s'arrête dans son épaisseur ; la dalle et le dessin restent", () => {
    const m = ouvrages({ Dalle: DALLE, Mur: [2, 8, 3, 3.2, -3, 0] }), avant = JSON.stringify(m);
    const s = lire(m);
    expect(haut(s.get("Mur"))).toBeCloseTo(-0.05, 5);
    expect(bas(s.get("Mur"))).toBeCloseTo(-3, 5);
    expect(aire(s.get("Dalle"), [0, 0, 1])).toBeCloseTo(80, 3);
    expect(JSON.stringify(m)).toBe(avant);
  });

  it("de même par-dessous : un mur qui dépasse la dalle et finit au ras de son dessous", () => {
    expect(bas(lire(ouvrages({ Dalle: DALLE, Mur: [2, 8, 3, 3.2, -0.25, 3] })).get("Mur"))).toBeCloseTo(-0.2, 5);
  });

  it("dalle fine : le recul s'arrête à la moitié de son épaisseur", () => {
    expect(haut(lire(ouvrages({ Dalle: [0, 10, 0, 8, -0.04, 0], Mur: [2, 8, 3, 3.2, -3, 0] })).get("Mur"))).toBeCloseTo(-0.02, 5);
  });

  it("une plaque encastrée, un mur qui sort de la dalle, une dalle vitrée : rien ne recule", () => {
    expect(haut(lire(ouvrages({ Dalle: DALLE, Plaque: [2, 3, 3, 4, -0.02, 0] })).get("Plaque"))).toBe(0);
    expect(haut(lire(ouvrages({ Dalle: DALLE, Bouchon: [2, 3, 3, 4, -0.25, 0] })).get("Bouchon"))).toBe(0);
    expect(haut(lire(ouvrages({ Dalle: DALLE, Mur: [8, 12, 3, 3.2, -3, 0] })).get("Mur"))).toBe(0);
    expect(haut(lire(ouvrages({ Dalle: DALLE, Mur: [2, 8, 3, 3.2, -3, 0] }, ["Dalle"])).get("Mur"))).toBe(0);
  });

  it("au bord de la dalle, le mur garde ses sommets : la façade ne s'ouvre pas", () => {
    const mur = lire(ouvrages({ Dalle: DALLE, Mur: [2, 8, 0, 0.2, -3, 0] })).get("Mur")!;
    const sommets = mur.flatMap((t) => t.s).filter((q) => q[2]! > -1);
    expect(new Set(sommets.filter((q) => q[1] === 0).map((q) => q[2]))).toEqual(new Set([0]));
    expect(new Set(sommets.filter((q) => q[1]! > 0.1).map((q) => Math.round(q[2]! * 1e4) / 1e4))).toEqual(new Set([-0.05]));
  });

  it("deux dalles bout à bout : les chants collés partent, le reste est entier", () => {
    const s = lire(ouvrages({ A: DALLE, B: [10, 20, 0, 8, -0.25, 0] }));
    expect([aire(s.get("A"), [1, 0, 0]), aire(s.get("B"), [-1, 0, 0])]).toEqual([0, 0]);
    expect(aire(s.get("A"))).toBeCloseTo(2 * 80 + 2 * 2.5 + 2, 3);
    expect(aire(s.get("B"), [1, 0, 0])).toBeCloseTo(2, 4);
  });

  it("un chant couvert en partie, ou collé à un vitrage, reste entier", () => {
    expect(aire(lire(ouvrages({ A: DALLE, B: [10, 20, 0, 3, -0.25, 0] })).get("A"), [1, 0, 0])).toBeCloseTo(2, 4);
    const v = lire(ouvrages({ A: DALLE, B: [10, 20, 0, 8, -0.25, 0] }, ["B"]));
    expect([aire(v.get("A"), [1, 0, 0]), aire(v.get("B"), [-1, 0, 0])].map((x) => Math.round(x * 1e4) / 1e4)).toEqual([2, 2]);
  });

  it("une arête longue contre plusieurs courtes : elle reçoit leurs sommets, à surface et normales égales", () => {
    const courtes = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`B${i}`, [10, 12, (8 * i) / 7, (8 * (i + 1)) / 7, -0.25, 0] as Pave]));
    const s = lire(ouvrages({ A: DALLE, ...courtes }));
    const surBord = (l: readonly Tri[]) => new Set(l.filter((t) => t.n[2] === 1).flatMap((t) => t.s).filter((q) => q[0] === 10).map((q) => q[1]!));
    // Mêmes positions, au bit près : c'est ce qui ferme le bord à l'écran.
    expect(surBord(s.get("A")!)).toEqual(surBord(Object.keys(courtes).flatMap((k) => s.get(k)!)));
    expect(surBord(s.get("A")!).size).toBe(8);
    expect(aire(s.get("A"), [0, 0, 1])).toBeCloseTo(80, 3);
    // Un ouvrage seul ne reçoit rien.
    expect(lire(ouvrages({ A: DALLE })).get("A")).toHaveLength(12);
  });

  it("face texturée : les sommets ajoutés suivent le motif", () => {
    let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(10, 0, 0), v3(0, 8, 0)).modele;
    m = modifierAnnotations(m, (a) => void (a.materiaux["bois"] = { id: "bois", nom: "Bois", couleur: "#805030", texture: { empreinte: "a".repeat(64), largeur: 2, hauteur: 2, licence: "Essai", largeurPx: 8, hauteurPx: 8, type: "image/png" } })).modele;
    m = peindreFacesCote(m, Object.keys(m.racine.faces), "recto", "bois").modele;
    m = ouvrages(Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`B${i}`, [10, 13, 2 * i + 0.1, 2 * i + 1.6, -0.25, 0] as Pave])), [], m);
    const [id] = matieresTextureesDeLaScene(m), image = { octets: new Uint8Array([1, 2, 3, 4]), type: "image/png" as const };
    expect(id).toBe("bois");
    const base = decomposerGlb(exporterGltf(m, "P", new Set(["bois"])).octets);
    const { ajoutes } = joindreAretes(base.json, lireAccesseurs(base));
    expect(ajoutes).toBeGreaterThan(0);
    const l = [...lire(m, { images: new Map([["bois", { complete: image, allegee: image }]]) } as never).values()].flat().filter((t) => t.uv.length);
    expect(l.length).toBeGreaterThan(2);
    // Le motif reste une même fonction affine de la place : un mètre fait toujours une demi-image.
    for (const { s, uv } of l) for (const [a, b] of [[0, 1], [1, 2]] as const) expect(Math.hypot(uv[a]![0]! - uv[b]![0]!, uv[a]![1]! - uv[b]![1]!)).toBeCloseTo(Math.hypot(s[a]![0]! - s[b]![0]!, s[a]![1]! - s[b]![1]!) / 2, 4);
  });

  describe("objet importé très dense", () => {
    /** Boule de 60 cm, d'environ `n` triangles. */
    const boule = (n: number) => {
      const k = Math.round(Math.sqrt(n / 2)), p: number[] = [], idx: number[] = [];
      for (let i = 0; i <= k; i++) for (let j = 0; j <= k; j++) {
        const a = (Math.PI * i) / k, b = (2 * Math.PI * j) / k;
        p.push(1 + 0.3 * Math.sin(a) * Math.cos(b), 1 + 0.3 * Math.sin(a) * Math.sin(b), 1 + 0.3 * Math.cos(a));
        if (i < k && j < k) for (const q of [0, k + 1, 1, 1, k + 1, k + 2]) idx.push(i * (k + 1) + j + q);
      }
      const json = { scenes: [{ nodes: [0] }], nodes: [{ children: [1] }, { mesh: 0, extras: { genre: "groupe" } }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }] };
      return { json, tableaux: [Float32Array.from(p), Uint32Array.from(idx)] };
    };

    it("45 000 triangles se joignent sans figer la page", { timeout: 60_000 }, () => {
      const { json, tableaux } = boule(45_000);
      expect(tableaux[1]!.length / 3).toBeLessThan(TRIANGLES_MAX);
      const avant = travailSurfaces.lectures;
      joindreAretes(json, tableaux);
      // Le travail est compté, pas chronométré : 49 lectures par triangle, 4 300 avec des cases de taille fixe.
      expect((travailSurfaces.lectures - avant) / 45_000).toBeLessThan(150);
    });

    it("au-delà de la limite, ses faces restent telles quelles", () => {
      const { json, tableaux } = boule(2 * TRIANGLES_MAX);
      const avant = travailSurfaces.lectures;
      const r = joindreAretes(json, retirerContacts(json, tableaux).tableaux).tableaux;
      expect(travailSurfaces.lectures - avant).toBe(0);
      r.forEach((x, i) => expect(x).toBe(tableaux[i]));
    });
  });
});
