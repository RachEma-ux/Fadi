/**
 * Extension « Fabrication » (famille F22, lots 0 et 1, maquettes `analyses/familles/F22-Fabrication/maquettes/
 * f22-lot0-porte-echanges.png`, `f22-lot1a-mettre-a-plat.png`, `f22-lot1b-exporter.png`, validées le 29 novembre 2026,
 * point 29). Pur : ni React, ni DOM.
 *
 * - **Mettre à plat** : les faces choisies (ou, pour un objet choisi entier, sa plus grande face) sont rabattues dans
 *   leur propre plan, à 1:1, et posées côte à côte, à plat, dans un groupe « Gabarit de découpe » à côté des objets,
 *   qui ne changent pas. Écart entre pièces : 20 mm par défaut.
 * - **Classes de découpe** : chaque contour du gabarit en reçoit une d'office — contour extérieur d'une pièce =
 *   découpe extérieure, trou traversant = découpe intérieure, contour tracé dans une pièce (rempli par une autre
 *   face) = gravure — et un clic droit en change la classe. Une poche porte sa profondeur (saisie au champ Mesures).
 *   Les classes choisies sont rangées dans les données de la définition (`donnees.fabrication`).
 * - **Exporter le gabarit** : SVG (millimètres, 1:1, une couleur de trait par classe ; option : remplissages
 *   normalisés des défonceuses portatives guidées) ou DXF R2000 (millimètres, un calque par classe).
 */
import { type Dxf, ecrivainDxf } from "./dxf-feuilles.js";
import { type Contexte, type DonneesExtensions, type Face, type Id, type Matrice4, type Modele, type ResultatGroupe, IDENTITE, appliquer, composer, contexte, creerGroupeDepuisFaces, definirDonneesDefinition, matriceChemin, newell } from "./geometrie-libre.js";
import { type Vec3, cross, dot, len, normalize, sub, v3 } from "./vecteur.js";

/** Identifiant de l'extension (données rangées sous cette clé). */
export const ID_FABRICATION = "fabrication";
export type ClasseDecoupe = "exterieure" | "interieure" | "poche" | "gravure";
export const CLASSES_DECOUPE: readonly ClasseDecoupe[] = ["exterieure", "interieure", "poche", "gravure"];
export const estClasseDecoupe = (v: unknown): v is ClasseDecoupe => v === "exterieure" || v === "interieure" || v === "poche" || v === "gravure";
/** Écart entre les pièces mises à plat (m) : 20 mm, modifiable au champ Mesures. */
export const ECART_GABARIT_DEFAUT = 0.02;
/** Couleurs de trait d'origine (SVG), celles de la maquette ; réglables à l'export. */
export const COULEURS_DECOUPE_DEFAUT: Readonly<Record<ClasseDecoupe, string>> = Object.freeze({ exterieure: "#d62828", interieure: "#1d5bd8", poche: "#7b3fb5", gravure: "#2a8a3e" });
/** Épaisseur de trait d'origine (mm). */
export const EPAISSEUR_TRAIT_DEFAUT = 0.1;
/** Couleurs DXF (ACI) des calques : rouge, bleu, magenta, vert. */
const ACI: Readonly<Record<ClasseDecoupe, number>> = { exterieure: 1, interieure: 5, poche: 6, gravure: 3 };
const TOL_PLAT = 1e-6;

/** Motifs de refus, traduits par l'interface. */
export type MotifFabrication = "rien" | "sans-face" | "lecture" | "pas-gabarit" | "hors-plan" | "ouvert" | "profondeur" | "contour" | "imbrique" | "transformation" | "pli-defonceuse";
export class ErreurFabrication extends Error {
  constructor(readonly motif: MotifFabrication) {
    super(`fabrication:${motif}`);
  }
}

interface ClasseChoisie {
  readonly classe: ClasseDecoupe;
  readonly profondeur?: number;
}

// ---------------------------------------------------------------------------------------------------------------------
// Mettre à plat

/** Une face à mettre à plat : contour extérieur puis trous, points monde. */
type BouclesMonde = readonly (readonly Vec3[])[];

const aireBoucle = (b: readonly Vec3[]): number => len(newell(b)) / 2;
const aireNette = (f: BouclesMonde): number => aireBoucle(f[0]!) - f.slice(1).reduce((s, t) => s + aireBoucle(t), 0);

function bouclesDe(c: Contexte, f: Face, M: Matrice4): BouclesMonde {
  const pos = (s: Id): Vec3 => appliquer(M, c.sommets[s]!.position);
  return [f.exterieur.map(pos), ...f.trous.map((t) => t.map(pos))];
}

/** Plus grande face (aire nette) d'un objet, imbrications comprises, en points monde. */
function plusGrandeFace(m: Modele, c: Contexte, M: Matrice4, prof = 0): BouclesMonde | null {
  let meilleure: BouclesMonde | null = null;
  let aire = 0;
  for (const f of Object.values(c.faces)) {
    if (f.masquee) continue;
    const b = bouclesDe(c, f, M);
    const a = aireNette(b);
    if (a > aire) [meilleure, aire] = [b, a];
  }
  if (prof < 16) {
    for (const o of Object.values(c.occurrences)) {
      const d = m.definitions[o.definition];
      if (!d || o.masquee) continue;
      const b = plusGrandeFace(m, d.contenu, composer(M, o.transformation), prof + 1);
      if (b && aireNette(b) > aire) [meilleure, aire] = [b, aireNette(b)];
    }
  }
  return meilleure;
}

/**
 * Faces à mettre à plat d'une sélection du contexte ouvert (`dans`, chemin complet si connu) : les faces choisies, et
 * la plus grande face de chaque objet choisi. Arêtes et annotations sont ignorées.
 */
export function facesAMettreAPlat(m: Modele, selection: readonly Id[], o: { readonly dans?: Id; readonly chemin?: readonly Id[] } = {}): BouclesMonde[] {
  const c = contexte(m, o.dans);
  const M = o.dans === undefined ? IDENTITE : (o.chemin && o.chemin.length > 0 ? matriceChemin(m, o.chemin) : null) ?? matriceDe(m, o.dans);
  const r: BouclesMonde[] = [];
  for (const id of selection) {
    const f = c.faces[id];
    if (f) {
      r.push(bouclesDe(c, f, M));
      continue;
    }
    const occ = c.occurrences[id];
    const d = occ ? m.definitions[occ.definition] : undefined;
    if (occ && d) {
      const b = plusGrandeFace(m, d.contenu, composer(M, occ.transformation));
      if (b) r.push(b);
    }
  }
  return r;
}

function matriceDe(m: Modele, occ: Id): Matrice4 {
  const chercher = (c: Contexte, M: Matrice4, prof: number): Matrice4 | null => {
    if (prof > 32) return null;
    for (const o of Object.values(c.occurrences)) {
      const M2 = composer(M, o.transformation);
      if (o.id === occ) return M2;
      const d = m.definitions[o.definition];
      const r = d ? chercher(d.contenu, M2, prof + 1) : null;
      if (r) return r;
    }
    return null;
  };
  return chercher(m.racine, IDENTITE, 0) ?? IDENTITE;
}

/** Points 2D (m) d'une face rabattue dans son plan : axe u le long de sa plus longue arête, sens trigonométrique gardé. */
function rabattre(f: BouclesMonde): { x: number; y: number }[][] {
  const ext = f[0]!;
  const n = normalize(newell(ext));
  let u = v3(1, 0, 0);
  let lmax = -1;
  for (let i = 0; i < ext.length; i++) {
    const d = sub(ext[(i + 1) % ext.length]!, ext[i]!);
    if (len(d) > lmax) [u, lmax] = [normalize(d), len(d)];
  }
  const w = normalize(cross(n, u));
  const o = ext[0]!;
  return f.map((b) => b.map((p) => ({ x: dot(sub(p, o), u), y: dot(sub(p, o), w) })));
}

export interface ResultatMiseAPlat extends ResultatGroupe {
  readonly pieces: number;
}

/**
 * Met à plat les faces d'une sélection : un groupe « Gabarit de découpe » posé à côté des objets (rangée le long de x,
 * au-delà de leur encombrement, sur leur cote la plus basse). Une opération ; les objets ne changent pas.
 * Lève `ErreurFabrication("sans-face")` si la sélection ne donne aucune face.
 */
export function mettreAPlat(m: Modele, selection: readonly Id[], o: { readonly dans?: Id; readonly chemin?: readonly Id[]; readonly ecart?: number; readonly nom?: string } = {}): ResultatMiseAPlat {
  const faces = facesAMettreAPlat(m, selection, o);
  if (faces.length === 0) throw new ErreurFabrication(selection.length === 0 ? "rien" : "sans-face");
  const ecart = Math.max(0, o.ecart ?? ECART_GABARIT_DEFAUT);
  let xmax = -Infinity;
  let ymin = Infinity;
  let zmin = Infinity;
  for (const f of faces) for (const p of f[0]!) [xmax, ymin, zmin] = [Math.max(xmax, p.x), Math.min(ymin, p.y), Math.min(zmin, p.z)];
  let curseur = xmax + Math.max(ecart, 0.1);
  const posees: Vec3[][][] = [];
  for (const f of faces) {
    const plat = rabattre(f);
    const xs = plat[0]!.map((p) => p.x);
    const ys = plat[0]!.map((p) => p.y);
    const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
    posees.push(plat.map((b) => b.map((p) => v3(curseur + p.x - x0, ymin + p.y - y0, zmin))));
    curseur += Math.max(...xs) - x0 + ecart;
  }
  const g = creerGroupeDepuisFaces(m, posees, { nom: o.nom ?? "Gabarit de découpe" });
  const d = g.modele.definitions[g.definition]!;
  const donnees: DonneesExtensions = { ...(d.donnees ?? {}), [ID_FABRICATION]: Object.freeze({ gabarit: true, ecart, classes: Object.freeze({}) }) };
  const r = definirDonneesDefinition(g.modele, g.definition, donnees);
  return { modele: r.modele, rapport: g.rapport, occurrence: g.occurrence, definition: g.definition, pieces: faces.length };
}

// ---------------------------------------------------------------------------------------------------------------------
// Gabarit : contours et classes

const donneesFab = (m: Modele, definition: Id): Readonly<Record<string, unknown>> | undefined => m.definitions[definition]?.donnees?.[ID_FABRICATION];

/** La définition est-elle un gabarit de découpe ? */
export const estGabarit = (m: Modele, definition: Id | undefined): boolean => definition !== undefined && donneesFab(m, definition)?.["gabarit"] === true;

function classesChoisies(m: Modele, definition: Id): Readonly<Record<string, ClasseChoisie>> {
  const brut = donneesFab(m, definition)?.["classes"];
  const r: Record<string, ClasseChoisie> = {};
  if (!brut || typeof brut !== "object") return r;
  for (const [k, v] of Object.entries(brut as Record<string, unknown>)) {
    const x = v as { classe?: unknown; profondeur?: unknown } | null;
    if (!x || !estClasseDecoupe(x.classe)) continue;
    r[k] = typeof x.profondeur === "number" && Number.isFinite(x.profondeur) && x.profondeur > 0 ? { classe: x.classe, profondeur: x.profondeur } : { classe: x.classe };
  }
  return r;
}

export interface ContourGabarit {
  /** Clé stable du contour : ses sommets, triés. */
  readonly cle: string;
  /** Points du contour (m, repère du gabarit). */
  readonly points: readonly Vec3[];
  readonly classe: ClasseDecoupe;
  /** Profondeur d'une poche (m) ; `null` sinon ou si elle n'est pas saisie. */
  readonly profondeur: number | null;
  /** Arêtes du contour. */
  readonly aretes: readonly Id[];
  /** Faces dont le contour est le bord (extérieur ou trou). */
  readonly faces: readonly Id[];
}

const cleBoucle = (b: readonly Id[]): string => [...b].sort().join(",");

type BordPatron = { readonly a:Id;readonly b:Id;readonly id:Id;readonly face:Id };
type SegmentPatron = readonly [Vec3,Vec3];
const cleCote = (a:Id,b:Id) => a<b ? `${a}|${b}` : `${b}|${a}`;
function aireBouclePatron(c: Contexte, boucle: readonly Id[], projeter: (p: Vec3) => Point2D = p => p): number {
  const origine = projeter(c.sommets[boucle[0]!]!.position);
  return boucle.reduce((aire, id, i) => {
    const a = projeter(c.sommets[id]!.position);
    const b = projeter(c.sommets[boucle[(i + 1) % boucle.length]!]!.position);
    return aire + (a.x - origine.x) * (b.y - origine.y) - (a.y - origine.y) * (b.x - origine.x);
  }, 0);
}
function bordsPatron(m:Modele,definition:Id) {
  const d=m.definitions[definition], data=donneesFab(m,definition);
  if(!d||data?.["patron"]!==true)return null;
  const c=d.contenu;
  const pliBrut=data["plis"];
  const identifiantsPli=new Set(Array.isArray(pliBrut)?pliBrut.filter(x=>typeof x==="string"):[]);
  const reperes = data["reperes"];
  const bordsARecoller = new Set<Id>();
  if (Array.isArray(reperes)) for (const repere of reperes) {
    if (repere && typeof repere.arete === "string") bordsARecoller.add(repere.arete);
  }
  const facesBordLanguettes = new Set<Id>();
  const aretes=new Map(Object.values(c.aretes).map(a=>[cleCote(a.a,a.b),a.id]));
  const incidences=new Map<Id,BordPatron[]>();
  for(const f of Object.values(c.faces))for(const [i,origin] of [f.exterieur,...f.trous].entries()){
    const aire=aireBouclePatron(c,origin);
    if(Math.abs(aire)<=1e-14)throw new ErreurFabrication("contour");
    const boucle=(aire>0)===(i===0)?origin:[...origin].reverse();
    for(const [j,a] of boucle.entries()){
      const b=boucle[(j+1)%boucle.length]!,id=aretes.get(cleCote(a,b));
      if(!id)throw new ErreurFabrication("contour");
      const precedents=incidences.get(id)??[];
      if(precedents.length>=2||precedents.some(e=>e.a===a))throw new ErreurFabrication("contour");
      precedents.push({a,b,id,face:f.id});incidences.set(id,precedents);
    }
  }
  const contours:ContourGabarit[]=[], plis:SegmentPatron[]=[], fentes:SegmentPatron[]=[];
  const bords=new Map<Id,BordPatron>(), suivants=new Map<Id,BordPatron[]>();
  for(const [id,x] of incidences){
    const e=x[0]!;
    if(x.length===2){
      const segment:SegmentPatron=[c.sommets[e.a]!.position,c.sommets[e.b]!.position];
      (identifiantsPli.has(id)?plis:fentes).push(segment);
      // Un pli qui porte aussi un repère de collage est la base d'une languette.
      if (identifiantsPli.has(id) && bordsARecoller.has(id)) {
        for (const cote of x) facesBordLanguettes.add(cote.face);
      }
      continue;
    }
    bords.set(id,e);
    const liste=suivants.get(e.a)??[];
    liste.push(e);suivants.set(e.a,liste);
  }
  const choisies=classesChoisies(m,definition);
  while(bords.size){
    const premier=bords.values().next().value!;
    const parcours:BordPatron[]=[];
    let prochain:BordPatron|undefined=premier;
    while(prochain){
      const e:BordPatron=prochain;
      bords.delete(e.id);parcours.push(e);
      if(e.b===premier.a)break;
      const candidats=(suivants.get(e.b)??[]).filter(a=>bords.has(a.id));
      const pivot=c.sommets[e.b]!.position,direction=sub(pivot,c.sommets[e.a]!.position);
      const angle=(a:BordPatron)=>{
        const u=sub(c.sommets[a.b]!.position,pivot);
        return Math.atan2(direction.x*u.y-direction.y*u.x,direction.x*u.x+direction.y*u.y);
      };
      prochain=candidats.sort((a,b)=>angle(a)-angle(b))[0];
    }
    if(parcours.length<3||parcours.at(-1)?.b!==premier.a)throw new ErreurFabrication("contour");
    const boucle=parcours.map(e=>e.a),cle=cleBoucle(boucle);
    const classe=choisies[cle]?.classe??(aireBouclePatron(c,boucle)>0?"exterieure":"interieure");
    contours.push({cle,points:boucle.map(id=>c.sommets[id]!.position),classe,profondeur:classe==="poche"?choisies[cle]?.profondeur??null:null,aretes:parcours.map(e=>e.id),faces:[...new Set(parcours.map(e=>e.face))]});
  }
  return {contours,plis,fentes,facesBordLanguettes,reliees:new Set(incidences.keys())};
}

/** Traits de pli natifs, recalculés depuis les sommets si le patron a été modifié. */
export function plisGabarit(m:Modele,definition:Id):readonly SegmentPatron[] {
  try { return bordsPatron(m,definition)?.plis??[]; } catch { return []; }
}

/** Contours d'un gabarit, chacun une fois, avec sa classe (choisie, sinon d'office). */
export function contoursGabarit(m: Modele, definition: Id): ContourGabarit[] {
  try {
    const patron = bordsPatron(m, definition);
    if (patron) return patron.contours;
  } catch { return []; }
  const d = m.definitions[definition];
  if (!d) return [];
  const c = d.contenu;
  const choisies = classesChoisies(m, definition);
  const vus = new Map<string, { boucle: readonly Id[]; exterieurDe: Id[]; trouDe: Id[] }>();
  const noter = (b: readonly Id[], face: Id, trou: boolean) => {
    const k = cleBoucle(b);
    const x = vus.get(k) ?? { boucle: b, exterieurDe: [], trouDe: [] };
    (trou ? x.trouDe : x.exterieurDe).push(face);
    vus.set(k, x);
  };
  for (const f of Object.values(c.faces)) {
    noter(f.exterieur, f.id, false);
    for (const t of f.trous) noter(t, f.id, true);
  }
  const areteDe = new Map<string, Id>();
  for (const a of Object.values(c.aretes)) areteDe.set(a.a < a.b ? `${a.a}|${a.b}` : `${a.b}|${a.a}`, a.id);
  const r: ContourGabarit[] = [];
  for (const [cle, x] of vus) {
    // Contour extérieur seul : bord d'une pièce ; trou seul : trou traversant ; les deux : tracé dans une pièce.
    const office: ClasseDecoupe = x.trouDe.length === 0 ? "exterieure" : x.exterieurDe.length === 0 ? "interieure" : "gravure";
    const ch = choisies[cle];
    const aretes: Id[] = [];
    for (let i = 0; i < x.boucle.length; i++) {
      const [p, q] = [x.boucle[i]!, x.boucle[(i + 1) % x.boucle.length]!];
      const a = areteDe.get(p < q ? `${p}|${q}` : `${q}|${p}`);
      if (a) aretes.push(a);
    }
    r.push({ cle, points: x.boucle.map((s) => c.sommets[s]!.position), classe: ch?.classe ?? office, profondeur: ch?.classe === "poche" ? (ch.profondeur ?? null) : null, aretes, faces: [...x.exterieurDe, ...x.trouDe] });
  }
  return r;
}

/** Contour d'un gabarit désigné par une face (son contour extérieur) ou une arête (le contour qui la porte). */
export function contourDe(m: Modele, definition: Id, element: { readonly genre: "face" | "arete"; readonly id: Id }): ContourGabarit | null {
  const c = m.definitions[definition]?.contenu;
  if (!c) return null;
  const tous = contoursGabarit(m, definition);
  if (element.genre === "face") {
    const f = c.faces[element.id];
    return f ? (tous.find((x) => x.cle === cleBoucle(f.exterieur)) ?? null) : null;
  }
  return tous.find((x) => x.aretes.includes(element.id)) ?? null;
}

/** Change la classe d'un contour (une opération) ; une poche demande une profondeur positive (m). */
export function classerContour(m: Modele, definition: Id, cle: string, classe: ClasseDecoupe, profondeur?: number): ReturnType<typeof definirDonneesDefinition> {
  if (!estGabarit(m, definition)) throw new ErreurFabrication("pas-gabarit");
  if (!contoursGabarit(m, definition).some((x) => x.cle === cle)) throw new ErreurFabrication("contour");
  if (classe === "poche" && !(typeof profondeur === "number" && Number.isFinite(profondeur) && profondeur > 0)) throw new ErreurFabrication("profondeur");
  const d = m.definitions[definition]!;
  const fab = donneesFab(m, definition) ?? {};
  const classes = { ...classesChoisies(m, definition), [cle]: classe === "poche" ? { classe, profondeur: profondeur! } : { classe } };
  return definirDonneesDefinition(m, definition, { ...(d.donnees ?? {}), [ID_FABRICATION]: Object.freeze({ ...fab, classes: Object.freeze(classes) }) });
}

/** Nombre de contours par classe ; une poche est comptée avec sa profondeur (m, `null` si non saisie). */
export function comptesGabarit(m: Modele, definition: Id): { readonly classes: Readonly<Record<ClasseDecoupe, number>>; readonly poches: readonly (number | null)[] } {
  const classes: Record<ClasseDecoupe, number> = { exterieure: 0, interieure: 0, poche: 0, gravure: 0 };
  const poches: (number | null)[] = [];
  for (const x of contoursGabarit(m, definition)) {
    classes[x.classe]++;
    if (x.classe === "poche") poches.push(x.profondeur);
  }
  return { classes, poches };
}

/** Arêtes du gabarit qui ne bordent aucune face : un contour ouvert, refusé à l'export. */
export function aretesOuvertesGabarit(m: Modele, definition: Id): Id[] {
  const patron = bordsPatron(m, definition);
  if (patron) return Object.keys(m.definitions[definition]!.contenu.aretes).filter((id) => !patron.reliees.has(id));
  const c = m.definitions[definition]?.contenu;
  if (!c) return [];
  const bordantes = new Set(contoursGabarit(m, definition).flatMap((x) => x.aretes));
  return Object.keys(c.aretes).filter((a) => !bordantes.has(a));
}

// ---------------------------------------------------------------------------------------------------------------------
// Export

export type FormatGabarit = "svg" | "dxf";
export interface OptionsExportGabarit {
  readonly couleurs?: Readonly<Record<ClasseDecoupe, string>>;
  /** Épaisseur de trait (mm). */
  readonly epaisseur?: number;
  /** Remplissages normalisés des défonceuses portatives guidées (extérieur noir, intérieur blanc, poche grise). */
  readonly defonceuse?: boolean;
}

type Point2D = { readonly x: number; readonly y: number };
type Segment2D = readonly [Point2D, Point2D];

interface Contour2D {
  readonly classe: ClasseDecoupe;
  readonly profondeur: number | null;
  /** Points en mm, y vers le haut, origine au coin bas-gauche du gabarit. */
  readonly points: readonly Point2D[];
}

/**
 * Autorise le placement rigide direct de l'occurrence réelle (translation/rotation). Les changements de taille,
 * cisaillements et miroirs ne sont pas transposés dans ce format : un fichier à l'échelle ou au sens erroné est refusé.
 * Sans chemin, les fonctions pures opèrent explicitement sur la définition locale.
 */
function verifierPlacementGabarit(m: Modele, definition: Id, chemin: readonly Id[]): void {
  let contexteCourant = m.racine;
  let d: Id | undefined;
  for (const id of chemin) {
    d = contexteCourant.occurrences[id]?.definition;
    if (!d || !m.definitions[d]) throw new ErreurFabrication("pas-gabarit");
    contexteCourant = m.definitions[d]!.contenu;
  }
  const M = matriceChemin(m, chemin);
  if (d !== definition || !M) throw new ErreurFabrication("pas-gabarit");
  const [x, y, z] = [v3(M[0]!, M[4]!, M[8]!), v3(M[1]!, M[5]!, M[9]!), v3(M[2]!, M[6]!, M[10]!)] as const;
  const ecart = Math.max(Math.abs(len(x) - 1), Math.abs(len(y) - 1), Math.abs(len(z) - 1),
    Math.abs(dot(x, y)), Math.abs(dot(x, z)), Math.abs(dot(y, z)), Math.abs(dot(cross(x, y), z) - 1));
  if (!M.every(Number.isFinite) || !(ecart <= 1e-8)) throw new ErreurFabrication("transformation");
}

export interface RepereCollage {
  readonly numero: number;
  readonly point: Vec3;
  /** Hauteur de lecture, indépendante de la largeur de la languette. */
  readonly hauteur: number;
}

/** Une boîte de texte qui touche un bord n'est pas entièrement dans la matière. */
function bordTraverseBoite(a: Vec3, b: Vec3, centre: Vec3, demiLargeur: number, demiHauteur: number): boolean {
  if (Math.max(a.x, b.x) < centre.x - demiLargeur || Math.min(a.x, b.x) > centre.x + demiLargeur
    || Math.max(a.y, b.y) < centre.y - demiHauteur || Math.min(a.y, b.y) > centre.y + demiHauteur) return false;
  const dx = b.x - a.x, dy = b.y - a.y;
  return Math.abs(dx * (centre.y - a.y) - dy * (centre.x - a.x))
    <= Math.abs(dx) * demiHauteur + Math.abs(dy) * demiLargeur;
}

function boiteDansFace(boucles: readonly (readonly Vec3[])[], centre: Vec3, largeur: number, hauteur: number): boolean {
  return boucles.every((boucle, i) => {
    let dedans = false;
    for (const [j, a] of boucle.entries()) {
      const b = boucle[(j + 1) % boucle.length]!;
      if (bordTraverseBoite(a, b, centre, largeur, hauteur)) return false;
      if ((a.y > centre.y) !== (b.y > centre.y) && centre.x < a.x + (b.x - a.x) * (centre.y - a.y) / (b.y - a.y)) dedans = !dedans;
    }
    return dedans === (i === 0);
  });
}

function mesurerReperesCollage(m: Modele, definition: Id): { reperes: RepereCollage[]; omises: number } {
  const c = m.definitions[definition]?.contenu, raw = donneesFab(m, definition)?.["reperes"];
  if (!c || !Array.isArray(raw) || raw.length > 12000) return { reperes: [], omises: 0 };

  const facesParArete = new Map<string, Face[]>();
  for (const face of Object.values(c.faces)) {
    for (const boucle of [face.exterieur, ...face.trous]) for (const [i, a] of boucle.entries()) {
      const cle = cleCote(a, boucle[(i + 1) % boucle.length]!);
      const voisines = facesParArete.get(cle) ?? [];
      voisines.push(face);
      facesParArete.set(cle, voisines);
    }
  }

  const paires = new Map<number, (RepereCollage | null)[]>();
  for (const r of raw) {
    if (!r || typeof r !== "object" || typeof r.arete !== "string" || typeof r.debut !== "string"
      || !Number.isInteger(r.numero) || r.numero < 1 || r.numero > 6000 || (r.exterieur !== 1 && r.exterieur !== -1)) continue;
    const e = c.aretes[r.arete];
    if (!e || (r.debut !== e.a && r.debut !== e.b)) continue;
    const a = c.sommets[r.debut]?.position, b = c.sommets[e.a === r.debut ? e.b : e.a]?.position;
    if (!a || !b) continue;
    const dx = b.x - a.x, dy = b.y - a.y, longueur = Math.hypot(dx, dy);
    const faces = (facesParArete.get(cleCote(e.a, e.b)) ?? [])
      .map(f => [f.exterieur, ...f.trous].map(boucle => boucle.map(id => c.sommets[id]!.position)));
    const minimum = 0.0005;
    let repere: RepereCollage | null = null;
    for (let hauteur = Math.min(0.0025, longueur / 10); hauteur >= minimum; hauteur = Math.max(minimum, hauteur / 2)) {
      const retrait = 1.5 * hauteur * r.exterieur;
      const point = v3((a.x + b.x) / 2 + dy / longueur * retrait, (a.y + b.y) / 2 - dx / longueur * retrait, (a.z + b.z) / 2);
      // Un chiffre tient dans un cadratin. Le contrôle couvre l'ancre SVG centrée et la ligne de base DXF.
      if (faces.some(boucles => boiteDansFace(boucles, point, String(r.numero).length * hauteur / 2, hauteur))) {
        repere = { numero: r.numero, hauteur, point };
        break;
      }
      if (hauteur === minimum) break;
    }
    const paire = paires.get(r.numero) ?? [];
    paire.push(repere);
    paires.set(r.numero, paire);
  }
  const reperes: RepereCollage[] = [];
  let omises = 0;
  for (const paire of paires.values()) {
    const [premier, second] = paire;
    if (paire.length !== 2) continue;
    if (premier && second) reperes.push(premier, second);
    else omises++;
  }
  return { reperes, omises };
}

/** Repères calculés sur les arêtes natives, non un second contour de découpe. */
export function reperesCollage(m: Modele, definition: Id): readonly RepereCollage[] {
  return mesurerReperesCollage(m, definition).reperes;
}

/** Demi-pas d'export (m). Au contact, les points sont dédoublonnés avant l'arrondi en millimètres. */
const TOL_CONTACT = 5e-7;

function coupesExterieuresSansDoublon(contours: readonly ContourGabarit[]): Segment2D[] | undefined {
  const exterieurs = contours.filter(c => c.classe === "exterieure");
  if (exterieurs.length < 2) return undefined;

  const bords = exterieurs.flatMap((contour, i) => contour.points.map((p, j) => {
    const q = contour.points[(j + 1) % contour.points.length]!;
    const [a, b] = p.x <= q.x ? [p, q] : [q, p];
    return { a, b, i, ymin: Math.min(a.y, b.y), ymax: Math.max(a.y, b.y), retraits: [] as [number, number][] };
  })).sort((a, b) => a.a.x - b.a.x);

  let contact = false;
  for (const [i, bord] of bords.entries()) {
    const {a, b} = bord;
    const longueur = Math.hypot(b.x - a.x, b.y - a.y);
    if (longueur <= TOL_CONTACT) continue;
    const dx = (b.x - a.x) / longueur, dy = (b.y - a.y) / longueur;
    for (let j = i + 1; j < bords.length; j++) {
      const autre = bords[j]!;
      if (autre.a.x > b.x + TOL_CONTACT) break;
      if (autre.i === bord.i || autre.ymin > bord.ymax + TOL_CONTACT || autre.ymax < bord.ymin - TOL_CONTACT) continue;
      const {a: c, b: d} = autre;
      if (Math.abs(dx * (c.y - a.y) - dy * (c.x - a.x)) > TOL_CONTACT
        || Math.abs(dx * (d.y - a.y) - dy * (d.x - a.x)) > TOL_CONTACT) continue;
      const debut = dx * (c.x - a.x) + dy * (c.y - a.y);
      const fin = dx * (d.x - a.x) + dy * (d.y - a.y);
      const bas = Math.max(0, Math.min(debut, fin)), haut = Math.min(longueur, Math.max(debut, fin));
      if (haut - bas <= TOL_CONTACT) continue;
      const t0 = (bas - debut) / (fin - debut), t1 = (haut - debut) / (fin - debut);
      autre.retraits.push([Math.max(0, Math.min(t0, t1)), Math.min(1, Math.max(t0, t1))]);
      contact = true;
    }
  }
  if (!contact) return undefined;

  function partie(a: Point2D, b: Point2D, debut: number, fin: number): Segment2D {
    const p = (t: number): Point2D => ({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
    return [p(debut), p(fin)];
  }
  return bords.flatMap(({ a, b, retraits }) => {
    let curseur = 0;
    const gardes: Segment2D[] = [];
    for (const [debut, fin] of retraits.sort(([a], [b]) => a - b)) {
      if (debut > curseur) gardes.push(partie(a, b, curseur, debut));
      curseur = Math.max(curseur, fin);
    }
    if (curseur < 1) gardes.push(partie(a, b, curseur, 1));
    return gardes;
  });
}

interface ContoursMillimetres {
  readonly contours: readonly Contour2D[];
  readonly largeur: number;
  readonly hauteur: number;
  readonly plis?: readonly Segment2D[];
  readonly fentes?: readonly Segment2D[];
  readonly coupesExterieures?: readonly Segment2D[];
  readonly reperes?: readonly { readonly numero: number; readonly x: number; readonly y: number; readonly hauteur: number }[];
  readonly reperesCollageNonPlaces?: number;
}

/** Contours du gabarit en millimètres, à 1:1, dans son plan ; refus motivé s'il n'est plus à plat ou s'il est ouvert. */
export function contoursEnMillimetres(m: Modele, definition: Id, chemin?: readonly Id[]): ContoursMillimetres {
  if (!estGabarit(m, definition)) throw new ErreurFabrication("pas-gabarit");
  if (chemin !== undefined) verifierPlacementGabarit(m, definition, chemin);
  const c = m.definitions[definition]!.contenu;
  if (Object.keys(c.occurrences).length > 0) throw new ErreurFabrication("imbrique");
  const patron = bordsPatron(m, definition);
  const contours = patron?.contours ?? contoursGabarit(m, definition);
  if (contours.length === 0) throw new ErreurFabrication("sans-face");
  if (aretesOuvertesGabarit(m, definition).length > 0) throw new ErreurFabrication("ouvert");
  const z0 = contours[0]!.points[0]!.z;
  const verifierPoint = (p: Vec3): void => {
    if (!(Math.abs(p.z - z0) <= TOL_PLAT)) throw new ErreurFabrication("hors-plan");
  };
  // Les contours extérieurs d'un patron omettent les sommets intérieurs des faces assemblées.
  for (const f of Object.values(c.faces)) {
    if (Math.abs(Math.abs(f.normale.z) - 1) > 1e-6) throw new ErreurFabrication("hors-plan");
    for (const boucle of [f.exterieur, ...f.trous]) for (const id of boucle) verifierPoint(c.sommets[id]!.position);
  }
  if (patron) {
    for (const [a, b] of patron.plis) { verifierPoint(a); verifierPoint(b); }
    for (const [a, b] of patron.fentes) { verifierPoint(a); verifierPoint(b); }
  }
  let [xmin, ymin, xmax, ymax] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const x of contours) for (const p of x.points) [xmin, ymin, xmax, ymax] = [Math.min(xmin, p.x), Math.min(ymin, p.y), Math.max(xmax, p.x), Math.max(ymax, p.y)];
  // Les deux formats partagent la même grille d'un micromètre et la même origine.
  const quantifier = (v: number): number => Math.round(v * 1e6);
  const grille = (p: Point2D): Point2D => ({ x: quantifier(p.x - xmin), y: quantifier(p.y - ymin) });
  for (const id of patron?.facesBordLanguettes ?? []) {
    const boucle = c.faces[id]!.exterieur;
    if (Math.sign(aireBouclePatron(c, boucle, grille)) !== Math.sign(aireBouclePatron(c, boucle))) {
      throw new ErreurFabrication("contour");
    }
  }
  const mm = (v: number): number => quantifier(v) / 1e3;
  const plat = (p: Point2D): Point2D => {
    const q = grille(p);
    return { x: q.x / 1e3, y: q.y / 1e3 };
  };
  const segments = (liste: readonly Segment2D[]): Segment2D[] => liste.map(([a,b])=>[plat(a),plat(b)]);
  const coupes = patron ? coupesExterieuresSansDoublon(contours) : undefined;
  const etiquettes = patron ? mesurerReperesCollage(m, definition) : null;
  const reperes = etiquettes?.reperes.map(r => ({ numero: r.numero, ...plat(r.point), hauteur: mm(r.hauteur) }));
  const coupesExterieures = coupes && segments(coupes).filter(([a, b]) => a.x !== b.x || a.y !== b.y);
  return {
    ...(reperes?.length ? { reperes } : {}),
    ...(etiquettes?.omises ? { reperesCollageNonPlaces: etiquettes.omises } : {}),
    ...(coupesExterieures ? { coupesExterieures } : {}),
    contours: contours.map((x) => ({ classe: x.classe, profondeur: x.profondeur === null ? null : mm(x.profondeur), points: x.points.map(plat) })),
    ...(patron ? { plis:segments(patron.plis), fentes:segments(patron.fentes) } : {}),
    largeur: mm(xmax - xmin),
    hauteur: mm(ymax - ymin),
  };
}

/** Taille du gabarit (mm) et éventuels avertissements, ou `null` si l'export est impossible. */
export function tailleGabarit(m: Modele, definition: Id, chemin?: readonly Id[]): {
  readonly largeur: number;
  readonly hauteur: number;
  readonly reperesCollageNonPlaces?: number;
  readonly defonceuseIncompatible?: true;
} | null {
  try {
    const r = contoursEnMillimetres(m, definition, chemin);
    return {
      largeur: r.largeur,
      hauteur: r.hauteur,
      ...(r.reperesCollageNonPlaces ? { reperesCollageNonPlaces: r.reperesCollageNonPlaces } : {}),
      ...(r.plis?.length || r.fentes?.length || r.coupesExterieures ? { defonceuseIncompatible: true } : {}),
    };
  } catch {
    return null;
  }
}

const nombre = (v: number): string => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? "0" : String(r);
};
const couleurSure = (c: string | undefined, defaut: string): string => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c.toLowerCase() : defaut);

/**
 * SVG du gabarit : millimètres, 1:1 (largeur et hauteur écrites en mm), y vers le haut retourné pour l'écran, un groupe
 * par classe. Avec l'option défonceuse : remplissages normalisés et profondeur de poche (`shaper:cutDepth`).
 */
export function svgGabarit(m: Modele, definition: Id, o: OptionsExportGabarit = {}, chemin?: readonly Id[]): string {
  const { contours, largeur, hauteur, plis, fentes, reperes, coupesExterieures } = contoursEnMillimetres(m, definition, chemin);
  if (o.defonceuse && (plis?.length || fentes?.length || coupesExterieures)) throw new ErreurFabrication("pli-defonceuse");
  const couleurs = CLASSES_DECOUPE.reduce((r, k) => ({ ...r, [k]: couleurSure(o.couleurs?.[k], COULEURS_DECOUPE_DEFAUT[k]) }), {} as Record<ClasseDecoupe, string>);
  const ep = o.epaisseur !== undefined && Number.isFinite(o.epaisseur) && o.epaisseur > 0 ? o.epaisseur : EPAISSEUR_TRAIT_DEFAUT;
  const traceSvg = (x: Contour2D): string => `M${x.points.map((p) => `${nombre(p.x)} ${nombre(hauteur - p.y)}`).join(" L")} Z`;
  const L: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg"${o.defonceuse ? ` xmlns:shaper="http://www.shapertools.com/namespaces/shaper"` : ""} width="${nombre(largeur)}mm" height="${nombre(hauteur)}mm" viewBox="0 0 ${nombre(largeur)} ${nombre(hauteur)}">`,
    `<desc>Gabarit de découpe, 1:1, unités : millimètres</desc>`,
  ];
  // Ordre de tracé : extérieur, poche, intérieur, gravure (les trous blancs recouvrent l'extérieur noir).
  for (const classe of ["exterieure", "poche", "interieure", "gravure"] as const) {
    const liste = classe === "exterieure" && coupesExterieures ? [] : contours.filter((x) => x.classe === classe);
    const traits = classe === "exterieure" ? [...(fentes ?? []), ...(coupesExterieures ?? [])] : [];
    if (liste.length === 0 && traits.length === 0) continue;
    L.push(`<g id="${classe}" data-classe="${classe}">`);
    for (const x of liste) {
      const prof = x.profondeur !== null ? ` data-profondeur-mm="${nombre(x.profondeur)}"` : "";
      if (!o.defonceuse) {
        L.push(`<path d="${traceSvg(x)}" fill="none" stroke="${couleurs[classe]}" stroke-width="${nombre(ep)}"${prof}/>`);
        continue;
      }
      const remplissage = classe === "exterieure" ? `fill="#000000" stroke="#000000"` : classe === "interieure" ? `fill="#ffffff" stroke="#000000"` : classe === "poche" ? `fill="#7f7f7f" stroke="none"` : `fill="none" stroke="#7f7f7f"`;
      const shaper = x.profondeur !== null ? ` shaper:cutDepth="${nombre(x.profondeur)}mm"` : "";
      L.push(`<path d="${traceSvg(x)}" ${remplissage} stroke-width="${nombre(ep)}"${shaper}${prof}/>`);
    }
    for (const [a, b] of traits) L.push(`<path d="M${nombre(a.x)} ${nombre(hauteur-a.y)} L${nombre(b.x)} ${nombre(hauteur-b.y)}" fill="none" stroke="${couleurs.exterieure}" stroke-width="${nombre(ep)}"/>`);
    L.push(`</g>`);
  }
  if (plis?.length) {
    L.push(`<g id="pli" data-classe="pli" fill="none" stroke="#b45309" stroke-width="${nombre(ep)}" stroke-dasharray="3 2">`);
    for (const [a,b] of plis) L.push(`<path d="M${nombre(a.x)} ${nombre(hauteur-a.y)} L${nombre(b.x)} ${nombre(hauteur-b.y)}"/>`);
    L.push(`</g>`);
  }
  if(!o.defonceuse&&reperes?.length){
    L.push('<g id="repere-collage" data-classe="repere-collage" text-anchor="middle" dominant-baseline="central">');
    for(const r of reperes)L.push(`<text x="${nombre(r.x)}" y="${nombre(hauteur-r.y)}" font-size="${nombre(r.hauteur)}">${r.numero}</text>`);
    L.push("</g>");
  }
  L.push(`</svg>`);
  return `${L.join("\n")}\n`;
}

/** Nom du calque DXF d'un contour : la classe, et la profondeur d'une poche (« POCHE_6MM »). */
export function calqueGabarit(classe: ClasseDecoupe, profondeur: number | null): string {
  if (classe === "poche") return profondeur === null ? "POCHE" : `POCHE_${nombre(profondeur).replace(".", "_")}MM`;
  return classe === "exterieure" ? "DECOUPE_EXTERIEURE" : classe === "interieure" ? "DECOUPE_INTERIEURE" : "GRAVURE";
}

/** DXF R2000 du gabarit : millimètres, 1:1, une polyligne fermée par contour, un calque par classe. */
export function dxfGabarit(m: Modele, definition: Id, chemin?: readonly Id[]): string {
  const { contours, plis, fentes, reperes, coupesExterieures } = contoursEnMillimetres(m, definition, chemin);
  const dxf: Dxf = ecrivainDxf(4);
  for (const x of contours) {
    if (x.classe === "exterieure" && coupesExterieures) continue;
    const calque = dxf.calqueLibre(calqueGabarit(x.classe, x.profondeur), ACI[x.classe], 13);
    dxf.polyligne(calque, x.points, true);
  }
  const traits = [...(fentes ?? []), ...(coupesExterieures ?? [])];
  if (traits.length) {
    const calque = dxf.calqueLibre("DECOUPE_EXTERIEURE", ACI.exterieure, 13);
    for (const [a, b] of traits) dxf.ligne(calque, a, b);
  }
  if (plis?.length) {
    const calque=dxf.calqueLibre("PLI",30,13);
    for(const [a,b] of plis)dxf.ligne(calque,a,b,undefined,["6","FADI_TIRETS"]);
  }
  if(reperes?.length){
    const calque=dxf.calqueLibre("REPERE_COLLAGE",7,13);
    for(const r of reperes)dxf.texte(calque,r,r.hauteur,String(r.numero),"milieu");
  }
  return dxf.ecrire();
}

/** Nom de fichier sûr pour l'export (« gabarit-<nom>.svg »). */
export function nomFichierGabarit(nom: string, format: FormatGabarit): string {
  const base = nom.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "gabarit";
  return `${base.startsWith("gabarit") ? base : `gabarit-${base}`}.${format}`;
}
