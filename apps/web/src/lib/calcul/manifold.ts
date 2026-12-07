/**
 * Noyau manifold-3d partagé (Apache-2.0, D-013, MO-4 ; ADR-COMPUTE-01, lot B4) : un seul chargement du module WASM pour
 * toute la page, quel que soit le module qui le demande (Planche de l'Atelier, Planche du Sandbox). Chargé À LA DEMANDE
 * (import dynamique, jamais au chemin d'ouverture), version épinglée dans `package.json`, synchrone une fois initialisé.
 *
 * Les maillages échangés sont génériques (`MaillageNeutre` : positions, triangles, identifiants de face) : chaque module
 * garde son type de maillage et son adaptateur (`AdaptateurBooleens` de son modèle), qui composent ces primitives. Les
 * identifiants de face d'origine (`facesParTriangle`) sont transmis à manifold (`faceID`) et relus sur le résultat quand
 * il les conserve. Résultat déclaré « booléen de maillage » : jamais exact au sens B-Rep.
 *
 * Ni React ni DOM.
 */
export type ModuleManifold = Awaited<ReturnType<typeof import("manifold-3d").default>>;
export type ManifoldT = InstanceType<ModuleManifold["Manifold"]>;
export type SectionT = InstanceType<ModuleManifold["CrossSection"]>;

/** Maillage générique (coordonnées monde, 3 par sommet ; 3 indices par triangle). */
export interface MaillageNeutre {
  readonly positions: readonly number[];
  readonly triangles: readonly number[];
  /** Identifiant de face plane par triangle (même valeur = même face polygonale). */
  readonly facesParTriangle?: readonly number[];
}

/** Maillage rendu par manifold. */
export interface MaillageManifold {
  readonly positions: number[];
  readonly triangles: number[];
  readonly facesParTriangle?: number[];
}

let chargement: Promise<ModuleManifold> | null = null;

/**
 * Mémorise une promesse tant qu'elle est en cours ou réussie ; après un rejet, la demande suivante recommence (un échec
 * transitoire du chargement, réseau par exemple, ne bloque pas les Planches pour toute la page — revue de Codex D, #770).
 */
export function memoriserSaufEchec<T>(lire: () => Promise<T> | null, ecrire: (p: Promise<T> | null) => void, creer: () => Promise<T>): Promise<T> {
  const existante = lire();
  if (existante) return existante;
  const p = creer();
  ecrire(p);
  p.catch(() => { if (lire() === p) ecrire(null); });
  return p;
}

/** Charge et initialise manifold-3d une seule fois pour la page ; les demandes suivantes reçoivent le même module. */
export function chargerManifold(): Promise<ModuleManifold> {
  return memoriserSaufEchec(() => chargement, (p) => { chargement = p; }, async () => {
    const { default: Module } = await import("manifold-3d");
    const M = await Module();
    M.setup();
    return M;
  });
}

export function versMesh(M: ModuleManifold, m: MaillageNeutre): ManifoldT {
  const mesh = new M.Mesh({
    numProp: 3,
    vertProperties: new Float32Array(m.positions),
    triVerts: new Uint32Array(m.triangles),
    ...(m.facesParTriangle ? { faceID: new Uint32Array(m.facesParTriangle) } : {}),
  });
  mesh.merge();
  return new M.Manifold(mesh);
}

/** Relit le résultat et libère l'objet manifold. */
export function versMaillage(r: ManifoldT): MaillageManifold {
  try {
    return lireMaillage(r);
  } finally {
    r.delete();
  }
}

function lireMaillage(r: ManifoldT): MaillageManifold {
  const mesh = r.getMesh();
  const positions: number[] = [];
  const np = mesh.numProp;
  for (let i = 0; i < mesh.vertProperties.length; i += np) positions.push(mesh.vertProperties[i] as number, mesh.vertProperties[i + 1] as number, mesh.vertProperties[i + 2] as number);
  const triangles = Array.from(mesh.triVerts);
  const faceID = mesh.faceID && mesh.faceID.length === triangles.length / 3 ? Array.from(mesh.faceID) : undefined;
  return { positions, triangles, ...(faceID ? { facesParTriangle: faceID } : {}) };
}

/** Booléens synchrones (union, différence, intersection) ; les objets intermédiaires sont toujours libérés. */
export function operationsBooleennes(M: ModuleManifold) {
  const op = (f: (a: ManifoldT, b: ManifoldT) => ManifoldT) => (a: MaillageNeutre, b: MaillageNeutre): MaillageManifold => {
    // Chaque objet construit est libéré, y compris quand une construction ou la lecture du résultat lève.
    const A = versMesh(M, a);
    let B: ManifoldT | undefined;
    try {
      B = versMesh(M, b);
      return versMaillage(f(A, B));
    } finally {
      A.delete();
      B?.delete();
    }
  };
  return {
    union: op((a, b) => M.Manifold.union(a, b)),
    difference: op((a, b) => M.Manifold.difference(a, b)),
    intersection: op((a, b) => M.Manifold.intersection(a, b)),
  };
}
