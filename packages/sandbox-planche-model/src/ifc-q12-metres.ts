/** Maillage dans le repère monde, en mètres, avant émission ou après relecture STEP. */
export interface MaillageIfcQ12 {
  readonly positions: readonly number[];
  readonly triangles: readonly number[];
}

export type MesureVolumeIfcQ12 =
  | { readonly ok: true; readonly avant: number; readonly apres: number; readonly ecart: number; readonly borne: number; readonly unite: "m3" }
  | { readonly ok: false; readonly motif: "geometrie" | "metre" };

type Point = readonly [number, number, number];
type Triangle = readonly [number, number, number];
type Sommet = { readonly avant: Point; readonly apres: Point };

// Le chemin Q12 écrit directement les coordonnées monde en m à six décimales,
// avec placement produit identité. Une conversion de repère différente ne relève pas de cette preuve.
const DECIMALES_STEP = 6;
const DEMI_PAS_STEP = 0.5 * 10 ** -DECIMALES_STEP;
const MIN_NORMAL = 2 ** -1022;
const coordonneeRelue = (coord: number): number => Number(coord.toFixed(DECIMALES_STEP));

function lirePoints(mesh: MaillageIfcQ12): Point[] | null {
  if (mesh.positions.length % 3 !== 0 || mesh.triangles.length % 3 !== 0 || mesh.triangles.length < 12) return null;
  const points: Point[] = [];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const point: Point = [mesh.positions[i]!, mesh.positions[i + 1]!, mesh.positions[i + 2]!];
    if (!point.every(Number.isFinite)) return null;
    points.push(point);
  }
  return points;
}

function cleTriangle([a, b, c]: Triangle): string {
  if (a < b && a < c) return `${a}/${b}/${c}`;
  if (b < c) return `${b}/${c}/${a}`;
  return `${c}/${a}/${b}`;
}

function ajouterArrete(aretes: Map<string, number>, a: number, b: number): boolean {
  const sens = a < b ? 1 : -1;
  const cle = a < b ? `${a}/${b}` : `${b}/${a}`;
  const precedent = aretes.get(cle);
  if (precedent === undefined) {
    aretes.set(cle, sens);
    return true;
  }
  if (precedent !== -sens) return false;
  aretes.set(cle, 0);
  return true;
}

function apparier(source: MaillageIfcQ12, relu: MaillageIfcQ12): { sommets: Sommet[]; triangles: Triangle[] } | null {
  if (source.triangles.length !== relu.triangles.length) return null;
  const points = lirePoints(source);
  const pointsRelus = lirePoints(relu);
  if (!points || !pointsRelus) return null;

  const sommets: Sommet[] = [];
  const idsSource = new Map<string, number>();
  const idsRelus = new Map<string, number>();
  const idSource = (point: Point | undefined): number | undefined => {
    if (!point) return undefined;
    const cle = point.join("/");
    const id = idsSource.get(cle);
    if (id !== undefined) return id;
    const apres: Point = [coordonneeRelue(point[0]), coordonneeRelue(point[1]), coordonneeRelue(point[2])];
    const cleRelue = apres.join("/");
    if (idsRelus.has(cleRelue)) return undefined; // La sérialisation a fusionné deux sommets distincts.
    const suivant = sommets.length;
    sommets.push({ avant: point, apres });
    idsSource.set(cle, suivant);
    idsRelus.set(cleRelue, suivant);
    return suivant;
  };

  const triangles: Triangle[] = [];
  const aRelire = new Set<string>();
  const aretes = new Map<string, number>();
  for (let i = 0; i < source.triangles.length; i += 3) {
    const a = idSource(points[source.triangles[i]!]);
    const b = idSource(points[source.triangles[i + 1]!]);
    const c = idSource(points[source.triangles[i + 2]!]);
    if (a === undefined || b === undefined || c === undefined || a === b || b === c || c === a) return null;
    const triangle: Triangle = [a, b, c];
    const cle = cleTriangle(triangle);
    if (aRelire.has(cle) || !ajouterArrete(aretes, a, b) || !ajouterArrete(aretes, b, c) || !ajouterArrete(aretes, c, a)) return null;
    aRelire.add(cle);
    triangles.push(triangle);
  }
  for (const sens of aretes.values()) if (sens !== 0) return null;

  const idRelu = (point: Point | undefined): number | undefined => point && idsRelus.get(point.join("/"));
  for (let i = 0; i < relu.triangles.length; i += 3) {
    const a = idRelu(pointsRelus[relu.triangles[i]!]);
    const b = idRelu(pointsRelus[relu.triangles[i + 1]!]);
    const c = idRelu(pointsRelus[relu.triangles[i + 2]!]);
    if (a === undefined || b === undefined || c === undefined || !aRelire.delete(cleTriangle([a, b, c]))) return null;
  }
  return { sommets, triangles };
}

const difference = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const perturbation = (coord: number): number => DEMI_PAS_STEP + Number.EPSILON * Math.abs(coord);

function produit(a: number, b: number, c: number): number {
  if (a === 0 || b === 0 || c === 0) return 0;
  const ab = a * b;
  const abc = ab * c;
  // La borne relative ci-dessous suppose des multiplications normales. Un résultat
  // intermédiaire sous-normal risquerait de perdre un terme avant sa dernière multiplication.
  if (Math.abs(ab) < MIN_NORMAL || Math.abs(abc) < MIN_NORMAL) return NaN;
  return abc;
}

// Développement télescopique de (a+da)(b+db)(c+dc)-abc en trois produits.
function propagation(a: number, b: number, c: number, da: number, db: number, dc: number): number {
  const aa = Math.abs(a), bb = Math.abs(b), cc = Math.abs(c);
  return produit(da, bb + db, cc + dc) + produit(aa, db, cc + dc) + produit(aa, bb, dc);
}

const TERMES = [
  [0, 1, 2, 1], [1, 2, 0, 1], [2, 0, 1, 1],
  [0, 2, 1, -1], [1, 0, 2, -1], [2, 1, 0, -1],
] as const;

/** Vérifie le volume signé de la même enveloppe fermée avant et après l'arrondi STEP. */
export function mesureVolumeIfcQ12(source: MaillageIfcQ12, relu: MaillageIfcQ12, volumeNatif: number): MesureVolumeIfcQ12 {
  if (!Number.isFinite(volumeNatif) || volumeNatif <= 0) return { ok: false, motif: "metre" };
  const appariement = apparier(source, relu);
  if (!appariement) return { ok: false, motif: "geometrie" };

  // Origine commune proche du corps. Le point d'origine reste exact pour les deux
  // calculs : chaque coordonnée relative ne propage qu'un arrondi STEP de sommet.
  const origine = appariement.sommets[0]!.avant;
  const locaux = appariement.sommets.map(({ avant, apres }) => ({
    avant: difference(avant, origine),
    apres: difference(apres, origine),
    erreur: [perturbation(apres[0]), perturbation(apres[1]), perturbation(apres[2])] as const,
  }));
  let avant6 = 0, apres6 = 0, absolusAvant6 = 0, absolusApres6 = 0, propagation6 = 0;
  for (const [i, j, k] of appariement.triangles) {
    const a = locaux[i]!, b = locaux[j]!, c = locaux[k]!;
    for (const [x, y, z, signe] of TERMES) {
      const avant = produit(a.avant[x], b.avant[y], c.avant[z]);
      const apres = produit(a.apres[x], b.apres[y], c.apres[z]);
      avant6 += signe * avant;
      apres6 += signe * apres;
      absolusAvant6 += Math.abs(avant);
      absolusApres6 += Math.abs(apres);
      propagation6 += propagation(a.avant[x], b.avant[y], c.avant[z], a.erreur[x], b.erreur[y], c.erreur[z]);
    }
  }

  // Borne gamma_n en double précision. Chaque chemin contient au plus une addition
  // par monôme, plus les différences de coordonnées, produits, sommes locales et
  // normalisation. EPSILON (deux fois l'unité d'arrondi) majore aussi l'erreur
  // d'évaluation des sommes de valeurs absolues et de la borne elle-même.
  const operations = appariement.triangles.length * TERMES.length + 16;
  const precision = operations * Number.EPSILON;
  const gamma = precision / (1 - precision);
  const erreurAvant6 = gamma * absolusAvant6;
  const erreurApres6 = gamma * absolusApres6;
  const avant = avant6 / 6;
  const apres = apres6 / 6;
  const ecart = Math.max(Math.abs(avant - apres), Math.abs(avant - volumeNatif), Math.abs(apres - volumeNatif));
  const borne = ((1 + gamma) * propagation6 + erreurAvant6 + erreurApres6) / 6
    + Number.EPSILON * volumeNatif + Number.MIN_VALUE;
  if (!Number.isFinite(borne) || !Number.isFinite(ecart) || avant6 <= erreurAvant6 || apres6 <= erreurApres6 || ecart > borne) {
    return { ok: false, motif: "metre" };
  }
  return { ok: true, avant, apres, ecart, borne, unite: "m3" };
}
