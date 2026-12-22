/** Triangulation des faces à plusieurs vides : témoins réels (deux dalles à quatre trémies), cas construits, refus. */
import { describe, expect, it } from "vitest";
import { exporterGltf } from "./echanges-gltf.js";
import { exporterIfc } from "./echanges-ifc.js";
import { rapportExport, texteRapport } from "./echanges-l6.js";
import { exporterObj, exporterStl, exporterStlImpression, nonEtanchesDe } from "./echanges.js";
import { controlerEnveloppe, definirEnveloppe } from "./enveloppe.js";
import { creerGroupeDepuisFaces, modeleVide, type Id, type Modele } from "./geometrie-libre.js";
import { type Maillage, TriangulationInexacte, maillageDuSolide, maillageDuSolideControle, triangulerFace, triangulerFaceControlee, volumeDuMaillage } from "./maillage.js";
import { encombrementImpression } from "./impression-3d.js";
import { donneesPourImpression, maillagesPlanche, maillagesPourImpression } from "./representation.js";
import { v3, type Vec3 } from "./vecteur.js";

type P = readonly [number, number];

const en3d = (b: readonly P[], z = 0): Vec3[] => b.map(([x, y]) => v3(x, y, z));
const aireDe = (b: readonly P[]): number => Math.abs(b.reduce((s, [x, y], i) => { const [u, v] = b[(i + 1) % b.length]!; return s + x * v - u * y; }, 0)) / 2;
const nette = (ext: readonly P[], trous: readonly (readonly P[])[]): number => aireDe(ext) - trous.reduce((s, t) => s + aireDe(t), 0);
function aireTriangles(ext: readonly P[], trous: readonly (readonly P[])[], tri: readonly number[]): number {
  const pts = [...ext, ...trous.flat()];
  let s = 0;
  for (let i = 0; i < tri.length; i += 3) s += aireDe([pts[tri[i]!]!, pts[tri[i + 1]!]!, pts[tri[i + 2]!]!]);
  return s;
}
const carre = (x: number, y: number, c: number, d = c): P[] => [[x, y], [x + c, y], [x + c, y + d], [x, y + d]];

/** Prisme fermé à trémies, comme une dalle : dessous, dessus et flancs. */
function dalle(ext: readonly P[], trous: readonly (readonly P[])[], e: number): { m: Modele; occ: Id } {
  const direct = (b: readonly P[]): P[] => (b.reduce((s, [x, y], i) => { const [u, v] = b[(i + 1) % b.length]!; return s + x * v - u * y; }, 0) > 0 ? [...b] : [...b].reverse());
  const boucles = [direct(ext), ...trous.map((t) => direct(t).reverse())];
  const flancs = boucles.flatMap((b) => b.map((p, i) => {
    const q = b[(i + 1) % b.length]!;
    return [[v3(p[0], p[1], 0), v3(q[0], q[1], 0), v3(q[0], q[1], e), v3(p[0], p[1], e)]];
  }));
  const r = creerGroupeDepuisFaces(modeleVide(), [boucles.map((b) => en3d(b, e)), boucles.map((b) => en3d([...b].reverse())), ...flancs], { nom: "Dalle" });
  return { m: r.modele, occ: r.occurrence };
}

function sensTriangles(ext: readonly P[], trous: readonly (readonly P[])[], tri: readonly number[]): number[] {
  const pts = [...ext, ...trous.flat()];
  return Array.from({ length: tri.length / 3 }, (_, k) => {
    const [a, b, c] = [pts[tri[3 * k]!]!, pts[tri[3 * k + 1]!]!, pts[tri[3 * k + 2]!]!];
    return Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  });
}
/** Arêtes orientées (par position) sans leur opposée, ou parcourues deux fois dans le même sens. */
function aretesNonAppariees({ positions, triangles }: Maillage): string[] {
  const cle = (i: number) => positions.slice(3 * i, 3 * i + 3).join(",");
  const vues = new Set<string>();
  const doubles: string[] = [];
  for (let k = 0; k < triangles.length; k += 3) for (let i = 0; i < 3; i++) {
    const a = `${cle(triangles[k + i]!)}|${cle(triangles[k + ((i + 1) % 3)]!)}`;
    if (vues.has(a)) doubles.push(a);
    vues.add(a);
  }
  return [...doubles, ...[...vues].filter((a) => !vues.has(a.split("|").reverse().join("|")))];
}
/** Dessus et dessous (sens des boucles inversé), normale vers le haut et vers le bas : la face est recouverte exactement. */
function verifier(ext: readonly P[], trous: readonly (readonly P[])[]): void {
  const attendue = nette(ext, trous);
  for (const [e, t] of [[ext, trous], [[...ext].reverse(), trous.map((b) => [...b].reverse())], [ext, [...trous].reverse()]] as const) for (const nz of [1, -1]) {
    const r = triangulerFaceControlee(en3d(e), t.map((b) => en3d(b)), v3(0, 0, nz));
    expect(aireTriangles(e, t, r.triangles)).toBeCloseTo(attendue, 6);
    expect(r.exacte).toBe(true);
    // Tous les triangles dans le même sens et une somme égale à l'aire nette : aucun recouvrement, aucun croisement.
    expect(new Set(sensTriangles(e, t, r.triangles)).size).toBe(1);
    // Polygone à trous sans sommet aligné retiré : n + 2 × trous − 2 triangles au plus.
    expect(r.triangles.length / 3).toBeLessThanOrEqual(e.length + t.flat().length + 2 * t.length - 2);
    expect(triangulerFace(en3d(e), t.map((b) => en3d(b)), v3(0, 0, nz), { strict: true })).toEqual(r.triangles);
  }
  // Le prisme complet est fermé : chaque arête est parcourue une fois dans chaque sens.
  const { m, occ } = dalle(ext, trous, 0.25);
  const mesh = maillageDuSolide(m, occ);
  expect(aretesNonAppariees(mesh)).toEqual([]);
  expect(volumeDuMaillage(mesh)).toBeCloseTo(attendue * 0.25, 6);
}

// Contours et vides relevés sur un projet réel, ramenés à leur premier sommet (m, arrondis à 0,1 mm).
const REZ: { ext: P[]; trous: P[][] } = {
  ext: [[0, 0], [-4.783, -20.6672], [19.9868, -37.9345], [31.2438, -21.81]],
  trous: [
    [[2.9195, -10.69], [1.5457, -12.6579], [-0.7502, -11.055], [0.6237, -9.0872]],
    [[4.2404, -6.1618], [3.1334, -7.7476], [1.3885, -6.5295], [2.4956, -4.9437]],
    [[2.5324, -7.7769], [1.7711, -8.8674], [0.1968, -7.7683], [0.1395, -7.8503], [-1.115, -6.9745], [-0.2392, -5.72], [-0.1572, -5.7772], [1.2567, -3.7519], [1.1747, -3.6947], [2.0505, -2.4402], [3.3051, -3.316], [3.2478, -3.398], [4.8221, -4.497], [4.0608, -5.5876], [2.4865, -4.4885], [2.4292, -4.5705], [2.3472, -4.5133], [0.9333, -6.5385], [1.0153, -6.5958], [0.9581, -6.6778]],
    [[20.6672, -34.0076], [18.9614, -36.451], [15.1076, -33.7606], [16.8134, -31.3172]],
  ],
};
const MEZZANINE: { ext: P[]; trous: P[][] } = {
  ext: [[0, 0], [0.1425, 0.6156], [1.7503, 2.9186], [0.8249, 3.5646], [3.2622, 14.0516], [26.5661, -2.2037], [29.6, -4.3216], [20.5238, -17.3224], [24.2136, -19.8983], [22.2674, -22.6861], [18.5776, -20.1102], [18.3295, -20.4656], [15.2942, -18.3497], [19.9229, -11.7196], [16.0281, -9.0005], [16.944, -7.6886], [6.2838, -0.2464], [4.3404, -3.0301]],
  trous: [
    [[3.8859, 4.9644], [2.512, 2.9965], [4.8079, 1.3937], [6.1817, 3.3616]],
    [[5.7578, 9.1079], [4.6507, 7.5221], [6.3956, 6.304], [7.5026, 7.8898]],
    [[4.2203, 7.3738], [4.2775, 7.4558], [4.1955, 7.513], [5.6095, 9.5383], [5.6914, 9.4811], [5.7487, 9.5631], [7.323, 8.464], [8.0843, 9.5545], [6.51, 10.6536], [6.5673, 10.7356], [5.3127, 11.6114], [4.4369, 10.3569], [4.5189, 10.2997], [3.105, 8.2744], [3.023, 8.3316], [2.1472, 7.0771], [3.4017, 6.2013], [3.459, 6.2833], [5.0333, 5.1842], [5.7946, 6.2747]],
    [[20.0756, -17.2656], [18.3698, -19.709], [22.2236, -22.3995], [23.9294, -19.956]],
  ],
};

describe("triangulation d'une face à plusieurs vides", () => {
  it.each([["rez", REZ, 0.25], ["mezzanine", MEZZANINE, 0.25]] as const)("dalle réelle à quatre trémies (%s) : aire nette et volume exacts", (_, d, e) => {
    verifier(d.ext, d.trous);
    const { m, occ } = dalle(d.ext, d.trous, e);
    expect(volumeDuMaillage(maillageDuSolide(m, occ))).toBeCloseTo(nette(d.ext, d.trous) * e, 6);
    expect(maillagesPlanche(m)[0]).toMatchObject({ solide: true });
    expect(maillagesPlanche(m)[0]!.volume).toBeCloseTo(nette(d.ext, d.trous) * e, 6);
  });

  it("vides alignés : en ligne, en colonne et en grille (plusieurs ponts vers le même sommet)", () => {
    const ext = carre(0, 0, 10);
    verifier(ext, [1, 3, 5, 7].map((x) => carre(x, 4, 1)));
    verifier(ext, [1, 3, 5, 7].map((y) => carre(4, y, 1)));
    verifier(ext, [1, 4, 7].flatMap((x) => [1, 4, 7].map((y) => carre(x, y, 1.5))));
  });

  it("vides proches, séparés de 0,1 mm", () => {
    verifier(carre(0, 0, 10), [carre(2, 2, 2), carre(4.0001, 2, 2), carre(2, 4.0001, 2), carre(4.0001, 4.0001, 2)]);
  });

  it("contour concave : vides de part et d'autre d'un angle rentrant, cible du pont au-dessous du rayon", () => {
    const ext: P[] = [[0, 0], [12, 0], [12, 4], [7, 4], [7, 3], [6, 3], [6, 9], [12, 9], [12, 12], [0, 12]];
    verifier(ext, [carre(1, 1, 1), carre(1, 5, 1), carre(4, 5, 1), carre(4, 10, 1), carre(8, 1, 1), carre(9, 10, 1)]);
  });

  it("vide à 0,1 mm du bord, vide dans un angle", () => {
    verifier(carre(0, 0, 10), [carre(7.9999, 4, 2), carre(0.0001, 0.0001, 1), carre(4, 0.0001, 1)]);
  });

  it("loin de l'origine : la preuve d'aire garde sa précision", () => {
    const loin = (b: readonly P[]): P[] => b.map(([x, y]) => [x + 600000, y + 300000]);
    const r = triangulerFaceControlee(en3d(loin(REZ.ext)), REZ.trous.map((t) => en3d(loin(t))), v3(0, 0, 1));
    expect(r.exacte).toBe(true);
  });

  it("loin de l'origine : une trémie de 1 à 3 cm garde son sens", () => {
    const loin = (b: readonly P[]): P[] => b.map(([x, y]) => [x + 1000000, y + 1000000]);
    for (const c of [0.01, 0.02, 0.03]) for (const sens of [1, -1]) for (let k = 0; k < 20; k++) {
      const trou = carre(1 + k * 0.137, 2 + k * 0.071, c);
      const t = sens > 0 ? trou : [...trou].reverse();
      const r = triangulerFaceControlee(en3d(loin(carre(0, 0, 10))), [en3d(loin(t))], v3(0, 0, 1));
      expect(r.exacte).toBe(true);
      expect(aireTriangles(carre(0, 0, 10), [t], r.triangles)).toBeCloseTo(100 - c * c, 6);
    }
  });
});

describe("face sans triangulation exacte : jamais un volume faux", () => {
  // Trémie qui sort de la dalle : aucune triangulation ne peut recouvrir la face.
  const { m, occ } = dalle(carre(0, 0, 4), [carre(3, 1, 2)], 0.2);

  it("la face est signalée, le mode strict ne rend rien", () => {
    const ext = en3d(carre(0, 0, 4)), trou = en3d(carre(3, 1, 2));
    expect(triangulerFaceControlee(ext, [trou], v3(0, 0, 1)).exacte).toBe(false);
    expect(triangulerFace(ext, [trou], v3(0, 0, 1), { strict: true })).toEqual([]);
  });

  it("le solide est refusé aux opérations, son volume est non évalué et l'export le déclare non étanche", () => {
    expect(() => maillageDuSolide(m, occ)).toThrow(TriangulationInexacte);
    expect(maillageDuSolideControle(m, occ).facesNonTriangulees).toHaveLength(2);
    const maillages = maillagesPlanche(m);
    expect(maillages).toMatchObject([{ solide: false, volume: null, facesNonTriangulees: 2 }]);
    expect(nonEtanchesDe(maillages)).toBe(1);
    expect(maillagesPourImpression(m, "tout")).toMatchObject([{ solide: false, volume: null, facesNonTriangulees: 2 }]);
  });
});

describe("objet non mesurable : déclaré comme tel, jamais comme une surface ouverte", () => {
  const cas: [string, { m: Modele; occ: Id }, number][] = [
    ["deux trémies qui se touchent en un point", dalle(carre(0, 0, 6), [carre(1, 1, 2), carre(3, 3, 2)], 0.2), 1],
    ["deux trémies au bord commun", dalle(carre(0, 0, 6), [carre(1, 1, 2), carre(3, 1, 2)], 0.2), 2],
    ["trémie qui sort de la dalle", dalle(carre(0, 0, 4), [carre(3, 1, 2)], 0.2), 2],
  ];

  it.each(cas)("%s : volume non évalué, motif de l'enveloppe, bilan d'impression", (_, { m, occ }, faces) => {
    const [mesh] = maillagesPlanche(m);
    expect(mesh).toMatchObject({ solide: false, volume: null, facesNonTriangulees: faces });
    const d = definirEnveloppe(m, occ);
    if (!d.ok) throw new Error("enveloppe");
    expect(controlerEnveloppe(d.modele).lignes[0]).toMatchObject({ etat: "non-evaluee", motif: "enveloppe-non-mesurable", valeur: null });
    const donnees = donneesPourImpression(m, "tout");
    expect(encombrementImpression(donnees.maillages, [200, 200, 200], 100)).toMatchObject({ ok: true, ouverts: [], volumesNuls: [], nonMesurables: [{ id: occ }] });
    expect(exporterStlImpression(donnees, 100)).toMatchObject({ ok: false, raison: "non-mesurable", objets: [{ id: occ }] });
  });

  it.each(cas)("%s : « Exporter quand même » écrit le STL ; seul un vrai écrasement par l'échelle est refusé", (_, { m }) => {
    const donnees = donneesPourImpression(m, "tout");
    expect(exporterStlImpression(donnees, 100, true)).toMatchObject({ ok: true, export: { objets: 1, nonMesurables: 1 } });
    expect(exporterStlImpression(donnees, 1e10, true)).toEqual({ ok: false, raison: "degenerescence" });
  });

  it("loin de l'origine : l'arrondi binaire ne fait pas passer un triangle déjà plat pour un écrasement d'échelle", () => {
    const donnees = donneesPourImpression(cas[0]![1].m, "tout");
    for (const k of [0.1, 0.2, 0.3, 0.7]) {
      // Trois sommets alignés en diagonale, comme un triangle de secours entre trois trémies.
      const plat = [1, 2.3, 4.9].flatMap((d) => [1000000 + k + d, 2000000 + 3 * k + d, 0]);
      const maillages = donnees.maillages.map((x) => ({ ...x, positions: [...x.positions, ...plat], triangles: [...x.triangles, ...[0, 1, 2].map((i) => x.positions.length / 3 + i)] }));
      expect(exporterStlImpression({ ...donnees, maillages }, 100, true)).toMatchObject({ ok: true });
    }
  });

  it.each(cas)("%s : tous les exports le déclarent, glTF compris", (_, { m }) => {
    for (const r of [exporterObj(m), exporterStl(m), exporterIfc(m, "Dalle"), exporterGltf(m)]) {
      expect(r).toMatchObject({ objets: 1, nonEtanches: 1, nonMesurables: 1 });
      const rap = rapportExport("glb", "d.glb", r, 0, "2026-12-22", { unite: "mètre", repere: "Planche" });
      expect(rap.lignes.find((l) => l.cle === "surfaces-ouvertes")?.approches).toBe(0);
      expect(rap.lignes.find((l) => l.cle === "non-mesurables")?.approches).toBe(1);
      expect(texteRapport(rap)).toContain("Objets non mesurables");
    }
  });

  it("une dalle mesurable ne porte ni la ligne ni le compte", () => {
    const { m } = dalle(carre(0, 0, 6), [carre(1, 1, 1), carre(3, 3, 1)], 0.2);
    const g = exporterGltf(m);
    expect(g).toMatchObject({ nonEtanches: 0, nonMesurables: 0 });
    expect(rapportExport("glb", "d.glb", g, 0, "2026-12-22", { unite: "mètre", repere: "Planche" }).lignes.some((l) => l.cle === "non-mesurables")).toBe(false);
  });
});
