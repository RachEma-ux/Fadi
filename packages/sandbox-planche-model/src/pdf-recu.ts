/**
 * PDF reçu (cas 4 du catalogue des extensions, lot C4, étape 4 : D10-F14-008, D10-F14-009, D10-S-004). Pur : ni React,
 * ni DOM ; la décompression (FlateDecode) est celle des navigateurs (`compression.ts`, décision « 3 A » du 28.11.2026) :
 * asynchrone, elle passe par `lirePdfRecuAsync` ; `lirePdfRecu` reçoit une décompression synchrone de l'appelant.
 *
 * - Lecture d'un PDF reçu : objets directs et flux d'objets (PDF 1.5), arbre des pages, MediaBox, Rotate, UserUnit,
 *   contenus et formulaires (XObject Form) ; traits peints (S, s, B, b…) en segments, en millimètres papier, origine en
 *   bas à gauche de la page ; aplats (f, F, f*) comptés, jamais repris ; textes relevés pour proposer l'échelle.
 * - Arcs reconstruits : une courbe de Bézier qui suit un cercle à `TOLERANCE_ARC_MM` près devient un vrai arc ; les arcs
 *   consécutifs d'un même cercle sont réunis (un cercle complet en quatre Bézier redevient un cercle). (F03, lot 3,
 *   point 86) Les autres courbes de Bézier qui se suivent dans un sous-chemin forment une seule courbe libre, avec
 *   autant de segments qu'avant (4 à 32 par morceau) ; une courbe coupée par une découpe reste en segments, comptée.
 * - Images (page scannée) : JPEG (DCTDecode) ou pixels 8 bits gris / RVB (FlateDecode), avec leur matrice sur la page.
 * - Échelle : proposée d'après le texte (« 1:100 », « 1/50 ») ou d'après la barre d'échelle pointée ; jamais appliquée
 *   sans confirmation (l'insertion la demande en argument).
 * - Insertion : une page en arêtes du modèle, dans un groupe nommé d'après le fichier et la page, à l'altitude du niveau.
 */
import { ajouterArc, ajouterCourbeControlee, ajouterPolygone, ajouterSegments, baliserEntites, baliserOccurrences, contexte, creerGroupeDepuisFaces, deplacerVersContexte, grouperVide, modifierAnnotations, type Id, type Modele } from "./geometrie-libre.js";
import { SEGMENTS_LIBRE_MAX, echantillonner, segmentsMinimum, type ControleCourbe } from "./courbes-libres.js";
import type { PoseFond } from "./fonds.js";
import { decompresser } from "./compression.js";
import { crc32 } from "./zip.js";
import { regionsAplat, SOMMETS_APLAT_PDF_MAX, type RegionAplat } from "./pdf-aplats.js";
import { pointsArc } from "./outils/commun-formes.js";
import { type Vec3, v3 } from "./vecteur.js";

/** Décompression zlib (FlateDecode) fournie par l'appelant ; `null` = flux illisible. */
export type Inflate = (octets: Uint8Array) => Uint8Array | null;

export interface PointPdf {
  readonly x: number;
  readonly y: number;
}
export interface StyleTraitPdf {
  readonly couleur: string | null;
  readonly trait: "continu" | "tirets";
  readonly calque?: { readonly id: number; readonly nom: string };
}
export interface AplatPdf {
  readonly regions: readonly RegionAplat[];
  readonly style: StyleTraitPdf;
}
export type MotifAplatPdf = "contour" | "transparence" | "decoupe" | "couleur" | "limite";
/** Segment en millimètres papier. */
export interface TraitPdf {
  readonly style?: StyleTraitPdf;
  readonly a: PointPdf;
  readonly b: PointPdf;
}
/** Arc en millimètres papier : départ `debut` (radians), balayage `angle` signé (positif = sens trigonométrique). */
export interface ArcPdf {
  readonly style?: StyleTraitPdf;
  readonly centre: PointPdf;
  readonly rayon: number;
  readonly debut: number;
  readonly angle: number;
}
/** Image posée sur la page : matrice [a b c d e f] du carré unité vers la page (mm). */
export interface ImagePdf {
  readonly format: "jpeg" | "pixels";
  readonly octets: Uint8Array;
  readonly largeurPx: number;
  readonly hauteurPx: number;
  /** Composantes par pixel (format « pixels ») : 1 gris, 3 RVB. */
  readonly composantes: 1 | 3;
  readonly matrice: readonly [number, number, number, number, number, number];
}
/** (F03, lot 3) Courbe libre (mm papier) : morceaux de Bézier qui se suivent ; `segments` = la somme d'avant. */
export interface CourbePdf {
  readonly style?: StyleTraitPdf;
  readonly ancres: readonly { readonly point: PointPdf; readonly entree?: PointPdf; readonly sortie?: PointPdf }[];
  readonly fermee: boolean;
  readonly segments: number;
}
export interface PagePdf {
  readonly numero: number;
  /** Format de la page affichée (mm, rotation appliquée). */
  readonly largeur: number;
  readonly hauteur: number;
  readonly traits: readonly TraitPdf[];
  readonly arcs: readonly ArcPdf[];
  /** Courbes de Bézier non circulaires posées en segments (coupées par une découpe). */
  readonly courbesEnSegments: number;
  /** (F03, lot 3) Courbes libres : suites de Bézier non circulaires. */
  readonly courbes: readonly CourbePdf[];
  /** Chemins peints avec remplissage, même si la face ne peut pas être reprise. */
  readonly aplats: number;
  readonly facesAplats?: readonly AplatPdf[];
  readonly refusAplats?: Partial<Readonly<Record<MotifAplatPdf,number>>>;
  readonly calquesNonLus?: number;
  readonly couleursNonLues?: number;
  readonly calquesMasques?: number;
  readonly textes: readonly string[];
  readonly images: readonly ImagePdf[];
  /** Images ou contenus non lus (filtre ou codage non pris en charge). */
  readonly nonLus: number;
  /** Plus de `TRAITS_PDF_MAX` traits : la page n'est pas insérable (jamais tronquée sans le dire). */
  readonly tropDeTraits: boolean;
}
export type ErreurLecturePdf = "signature" | "chiffre" | "pages" | "illisible";
export type LecturePdf = { readonly ok: true; readonly pages: readonly PagePdf[] } | { readonly ok: false; readonly erreur: ErreurLecturePdf };

export const MM_PAR_POINT = 25.4 / 72;
/** Écart toléré entre une courbe de Bézier et le cercle qui la remplace (mm papier). */
export const TOLERANCE_ARC_MM = 0.05;
export const TRAITS_PDF_MAX = 200_000;
export const PAGES_PDF_MAX = 500;
export const ECHELLE_PDF_MIN = 1;
export const ECHELLE_PDF_MAX = 100_000;
const IMAGES_PAGE_MAX = 16;
const PROFONDEUR_FORMULAIRES = 8;
/** Écart d'angle (rad) admis pour fermer un cercle : arrondi des coordonnées du fichier. */
const ANGLE_CERCLE = 1e-3;

// ——— Valeurs PDF ———
interface Nom {
  readonly nom: string;
}
interface Chaine {
  readonly chaine: string;
}
interface Ref {
  readonly ref: number;
}
interface Dict {
  readonly dict: Record<string, Valeur>;
  /** Données du flux qui suit le dictionnaire (indices dans le texte source). */
  flux?: { readonly debut: number; readonly source: string };
}
type Valeur = number | boolean | null | Nom | Chaine | Ref | Dict | Valeur[];

const estNom = (v: unknown): v is Nom => typeof v === "object" && v !== null && "nom" in v;
const estChaine = (v: unknown): v is Chaine => typeof v === "object" && v !== null && "chaine" in v;
const estRef = (v: unknown): v is Ref => typeof v === "object" && v !== null && "ref" in v;
const estDict = (v: unknown): v is Dict => typeof v === "object" && v !== null && "dict" in v;

const ESPACE = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set(["(", ")", "<", ">", "[", "]", "{", "}", "/", "%"]);
const estEspace = (c: string) => ESPACE.has(c.charCodeAt(0));
const estRegulier = (c: string | undefined) => c !== undefined && !estEspace(c) && !DELIM.has(c);

/** Lecteur de jetons PDF sur un texte latin-1 (un caractère = un octet). */
class Lecteur {
  constructor(
    readonly s: string,
    public i = 0,
    private readonly refs = true,
  ) {}
  blancs(): void {
    const s = this.s;
    while (this.i < s.length) {
      const c = s[this.i]!;
      if (estEspace(c)) this.i++;
      else if (c === "%") {
        while (this.i < s.length && s[this.i] !== "\n" && s[this.i] !== "\r") this.i++;
      } else break;
    }
  }
  mot(): string {
    const d = this.i;
    while (this.i < this.s.length && estRegulier(this.s[this.i])) this.i++;
    return this.s.slice(d, this.i);
  }
  /** Valeur suivante ; `undefined` = fin ou jeton qui n'est pas une valeur (opérateur, laissé en place). */
  valeur(): Valeur | undefined {
    this.blancs();
    const s = this.s;
    const c = s[this.i];
    if (c === undefined) return undefined;
    if (c === "/") {
      this.i++;
      return { nom: this.mot().replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))) };
    }
    if (c === "(") return { chaine: this.litterale() };
    if (c === "<") {
      if (s[this.i + 1] === "<") {
        this.i += 2;
        const dict: Record<string, Valeur> = {};
        for (;;) {
          this.blancs();
          if (this.i >= s.length) break;
          if (s[this.i] === ">" && s[this.i + 1] === ">") {
            this.i += 2;
            break;
          }
          const k = this.valeur();
          if (!estNom(k)) {
            // Jeton inattendu : on l'enjambe pour ne pas boucler.
            if (k === undefined) this.i++;
            continue;
          }
          const v = this.valeur();
          if (v !== undefined) dict[k.nom] = v;
        }
        return { dict };
      }
      this.i++;
      const f = s.indexOf(">", this.i);
      const hex = s.slice(this.i, f < 0 ? s.length : f).replace(/[^0-9a-fA-F]/g, "");
      this.i = f < 0 ? s.length : f + 1;
      let r = "";
      for (let k = 0; k < hex.length; k += 2) r += String.fromCharCode(parseInt((hex[k]! + (hex[k + 1] ?? "0")), 16));
      return { chaine: r };
    }
    if (c === "[") {
      this.i++;
      const t: Valeur[] = [];
      for (;;) {
        this.blancs();
        if (this.i >= s.length) break;
        if (s[this.i] === "]") {
          this.i++;
          break;
        }
        const v = this.valeur();
        if (v === undefined) {
          // Opérateur dans un tableau (contenu malformé) : ignoré.
          if (!this.mot()) this.i++;
          continue;
        }
        t.push(v);
      }
      return t;
    }
    if (c === "+" || c === "-" || c === "." || (c >= "0" && c <= "9")) {
      const d = this.i;
      const m = this.mot();
      const n = Number(m);
      if (!Number.isFinite(n)) {
        this.i = d;
        return undefined;
      }
      if (this.refs && /^\d+$/.test(m)) {
        const avant = this.i;
        this.blancs();
        const g = this.mot();
        if (/^\d+$/.test(g)) {
          this.blancs();
          if (s[this.i] === "R" && !estRegulier(s[this.i + 1])) {
            this.i++;
            return { ref: n };
          }
        }
        this.i = avant;
      }
      return n;
    }
    if (estRegulier(c)) {
      const d = this.i;
      const m = this.mot();
      if (m === "true") return true;
      if (m === "false") return false;
      if (m === "null") return null;
      this.i = d;
      return undefined;
    }
    return undefined;
  }
  litterale(): string {
    const s = this.s;
    this.i++;
    let r = "";
    let prof = 1;
    while (this.i < s.length) {
      const c = s[this.i++]!;
      if (c === "\\") {
        const e = s[this.i++];
        if (e === undefined) break;
        const echap: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\" };
        if (e in echap) r += echap[e];
        else if (e >= "0" && e <= "7") {
          let o = e;
          while (o.length < 3 && s[this.i]! >= "0" && s[this.i]! <= "7") o += s[this.i++];
          r += String.fromCharCode(parseInt(o, 8) & 0xff);
        } else if (e === "\r") {
          if (s[this.i] === "\n") this.i++;
        } else if (e !== "\n") r += e;
      } else if (c === "(") {
        prof++;
        r += c;
      } else if (c === ")") {
        if (--prof === 0) break;
        r += c;
      } else r += c;
    }
    return r;
  }
}

const latin1 = (o: Uint8Array): string => {
  let r = "";
  for (let i = 0; i < o.length; i += 0x8000) r += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return r;
};
const octetsDe = (s: string): Uint8Array => {
  const o = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i) & 0xff;
  return o;
};

/** Table des objets d'un PDF : objets directs (le dernier défini l'emporte) puis objets des flux d'objets. */
class Document {
  private readonly positions = new Map<number, number>();
  private readonly enFlux = new Map<number, { readonly source: string; readonly pos: number }>();
  private readonly cache = new Map<number, Valeur>();
  constructor(
    readonly s: string,
    readonly inflate: Inflate,
  ) {
    for (const m of s.matchAll(/(?:^|[\s>\]])(\d+)\s+(\d+)\s+obj\b/g)) this.positions.set(Number(m[1]), m.index! + m[0].length);
    for (const n of [...this.positions.keys()]) {
      const v = this.objet(n);
      if (!estDict(v) || !estNom(v.dict.Type) || v.dict.Type.nom !== "ObjStm") continue;
      const octets = this.flux(v);
      const nb = v.dict.N;
      const premier = v.dict.First;
      if (!octets || typeof nb !== "number" || typeof premier !== "number") continue;
      const src = latin1(octets);
      const l = new Lecteur(src, 0, false);
      for (let k = 0; k < nb; k++) {
        const num = l.valeur();
        const pos = l.valeur();
        if (typeof num !== "number" || typeof pos !== "number") break;
        if (!this.positions.has(num) && !this.enFlux.has(num)) this.enFlux.set(num, { source: src, pos: premier + pos });
      }
    }
  }
  numeros(): number[] {
    return [...new Set([...this.positions.keys(), ...this.enFlux.keys()])].sort((a, b) => a - b);
  }
  objet(n: number): Valeur | undefined {
    if (this.cache.has(n)) return this.cache.get(n);
    let v: Valeur | undefined;
    const p = this.positions.get(n);
    if (p !== undefined) {
      const l = new Lecteur(this.s, p);
      v = l.valeur();
      if (estDict(v)) {
        l.blancs();
        if (this.s.startsWith("stream", l.i)) {
          let d = l.i + 6;
          if (this.s[d] === "\r") d++;
          if (this.s[d] === "\n") d++;
          v.flux = { debut: d, source: this.s };
        }
      }
    } else {
      const e = this.enFlux.get(n);
      if (e) v = new Lecteur(e.source, e.pos).valeur();
    }
    this.cache.set(n, v ?? null);
    return v;
  }
  resoudre(v: Valeur | undefined, prof = 0): Valeur | undefined {
    return estRef(v) && prof < 32 ? this.resoudre(this.objet(v.ref), prof + 1) : v;
  }
  /** Octets bruts du flux (avant filtres). */
  brut(d: Dict): Uint8Array | null {
    if (!d.flux) return null;
    const { debut, source } = d.flux;
    const lg = this.resoudre(d.dict.Length);
    let fin = typeof lg === "number" && lg >= 0 && debut + lg <= source.length && /^\s*endstream/.test(source.slice(debut + lg, debut + lg + 32)) ? debut + lg : -1;
    if (fin < 0) {
      const k = source.indexOf("endstream", debut);
      if (k < 0) return null;
      fin = k;
      while (fin > debut && (source[fin - 1] === "\n" || source[fin - 1] === "\r")) fin--;
    }
    return octetsDe(source.slice(debut, fin));
  }
  filtres(d: Dict): string[] {
    const f = this.resoudre(d.dict.Filter);
    const t = Array.isArray(f) ? f.map((x) => this.resoudre(x)) : f === undefined || f === null ? [] : [f];
    return t.map((x) => (estNom(x) ? x.nom : "?"));
  }
  /** Flux décodé (FlateDecode seulement, sans prédicteur) ; `null` = filtre non pris en charge ou flux illisible. */
  flux(d: Dict): Uint8Array | null {
    let o = this.brut(d);
    if (!o) return null;
    for (const f of this.filtres(d)) {
      if (f !== "FlateDecode" && f !== "Fl") return null;
      o = this.inflate(o);
      if (!o) return null;
    }
    const p = this.resoudre(d.dict.DecodeParms);
    if (estDict(p) && typeof this.resoudre(p.dict.Predictor) === "number" && (this.resoudre(p.dict.Predictor) as number) > 1) return null;
    return o;
  }
}

// ——— Matrices (convention PDF : x' = a·x + c·y + e, y' = b·x + d·y + f) ———
type M6 = readonly [number, number, number, number, number, number];
const ID6: M6 = [1, 0, 0, 1, 0, 0];
const mult = (m: M6, n: M6): M6 => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const app = (m: M6, x: number, y: number): PointPdf => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
const lireM6 = (v: Valeur | undefined): M6 | null => (Array.isArray(v) && v.length === 6 && v.every((x) => typeof x === "number" && Number.isFinite(x)) ? (v as unknown as M6) : null);

const dist = (a: PointPdf, b: PointPdf) => Math.hypot(a.x - b.x, a.y - b.y);

/** Cercle passant par trois points ; null si alignés. */
function cercle3(a: PointPdf, b: PointPdf, c: PointPdf): { readonly centre: PointPdf; readonly rayon: number } | null {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-12) return null;
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  const centre = { x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d, y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d };
  return { centre, rayon: dist(centre, a) };
}

const bezier = (p: readonly PointPdf[], t: number): PointPdf => {
  const u = 1 - t;
  const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return { x: k[0]! * p[0]!.x + k[1]! * p[1]!.x + k[2]! * p[2]!.x + k[3]! * p[3]!.x, y: k[0]! * p[0]!.y + k[1]! * p[1]!.y + k[2]! * p[2]!.y + k[3]! * p[3]!.y };
};
const normAngle = (a: number) => {
  let r = a % (2 * Math.PI);
  if (r <= -Math.PI) r += 2 * Math.PI;
  if (r > Math.PI) r -= 2 * Math.PI;
  return r;
};

/** Arc de cercle qui suit la courbe de Bézier `p` (mm) à `TOLERANCE_ARC_MM` près ; null sinon. */
export function arcDeBezier(p: readonly PointPdf[]): ArcPdf | null {
  const m = bezier(p, 0.5);
  const c = cercle3(p[0]!, m, p[3]!);
  if (!c || c.rayon > 1e6 || c.rayon < 1e-4) return null;
  for (const t of [0.125, 0.25, 0.375, 0.625, 0.75, 0.875]) if (Math.abs(dist(bezier(p, t), c.centre) - c.rayon) > TOLERANCE_ARC_MM) return null;
  const ang = (q: PointPdf) => Math.atan2(q.y - c.centre.y, q.x - c.centre.x);
  const a0 = ang(p[0]!);
  // Balayage : somme des pas signés le long de la courbe (jamais plus d'un demi-tour par pas).
  let total = 0;
  let prec = a0;
  for (const t of [0.25, 0.5, 0.75, 1]) {
    const a = ang(bezier(p, t));
    total += normAngle(a - prec);
    prec = a;
  }
  if (Math.abs(total) < 1e-6) return null;
  return { centre: c.centre, rayon: c.rayon, debut: a0, angle: total };
}

/** Points d'une courbe de Bézier non circulaire, posée en segments (4 à 32 selon sa longueur). */
const segmentsBezier = (p: readonly PointPdf[]): number => Math.max(4, Math.min(32, Math.ceil((dist(p[0]!, p[1]!) + dist(p[1]!, p[2]!) + dist(p[2]!, p[3]!)) / 2)));
function aplatir(p: readonly PointPdf[]): PointPdf[] {
  const n = segmentsBezier(p);
  const r: PointPdf[] = [];
  for (let i = 0; i <= n; i++) r.push(bezier(p, i / n));
  return r;
}

type Element = { readonly k: "l"; readonly a: PointPdf; readonly b: PointPdf } | { readonly k: "c"; readonly p: readonly PointPdf[] };

/** Zone de découpe (W, W*) : rectangle aligné (page, mm) appliqué exactement ; toute autre forme est « non lue ». */
type Decoupe = { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number } | "autre";

interface Etat {
  ctm: M6;
  decoupe?: Decoupe;
  couleurTrait: string | null;
  couleurAplat: string | null;
  tirets: boolean;
  alphaAplat: boolean;
  sansMasque: boolean;
  fusionNormale: boolean;
}
type MarquePdf = StyleTraitPdf["calque"] | false | null | undefined;
const rgbPdf = (v: readonly number[], n:number):string|null => {
  const bits=v.slice(-n);
  if(bits.length!==n || bits.some(x=>!Number.isFinite(x)||x<0||x>1))return null;
  const c=(n===1?[bits[0]!,bits[0]!,bits[0]!]:bits).map(x=>Math.round(x*255).toString(16).padStart(2,"0"));
  return "#"+c.join("");
};
const tiretsPdf = (v: Valeur | undefined): boolean =>
  Array.isArray(v)&&v.length>0&&v.every(x=>typeof x==="number"&&Number.isFinite(x)&&x>=0)&&v.some((x,i)=>typeof x==="number"&&x>0&&(v.length%2===1||i%2===1));

/** Chemin de découpe → rectangle aligné s'il en est un (sous-chemin unique de traits horizontaux et verticaux). */
function decoupeDuChemin(chemins: readonly (readonly Element[])[]): Decoupe {
  if (chemins.length !== 1) return "autre";
  const e = chemins[0]!;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const s of e) {
    if (s.k !== "l") return "autre";
    if (Math.abs(s.a.x - s.b.x) > 1e-6 && Math.abs(s.a.y - s.b.y) > 1e-6) return "autre";
    xs.push(s.a.x, s.b.x);
    ys.push(s.a.y, s.b.y);
  }
  if (!xs.length) return "autre";
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  // Les sommets doivent être les coins du rectangle (un « L » refermé n'en est pas un).
  const coin = (v: number, a: number, b: number) => Math.abs(v - a) < 1e-6 || Math.abs(v - b) < 1e-6;
  if (!xs.every((x) => coin(x, x0, x1)) || !ys.every((y) => coin(y, y0, y1)) || e.length < 3) return "autre";
  return { x0, y0, x1, y1 };
}

function intersecter(a: Decoupe | undefined, b: Decoupe): Decoupe {
  if (!a) return b;
  if (a === "autre" || b === "autre") return "autre";
  return { x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) };
}

/** Segment découpé par un rectangle (Liang-Barsky) ; null s'il est entièrement dehors. */
function decouperSegment(a: PointPdf, b: PointPdf, r: Exclude<Decoupe, "autre">): [PointPdf, PointPdf] | null {
  if (r.x0 > r.x1 || r.y0 > r.y1) return null;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [[-dx, a.x - r.x0], [dx, r.x1 - a.x], [-dy, a.y - r.y0], [dy, r.y1 - a.y]] as const) {
    if (Math.abs(p) < 1e-12) {
      if (q < -1e-9) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return [{ x: a.x + t0 * dx, y: a.y + t0 * dy }, { x: a.x + t1 * dx, y: a.y + t1 * dy }];
}

const dedans = (p: PointPdf, r: Exclude<Decoupe, "autre">) => p.x >= r.x0 - 1e-9 && p.x <= r.x1 + 1e-9 && p.y >= r.y0 - 1e-9 && p.y <= r.y1 + 1e-9;

/** Interprète une page : traits, arcs, aplats, textes et images. */
function lirePage(doc: Document, page: Dict, numero: number, catalogue?:Dict): PagePdf | null {
  const herite = (cle: string): Valeur | undefined => {
    let d: Dict | undefined = page;
    for (let k = 0; d && k < 64; k++) {
      const v = doc.resoudre(d.dict[cle]);
      if (v !== undefined) return v;
      const p = doc.resoudre(d.dict.Parent);
      d = estDict(p) ? p : undefined;
    }
    return undefined;
  };
  const boite = herite("MediaBox");
  if (!Array.isArray(boite) || boite.length !== 4) return null;
  const [x0, y0, x1, y1] = boite.map((v) => doc.resoudre(v)) as number[];
  if (![x0, y0, x1, y1].every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  const uu = doc.resoudre(page.dict.UserUnit);
  const k = MM_PAR_POINT * (typeof uu === "number" && uu > 0 ? uu : 1);
  const L = Math.abs(x1! - x0!);
  const H = Math.abs(y1! - y0!);
  const rot = (((Number(herite("Rotate")) || 0) % 360) + 360) % 360;
  const bx = Math.min(x0!, x1!);
  const by = Math.min(y0!, y1!);
  // Page affichée : rotation horaire de /Rotate, puis points → mm.
  const t: M6 = [1, 0, 0, 1, -bx, -by];
  const r: M6 = rot === 90 ? [0, -1, 1, 0, 0, L] : rot === 180 ? [-1, 0, 0, -1, L, H] : rot === 270 ? [0, 1, -1, 0, H, 0] : ID6;
  const base = mult(mult(t, r), [k, 0, 0, k, 0, 0]);
  const [largeur, hauteur] = rot === 90 || rot === 270 ? [H * k, L * k] : [L * k, H * k];

  const traits: TraitPdf[] = [];
  const arcs: ArcPdf[] = [];
  const textes: string[] = [];
  const images: ImagePdf[] = [];
  const courbes: CourbePdf[] = [];
  let segmentsCourbes = 0;
  let courbesEnSegments = 0;
  let aplats = 0;
  let nonLus = 0;
  let trop = false;
  const facesAplats:AplatPdf[]=[];
  const refusAplats:Partial<Record<MotifAplatPdf,number>>={};
  let calquesNonLus=0,calquesMasques=0,couleursNonLues=0;
  let travailAplats=0;
  // Identité par dictionnaire PDF, pas par libellé : deux OCG de même nom restent distincts.
  const opc=doc.resoudre(catalogue?.dict.OCProperties);
  const def=estDict(opc)?doc.resoudre(opc.dict.D):undefined;
  const baseOc=estDict(def)?doc.resoudre(def.dict.BaseState):undefined;
  const off=estDict(def)?doc.resoudre(def.dict.OFF):undefined;
  const on=estDict(def)?doc.resoudre(def.dict.ON):undefined;
  const actifs=new Set(Array.isArray(on)?on.map(x=>doc.resoudre(x)):[]);
  const inactifs=new Set(Array.isArray(off)?off.map(x=>doc.resoudre(x)):[]);
  const ocg=new Map<Dict,number>();
  const marque = (v:Valeur|undefined): MarquePdf => {
    const d=doc.resoudre(v);
    if(!estDict(d))return null;
    const typ=doc.resoudre(d.dict.Type);
    const nom=doc.resoudre(d.dict.Name);
    if(!estNom(typ)||typ.nom!=="OCG"||!estChaine(nom)||!nom.chaine.trim())return null;
    if(inactifs.has(d)||estNom(baseOc)&&baseOc.nom==="OFF"&&!actifs.has(d))return false;
    if(!ocg.has(d))ocg.set(d,ocg.size+1);
    return {id:ocg.get(d)!,nom:nom.chaine.replace(/[\0-\x1f\x7f]/g," ").trim()};
  };
  const pousser = (a: PointPdf, b: PointPdf, style:StyleTraitPdf) => {
    if (dist(a, b) < 1e-6) return;
    if (traits.length + segmentsCourbes >= TRAITS_PDF_MAX) {
      trop = true;
      return;
    }
    traits.push({ a, b, style });
  };

  const peindre = (chemins: Element[][], style:StyleTraitPdf, decoupe?: Decoupe) => {
    if (!chemins.length) return;
    // Découpe d'une autre forme qu'un rectangle aligné : rien n'est importé de ce tracé, il est compté non lu.
    if (decoupe === "autre") {
      nonLus++;
      return;
    }
    if (decoupe) {
      const r = decoupe;
      for (const sp of chemins) {
        const tout = sp.every((e) => (e.k === "l" ? dedans(e.a, r) && dedans(e.b, r) : e.p.every((q) => dedans(q, r))));
        if (tout) continue;
        // Tracé coupé par la découpe : seule la partie visible est posée, en traits (courbes posées en segments).
        for (const e of sp) {
          const pts = e.k === "l" ? [e.a, e.b] : aplatir(e.p);
          if (e.k === "c") courbesEnSegments++;
          for (let i = 1; i < pts.length; i++) {
            const d = decouperSegment(pts[i - 1]!, pts[i]!, r);
            if (d) pousser(d[0], d[1],style);
          }
        }
      }
      chemins = chemins.filter((sp) => sp.every((e) => (e.k === "l" ? dedans(e.a, r) && dedans(e.b, r) : e.p.every((q) => dedans(q, r)))));
    }
    for (const sp of chemins) {
      let courant: ArcPdf | null = null;
      type Ancre = { point: PointPdf; entree?: PointPdf; sortie?: PointPdf };
      let suite: { ancres: Ancre[]; segments: number } | null = null;
      const fermerSuite = () => {
        const c = suite;
        suite = null;
        if (!c) return;
        const A = c.ancres;
        let fermee = false;
        if (A.length > 2 && dist(A[0]!.point, A[A.length - 1]!.point) < 1e-6) {
          if (A.length === 3) {
            // Deux morceaux : le premier est coupé en son milieu (forme inchangée), une courbe fermée a trois points.
            const p = [A[0]!.point, A[0]!.sortie!, A[1]!.entree!, A[1]!.point];
            const mi = (u: PointPdf, v: PointPdf) => ({ x: (u.x + v.x) / 2, y: (u.y + v.y) / 2 });
            const q0 = mi(p[0]!, p[1]!), q1 = mi(p[1]!, p[2]!), q2 = mi(p[2]!, p[3]!), r0 = mi(q0, q1), r1 = mi(q1, q2);
            A[0]!.sortie = q0;
            A[1]!.entree = q2;
            A.splice(1, 0, { point: mi(r0, r1), entree: r0, sortie: r1 });
          }
          const der = A.pop()!;
          if (der.entree) A[0]!.entree = der.entree;
          fermee = true;
        }
        if (traits.length + segmentsCourbes + c.segments > TRAITS_PDF_MAX) {
          trop = true;
          return;
        }
        segmentsCourbes += c.segments;
        courbes.push({ ancres: A, fermee, segments: c.segments,style });
      };
      const fermerArc = () => {
        if (courant) arcs.push({...courant,style});
        courant = null;
      };
      for (const e of sp) {
        if (e.k === "l") {
          fermerArc();
          // Trait de fermeture nul (h après une courbe revenue à son départ) : la suite reste ouverte à la fermeture.
          if (dist(e.a, e.b) >= 1e-6) fermerSuite();
          pousser(e.a, e.b,style);
          continue;
        }
        const a = arcDeBezier(e.p);
        if (a) {
          fermerSuite();
          const c = courant as ArcPdf | null;
          // Suite du même cercle, même sens : réunie (un cercle en quatre Bézier redevient un cercle).
          if (c && dist(c.centre, a.centre) < TOLERANCE_ARC_MM && Math.abs(c.rayon - a.rayon) < TOLERANCE_ARC_MM && Math.sign(c.angle) === Math.sign(a.angle) && Math.abs(c.angle + a.angle) <= 2 * Math.PI + ANGLE_CERCLE) {
            const somme = c.angle + a.angle;
            // Un tour à l'arrondi près des coordonnées du fichier est un cercle complet.
            courant = { ...c, angle: Math.abs(somme) > 2 * Math.PI - ANGLE_CERCLE ? Math.sign(somme) * 2 * Math.PI : somme };
          } else {
            fermerArc();
            courant = a;
          }
          continue;
        }
        fermerArc();
        // Courbe dégénérée en droite (points de contrôle alignés) : un seul trait, pas une courbe.
        const droite = cercle3(e.p[0]!, e.p[1]!, e.p[3]!) === null && cercle3(e.p[0]!, e.p[2]!, e.p[3]!) === null;
        if (droite) {
          fermerSuite();
          pousser(e.p[0]!, e.p[3]!,style);
          continue;
        }
        // (F03, lot 3) Morceau de Bézier : il prolonge la suite courante s'il part de sa fin, sinon il en ouvre une.
        const s = suite as { ancres: Ancre[]; segments: number } | null;
        const der = s?.ancres[s.ancres.length - 1];
        if (s && der && dist(der.point, e.p[0]!) < 1e-6) {
          der.sortie = e.p[1]!;
          s.ancres.push({ point: e.p[3]!, entree: e.p[2]! });
          s.segments += segmentsBezier(e.p);
        } else {
          fermerSuite();
          suite = { ancres: [{ point: e.p[0]!, sortie: e.p[1]! }, { point: e.p[3]!, entree: e.p[2]! }], segments: segmentsBezier(e.p) };
        }
      }
      fermerArc();
      fermerSuite();
    }
  };

  const remplir = (chemins:Element[][], style:StyleTraitPdf, etat:Etat, paire:boolean) => {
    if(!chemins.length)return;
    aplats++;
    const refuser=(r:MotifAplatPdf)=>{refusAplats[r]=(refusAplats[r]??0)+1;};
    if(!(etat.alphaAplat&&etat.sansMasque&&etat.fusionNormale))return refuser("transparence");
    if(!style.couleur)return refuser("couleur");
    if(chemins.some(c=>c.some(e=>e.k!=="l")))return refuser("contour");
    const contours=chemins.map(c=>c.flatMap((e,i)=>e.k==="l"?(i===0?[e.a,e.b]:[e.b]):[]));
    const decoupe=etat.decoupe;
    if(decoupe==="autre"||decoupe&&contours.some(c=>c.some(p=>!dedans(p,decoupe))))return refuser("decoupe");
    const n=contours.reduce((s,c)=>s+c.length,0);
    if(n>SOMMETS_APLAT_PDF_MAX||travailAplats+n*n>500000||facesAplats.length>=256)return refuser("limite");
    travailAplats+=n*n;
    const regions=regionsAplat(contours,paire);
    if(!regions?.length)return refuser("contour");
    facesAplats.push({regions,style});
  };
  const executer = (contenu: string, ressources: Valeur | undefined, etat0: Etat, prof: number, marque0?:MarquePdf) => {
    const res = doc.resoudre(ressources);
    const l = new Lecteur(contenu, 0, false);
    const pile: Etat[] = [];
    let etat = etat0;
    const marques:MarquePdf[]=[];
    const calque=()=> {
      const toutes=[marque0,...marques];
      if(toutes.includes(false))return false;
      if(toutes.includes(null))return null;
      return toutes.filter(x=>x!==undefined).at(-1);
    };
    const style=(aplat:boolean, couche:StyleTraitPdf["calque"]):StyleTraitPdf=>({
      couleur:aplat?etat.couleurAplat:etat.couleurTrait,
      trait:!aplat&&etat.tirets?"tirets":"continu",
      ...(couche?{calque:couche}:{}),
    });
    const tracer = (f:boolean, t:boolean, paire:boolean) => {
      const couche=calque();
      if(couche===false){if(chemins.length)calquesMasques++; return;}
      if(couche===null){if(chemins.length)calquesNonLus++; return;}
      if(t){
        const s=style(false,couche);
        if(chemins.length&&!s.couleur)couleursNonLues++;
        peindre(chemins,s,etat.decoupe);
      }
      if(f)remplir(chemins,style(true,couche),etat,paire);
    };
    // W / W* : le chemin courant devient découpe après l'opérateur de peinture qui le termine.
    let decoupeEnAttente = false;
    let ops: Valeur[] = [];
    let chemins: Element[][] = [];
    let sp: Element[] = [];
    let debut: PointPdf | null = null;
    let cour: PointPdf | null = null;
    let enTexte = false;
    const P = (x: unknown, y: unknown): PointPdf => app(etat.ctm, Number(x), Number(y));
    const finSp = () => {
      if (sp.length) chemins.push(sp);
      sp = [];
    };
    const fermer = () => {
      if (cour && debut && dist(cour, debut) > 1e-9) sp.push({ k: "l", a: cour, b: debut });
      cour = debut;
      finSp();
    };
    const vider = () => {
      finSp();
      if (decoupeEnAttente) {
        etat = { ...etat, decoupe: intersecter(etat.decoupe, decoupeDuChemin(chemins)) };
        decoupeEnAttente = false;
      }
      chemins = [];
      debut = cour = null;
    };
    const texte = (v: Valeur | undefined) => {
      if (estChaine(v)) textes.push(v.chaine);
      else if (Array.isArray(v)) textes.push(v.map((x) => (estChaine(x) ? x.chaine : typeof x === "number" && x < -200 ? " " : "")).join(""));
    };
    for (;;) {
      const v = l.valeur();
      if (v !== undefined) {
        ops.push(v);
        continue;
      }
      l.blancs();
      if (l.i >= contenu.length) break;
      const op = l.mot();
      if (!op) {
        l.i++;
        ops = [];
        continue;
      }
      const n = ops.map((x) => (typeof x === "number" ? x : NaN));
      switch (op) {
        case "q":
          pile.push({ ...etat });
          break;
        case "Q":
          etat = pile.pop() ?? etat;
          break;
        case "BMC":
        case "BDC": {
          const nom=ops[op==="BDC"?ops.length-2:ops.length-1];
          if(!estNom(nom)||nom.nom!=="OC")marques.push(undefined);
          else {
            const propriete=ops.at(-1);
            const props=estDict(res)?doc.resoudre(res.dict.Properties):undefined;
            marques.push(marque(estNom(propriete)&&estDict(props)?props.dict[propriete.nom]:propriete));
          }
          break;
        }
        case "EMC": marques.pop(); break;
        case "G": case "RG": etat={...etat,couleurTrait:rgbPdf(n,op==="G"?1:3)}; break;
        case "g": case "rg": etat={...etat,couleurAplat:rgbPdf(n,op==="g"?1:3)}; break;
        case "K": case "CS": case "SC": case "SCN": etat={...etat,couleurTrait:null}; break;
        case "k": case "cs": case "sc": case "scn": etat={...etat,couleurAplat:null}; break;
        case "d": etat={...etat,tirets:tiretsPdf(ops.at(-2))}; break;
        case "gs": {
          const nom=ops.at(-1);
          const gs=estDict(res)?doc.resoudre(res.dict.ExtGState):undefined;
          const d=estNom(nom)&&estDict(gs)?doc.resoudre(gs.dict[nom.nom]):undefined;
          if(estDict(d)){
            const ca=doc.resoudre(d.dict.ca), mask=doc.resoudre(d.dict.SMask), mode=doc.resoudre(d.dict.BM);
            const dash=doc.resoudre(d.dict.D);
            etat={...etat,
              alphaAplat:ca===undefined?etat.alphaAplat:ca===1,
              sansMasque:mask===undefined?etat.sansMasque:estNom(mask)&&mask.nom==="None",
              fusionNormale:mode===undefined?etat.fusionNormale:estNom(mode)&&mode.nom==="Normal",
              ...(Array.isArray(dash)?{tirets:tiretsPdf(dash[0])}:{})};
          }else etat={...etat,alphaAplat:false,sansMasque:false,fusionNormale:false};
          break;
        }
        case "cm": {
          const m = lireM6(ops.slice(-6));
          if (m) etat = { ...etat, ctm: mult(m, etat.ctm) };
          break;
        }
        case "m":
          finSp();
          debut = cour = P(n[0], n[1]);
          break;
        case "l": {
          const b = P(n[0], n[1]);
          if (cour) sp.push({ k: "l", a: cour, b });
          else debut = b;
          cour = b;
          break;
        }
        case "c":
        case "v":
        case "y": {
          if (!cour) break;
          const q: PointPdf[] = op === "c" ? [P(n[0], n[1]), P(n[2], n[3]), P(n[4], n[5])] : op === "v" ? [cour, P(n[0], n[1]), P(n[2], n[3])] : [P(n[0], n[1]), P(n[2], n[3]), P(n[2], n[3])];
          sp.push({ k: "c", p: [cour, ...q] });
          cour = q[2]!;
          break;
        }
        case "h":
          fermer();
          break;
        case "re": {
          finSp();
          const [x, y, w, h] = n as [number, number, number, number];
          const c4 = [P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h)];
          chemins.push(c4.map((a, i) => ({ k: "l" as const, a, b: c4[(i + 1) % 4]! })));
          debut = cour = c4[0]!;
          break;
        }
        case "s": case "b": case "b*":
          fermer();
          tracer(op!=="s",true,op==="b*");
          vider();
          break;
        case "S": case "B": case "B*": case "f": case "F": case "f*":
          finSp();
          tracer(op!=="S",op==="S"||op==="B"||op==="B*",op.endsWith("*"));
          vider();
          break;
        case "n":
          vider();
          break;
        case "W":
        case "W*":
          finSp();
          decoupeEnAttente = true;
          break;
        case "BT":
          enTexte = true;
          break;
        case "ET":
          enTexte = false;
          break;
        case "Tj":
        case "'":
        case '"':
        case "TJ":
          if (enTexte) texte(ops[ops.length - 1]);
          break;
        case "BI": {
          // Image en ligne : enjambée (comptée non lue).
          const id = contenu.indexOf("ID", l.i);
          const ei = id < 0 ? -1 : contenu.slice(id + 3).search(/\sEI(\s|$)/);
          l.i = ei < 0 ? contenu.length : id + 3 + ei + 3;
          nonLus++;
          break;
        }
        case "Do": {
          const nm = ops[ops.length - 1];
          const xo = estDict(res) ? doc.resoudre(res.dict.XObject) : undefined;
          const x = estNom(nm) && estDict(xo) ? doc.resoudre(xo.dict[nm.nom]) : undefined;
          if (!estDict(x)) break;
          const st = doc.resoudre(x.dict.Subtype);
          if (estNom(st) && st.nom === "Form") {
            if (prof >= PROFONDEUR_FORMULAIRES) {
              nonLus++;
              break;
            }
            const o = doc.flux(x);
            if (!o) {
              nonLus++;
              break;
            }
            const mf = lireM6(doc.resoudre(x.dict.Matrix) as Valeur) ?? ID6;
            const parent=calque();
            const propre=x.dict.OC===undefined?undefined:marque(x.dict.OC);
            const m=parent===false||propre===false ? false : parent===null||propre===null ? null : propre??parent;
            executer(latin1(o),x.dict.Resources??ressources,{...etat,ctm:mult(mf,etat.ctm)},prof+1,m);
          } else if (estNom(st) && st.nom === "Image") {
            if(calque()===false||calque()===null)break;
            const img = lireImage(doc, x, etat.ctm);
            if (img && images.length < IMAGES_PAGE_MAX) images.push(img);
            else nonLus++;
          }
          break;
        }
        default:
          break;
      }
      ops = [];
    }
  };

  const c = doc.resoudre(page.dict.Contents);
  const flux = (Array.isArray(c) ? c.map((x) => doc.resoudre(x)) : [c]).filter(estDict);
  let contenu = "";
  for (const f of flux) {
    const o = doc.flux(f);
    if (!o) nonLus++;
    else contenu += latin1(o) + "\n";
  }
  executer(contenu,herite("Resources"),{ctm:base,couleurTrait:"#000000",couleurAplat:"#000000",tirets:false,alphaAplat:true,sansMasque:true,fusionNormale:true},0);
  return { numero, largeur, hauteur, traits, arcs, courbesEnSegments, courbes, aplats, facesAplats,refusAplats,calquesNonLus,couleursNonLues,calquesMasques,textes: textes.map((s) => s.replace(/[\0-\x1f]/g, " ").trim()).filter(Boolean), images, nonLus, tropDeTraits: trop };
}

/** Image d'une page : JPEG tel quel, ou pixels 8 bits gris / RVB décompressés ; null = non prise en charge. */
function lireImage(doc: Document, x: Dict, ctm: M6): ImagePdf | null {
  const w = doc.resoudre(x.dict.Width);
  const h = doc.resoudre(x.dict.Height);
  if (typeof w !== "number" || typeof h !== "number" || w < 1 || h < 1) return null;
  const filtres = doc.filtres(x);
  if (filtres.length === 1 && (filtres[0] === "DCTDecode" || filtres[0] === "DCT")) {
    const o = doc.brut(x);
    return o ? { format: "jpeg", octets: o, largeurPx: w, hauteurPx: h, composantes: 3, matrice: ctm } : null;
  }
  const bpc = doc.resoudre(x.dict.BitsPerComponent);
  const cs = doc.resoudre(x.dict.ColorSpace);
  let comp: 1 | 3 | 0 = 0;
  if (Array.isArray(cs) && estNom(cs[0]) && cs[0].nom === "ICCBased") {
    const icc = doc.resoudre(cs[1]);
    const nn = estDict(icc) ? doc.resoudre(icc.dict.N) : undefined;
    comp = nn === 1 ? 1 : nn === 3 ? 3 : 0;
  } else if (estNom(cs)) comp = cs.nom === "DeviceGray" || cs.nom === "G" ? 1 : cs.nom === "DeviceRGB" || cs.nom === "RGB" ? 3 : 0;
  if (bpc !== 8 || comp === 0) return null;
  const o = doc.flux(x);
  if (!o || o.length < w * h * comp) return null;
  return { format: "pixels", octets: o, largeurPx: w, hauteurPx: h, composantes: comp, matrice: ctm };
}

/** Lit un PDF reçu : pages dans l'ordre de l'arbre des pages (ou des objets, à défaut). */
export function lirePdfRecu(octets: Uint8Array, inflate: Inflate = () => null): LecturePdf {
  const s = latin1(octets);
  if (!s.slice(0, 1024).includes("%PDF-")) return { ok: false, erreur: "signature" };
  if (/\/Encrypt\s*(\d+\s+\d+\s+R|<<)/.test(s)) return { ok: false, erreur: "chiffre" };
  let doc: Document;
  try {
    doc = new Document(s, inflate);
  } catch {
    return { ok: false, erreur: "illisible" };
  }
  const estType = (v: Valeur | undefined, t: string): v is Dict => estDict(v) && estNom(v.dict.Type) && v.dict.Type.nom === t;
  // Arbre des pages depuis le catalogue ; à défaut, les objets /Type /Page dans l'ordre des numéros.
  const pages: Dict[] = [];
  const vus = new Set<Valeur>();
  const parcourir = (v: Valeur | undefined, prof: number) => {
    const d = doc.resoudre(v);
    if (!estDict(d) || vus.has(d) || prof > 64 || pages.length >= PAGES_PDF_MAX) return;
    vus.add(d);
    if (estType(d, "Page")) pages.push(d);
    else {
      const kids = doc.resoudre((d as Dict).dict.Kids);
      if (Array.isArray(kids)) for (const k of kids) parcourir(k, prof + 1);
    }
  };
  const nums = doc.numeros();
  const catalogue = nums.map((n) => doc.objet(n)).filter((v) => estType(v, "Catalog")).pop() as Dict | undefined;
  if (catalogue) parcourir(catalogue.dict.Pages, 0);
  if (pages.length === 0) for (const n of nums) {
    const v = doc.objet(n);
    if (estType(v, "Page") && pages.length < PAGES_PDF_MAX) pages.push(v);
  }
  if (pages.length === 0) return { ok: false, erreur: "pages" };
  const lues: PagePdf[] = [];
  for (let i = 0; i < pages.length; i++) {
    let p: PagePdf | null = null;
    try {
      p = lirePage(doc, pages[i]!, i + 1,catalogue);
    } catch {
      p = null;
    }
    if (p) lues.push(p);
  }
  return lues.length ? { ok: true, pages: lues } : { ok: false, erreur: "illisible" };
}

/** Échelles écrites dans les textes de la page (« 1:100 », « 1/50 », « 1 : 1 000 »), la plus fréquente en premier. */
export function echellesDuTexte(textes: readonly string[]): { readonly echelle: number; readonly texte: string }[] {
  const compte = new Map<number, { texte: string; n: number }>();
  for (const t of textes) {
    for (const m of t.matchAll(/(?<![\d.,])1\s*[:/]\s*(\d{1,3}(?:[  '’]\d{3})+|\d{1,6})(?![\d.,]?\d)/g)) {
      const n = Number(m[1]!.replace(/[  '’]/g, ""));
      if (!Number.isInteger(n) || n < 2 || n > ECHELLE_PDF_MAX) continue;
      const e = compte.get(n) ?? { texte: t.trim().slice(0, 60), n: 0 };
      e.n++;
      compte.set(n, e);
    }
  }
  return [...compte.entries()].sort((a, b) => b[1].n - a[1].n || a[0] - b[0]).map(([echelle, e]) => ({ echelle, texte: e.texte }));
}

/** Échelle d'après la barre d'échelle pointée : longueur papier (mm) et longueur réelle déclarée (m). */
export function echelleDeLaBarre(papierMm: number, reelleM: number): number | null {
  if (!(papierMm > 1e-6) || !(reelleM > 0) || !Number.isFinite(reelleM)) return null;
  const n = (reelleM * 1000) / papierMm;
  return n >= ECHELLE_PDF_MIN && n <= ECHELLE_PDF_MAX ? n : null;
}

export const estEchellePdf = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= ECHELLE_PDF_MIN && n <= ECHELLE_PDF_MAX;

/** Longueur réelle (m) de deux points papier (mm) à l'échelle 1:`echelle`. */
export const mesurePdf = (a: PointPdf, b: PointPdf, echelle: number): number => (dist(a, b) * echelle) / 1000;

/** Extrémité de trait ou d'arc (ou centre de cercle) la plus proche de `p` à `tol` mm près ; sinon `p`. */
export function accrocherPdf(page: PagePdf, p: PointPdf, tol: number): { readonly point: PointPdf; readonly accroche: boolean } {
  let best: PointPdf | null = null;
  let d = tol;
  const essai = (q: PointPdf) => {
    const e = dist(p, q);
    if (e <= d) {
      d = e;
      best = q;
    }
  };
  for (const t of page.traits) {
    essai(t.a);
    essai(t.b);
  }
  for (const a of page.arcs) {
    essai({ x: a.centre.x + a.rayon * Math.cos(a.debut), y: a.centre.y + a.rayon * Math.sin(a.debut) });
    essai({ x: a.centre.x + a.rayon * Math.cos(a.debut + a.angle), y: a.centre.y + a.rayon * Math.sin(a.debut + a.angle) });
    essai(a.centre);
  }
  // (F03, lot 3) Ancres des courbes libres.
  for (const c of page.courbes ?? []) for (const a of c.ancres) essai(a.point);
  return best ? { point: best, accroche: true } : { point: p, accroche: false };
}

/** Page vectorielle : au moins un trait, un arc ou une courbe libre. */
export const estPageVectorielle = (page: PagePdf): boolean => page.traits.length + page.arcs.length + (page.courbes?.length ?? 0) > 0;

/** Chemin SVG (mm papier) des courbes libres d'une page, `max` courbes au plus. */
export function cheminCourbesPdf(page: PagePdf, max = Infinity): string {
  const f = (q: PointPdf) => `${q.x.toFixed(2)} ${q.y.toFixed(2)}`;
  let d = "";
  for (const c of (page.courbes ?? []).slice(0, max)) {
    const A = c.ancres;
    if (!A.length) continue;
    d += `M${f(A[0]!.point)}`;
    const n = c.fermee ? A.length : A.length - 1;
    for (let i = 0; i < n; i++) {
      const a = A[i]!, z = A[(i + 1) % A.length]!;
      d += `C${f(a.sortie ?? a.point)} ${f(z.entree ?? z.point)} ${f(z.point)}`;
    }
    if (c.fermee) d += "Z";
  }
  return d;
}

export const estCercleComplet = (a: ArcPdf): boolean => Math.abs(Math.abs(a.angle) - 2 * Math.PI) < 1e-9;

export type RegroupementPdf = "aucun" | "couleur" | "calque";
export interface OptionsFinitionsPdf {
  readonly regrouper?:RegroupementPdf;
  readonly reprendreAplats?:boolean;
  readonly noms?:{
    readonly aucunCalque:string;readonly couleurNonLue:string;readonly tirets:string;readonly aplats:string;
  };
}
type GroupePdf = {nom:string;couleur:string|null;trait:StyleTraitPdf["trait"];traits:TraitPdf[];arcs:ArcPdf[];courbes:CourbePdf[];aplats:AplatPdf[]};
const STYLE_PDF_DEFAUT:StyleTraitPdf={couleur:null,trait:"continu"};
function groupesPdf(page:PagePdf,o:OptionsFinitionsPdf):GroupePdf[]{
  const par=o.regrouper??"aucun";
  if(par==="aucun")return [];
  const groupes=new Map<string,GroupePdf>();
  const nomSans=o.noms?.aucunCalque??"Sans calque PDF", nomCouleur=o.noms?.couleurNonLue??"Couleur non lue";
  const trouver=(s:StyleTraitPdf|undefined,aplat:boolean)=>{
    const style=s??STYLE_PDF_DEFAUT;
    const cle=JSON.stringify([par==="calque"?style.calque?.id??null:style.couleur,style.trait,aplat]);
    let g=groupes.get(cle);
    if(!g){
      const base=par==="calque"?style.calque?.nom??nomSans:style.couleur??nomCouleur;
      const suffixe=aplat?(o.noms?.aplats??"Aplats"):style.trait==="tirets"?(o.noms?.tirets??"Tirets"):"";
      g={nom:(suffixe?base+" · "+suffixe:base),couleur:style.couleur,trait:style.trait,traits:[],arcs:[],courbes:[],aplats:[]};
      groupes.set(cle,g);
    }else if(g.couleur!==style.couleur)g.couleur=null;
    return g;
  };
  for(const t of page.traits)trouver(t.style,false).traits.push(t);
  for(const a of page.arcs)trouver(a.style,false).arcs.push(a);
  for(const c of page.courbes??[])trouver(c.style,false).courbes.push(c);
  if(o.reprendreAplats)for(const a of page.facesAplats??[])trouver(a.style,true).aplats.push(a);
  return [...groupes.values()];
}
export function bilanFinitionsPdf(page:PagePdf,o:OptionsFinitionsPdf){
  const groupes=groupesPdf(page,o);
  return {balises:groupes.length,tirets:groupes.filter(g=>g.trait==="tirets").length,
    calquesMasques:page.calquesMasques??0,calquesNonLus:page.calquesNonLus??0,couleursNonLues:page.couleursNonLues??0,
    groupesMixtes:groupes.filter(g=>g.couleur===null).length,
    aplatsReprenables:page.facesAplats?.length??0,aplatsNonRepris:page.aplats-(page.facesAplats?.length??0),
    refusAplats:page.refusAplats??{},faces:o.reprendreAplats?(page.facesAplats??[]).reduce((n,a)=>n+a.regions.length,0):0};
}
export type ErreurInsertionPdf = "echelle" | "vide" | "limite" | "position" | "geometrie";
export type ResultatInsertionPdf =
  | { readonly ok: true; readonly modele: Modele; readonly occurrence: Id; readonly traits: number; readonly arcs: number; readonly courbes: number; readonly facesAplats: number; readonly balises: number }
  | { readonly ok: false; readonly erreur: ErreurInsertionPdf };

/**
 * Insère une page en arêtes du modèle, à l'échelle 1:`echelle` confirmée : un point papier (mm) devient
 * `origine + mm × echelle / 1000` (m) à l'altitude `altitude`. Un groupe par page, nommé `nom`, décrit par `description`
 * (fichier, page, échelle, empreinte de l'original archivé).
 */
export function insererPagePdf(
  m: Modele,
  page: PagePdf,
  o: { readonly echelle: number; readonly x: number; readonly y: number; readonly altitude: number; readonly nom: string; readonly description: string } & OptionsFinitionsPdf,
): ResultatInsertionPdf {
  if (!estEchellePdf(o.echelle)) return { ok: false, erreur: "echelle" };
  if (![o.x, o.y, o.altitude].every(Number.isFinite)) return { ok: false, erreur: "position" };
  if (page.tropDeTraits) return { ok: false, erreur: "limite" };
  const courbes = page.courbes ?? [];
  const aplats=o.reprendreAplats?page.facesAplats??[]:[];
  if (page.traits.length === 0 && page.arcs.length === 0 && courbes.length === 0 && !aplats.length) return { ok: false, erreur: "vide" };
  const groupes=groupesPdf(page,o);
  if(groupes.length>256)return {ok:false,erreur:"limite"};
  const k = o.echelle / 1000;
  const V = (p: PointPdf): Vec3 => v3(o.x + p.x * k, o.y + p.y * k, o.altitude);
  const g = grouperVide(m, { nom: o.nom, description: o.description });
  let modele = g.modele;
  const dans = g.occurrence;
  const tracer=(traits:readonly TraitPdf[],arcs:readonly ArcPdf[],courbes:readonly CourbePdf[],dans:Id)=>{
    if (traits.length) modele = ajouterSegments(modele, traits.map((t) => [V(t.a), V(t.b)] as const), { dans }).modele;
    const haut = v3(0, 0, 1);
    for (const a of arcs) {
      const centre = V(a.centre);
      const rayon = a.rayon * k;
      if (rayon < 1e-6) continue;
      if (estCercleComplet(a)) {
        modele = ajouterPolygone(modele, centre, haut, rayon, 24, { dans, genre: "cercle", depart: V({ x: a.centre.x + a.rayon * Math.cos(a.debut), y: a.centre.y + a.rayon * Math.sin(a.debut) }) }).modele;
        continue;
      }
      const n = a.angle >= 0 ? haut : v3(0, 0, -1);
      const depart = v3(Math.cos(a.debut), Math.sin(a.debut), 0);
      const cotes = Math.max(3, Math.min(999, Math.ceil((Math.abs(a.angle) / (2 * Math.PI)) * 24)));
      const pts = pointsArc({ centre, normale: n, rayon, depart, angle: Math.abs(a.angle) }, cotes);
      modele = ajouterArc(modele, pts, { centre, rayon, normale: n }, { dans }).modele;
    }
    // (F03, lot 3) Courbes libres ; une courbe refusée telle quelle (croisement) est posée en segments, comme avant.
    for (const c of courbes) {
      const controle: ControleCourbe = { type: "bezier", fermee: c.fermee, ancres: c.ancres.map((a) => ({ point: V(a.point), ...(a.entree ? { entree: V(a.entree) } : {}), ...(a.sortie ? { sortie: V(a.sortie) } : {}) })) };
      const n = Math.min(SEGMENTS_LIBRE_MAX, Math.max(segmentsMinimum(controle), c.segments));
      try {
        modele = ajouterCourbeControlee(modele, controle, n, { dans }).modele;
      } catch {
        const q = echantillonner(controle, n);
        const segs: [Vec3, Vec3][] = [];
        for (let i = 0; i + 1 < q.length; i++) segs.push([q[i]!, q[i + 1]!]);
        if (controle.fermee) segs.push([q[q.length - 1]!, q[0]!]);
        modele = ajouterSegments(modele, segs, { dans }).modele;
      }
    }
  };
  const couleurs=new Map<string,Id>();
  const poserAplats=(as:readonly AplatPdf[],cible:Id)=>{
    for(const a of as){
      const couleur=a.style.couleur;
      if(!couleur)continue;
      let materiau=couleurs.get(couleur);
      if(!materiau){
        const r=modifierAnnotations(modele,(ann,gen)=>{
          const id=gen("m");
          ann.materiaux[id]={id,nom:"PDF "+couleur,couleur};
          return id;
        });
        modele=r.modele; materiau=r.extra; couleurs.set(couleur,materiau);
      }
      const r=creerGroupeDepuisFaces(modele,a.regions.map(f=>f.map(c=>c.map(V))),{materiauxFaces:a.regions.map(()=>materiau),nom:o.noms?.aplats??"Aplats"});
      modele=deplacerVersContexte(r.modele,[r.occurrence],cible).modele;
    }
  };
  try {
    if(!groupes.length){
      tracer(page.traits,page.arcs,courbes,dans);
      poserAplats(aplats,dans);
    }else for(const g of groupes){
      // Les axes de styles différents ne doivent pas fusionner sur une arête ou un cercle confondu.
      const rb=modifierAnnotations(modele,(ann,gen)=>{
        const id=gen("b");
        const base=g.nom.slice(0,72);
        const utilises=new Set(Object.values(ann.balises).map(x=>x.nom));
        let nom=base;
        for(let n=2;utilises.has(nom);n++)nom=base+" ("+n+")";
        ann.balises[id]={id,nom,couleur:g.couleur??"#767676",trait:g.trait,visible:true};
        return id;
      });
      const sous=grouperVide(rb.modele,{dans,nom:g.nom.slice(0,72)});
      modele=baliserOccurrences(sous.modele,[sous.occurrence],rb.extra,{dans}).modele;
      tracer(g.traits,g.arcs,g.courbes,sous.occurrence);
      const c=contexte(modele,sous.occurrence);
      const ids=[...Object.keys(c.aretes),...Object.keys(c.faces)];
      if(ids.length)modele=baliserEntites(modele,ids,rb.extra,{dans:sous.occurrence}).modele;
      poserAplats(g.aplats,sous.occurrence);
    }
  }catch{
    return {ok:false,erreur:"geometrie"};
  }
  return { ok: true, modele, occurrence: dans, traits: page.traits.length, arcs: page.arcs.length, courbes: courbes.length,
    facesAplats:aplats.reduce((n,a)=>n+a.regions.length,0),balises:groupes.length };
}

/**
 * Pose d'un fond (étape 1) pour l'image d'une page scannée, à l'échelle 1:`echelle` et à l'origine (x, y) : pixels
 * carrés, sans miroir, sinon refusée (« cisaillement »).
 */
export function poseImagePdf(img: ImagePdf, echelle: number, x: number, y: number): { readonly pose: PoseFond } | { readonly erreur: "echelle" | "cisaillement" } {
  if (!estEchellePdf(echelle)) return { erreur: "echelle" };
  const [a, b, c, d, e, f] = img.matrice;
  const k = echelle / 1000;
  // Pas d'un pixel en u (vers la droite) et en v (vers le bas), en mètres.
  const u = { x: (a / img.largeurPx) * k, y: (b / img.largeurPx) * k };
  const v = { x: (-c / img.hauteurPx) * k, y: (-d / img.hauteurPx) * k };
  const lu = Math.hypot(u.x, u.y);
  const lv = Math.hypot(v.x, v.y);
  if (lu < 1e-12 || Math.abs(lu - lv) > lu * 0.01) return { erreur: "cisaillement" };
  const rotation = Math.atan2(u.y, u.x);
  // versPlan : v = (sin, −cos) × échelle ; un autre sens est un miroir.
  const attendu = { x: Math.sin(rotation) * lu, y: -Math.cos(rotation) * lu };
  if (Math.hypot(attendu.x - v.x, attendu.y - v.y) > lu * 0.01) return { erreur: "cisaillement" };
  // Coin haut gauche de l'image : (0 ; 1) du carré unité.
  return { pose: { echelle: lu, rotation, x: x + (c + e) * k, y: y + (d + f) * k } };
}

/**
 * Lecture avec la décompression des navigateurs (asynchrone) : la lecture synchrone relève les flux compressés qu'elle
 * demande, ils sont décompressés, puis la lecture reprend avec eux, jusqu'à ce qu'aucun flux nouveau ne soit demandé
 * (un flux d'objets décompressé peut en désigner d'autres). Douze tours au plus.
 */
export async function lirePdfRecuAsync(octets: Uint8Array): Promise<LecturePdf> {
  const cache = new Map<string, Uint8Array | null>();
  const cle = (o: Uint8Array) => `${o.length}:${crc32(o)}`;
  for (let tour = 0; tour < 12; tour++) {
    const manquants = new Map<string, Uint8Array>();
    const r = lirePdfRecu(octets, (o) => {
      const k = cle(o);
      if (cache.has(k)) return cache.get(k) ?? null;
      manquants.set(k, o);
      return null;
    });
    if (!manquants.size) return r;
    for (const [k, o] of manquants) cache.set(k, await decompresser(o, "deflate"));
  }
  return lirePdfRecu(octets, (o) => cache.get(cle(o)) ?? null);
}
