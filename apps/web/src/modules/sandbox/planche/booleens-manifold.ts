/**
 * Adaptateur manifold-3d (Apache-2.0, D-013, MO-4) pour les outils de solides du lot 6 : chargé À LA DEMANDE (jamais
 * au chemin d'ouverture), version épinglée dans `package.json`, synchrone une fois le module WASM initialisé.
 * Les maillages échangés sont ceux du noyau (`Maillage`, coordonnées monde) ; les identifiants de face d'origine
 * (`facesParTriangle`) sont transmis à manifold (`faceID`) et relus sur le résultat quand il les conserve.
 * Résultat déclaré « booléen de maillage » : jamais exact au sens B-Rep.
 */
import type { AdaptateurBooleens, AdaptateurPlans, Maillage, PointPlan, PolygonePlan } from "@parcours/sandbox-planche-model";
import { memoriserSaufEchec } from "../../../lib/calcul/memoire";
import type { ManifoldT, ModuleManifold, SectionT, versMesh as VersMesh } from "../../../lib/calcul/manifold";

type Module = ModuleManifold;

let chargement: Promise<AdaptateurBooleens> | null = null;

/** Aire signée d'un contour (positive : sens trigonométrique). */
function aireSignee(c: readonly PointPlan[]): number {
  let s = 0;
  for (let i = 0; i < c.length; i++) {
    const [ax, ay] = c[i] as PointPlan;
    const [bx, by] = c[(i + 1) % c.length] as PointPlan;
    s += ax * by - bx * ay;
  }
  return s / 2;
}

/** Section plane → polygones : une composante connexe par polygone, contour extérieur et trous. */
function versPolygones(cs: SectionT): PolygonePlan[] {
  const sortie: PolygonePlan[] = [];
  const composantes = cs.decompose();
  try {
    for (const k of composantes) {
      const contours = k.toPolygons().map((c) => c.map((p) => [p[0], p[1]] as PointPlan)).filter((c) => c.length >= 3);
      const exterieurs = contours.filter((c) => aireSignee(c) > 0);
      const trous = contours.filter((c) => aireSignee(c) < 0);
      // Une composante n'a qu'un contour extérieur ; par prudence, les trous vont au plus grand.
      exterieurs.sort((a, b) => aireSignee(b) - aireSignee(a));
      exterieurs.forEach((e, i) => sortie.push({ exterieur: e, trous: i === 0 ? trous : [] }));
    }
  } finally {
    for (const k of composantes) k.delete();
    cs.delete();
  }
  return sortie;
}

function plansManifold(M: Module, versMesh: typeof VersMesh): AdaptateurPlans {
  const sections = (solides: readonly Maillage[], f: (s: ManifoldT) => SectionT): PolygonePlan[] => {
    const parts: SectionT[] = [];
    try {
      for (const m of solides) {
        const s = versMesh(M, m);
        try {
          parts.push(f(s));
        } finally {
          s.delete();
        }
      }
      return versPolygones(M.CrossSection.union(parts));
    } finally {
      for (const p of parts) p.delete();
    }
  };
  return {
    coupe: (solides, hauteur) => sections(solides, (s) => s.slice(hauteur)),
    projection: (solides) => sections(solides, (s) => s.project()),
    union: (polygones) => {
      const parts = polygones.map((p) => new M.CrossSection([p.exterieur.map(([x, y]) => [x, y] as [number, number]), ...p.trous.map((t) => t.map(([x, y]) => [x, y] as [number, number]))], "EvenOdd"));
      try {
        return versPolygones(M.CrossSection.union(parts));
      } finally {
        for (const p of parts) p.delete();
      }
    },
  };
}

/**
 * Charge manifold-3d (une seule fois pour la page, noyau partagé `lib/calcul/manifold.ts`, ADR-COMPUTE-01) et retourne
 * l'adaptateur synchrone.
 */
export function chargerBooleens(): Promise<AdaptateurBooleens> {
  // Après un échec de chargement, la demande suivante réessaie (noyau et adaptateur).
  return memoriserSaufEchec(() => chargement, (p) => { chargement = p; }, async () => {
    // Noyau importé à la demande : il ne doit jamais entrer dans le chemin d'ouverture de la Planche (#761 × #770).
    const { chargerManifold, operationsBooleennes, versMesh } = await import("../../../lib/calcul/manifold");
    const M = await chargerManifold();
    return {
      ...operationsBooleennes(M),
      // Cas 2, lot 8 (n° 15) : union de contours plans (règle positive), recentrée pour la précision.
      aireUnion: (contours) => {
        const pts = contours.flat();
        if (pts.length === 0) return 0;
        const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
        const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
        const cs = new M.CrossSection(contours.map((c) => c.map((p) => [p[0] - cx, p[1] - cy] as [number, number])), "Positive");
        try {
          return cs.area();
        } finally {
          cs.delete();
        }
      },
      plans: plansManifold(M, versMesh),
    };
  });
}

/**
 * (LOD-V) Moteur de découpe pour lire un IFC reçu : chargé seulement si le fichier déclare des ouvertures ou des
 * découpes. Absent ou en échec, la lecture se fait sans lui et annonce chacune comme non percée.
 */
export const booleensPourIfc = async (texte: string): Promise<AdaptateurBooleens | undefined> =>
  /\bIFC(?:RELVOIDSELEMENT|BOOLEAN(?:CLIPPING)?RESULT)\s*\(/i.test(texte) ? chargerBooleens().catch(() => undefined) : undefined;
