/**
 * Menu de la Planche — import OBJ / STL / IFC : lecture de maillages triangulés (sans dépendance) puis insertion dans la
 * Planche, un groupe par maillage. Texte ou octets → `MaillageLu[]` (pur, testable) ; l'insertion passe par
 * `construireImport` (construction quasi linéaire, hors du modèle, faite dans un travailleur par la Planche) puis `poserImport`. Limites déclarées, jamais silencieuses : triangles d'aire nulle ignorés, unité du fichier choisie (OBJ, STL) ou lue (IFC : longueur en mètre, centimètre ou
 * millimètre ; une autre unité est refusée), IFC lu seulement s'il contient des `IfcTriangulatedFaceSet`.
 */
import { type ContenuImporte, type Id, type Modele, construireMaillageImporte, modifierAnnotations, poserMaillagesImportes } from "./geometrie-libre.js";
import { cross, len, scale, sub, v3, type Vec3 } from "./vecteur.js";

export type FormatImport = "obj" | "stl" | "ifc";


export interface MaillageLu {
  readonly nom: string;
  /** Coordonnées dans l'unité du fichier (avant `echelle`), 3 par sommet. */
  readonly positions: readonly number[];
  /** Indices de sommets (à partir de 0), 3 par triangle. */
  readonly triangles: readonly number[];
  /** Matière de chaque triangle (identifiants du modèle), `null` = sans ; absent = rien n'est peint. */
  readonly matieres?: readonly (Id | null)[];
}

export interface LectureMaillages {
  readonly maillages: readonly MaillageLu[];
  /** Facteur vers le mètre lu dans le fichier (IFC), `null` quand le format n'en porte pas (OBJ, STL). */
  readonly echelleFichier: number | null;
}

/** Pourquoi l'unité de longueur d'un IFC manque : aucune n'est déclarée, l'une d'elles ne se lit pas, ou plusieurs se contredisent. */
export type UniteNonLueIfc = "absente" | "illisible" | "contradictoire";

export class ErreurImport extends Error {
  constructor(public readonly code: "vide" | "illisible" | "unite" | "unite-contradictoire" | "unite-absente" | "trop-gros", message: string) {
    super(message);
  }
}

const nombres = (s: string): number[] => s.trim().split(/\s+/).map(Number);

/** Indice OBJ (« 3 », « 3/1 », « 3//2 », « -1 ») → index à partir de 0. */
function indiceObj(jeton: string, nbSommets: number): number {
  const i = Number.parseInt(jeton.split("/")[0] as string, 10);
  if (!Number.isFinite(i) || i === 0) return -1;
  return i > 0 ? i - 1 : nbSommets + i;
}

export function lireObj(texte: string): MaillageLu[] {
  const sommets: number[] = [];
  const sortie: { nom: string; triangles: number[]; positions: number[]; carte: Map<number, number> }[] = [];
  let courant: (typeof sortie)[number] | null = null;
  const nouveau = (nom: string) => {
    courant = { nom, triangles: [], positions: [], carte: new Map() };
    sortie.push(courant);
    return courant;
  };
  for (const brute of texte.split(/\r?\n/)) {
    const ligne = brute.trim();
    if (ligne === "" || ligne.startsWith("#")) continue;
    const [mot, ...reste] = ligne.split(/\s+/);
    if (mot === "v") {
      const [x, y, z] = nombres(reste.slice(0, 3).join(" "));
      if (![x, y, z].every((q) => Number.isFinite(q))) throw new ErreurImport("illisible", `Sommet OBJ illisible : « ${ligne} »`);
      sommets.push(x as number, y as number, z as number);
    } else if (mot === "o" || mot === "g") {
      nouveau(reste.join(" ") || `Objet ${sortie.length + 1}`);
    } else if (mot === "f") {
      const m = courant ?? nouveau("Objet 1");
      const nb = sommets.length / 3;
      const ids = reste.map((j) => indiceObj(j, nb));
      if (ids.length < 3 || ids.some((i) => i < 0 || i >= nb)) throw new ErreurImport("illisible", `Face OBJ hors des sommets : « ${ligne} »`);
      const local = ids.map((g) => {
        let l = m.carte.get(g);
        if (l === undefined) {
          l = m.positions.length / 3;
          m.carte.set(g, l);
          m.positions.push(sommets[g * 3] as number, sommets[g * 3 + 1] as number, sommets[g * 3 + 2] as number);
        }
        return l;
      });
      for (let k = 1; k + 1 < local.length; k++) m.triangles.push(local[0] as number, local[k] as number, local[k + 1] as number);
    }
  }
  return sortie.filter((m) => m.triangles.length > 0).map(({ nom, positions, triangles }) => ({ nom, positions, triangles }));
}

export function lireStl(donnees: string | Uint8Array): MaillageLu[] {
  const octets = typeof donnees === "string" ? new TextEncoder().encode(donnees) : donnees;
  const vue = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  const positions: number[] = [];
  const triangles: number[] = [];
  const binaire = octets.byteLength >= 84 && 84 + vue.getUint32(80, true) * 50 === octets.byteLength;
  if (binaire) {
    const n = vue.getUint32(80, true);
    for (let k = 0; k < n; k++) {
      const base = 84 + k * 50 + 12;
      for (let v = 0; v < 3; v++) {
        for (let c = 0; c < 3; c++) positions.push(vue.getFloat32(base + v * 12 + c * 4, true));
        triangles.push(positions.length / 3 - 1);
      }
    }
  } else {
    const texte = new TextDecoder().decode(octets);
    const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
    let r: RegExpExecArray | null;
    while ((r = re.exec(texte)) !== null) {
      const q = [Number(r[1]), Number(r[2]), Number(r[3])];
      if (!q.every((x) => Number.isFinite(x))) throw new ErreurImport("illisible", "Sommet STL illisible.");
      positions.push(...q);
      triangles.push(positions.length / 3 - 1);
    }
    if (triangles.length % 3 !== 0) throw new ErreurImport("illisible", "STL tronqué : nombre de sommets non multiple de 3.");
  }
  if (triangles.length === 0) return [];
  const nom = /^\s*solid\s+(.+)$/m.exec(binaire ? "" : new TextDecoder().decode(octets.slice(0, 200)))?.[1]?.trim() || "Solide STL";
  return [{ nom, positions, triangles }];
}

const FACTEURS_IFC: Readonly<Record<string, number>> = { "$": 1, ".MILLI.": 0.001, ".CENTI.": 0.01, ".DECI.": 0.1, ".KILO.": 1000 };

/**
 * Unité de longueur retenue parmi **toutes** celles que le fichier déclare, en mètres (`null` : déclaration illisible).
 * Deux unités différentes, ou une déclaration illisible : aucune n'est choisie à la place de l'auteur. La même unité
 * répétée est acceptée.
 */
export function retenirUniteIfc(lues: readonly (number | null)[]): { readonly metres: number } | { readonly motif: UniteNonLueIfc } {
  const [premiere] = lues;
  if (premiere === undefined) return { motif: "absente" };
  if (premiere === null || lues.includes(null)) return { motif: "illisible" };
  // Écart relatif de l'arrondi d'écriture, pas une valeur métier : le pied et le pied d'arpentage restent distincts.
  return lues.every((x) => Math.abs(x! - premiere) <= 1e-9 * premiere) ? { metres: premiere } : { motif: "contradictoire" };
}
const PHRASES_UNITE: Readonly<Record<UniteNonLueIfc, string>> = {
  absente: "Ce fichier IFC ne déclare pas d'unité de longueur.",
  illisible: "L'unité de longueur de ce fichier IFC est illisible.",
  contradictoire: "Ce fichier IFC déclare des unités de longueur différentes.",
};
export const erreurUnitesContradictoires = () => new ErreurImport("unite-contradictoire", PHRASES_UNITE.contradictoire);
/** Motif à dire quand une lecture refuse l'unité déclarée ; `null` : l'erreur ne vient pas de l'unité. */
export const motifUniteIfc = (e: unknown): UniteNonLueIfc | null =>
  e instanceof ErreurImport ? motifDuCodeUnite(e.code) : null;
/** Le même motif, lu du code d'une erreur venue d'un travailleur. */
export const motifDuCodeUnite = (code: string): UniteNonLueIfc | null => (code === "unite" ? "illisible" : code === "unite-contradictoire" ? "contradictoire" : null);

/**
 * Une pose exige une unité lue ou choisie : sans elle, les longueurs d'un IFC n'ont pas de valeur en mètres et rien
 * n'est posé.
 */
export function exigerUniteIfc(l: { readonly uniteNonLue?: UniteNonLueIfc }): void {
  if (l.uniteNonLue) throw new ErreurImport("unite-absente", PHRASES_UNITE[l.uniteNonLue]);
}

/** `metresParUnite` : unité choisie par l'utilisateur ; elle remplace celle que le fichier ne donne pas. */
export function lireIfc(texte: string, metresParUnite?: number): LectureMaillages {
  const dansDonnees = texte.slice(Math.max(0, texte.indexOf("DATA;")));
  const entites = new Map<number, { type: string; args: string }>();
  const re = /#(\d+)\s*=\s*([A-Z0-9_]+)\s*\(([\s\S]*?)\)\s*;(?=\s*(?:#|ENDSEC))/g;
  let r: RegExpExecArray | null;
  while ((r = re.exec(dansDonnees)) !== null) entites.set(Number(r[1]), { type: (r[2] as string).toUpperCase(), args: r[3] as string });
  const facteurSi = (args: string): number => {
    const p = args.split(",").map((x) => x.trim());
    const f = FACTEURS_IFC[p[2] as string];
    if (f === undefined || p[3] !== ".METRE.") throw new ErreurImport("unite", `Unité de longueur IFC non prise en charge : ${p.slice(2, 4).join(" ")}`);
    return f;
  };
  // Les unités du projet (IfcUnitAssignment) priment ; à défaut, celles déclarées hors du repère cartographique.
  const refs = (args: string | undefined) => [...(args ?? "").matchAll(/#(\d+)/g)].map((x) => Number(x[1]));
  const affectations = [...entites.values()].filter((x) => x.type === "IFCUNITASSIGNMENT");
  const duProjet = entites.get(refs([...entites.values()].find((x) => x.type === "IFCPROJECT")?.args).at(-1) ?? -1);
  const affectees = (duProjet?.type === "IFCUNITASSIGNMENT" ? [duProjet] : affectations).flatMap((x) => refs(x.args));
  const carte = new Set([...entites.values()].filter((x) => x.type === "IFCPROJECTEDCRS").map((x) => refs(x.args).at(-1)));
  // L'unité de base d'une conversion n'est pas une unité du dessin.
  const bases = new Set([...entites.values()].filter((x) => x.type === "IFCMEASUREWITHUNIT").map((x) => refs(x.args).at(-1)));
  const lues: number[] = [];
  for (const id of metresParUnite !== undefined ? [] : affectees.length ? affectees : [...entites.keys()].filter((x) => !carte.has(x) && !bases.has(x))) {
    const u = entites.get(id);
    if (!u || !/^\s*[^,]*,\s*\.LENGTHUNIT\./.test(u.args)) continue;
    if (u.type === "IFCSIUNIT") lues.push(facteurSi(u.args));
    if (u.type === "IFCCONVERSIONBASEDUNIT") {
      const mesure = entites.get(refs(u.args).at(-1) ?? -1);
      const base = entites.get(refs(mesure?.args).at(-1) ?? -1);
      const valeur = Number(/^\s*(?:[A-Z]+\s*\(\s*)?([-+0-9.Ee]+)/.exec(mesure?.args ?? "")?.[1]);
      if (!(valeur > 0) || base?.type !== "IFCSIUNIT") throw new ErreurImport("unite", "Unité de longueur IFC convertie illisible.");
      lues.push(valeur * facteurSi(base.args));
    } else if (u.type !== "IFCSIUNIT") throw new ErreurImport("unite", `Unité de longueur IFC non prise en charge : ${u.type}`);
  }
  const unite = retenirUniteIfc(lues);
  if ("motif" in unite && unite.motif === "contradictoire") throw erreurUnitesContradictoires();
  const echelleFichier = metresParUnite ?? ("metres" in unite ? unite.metres : null);
  const maillages: MaillageLu[] = [];
  for (const { type, args } of entites.values()) {
    if (type !== "IFCTRIANGULATEDFACESET") continue;
    const ref = /^\s*#(\d+)/.exec(args);
    const liste = ref ? entites.get(Number(ref[1])) : undefined;
    if (!liste || liste.type !== "IFCCARTESIANPOINTLIST3D") continue;
    const positions = [...liste.args.matchAll(/\(\s*([-+0-9.eE]+)\s*,\s*([-+0-9.eE]+)\s*,\s*([-+0-9.eE]+)\s*\)/g)].flatMap((q) => [Number(q[1]), Number(q[2]), Number(q[3])]);
    const apres = args.slice((ref?.[0].length ?? 0));
    const indices = [...apres.matchAll(/\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/g)].flatMap((q) => [Number(q[1]) - 1, Number(q[2]) - 1, Number(q[3]) - 1]);
    if (indices.length === 0 || indices.some((i) => i < 0 || i >= positions.length / 3)) throw new ErreurImport("illisible", "Indices de triangles IFC hors de la liste de points.");
    maillages.push({ nom: `Import IFC ${maillages.length + 1}`, positions, triangles: indices });
  }
  return { maillages, echelleFichier };
}

/** Dimensions (x, y, z) de l'ensemble des points donnés, dans leur unité ; `null` sans point. */
export function tailleEnsemble(listes: Iterable<ArrayLike<number>>): readonly [number, number, number] | null {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const l of listes) for (let i = 0; i < l.length; i++) {
    const v = l[i]!, a = i % 3;
    if (v < min[a]!) min[a] = v;
    if (v > max[a]!) max[a] = v;
  }
  return max[0]! < min[0]! ? null : [max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!];
}

/** Lecture selon le format : texte ou octets (STL binaire). */
export function lireMaillages(format: FormatImport, donnees: string | Uint8Array, metresParUnite?: number): LectureMaillages {
  const texte = (): string => (typeof donnees === "string" ? donnees : new TextDecoder().decode(donnees));
  const lu: LectureMaillages = format === "obj" ? { maillages: lireObj(texte()), echelleFichier: null } : format === "stl" ? { maillages: lireStl(donnees), echelleFichier: null } : lireIfc(texte(), metresParUnite);
  if (lu.maillages.length === 0) throw new ErreurImport("vide", format === "ifc" ? "Aucun IfcTriangulatedFaceSet lisible dans ce fichier IFC." : "Aucun triangle dans ce fichier.");
  return lu;
}

export interface ResultatImport {
  readonly modele: Modele;
  readonly objets: number;
  readonly triangles: number;
  /** Triangles d'aire nulle laissés de côté. */
  readonly ignores: number;
  /** (Cas 4, C4 étape 6) Occurrences posées, dans l'ordre des contenus non vides. */
  readonly occurrences: readonly Id[];
}

/** Triangles d'un maillage lu, à l'échelle (mètres), sans les triangles d'aire nulle (comptés) ; `rangs` : place de chacun dans le maillage lu. */
export function trianglesDuMaillage(mesh: MaillageLu, echelle: number): { readonly triangles: [Vec3, Vec3, Vec3][]; readonly rangs: number[]; readonly ignores: number; readonly matieres?: readonly (Id | null)[] } {
  const tris: [Vec3, Vec3, Vec3][] = [];
  const rangs: number[] = [];
  const matieres: (Id | null)[] = [];
  let ignores = 0;
  const p = (i: number): Vec3 => scale(v3(mesh.positions[i * 3] as number, mesh.positions[i * 3 + 1] as number, mesh.positions[i * 3 + 2] as number), echelle);
  for (let k = 0; k < mesh.triangles.length; k += 3) {
    const a = p(mesh.triangles[k] as number);
    const b = p(mesh.triangles[k + 1] as number);
    const c = p(mesh.triangles[k + 2] as number);
    if (len(cross(sub(b, a), sub(c, a))) < 1e-12) ignores++;
    else {
      tris.push([a, b, c]);
      rangs.push(k / 3);
      if (mesh.matieres) matieres.push(mesh.matieres[k / 3] ?? null);
    }
  }
  return { triangles: tris, rangs, ignores, ...(mesh.matieres ? { matieres } : {}) };
}

/** Contenus prêts à poser (étape coûteuse, faite dans le travailleur d'import) ; `progression` reçoit le total des triangles traités. */
export function construireImport(maillages: readonly MaillageLu[], echelle: number, nomBase = "Import", progression?: (fait: number, total: number) => void): { readonly contenus: readonly ContenuImporte[]; readonly ignores: number } {
  const total = maillages.reduce((n, x) => n + x.triangles.length / 3, 0);
  let avant = 0;
  let ignores = 0;
  const contenus: ContenuImporte[] = [];
  for (const mesh of maillages) {
    const lu = trianglesDuMaillage(mesh, echelle);
    ignores += lu.ignores;
    const n = mesh.triangles.length / 3;
    if (lu.triangles.length > 0) contenus.push(construireMaillageImporte(mesh.nom || nomBase, lu.triangles, progression ? (f) => progression(avant + f, total) : undefined, undefined, lu.matieres));
    avant += n;
    progression?.(avant, total);
  }
  return { contenus, ignores };
}

/** Au-delà, les jonctions en T ne sont pas cherchées (résultat « non évalué », jamais zéro). */
export const ARETES_JONCTIONS_MAX = 200_000;

/**
 * Jonctions en T des maillages lus : sommet posé au milieu d'une arête d'un triangle voisin qui ne le connaît pas. L'import ne
 * corrige rien ici, il compte. Une arête est libre quand un nombre impair de triangles la borde ; on cherche les bouts d'arêtes
 * libres posés strictement à l'intérieur d'une autre arête libre. `null` : trop d'arêtes libres pour chercher.
 */
export function jonctionsEnT(maillages: readonly MaillageLu[], echelle: number): number | null {
  const TOL = 1e-6;
  let total = 0;
  for (const mesh of maillages) {
    // Sommets confondus au micromètre : un STL répète chaque sommet par triangle.
    const numeros = new Map<string, number>();
    const pts: Vec3[] = [];
    const numero = Array.from({ length: mesh.positions.length / 3 }, (_, i) => {
      const p = scale(v3(mesh.positions[3 * i]!, mesh.positions[3 * i + 1]!, mesh.positions[3 * i + 2]!), echelle);
      const cle = `${Math.round(p.x / TOL)}|${Math.round(p.y / TOL)}|${Math.round(p.z / TOL)}`;
      const n = numeros.get(cle) ?? pts.push(p) - 1;
      numeros.set(cle, n);
      return n;
    });
    const libres = new Map<string, [number, number]>();
    for (let k = 0; k < mesh.triangles.length; k += 3)
      for (const [i, j] of [[0, 1], [1, 2], [2, 0]] as const) {
        const [a, b] = [numero[mesh.triangles[k + i]!]!, numero[mesh.triangles[k + j]!]!];
        if (a === b) continue;
        const cle = a < b ? `${a}|${b}` : `${b}|${a}`;
        if (!libres.delete(cle)) libres.set(cle, [a, b]);
      }
    if (!libres.size) continue;
    if (libres.size > ARETES_JONCTIONS_MAX) return null;
    const bouts = [...new Set([...libres.values()].flat())];
    const min = bouts.reduce((m, i) => v3(Math.min(m.x, pts[i]!.x), Math.min(m.y, pts[i]!.y), Math.min(m.z, pts[i]!.z)), pts[bouts[0]!]!);
    const cote = bouts.reduce((m, i) => Math.max(m, pts[i]!.x - min.x, pts[i]!.y - min.y, pts[i]!.z - min.z), 0);
    // Grille : environ un bout par case le long d'un contour, pour ne comparer que des voisins.
    const pas = cote / Math.min(512, Math.max(1, Math.ceil(Math.sqrt(bouts.length))));
    const caseDe = (p: Vec3) => [Math.floor((p.x - min.x) / pas), Math.floor((p.y - min.y) / pas), Math.floor((p.z - min.z) / pas)] as const;
    const grille = new Map<string, number[]>();
    for (const i of bouts) {
      const cle = caseDe(pts[i]!).join("|");
      const g = grille.get(cle);
      if (g) g.push(i);
      else grille.set(cle, [i]);
    }
    const jonctions = new Set<number>();
    for (const [a, b] of libres.values()) {
      const [A, u] = [pts[a]!, sub(pts[b]!, pts[a]!)];
      const l = len(u);
      const vues = new Set<string>();
      const n = Math.ceil(l / pas);
      for (let k = 0; k <= n; k++) {
        const [x, y, z] = caseDe(v3(A.x + (u.x * k) / Math.max(n, 1), A.y + (u.y * k) / Math.max(n, 1), A.z + (u.z * k) / Math.max(n, 1)));
        for (let dx = -1; dx <= 1; dx++)
          for (let dy = -1; dy <= 1; dy++)
            for (let dz = -1; dz <= 1; dz++) {
              const cle = `${x + dx}|${y + dy}|${z + dz}`;
              if (vues.has(cle)) continue;
              vues.add(cle);
              for (const i of grille.get(cle) ?? []) {
                if (i === a || i === b || jonctions.has(i)) continue;
                const w = sub(pts[i]!, A);
                const s = (w.x * u.x + w.y * u.y + w.z * u.z) / l;
                if (s > TOL && s < l - TOL && len(cross(w, u)) / l <= TOL) jonctions.add(i);
              }
            }
      }
    }
    total += jonctions.size;
  }
  return total;
}

/** Pose des contenus construits (un groupe chacun), correspondance d'unité consignée dans la même opération. */
export function poserImport(m: Modele, contenus: readonly ContenuImporte[], ignores: number, echelle: number, consigner?: { readonly format: "obj" | "stl" | "ifc"; readonly fichier: string; readonly origines?: true }): ResultatImport {
  const r = poserMaillagesImportes(m, contenus);
  let courant = r.modele;
  const objets = r.occurrences.length;
  // Chantier Axes (AX-5) : la correspondance d'unité est consignée dans le même pas (export « en coordonnées d'origine »).
  if (consigner && objets > 0) {
    courant = modifierAnnotations(courant, (a, id) => {
      const k = id("i");
      a.correspondances[k] = { id: k, format: consigner.format, fichier: consigner.fichier, metresParUnite: echelle, ...(consigner.origines ? { origines: true as const } : {}) };
    }).modele;
  }
  return { modele: courant, objets, triangles: contenus.reduce((n, x) => n + x.triangles, 0), ignores, occurrences: r.occurrences };
}

/**
 * Insère les maillages (un groupe chacun) ; `echelle` = mètres par unité du fichier. Construction quasi linéaire
 * (`construireMaillageImporte`) : plus de plafond fixe ; la borne affichée dans la Planche est mesurée sur l'appareil.
 */
export function importerMaillages(m: Modele, maillages: readonly MaillageLu[], echelle: number, nomBase = "Import", consigner?: { readonly format: "obj" | "stl" | "ifc"; readonly fichier: string }): ResultatImport {
  const c = construireImport(maillages, echelle, nomBase);
  return poserImport(m, c.contenus, c.ignores, echelle, consigner);
}
