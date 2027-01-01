/**
 * X-402 : couleurs d'un IFC reçu, reprises en matières de la Planche. Pur : ni React, ni DOM.
 *
 * Lues : le style d'une forme (`IfcStyledItem`), les couleurs par triangle (`IfcIndexedColourMap`) et, à défaut, le style
 * du matériau unique d'un objet ou de son type. La forme l'emporte sur le matériau. Une couleur absente, une texture ou un
 * matériau à plusieurs couches ne donnent rien : aucune couleur n'est choisie à la place du fichier.
 */
import { modifierAnnotations, type Id, type Modele } from "./geometrie-libre.js";
import { enumDe, listeDe, nombreDe, refDe, refsDe, texteDe, type ArgStep } from "./ifc-step.js";
import { NOM_MATIERE_MAX, OPACITE_MATIERE_MIN } from "./matieres.js";

/** Au-delà, une carte de couleurs (résultat de calcul, relevé) remplirait la liste des matières : la suite est comptée. */
export const MATIERES_IFC_MAX = 256;

export interface MatiereLueIfc {
  readonly nom: string;
  /** « #rrggbb ». */
  readonly couleur: string;
  /** Absente = opaque. */
  readonly opacite?: number;
}
/** Rang dans les matières lues, pour tout l'objet ou triangle par triangle (−1 = sans couleur) ; absent = aucune. */
export type PeintureIfc = number | readonly number[];
export interface CouleursIfc {
  readonly matieres: readonly MatiereLueIfc[];
  /** Objets dont une couleur au moins est lue. */
  readonly objets: number;
  /** Objets de plusieurs couleurs recoupés par une ouverture : leurs couleurs ne se rattachent plus à leurs faces. */
  readonly perdues: number;
  /** Couleurs au-delà de `MATIERES_IFC_MAX`, non reprises. */
  readonly enTrop: number;
  /** Le fichier porte des images de texture : elles ne sont pas reprises. */
  readonly textures: boolean;
}

interface Entite { readonly id: number; readonly type: string; readonly args: readonly unknown[] }
const arg = (e: Entite | undefined, k: number) => e?.args[k] as ArgStep | undefined;
const refs = (e: Entite | undefined, k: number) => refsDe(arg(e, k));
const ref = (e: Entite | undefined, k: number) => refDe(arg(e, k));
const texte = (e: Entite | undefined, k: number): string => {
  const a = e?.args[k];
  return (typeof a === "string" ? a : (texteDe(a as ArgStep | undefined) ?? "")).trim();
};
const hexa = (c: readonly (number | null)[]): string | null =>
  c.length === 3 && c.every((x) => x !== null && x >= 0 && x <= 1) ? `#${c.map((x) => Math.round(x! * 255).toString(16).padStart(2, "0")).join("")}` : null;

export interface StylesIfc {
  /** Rang du style d'une forme ; −1 = aucun. */
  readonly forme: (item: number) => number;
  /** Couleurs des triangles ou des faces d'un maillage, dans l'ordre du fichier ; `null` = aucune. */
  readonly faces: (maillage: number) => readonly number[] | null;
  /** Rang du style du matériau unique d'un produit ; −1 = aucun. */
  readonly produit: (produit: number) => number;
  readonly lues: readonly MatiereLueIfc[];
  readonly textures: boolean;
}

/** Styles d'un fichier ; `null` = il n'en porte aucun. */
export function lireStylesIfc(entites: ReadonlyMap<number, Entite>): StylesIfc | null {
  const types = new Map<string, Entite[]>();
  for (const e of entites.values()) if (UTILES.has(e.type)) (types.get(e.type) ?? types.set(e.type, []).get(e.type)!).push(e);
  const de = (t: string) => types.get(t) ?? [];
  const textures = de("IFCSURFACESTYLEWITHTEXTURES").length > 0;
  if (!de("IFCSTYLEDITEM").length && !de("IFCINDEXEDCOLOURMAP").length) return textures ? { forme: () => -1, faces: () => null, produit: () => -1, lues: [], textures } : null;
  const get = (id: number | null) => (id === null ? undefined : entites.get(id));
  const lues: MatiereLueIfc[] = [];
  const rangs = new Map<string, number>();
  const rangDe = (nom: string, couleur: string, opacite: number): number => {
    const o = Math.max(OPACITE_MATIERE_MIN, Math.round(opacite * 1000) / 1000);
    const x: MatiereLueIfc = { nom: nom.slice(0, NOM_MATIERE_MAX).trim() || couleur.toUpperCase(), couleur, ...(o < 1 ? { opacite: o } : {}) };
    const cle = JSON.stringify([x.nom.toLowerCase(), couleur, o]);
    const deja = rangs.get(cle);
    if (deja !== undefined) return deja;
    rangs.set(cle, lues.length);
    return lues.push(x) - 1;
  };
  /** Style de surface d'un `IfcStyledItem` ; `repli` nomme un style que le fichier ne nomme pas. */
  const styleDe = (item: Entite, repli = ""): number => {
    const styles = refs(item, 1).map(get).flatMap((s) => (s?.type === "IFCPRESENTATIONSTYLEASSIGNMENT" ? refs(s, 0).map(get) : [s]));
    for (const s of styles) {
      // Un style réservé au verso ne dit rien du côté que l'on voit.
      if (s?.type !== "IFCSURFACESTYLE" || enumDe(arg(s, 1)) === "NEGATIVE") continue;
      for (const r of refs(s, 2).map(get)) {
        if (r?.type !== "IFCSURFACESTYLERENDERING" && r?.type !== "IFCSURFACESTYLESHADING") continue;
        const c = get(ref(r, 0));
        const couleur = c?.type === "IFCCOLOURRGB" ? hexa([1, 2, 3].map((k) => nombreDe(arg(c, k)))) : null;
        if (!couleur) continue;
        const t = nombreDe(arg(r, 1)) ?? 0;
        return rangDe(texte(s, 0) || repli || texte(c, 0), couleur, t >= 0 && t <= 1 ? 1 - t : 1);
      }
    }
    return -1;
  };
  const formes = new Map<number, number>();
  const sansForme = new Set<number>();
  for (const x of de("IFCSTYLEDITEM")) {
    const cible = ref(x, 0);
    if (cible === null) { sansForme.add(x.id); continue; }
    if ((formes.get(cible) ?? -1) < 0) formes.set(cible, styleDe(x));
  }
  const parMaillage = new Map<number, readonly number[]>();
  for (const x of de("IFCINDEXEDCOLOURMAP")) {
    const cible = ref(x, 0), liste = get(ref(x, 2));
    if (cible === null || parMaillage.has(cible) || liste?.type !== "IFCCOLOURRGBLIST") continue;
    const opacite = nombreDe(arg(x, 1)) ?? 1;
    const palette = listeDe(arg(liste, 0)).map((c) => { const h = hexa(listeDe(c).map(nombreDe)); return h ? rangDe("", h, opacite >= 0 && opacite <= 1 ? opacite : 1) : -1; });
    parMaillage.set(cible, listeDe(arg(x, 3)).map((k) => palette[(nombreDe(k) ?? 0) - 1] ?? -1));
  }
  // Matériau → style, par sa représentation.
  const materiaux = new Map<number, number>();
  for (const x of de("IFCMATERIALDEFINITIONREPRESENTATION")) {
    const mat = ref(x, 3);
    if (mat === null || materiaux.has(mat)) continue;
    for (const item of refs(x, 2).flatMap((r) => refs(get(r), 3))) {
      const s = sansForme.has(item) ? styleDe(get(item)!, texte(get(mat), 0)) : -1;
      if (s >= 0) { materiaux.set(mat, s); break; }
    }
  }
  const produits = new Map<number, number>();
  if (materiaux.size) {
    for (const x of de("IFCRELASSOCIATESMATERIAL")) {
      const s = materiaux.get(materiauSeul(get, ref(x, 5)) ?? -1) ?? -1;
      if (s >= 0) for (const p of refs(x, 4)) if (!produits.has(p)) produits.set(p, s);
    }
    // Un objet sans matériau propre a celui de son type.
    const associes = new Set(de("IFCRELASSOCIATESMATERIAL").flatMap((x) => refs(x, 4)));
    for (const x of de("IFCRELDEFINESBYTYPE")) {
      const s = produits.get(ref(x, 5) ?? -1);
      if (s !== undefined) for (const p of refs(x, 4)) if (!associes.has(p) && !produits.has(p)) produits.set(p, s);
    }
  }
  return { forme: (i) => formes.get(i) ?? -1, faces: (i) => parMaillage.get(i) ?? null, produit: (p) => produits.get(p) ?? -1, lues, textures };
}
const UTILES = new Set(["IFCSTYLEDITEM", "IFCINDEXEDCOLOURMAP", "IFCSURFACESTYLEWITHTEXTURES", "IFCMATERIALDEFINITIONREPRESENTATION", "IFCRELASSOCIATESMATERIAL", "IFCRELDEFINESBYTYPE"]);

/** Matériau d'une association quand il est seul ; une composition de plusieurs ne dit pas lequel se voit. */
function materiauSeul(get: (id: number | null) => Entite | undefined, id: number | null, profondeur = 0): number | null {
  const e = get(id);
  if (!e || profondeur > 4) return null;
  const suivre = (k: number) => materiauSeul(get, ref(e, k), profondeur + 1);
  const unique = (k: number) => { const l = refs(e, k); return l.length === 1 ? materiauSeul(get, l[0]!, profondeur + 1) : null; };
  switch (e.type) {
    case "IFCMATERIAL": return e.id;
    case "IFCMATERIALLAYERSETUSAGE": case "IFCMATERIALPROFILESETUSAGE": case "IFCMATERIALLAYER": return suivre(0);
    case "IFCMATERIALLAYERSET": case "IFCMATERIALLIST": return unique(0);
    case "IFCMATERIALPROFILESET": case "IFCMATERIALCONSTITUENTSET": return unique(2);
    case "IFCMATERIALPROFILE": case "IFCMATERIALCONSTITUENT": return suivre(2);
    default: return null;
  }
}

/**
 * Suivi des couleurs pendant la lecture d'un corps, triangle par triangle. `debut` et `nombre` comptent des triangles :
 * les formes imbriquées sont notées d'abord, celle qui les contient complète ce qui reste sans couleur.
 */
export class SuiviCouleurs {
  private rangs: number[] = [];
  constructor(private readonly styles: StylesIfc | null) {}
  /** La forme `item` a produit les triangles de `debut` à `nombre` ; `prime` : son style remplace celui de ses parties (découpe). */
  forme(item: number, debut: number, nombre: number, prime = false): void {
    if (!this.styles) return;
    const rang = this.styles.forme(item);
    if (prime && rang >= 0) this.rangs.fill(-1, debut);
    this.completer(rang, debut, nombre);
  }
  /** Couleur d'un triangle ou d'une face du maillage `item`, à son rang dans le fichier. */
  face(item: number, rang: number, debut: number, nombre: number): void {
    const s = this.styles?.faces(item)?.[rang];
    if (s !== undefined) this.completer(s, debut, nombre);
  }
  /** Découpe : le corps rendu garde la couleur de la forme découpée si elle n'en a qu'une. */
  recouper(debut: number, avant: number, apres: number): void {
    if (!this.styles) return;
    this.completer(-1, debut, avant);
    const x = this.rangs[debut] ?? -1;
    const seule = this.rangs.slice(debut).every((r) => r === x);
    if (!seule) this.perdues = true;
    this.rangs.length = debut;
    this.completer(seule ? x : -1, debut, apres);
  }
  /** Des couleurs n'ont pas pu suivre une découpe. */
  perdues = false;
  /** Peinture du corps lu, complétée par le matériau du produit ; `recoupe` : ses triangles ne sont plus ceux du fichier. */
  peinture(produit: number, nombre: number, recoupe: boolean): PeintureIfc | null {
    if (!this.styles) return null;
    this.completer(this.styles.produit(produit), 0, nombre);
    const x = this.rangs[0] ?? -1;
    if (this.rangs.every((r) => r === x)) return x < 0 ? null : x;
    if (recoupe) { this.perdues = true; return null; }
    return [...this.rangs];
  }
  private completer(rang: number, debut: number, nombre: number): void {
    while (this.rangs.length < nombre) this.rangs.push(-1);
    if (rang >= 0) for (let k = debut; k < nombre; k++) if (this.rangs[k]! < 0) this.rangs[k] = rang;
  }
}

/** Ne garde que les matières portées par un objet, dans l'ordre des objets ; les rangs suivent. */
export function reunirCouleursIfc<T extends { readonly peinture?: PeintureIfc }>(objets: readonly T[], styles: StylesIfc | null, perdues: number): { readonly objets: readonly T[]; readonly couleurs?: CouleursIfc } {
  if (!styles) return { objets };
  const nouveaux = new Map<number, number>();
  const enTrop = new Set<number>();
  const renumeroter = (r: number): number => {
    if (r < 0) return -1;
    const deja = nouveaux.get(r);
    if (deja !== undefined) return deja;
    if (nouveaux.size >= MATIERES_IFC_MAX) { enTrop.add(r); return -1; }
    nouveaux.set(r, nouveaux.size);
    return nouveaux.size - 1;
  };
  let peints = 0;
  const suivis = objets.map((o) => {
    if (o.peinture === undefined) return o;
    const { peinture, ...reste } = o;
    const p = typeof peinture === "number" ? renumeroter(peinture) : peinture.map(renumeroter);
    if (typeof p === "number" ? p < 0 : p.every((x) => x < 0)) return reste as unknown as T;
    peints++;
    return { ...o, peinture: p };
  });
  if (!nouveaux.size && !perdues && !styles.textures) return { objets: suivis };
  return { objets: suivis, couleurs: { matieres: [...nouveaux.keys()].map((r) => styles.lues[r]!), objets: peints, perdues, enTrop: enTrop.size, textures: styles.textures } };
}

/**
 * Pose les matières lues et rend leurs identifiants. Une matière de même nom, couleur et opacité est reprise ; un nom déjà
 * pris par une autre couleur reçoit un numéro, la matière en place ne change pas.
 */
export function poserMatieresIfc(m: Modele, matieres: readonly MatiereLueIfc[]): { readonly modele: Modele; readonly ids: readonly Id[] } {
  if (!matieres.length) return { modele: m, ids: [] };
  const ids: Id[] = [];
  const { modele } = modifierAnnotations(m, (a, nouvelId) => {
    const parNom = new Map(Object.values(a.materiaux).map((x) => [x.nom.trim().toLowerCase(), x]));
    for (const x of matieres) {
      for (let k = 1; ; k++) {
        const suffixe = k === 1 ? "" : ` (${k})`;
        const nom = `${x.nom.slice(0, NOM_MATIERE_MAX - suffixe.length)}${suffixe}`;
        const prise = parNom.get(nom.toLowerCase());
        if (prise && (prise.couleur.toLowerCase() !== x.couleur || (prise.opacite ?? 1) !== (x.opacite ?? 1))) continue;
        const id = prise?.id ?? nouvelId("m");
        if (!prise) {
          a.materiaux[id] = { id, nom, couleur: x.couleur, ...(x.opacite !== undefined ? { opacite: x.opacite } : {}) };
          parNom.set(nom.toLowerCase(), a.materiaux[id]!);
        }
        ids.push(id);
        break;
      }
    }
  });
  return { modele, ids };
}
