/**
 * (LOD-V) Vides d'un fichier IFC reçu : trous des profils et des faces, ouvertures (IfcRelVoidsElement). Pur : le moteur
 * booléen est injecté. Règle : un vide que la Planche ne sait pas percer est annoncé objet par objet et le volume de
 * l'objet devient « non évalué » ; un corps plein n'est jamais montré sans le dire.
 */
import { triangulerFace, type Maillage } from "./maillage.js";
import { add, cross, dot, len, normalize, scale, sub, v3, type Vec3 } from "./vecteur.js";

/** Pourquoi un vide déclaré par le fichier n'a pas été percé. */
export const MOTIFS_DECOUPE_IFC = [
  "contour-illisible", "operation-non-calculee", "ouverture-sans-forme", "ouverture-illisible", "corps-non-ferme", "sans-contact", "moteur-absent", "limite-atteinte",
] as const;
export type MotifDecoupeIfc = (typeof MOTIFS_DECOUPE_IFC)[number];

/** Type d'objet (ObjectType) écrit sur une ouverture dont le vide est déjà dans le corps de l'hôte, à notre propre export. */
export const VIDE_DEJA_PERCE = "Fadi_VideDejaPerce";

/** Seule opération demandée au moteur booléen (voir `AdaptateurBooleens`). */
export interface MoteurDecoupe {
  difference(a: Maillage, b: Maillage): Maillage;
}

export interface CorpsIfc {
  readonly positions: readonly number[];
  readonly triangles: readonly number[];
}

/** Temps (ms) donné aux découpes d'un fichier ; au-delà, les vides restants sont annoncés « limite atteinte ». */
export const DUREE_DECOUPES_IFC = 10_000;
/** Sommets d'une face et de ses trous au-delà desquels elle n'est plus découpée : le calcul croît bien plus vite qu'eux. */
export const SOMMETS_FACE_IFC = 10_000;
/** Éléments, puis triangles, qu'un fichier peut produire par des objets répétés placés dans d'autres objets répétés. */
const COPIES_IMBRIQUEES = { elements: 20_000, triangles: 1_000_000 };
/** Éléments et triangles qu'un fichier peut produire en citant plusieurs fois la même forme, à tous les rangs. */
export const REPETITIONS_IFC = 2_000_000;
/** Éléments dont les faces sont comptées une à une (voir `faceAdmise`). */
export const ELEMENTS_A_FACES = new Set(["IFCPOLYGONALFACESET", "IFCFACETEDBREP", "IFCFACETEDBREPWITHVOIDS", "IFCSHELLBASEDSURFACEMODEL", "IFCFACEBASEDSURFACEMODEL"]);
/** Triangles d'une extrusion que son profil, partagé avec d'autres, produit sans compter comme une répétition. */
const TRIANGLES_PROFIL_PARTAGE = 200;
/** Pas de remontée admis pour répartir les ouvertures des ensembles ; au-delà, elles sont annoncées « limite atteinte ». */
export const REMONTEES_IFC = 2_000_000;

/** Travail d'une face ou d'une extrusion, en triangles : le découpage d'un long contour croît comme son carré. */
const travailContour = (triangles: number): number => triangles + (triangles * triangles) / 100;

/** Bornes d'une lecture : un petit fichier piégé ne doit pas figer l'onglet, et rien de borné ne passe sans avis. */
export class BornesLectureIfc {
  private depense = 0;
  private elements = 0;
  private triangles = 0;
  private repetitions = 0;
  private readonly vus = new Set<number>();
  constructor(private readonly duree = DUREE_DECOUPES_IFC, private readonly horloge: () => number = Date.now) {}
  /** Temps des découpes écoulé. */
  get epuise(): boolean { return this.depense >= this.duree; }
  /** Exécute une découpe et compte son temps. */
  mesurer<T>(f: () => T): T {
    const debut = this.horloge();
    try { return f(); } finally { this.depense += this.horloge() - debut; }
  }
  /** Un élément imbriqué de plus ; `false` : la borne est atteinte. */
  copieAdmise(): boolean { return this.triangles <= COPIES_IMBRIQUEES.triangles && ++this.elements <= COPIES_IMBRIQUEES.elements; }
  compterTriangles(n: number): void { this.triangles += n; }
  /** Note une entité du fichier ; `true` : elle a déjà servi. Ce qui n'est cité qu'une fois est borné par la taille du fichier. */
  dejaVu(id: number): boolean {
    if (this.vus.has(id)) return true;
    this.vus.add(id);
    return false;
  }
  get repetitionsPleines(): boolean { return this.repetitions > REPETITIONS_IFC; }
  compterRepetition(triangles: number, contour: boolean): void { this.repetitions += contour ? travailContour(triangles) : triangles; }
  compterProfilPartage(triangles: number): void { this.repetitions += Math.max(0, travailContour(triangles) - travailContour(TRIANGLES_PROFIL_PARTAGE)); }
  /**
   * Un élément de représentation de plus, au rang donné, déjà cité ou non ; `false` : une borne est atteinte. La liste qui le cite s'arrête
   * alors là : la parcourir jusqu'au bout pour tout refuser coûterait autant que la lire.
   */
  elementAdmis(deja: boolean, rang: number): boolean {
    if (rang > 1 && !this.copieAdmise()) return false;
    if (deja) this.repetitions++;
    return !deja || !this.repetitionsPleines;
  }
  /** Une face et ses contours : `lire` rend les triangles produits. `false` : la borne des répétitions est atteinte. */
  faceAdmise(ids: readonly number[], lire: () => number): boolean {
    const deja = ids.filter((id) => this.dejaVu(id)).length > 0;
    if (deja && this.repetitionsPleines) return false;
    const triangles = lire();
    if (deja) this.repetitions += 1 + travailContour(triangles);
    return true;
  }
  /** Une liste de points de plus ; `false` : partagée, et la borne des répétitions est atteinte. */
  listeAdmise(id: number, points: number): boolean {
    if (!this.dejaVu(id)) return true;
    this.repetitions += points / 3;
    return !this.repetitionsPleines;
  }
}

/** Écart (m) sous lequel un point rendu par le moteur (simple précision) est ramené sur les plans d'origine. */
const RECALAGE = 2e-5;
/** Débord (m) donné à l'ouverture sur une face commune avec l'hôte : sans lui, il peut rester une pellicule de matière. */
const DEBORD = 1e-3;

/** Volume signé d'un corps, calculé près de son premier sommet (les coordonnées d'un site peuvent être grandes). */
export function volumeSigne(c: CorpsIfc): number {
  const [ox, oy, oz] = [c.positions[0] ?? 0, c.positions[1] ?? 0, c.positions[2] ?? 0];
  let v = 0;
  for (let i = 0; i < c.triangles.length; i += 3) {
    const p = [0, 1, 2].map((k) => {
      const s = 3 * c.triangles[i + k]!;
      return [c.positions[s]! - ox, c.positions[s + 1]! - oy, c.positions[s + 2]! - oz] as const;
    });
    const [a, b, d] = p as [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
    v += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
  }
  return v;
}

const aireVecteur = (points: readonly (readonly number[])[]): Vec3 => {
  const o = points[0]!;
  let s = v3(0, 0, 0);
  for (let i = 1; i + 1 < points.length; i++) {
    const [a, b] = [points[i]!, points[i + 1]!];
    s = add(s, cross(v3(a[0]! - o[0]!, a[1]! - o[1]!, a[2]! - o[2]!), v3(b[0]! - o[0]!, b[1]! - o[1]!, b[2]! - o[2]!)));
  }
  return s;
};

/**
 * Triangles (indices dans le contour puis les trous, à la suite) d'une face plane, dans le sens du contour ; `null` si
 * l'aire obtenue n'est pas celle du contour moins ses trous : contour croisé, trou hors du contour ou trous superposés.
 */
export function trianglesFaceIfc(contour: readonly (readonly number[])[], trous: readonly (readonly (readonly number[])[])[]): number[] | null {
  const n = aireVecteur(contour);
  if (!trous.length) {
    // Contour convexe : éventail, comme depuis toujours.
    const convexe = contour.every((p, i) => {
      const [a, b] = [contour[(i + 1) % contour.length]!, contour[(i + 2) % contour.length]!];
      return dot(aireVecteur([p, a, b]), n) >= -1e-9 * dot(n, n);
    });
    if (convexe && contour.length < 5) return contour.slice(2).flatMap((_, k) => [0, k + 1, k + 2]);
  }
  if (trous.reduce((s, t) => s + t.length, contour.length) > SOMMETS_FACE_IFC) return null;
  const attendue = len(n) - trous.reduce((s, t) => s + len(aireVecteur(t)), 0);
  if (!(attendue > 0)) return null;
  const v = (p: readonly number[]) => v3(p[0]!, p[1]!, p[2]!);
  const tous = [...contour, ...trous.flat()];
  const triangles = triangulerFace(contour.map(v), trous.map((t) => t.map(v)), n);
  let aire = 0;
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [triangles[i]!, triangles[i + 1]!, triangles[i + 2]!];
    const u = aireVecteur([tous[a]!, tous[b]!, tous[c]!]);
    aire += len(u);
    if (dot(u, n) < 0) [triangles[i + 1], triangles[i + 2]] = [c, b];
  }
  return Math.abs(aire - attendue) <= 1e-6 * len(n) ? triangles : null;
}

interface Plan { readonly n: Vec3; readonly d: number }

function plansDe(positions: readonly Vec3[], triangles: readonly number[]): Plan[] {
  const plans: Plan[] = [];
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [positions[triangles[i]!]!, positions[triangles[i + 1]!]!, positions[triangles[i + 2]!]!];
    const w = cross(sub(b, a), sub(c, a));
    if (len(w) < 1e-12) continue;
    const n = normalize(w), d = dot(n, a);
    if (!plans.some((p) => dot(p.n, n) > 1 - 1e-9 && Math.abs(p.d - d) < RECALAGE / 20)) plans.push({ n, d });
  }
  return plans;
}

const points = (p: readonly number[]): Vec3[] => Array.from({ length: p.length / 3 }, (_, i) => v3(p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!));
const aplat = (p: readonly Vec3[]): number[] => p.flatMap((q) => [q.x, q.y, q.z]);
const sortant = (c: CorpsIfc): CorpsIfc => volumeSigne(c) >= 0 ? c
  : { positions: c.positions, triangles: c.triangles.map((_, i, t) => (i % 3 === 0 ? t[i]! : i % 3 === 1 ? t[i + 1]! : t[i - 1]!)) };

/** Vides déclarés par le fichier et non percés dans un objet, par motif. */
export interface DecoupeNonFaiteIfc {
  readonly globalId: string;
  readonly classe: string;
  readonly nom: string;
  readonly motif: MotifDecoupeIfc;
  readonly nombre: number;
}

/** Vides refusés d'un objet, comptés par motif. */
export type RefusDecoupes = Map<MotifDecoupeIfc, number>;
export const noterRefus = (refus: RefusDecoupes, motif: MotifDecoupeIfc, nombre = 1): void => {
  if (nombre) refus.set(motif, (refus.get(motif) ?? 0) + nombre);
};

/** Ouvertures d'un hôte : les siennes, et celles d'un hôte décomposé sans corps dont il est une partie. */
export interface OuverturesHote {
  readonly propres: readonly number[];
  readonly recues: readonly number[];
  /** Des ouvertures d'ensemble n'ont pas pu être réparties jusqu'à lui. */
  readonly incomplet?: boolean;
}

/**
 * Répartit les ouvertures (hôte, vide) ; un hôte sans corps transmet les siennes à ses parties. Chaque ensemble percé est
 * descendu une seule fois, et ses parties ne sont vues qu'une fois dans cette descente : ni une boucle, ni une longue
 * suite d'ensembles, ni des parents multiples ne multiplient le travail.
 */
export function repartirOuvertures(
  percements: Iterable<readonly [hote: number, vide: number]>,
  parties: ReadonlyMap<number, readonly number[]>,
  aUnCorps: (id: number) => boolean,
  max = REMONTEES_IFC,
): (id: number) => OuverturesHote {
  const propres = new Map<number, Set<number>>();
  for (const [hote, vide] of percements) {
    const s = propres.get(hote);
    if (s) s.add(vide);
    else propres.set(hote, new Set([vide]));
  }
  const donneurs = [...propres.keys()].filter((id) => parties.has(id) && !aUnCorps(id));
  const recus = new Map<number, number[]>();
  let pas = 0, faits = 0;
  /** Parties d'un ou de plusieurs ensembles, à tous les rangs ; `null` : trop de pas. */
  const descendre = (depart: readonly number[], borne: number): Set<number> | null => {
    const vus = new Set(depart);
    // `vus` s'allonge pendant le parcours : c'est la file des ensembles à descendre.
    for (const x of vus) for (const id of parties.get(x) ?? []) {
      if (++pas > borne) return null;
      vus.add(id);
    }
    return vus;
  };
  for (const donneur of donneurs) {
    const vus = descendre([donneur], max);
    if (!vus) break;
    faits++;
    vus.delete(donneur);
    for (const id of vus) {
      const l = recus.get(id);
      if (l) l.push(donneur);
      else recus.set(id, [donneur]);
    }
  }
  const restants = donneurs.slice(faits);
  const incomplets = restants.length ? descendre(restants, Infinity)! : new Set<number>();
  return (id) => {
    const siennes = propres.get(id), recues = new Set<number>();
    for (const d of recus.get(id) ?? []) for (const v of propres.get(d)!) if (!siennes?.has(v)) recues.add(v);
    return { propres: [...(siennes ?? [])], recues: [...recues], ...(incomplets.has(id) ? { incomplet: true } : {}) };
  };
}

/** Forme d'une ouverture : son corps, « déjà percée » (voir `VIDE_DEJA_PERCE`), ou le motif qui empêche de la lire. */
export type FormeOuverture = CorpsIfc | "deja-percee" | MotifDecoupeIfc;

/** Perce un hôte par ses ouvertures ; rend le corps et les ouvertures percées, et compte les autres dans `refus`. */
export function percerHoteIfc(corps: CorpsIfc, ouvertures: OuverturesHote, forme: (id: number) => FormeOuverture, moteur: MoteurDecoupe | undefined, refus: RefusDecoupes, bornes = new BornesLectureIfc()): { readonly corps: CorpsIfc; readonly percees: readonly number[]; readonly dejaPercees: readonly number[]; readonly baies: readonly (number | null)[] } {
  const percees: number[] = [], dejaPercees: number[] = [];
  const faites: { readonly corps: CorpsIfc; readonly retire: number }[] = [];
  let courant = corps;
  if (ouvertures.incomplet) noterRefus(refus, "limite-atteinte");
  for (const [ids, propre] of [[ouvertures.propres, true], [ouvertures.recues, false]] as const) {
    const lisibles: { readonly id: number; readonly corps: CorpsIfc }[] = [];
    for (const id of ids) {
      const f = bornes.epuise ? "limite-atteinte" : forme(id);
      if (f === "deja-percee") dejaPercees.push(id);
      else if (typeof f === "string") noterRefus(refus, f);
      else lisibles.push({ id, corps: f });
    }
    if (!lisibles.length) continue;
    const r = percerCorpsIfc(courant, lisibles.map((x) => x.corps), moteur, bornes);
    courant = r.corps;
    r.motifs.forEach((motif, i) => {
      if (!motif) { percees.push(lisibles[i]!.id); faites.push({ corps: lisibles[i]!.corps, retire: r.retires[i] ?? 0 }); }
      // Une partie que l'ouverture de l'ensemble ne touche pas n'a rien à percer.
      else if (propre || motif !== "sans-contact") noterRefus(refus, motif);
    });
  }
  return { corps: courant, percees, dejaPercees, baies: [...baiesReunies(faites, moteur, bornes), ...dejaPercees.map(() => null)] };
}

/**
 * Volume ôté à l'hôte par chaque baie ; `null` : inconnu, son vide était déjà dans le corps lu. Des ouvertures qui se
 * recouvrent ne font qu'une baie : percées l'une après l'autre, la somme de ce qu'elles ôtent est leur réunion, quel que
 * soit leur ordre dans le fichier. Deux ouvertures qui se touchent seulement restent deux baies.
 */
function baiesReunies(faites: readonly { readonly corps: CorpsIfc; readonly retire: number }[], moteur: MoteurDecoupe | undefined, bornes: BornesLectureIfc): (number | null)[] {
  const groupe = faites.map((_, i) => i);
  const chef = (i: number): number => { while (groupe[i] !== i) i = groupe[i]!; return i; };
  const [ox, oy, oz] = [0, 1, 2].map((k) => faites[0]?.corps.positions[k] ?? 0) as [number, number, number];
  const formes = faites.map(({ corps }) => { const c = sortant(corps), p = points(c.positions).map((q) => sub(q, v3(ox, oy, oz))); return { p, c: { positions: aplat(p), triangles: c.triangles } }; });
  // Au-delà du temps donné au fichier, une paire non comparée laisse ses deux baies sans mesure sûre.
  const inconnues = new Set<number>();
  for (let i = 0; i < faites.length; i++) for (let j = i + 1; j < faites.length; j++) {
    const [a, b] = [formes[i]!, formes[j]!];
    if (chef(i) === chef(j) || !dansBoite(a.p, b.p)) continue;
    if (!moteur || bornes.epuise) { inconnues.add(i).add(j); continue; }
    const volume = volumeSigne(b.c);
    try {
      const reste = bornes.mesurer(() => moteur.difference(b.c, a.c));
      if (volume - (reste.triangles.length ? volumeSigne(reste) : 0) > 1e-4 * Math.min(volume, volumeSigne(a.c))) groupe[chef(j)] = chef(i);
    } catch { inconnues.add(i).add(j); }
  }
  const baies = new Map<number, number | null>();
  faites.forEach((f, i) => { const g = chef(i), v = baies.get(g); baies.set(g, v === null || inconnues.has(i) ? null : (v ?? 0) + f.retire); });
  return [...baies.values()].map((v) => v || null);
}

export interface ResultatPercement {
  readonly corps: CorpsIfc;
  /** Un motif par vide non percé, dans l'ordre des vides ; `null` = percé. */
  readonly motifs: readonly (MotifDecoupeIfc | null)[];
  /** Volume ôté par chaque vide (m³), dans le même ordre ; 0 si rien n'a été ôté. */
  readonly retires: readonly number[];
}

/** Perce un corps fermé par des vides fermés, un par un ; un vide refusé laisse le corps tel qu'il était avant lui. */
export function percerCorpsIfc(hote: CorpsIfc, vides: readonly CorpsIfc[], moteur: MoteurDecoupe | undefined, bornes = new BornesLectureIfc()): ResultatPercement {
  const retires = vides.map(() => 0);
  if (!moteur) return { corps: hote, motifs: vides.map(() => "moteur-absent"), retires };
  const [x, y, z] = [hote.positions[0] ?? 0, hote.positions[1] ?? 0, hote.positions[2] ?? 0];
  const o = v3(x, y, z);
  const pres = (c: CorpsIfc) => { const s = sortant(c); return { p: points(s.positions).map((q) => sub(q, o)), t: s.triangles }; };
  const h = pres(hote);
  if (!estFerme(h.p, h.t)) return { corps: hote, motifs: vides.map(() => "corps-non-ferme"), retires };
  const plansHote = plansDe(h.p, h.t);
  let courant: CorpsIfc = { positions: aplat(h.p), triangles: h.t };
  let volume = volumeSigne(courant), perce = false;
  const plans = [...plansHote], sommets = [...h.p];
  const percer = (brut: CorpsIfc, rang: number): MotifDecoupeIfc | null => {
    const v = pres(brut);
    if (!v.t.length || !estFerme(v.p, v.t)) return "ouverture-illisible";
    const plansVide = plansDe(v.p, v.t);
    const communs = plansVide.filter((q) => plansHote.some((r) => dot(r.n, q.n) > 1 - 1e-9 && Math.abs(r.d - q.d) < RECALAGE));
    const outil = v.p.map((q) => communs.reduce((s, c) => (Math.abs(dot(c.n, q) - c.d) < RECALAGE ? add(s, scale(c.n, DEBORD)) : s), q));
    let r: CorpsIfc;
    try {
      r = moteur.difference(courant, { positions: aplat(outil), triangles: v.t });
    } catch {
      return "ouverture-illisible";
    }
    const reste = r.triangles.length ? volumeSigne(r) : 0;
    const retire = volume - reste;
    if (!Number.isFinite(reste) || retire > Math.abs(volumeSigne({ positions: aplat(outil), triangles: v.t })) * (1 + 1e-4) + 1e-6) return "ouverture-illisible";
    // Rien à retirer : le vide est déjà dans le corps (nos propres dalles, par exemple). Hors de l'hôte, il est annoncé.
    if (retire <= Math.min(1e-6 * volume, 1e-3 * Math.abs(volumeSigne(v0(v))))) return dansBoite(h.p, v.p) ? null : "sans-contact";
    // Un hôte entièrement vidé n'est pas un objet : on garde le corps et on le dit.
    if (reste <= 1e-9) return "ouverture-illisible";
    courant = r;
    volume = reste;
    retires[rang] = retire;
    perce = true;
    plans.push(...plansVide.filter((q) => !communs.includes(q)));
    sommets.push(...v.p);
    return null;
  };
  const motifs = vides.map((v, i) => (bornes.epuise ? "limite-atteinte" : bornes.mesurer(() => percer(v, i))));
  if (!perce) return { corps: hote, motifs, retires };
  // Le moteur travaille en simple précision : chaque point revient sur un sommet d'origine, sinon sur ses plans d'origine.
  const recales = points(courant.positions).map((q) => {
    const s = sommets.find((c) => len(sub(c, q)) < RECALAGE);
    if (s) return s;
    const proches = plans.filter((c) => Math.abs(dot(c.n, q) - c.d) < RECALAGE);
    let r = q;
    for (let k = 0; k < 8; k++) for (const c of proches) r = sub(r, scale(c.n, dot(c.n, r) - c.d));
    return r;
  });
  return { corps: { positions: aplat(recales.map((q) => add(q, o))), triangles: [...courant.triangles] }, motifs, retires };
}

const v0 = (v: { readonly p: readonly Vec3[]; readonly t: readonly number[] }): CorpsIfc => ({ positions: aplat(v.p), triangles: v.t });
/** Le vide empiète sur la boîte de l'hôte dans les trois directions. */
const dansBoite = (hote: readonly Vec3[], vide: readonly Vec3[]): boolean =>
  (["x", "y", "z"] as const).every((k) => {
    const bornes = (p: readonly Vec3[]) => p.reduce(([a, b], q) => [Math.min(a, q[k]), Math.max(b, q[k])] as const, [Infinity, -Infinity] as readonly [number, number]);
    const [a, b] = [bornes(hote), bornes(vide)];
    return Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > RECALAGE;
  });

/** Chaque arête est parcourue une fois dans chaque sens (sommets confondus à 1e-7 m). */
function estFerme(p: readonly Vec3[], t: readonly number[]): boolean {
  if (!t.length) return false;
  const cle = p.map((q) => `${Math.round(q.x * 1e7)},${Math.round(q.y * 1e7)},${Math.round(q.z * 1e7)}`);
  const aretes = new Map<string, number>();
  for (let i = 0; i < t.length; i += 3) for (let k = 0; k < 3; k++) {
    const [a, b] = [cle[t[i + k]!]!, cle[t[i + ((k + 1) % 3)]!]!];
    if (a === b) continue;
    const [c, s] = a < b ? [`${a}|${b}`, 1] : [`${b}|${a}`, -1];
    aretes.set(c, (aretes.get(c) ?? 0) + s);
  }
  return [...aretes.values()].every((n) => n === 0);
}
