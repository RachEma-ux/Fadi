/**
 * Copier un ouvrage garde sa fiche : après une opération, une copie (réseau et collage compris) dont les faces sont
 * exactement celles d'un ouvrage de la Planche devient un ouvrage à son tour, avec sa propre identité.
 *
 * Tout doit être prouvé, sinon la copie reste une forme sans fiche (« à vérifier » dans un dessin qui a contenu un site) :
 * - elle utilise la définition même de l'original, et ses pièces ont encore la forme que la fiche a signée ;
 * - elle n'est que déplacée ou tournée dans le plan, au même niveau (ni échelle, ni miroir, ni changement de hauteur) ;
 * - la fiche dit vrai : reconstruit d'après elle, l'ouvrage a les mêmes faces à la même place, qu'il soit peint ou non.
 *   Un mur se prouve à la place de l'original, avec ses voisins : sa copie se raccorde aux murs qu'elle rencontre.
 * Rien n'est recopié de ce qui lie l'original à d'autres objets : trémie d'un escalier, étage lié, identité IFC, repère.
 */
import { ANNOTATIONS_VIDES, type Annotations, type BaieMur, type Mur } from "./annotations.js";
import { PREFIXES_BAIE } from "./baies.js";
import { reporterClassementOccurrence } from "./metre-classe.js";
import type { SourceChemin } from "./chemins.js";
import { poserDalle, type Dalle } from "./dalles.js";
import { niveauFini, poserEscalier, type Escalier } from "./escaliers.js";
import { attributsCopiables } from "./etages-repetes.js";
import { poserGardeCorps, type GardeCorps } from "./garde-corps.js";
import { IDENTITE, appliquer, composer, effacerEntites, inverserMatrice, modifierAnnotations, positionsFace, rendreUnique, rotation, transformer, translation, type Definition, type Id, type Matrice4, type Modele, type Occurrence } from "./geometrie-libre.js";
import { menuiserieIntacte, poserMenuiserie, type MenuiserieGeneree } from "./menuiseries-generees.js";
import { deplacementPlan, empreinteMur, formeSignee, geometrieSeule, murIntact, mursDuModele, reconstruireMur, regenerer, reprendreAttributs, sansTransformation, signatureGroupe, suivreMursDeplacesAvecOccurrences, verrouMur } from "./murs.js";
import { piecesEscalierV2Conservees, poserObjetEscalierV2, type ObjetEscalierV2 } from "./objet-escalier-v2.js";
import { poserRampe, type Rampe } from "./rampes.js";
import { poserToitureAvec, type Toiture } from "./toitures.js";
import type { Vec3 } from "./vecteur.js";

const FAMILLES = ["murs", "dalles", "toitures", "escaliers", "escaliersV2", "gardeCorps", "rampes"] as const;
type Famille = (typeof FAMILLES)[number];
interface Fiche { readonly id: Id; readonly occurrence: Id; readonly signature: string }
interface Origine { readonly famille: Famille; readonly fiche: Fiche; readonly niveau: Id | undefined }

export interface SuiviCopies {
  readonly modele: Modele;
  /** Objets reconstruits : ancienne occurrence → nouvelle (la sélection et l'outil les suivent). */
  readonly occurrences: Readonly<Record<Id, Id>>;
  /** Copies laissées sans fiche, toutes ensemble, parce que le dessin serait devenu trop lourd. */
  readonly tropLourd?: CopiesTropLourdes;
  /** Copies d'un ouvrage restées sans fiche une à une : la Planche ne les referait pas à l'identique. Absent : aucune. */
  readonly sansFiche?: number;
}
/** `copies` demandées d'un coup (« x3 » : trois, quel que soit le nombre d'ouvrages copiés) ; `possibles` : combien garderaient leur fiche. */
export interface CopiesTropLourdes { readonly copies: number; readonly possibles: number }

const table = (m: Modele, f: Famille): Fiche[] => Object.values((m.annotations?.[f] ?? {}) as Readonly<Record<Id, Fiche>>);
const occurrence = (m: Modele, id: Id): Occurrence | undefined => m.racine.occurrences[id];
const lucarnesDe = (o: Origine) => (o.famille === "toitures" ? ((o.fiche as Toiture).lucarnes ?? []) : []);
/** Signature écrite à la pose, avant tout déplacement : les cotes de la fiche sont alors celles de la définition. */
const TRANSFORMATION = /\|T[^|]*\|/;
const poseeSurPlace = (signature: string): boolean => TRANSFORMATION.exec(signature)?.[0].replace(/-0(?=[,|])/g, "0") === "|T10000,0,0,0,0,10000,0,0,0,0,10000,0,0,0,0,10000|";

/** Occurrences qui appartiennent déjà à une fiche. */
function occurrencesFichees(m: Modele): Set<Id> {
  const s = new Set<Id>();
  for (const f of FAMILLES) for (const x of table(m, f)) {
    s.add(x.occurrence);
    for (const l of (x as unknown as Partial<Toiture>).lucarnes ?? []) s.add(l.occurrence);
  }
  for (const g of Object.values(m.annotations?.menuiseriesGenerees ?? {})) s.add(g.occurrence);
  return s;
}

/** Ce qu'une fiche dit de l'ouvrage, sans ce qui n'appartient qu'à lui : deux originaux qui diffèrent ici se contredisent. */
function contenuFiche({ famille, fiche, niveau }: Origine): string {
  const { id: _i, occurrence: _o, signature: _s, bouclesOrientees: _b, escaliersTremies: _t, ...reste } = fiche as Fiche & Partial<Escalier> & Partial<Dalle>;
  const { baies, lucarnes, ...cotes } = reste as { baies?: readonly BaieMur[]; lucarnes?: Toiture["lucarnes"] };
  return JSON.stringify([famille, niveau, cotes, (baies ?? []).map(({ id: _x, repere: _r, menuiserie: _m, ...b }) => b), (lucarnes ?? []).map(({ occurrence: _x, signature: _y, ...l }) => l)]);
}

/** Originaux possibles, par définition : ceux du dessin et, après une coupe, ceux du presse-papiers. */
function originaux(apres: Modele, coupe: Modele | null, voulues: ReadonlySet<Id>): Map<Id, Origine[]> {
  const r = new Map<Id, Origine[]>();
  for (const m of coupe ? [apres, coupe] : [apres]) for (const famille of FAMILLES) for (const fiche of table(m, famille)) {
    const o = occurrence(m, fiche.occurrence);
    if (!o || !voulues.has(o.definition) || (m === coupe && occurrence(apres, o.id))) continue;
    r.set(o.definition, [...(r.get(o.definition) ?? []), { famille, fiche, niveau: o.niveau }]);
  }
  return r;
}

const plan = (T: Matrice4, p: Vec3): Vec3 => ({ ...appliquer(T, p), z: p.z });
/** Déplacement de la copie depuis l'endroit où la fiche situe l'ouvrage ; `null` : ce n'est pas un déplacement dans le plan. */
function deplacement(m: Modele, { famille, fiche }: Origine, o: Occurrence): Matrice4 | null {
  let T = o.transformation;
  if (famille === "escaliersV2") {
    const { depart, xM, yM, angleRad } = (fiche as ObjetEscalierV2).pose, z = niveauFini(m.annotations?.niveaux?.[depart]);
    if (z === null) return null;
    const depuis = inverserMatrice(composer(translation({ x: xM, y: yM, z }), rotation({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, angleRad)));
    if (!depuis) return null;
    T = composer(T, depuis);
  }
  return deplacementPlan(T) && Math.abs(T[11]!) <= 1e-9 ? T : null;
}
const angle = (T: Matrice4): number => Math.atan2(T[4]!, T[0]!);

/** La fiche au nouvel endroit ; `null` : elle dépend d'un autre objet, elle ne se recopie pas. */
function deplacer({ famille, fiche }: Origine, T: Matrice4): object | null {
  const p = (x: Vec3) => plan(T, x);
  switch (famille) {
    case "murs": {
      const w = fiche as Mur;
      return w.profilToiture ? null : { axe: w.axe.map(p) };
    }
    case "dalles": return { contour: (fiche as unknown as Dalle).contour.map(p), tremies: (fiche as unknown as Dalle).tremies.map((t) => t.map(p)) };
    case "toitures": {
      const t = fiche as unknown as Toiture;
      const centre = ({ x, y }: { x: number; y: number }) => { const q = p({ x, y, z: 0 }); return { x: q.x, y: q.y }; };
      return { contour: t.contour.map(p), ...(t.lucarnes ? { lucarnes: t.lucarnes.map((l) => ({ ...l, centre: centre(l.centre) })) } : {}) };
    }
    case "escaliers": return { a: p((fiche as Escalier).a), b: p((fiche as Escalier).b) };
    case "gardeCorps": {
      const c: SourceChemin = (fiche as GardeCorps).chemin;
      return c.genre === "trace" || c.genre === "rive" ? { chemin: { ...c, points: c.points.map(p) } } : null;
    }
    case "rampes": return { points: (fiche as unknown as Rampe).points.map(p) };
    case "escaliersV2": {
      const e = fiche as ObjetEscalierV2;
      if (e.liaison || e.gardeEtude) return null;
      const q = p({ x: e.pose.xM, y: e.pose.yM, z: 0 });
      return { pose: { ...e.pose, xM: q.x, yM: q.y, angleRad: e.pose.angleRad + angle(T) } };
    }
  }
}

type FaceMonde = { readonly centre: Vec3; readonly boucles: readonly (readonly Vec3[])[] };
function facesMonde(m: Modele, id: Id): FaceMonde[] {
  const r: FaceMonde[] = [];
  const visiter = (o: Occurrence, parent: Matrice4 | null, profondeur: number): void => {
    const d = m.definitions[o.definition];
    if (!d || profondeur > 32) return;
    const T = parent ? composer(parent, o.transformation) : o.transformation;
    for (const f of Object.values(d.contenu.faces)) {
      const { exterieur, trous } = positionsFace(d.contenu, f);
      const boucles = [exterieur, ...trous].map((b) => b.map((q) => appliquer(T, q)));
      const e = boucles[0]!, n = e.length;
      r.push({ boucles, centre: { x: e.reduce((s, q) => s + q.x, 0) / n, y: e.reduce((s, q) => s + q.y, 0) / n, z: e.reduce((s, q) => s + q.z, 0) / n } });
    }
    for (const x of Object.values(d.contenu.occurrences)) visiter(x, T, profondeur + 1);
  };
  const o = occurrence(m, id);
  if (o) visiter(o, null, 0);
  return r;
}

const TOLERANCE = 1e-5;
const proches = (a: Vec3, b: Vec3): boolean => Math.abs(a.x - b.x) <= TOLERANCE && Math.abs(a.y - b.y) <= TOLERANCE && Math.abs(a.z - b.z) <= TOLERANCE;
/** Même contour, où qu'il commence et dans quelque sens qu'il tourne. */
function memeBoucle(a: readonly Vec3[], b: readonly Vec3[]): boolean {
  const n = a.length;
  if (n !== b.length) return false;
  for (let k = 0; k < n; k++) if (proches(a[0]!, b[k]!) && [1, -1].some((s) => a.every((p, i) => proches(p, b[(((k + s * i) % n) + n) % n]!)))) return true;
  return false;
}

/** Deux objets montrent-ils exactement les mêmes faces, au même endroit ? */
export function memesFaces(m: Modele, a: readonly Id[], n: Modele, b: readonly Id[]): boolean {
  const fa = a.flatMap((x) => facesMonde(m, x)), fb = b.flatMap((x) => facesMonde(n, x));
  if (!fa.length || fa.length !== fb.length) return false;
  const PAS = 1e-3, cases = new Map<string, FaceMonde[]>();
  const rang = (v: number) => Math.floor(v / PAS);
  for (const f of fb) {
    const cle = `${rang(f.centre.x)},${rang(f.centre.y)},${rang(f.centre.z)}`;
    cases.set(cle, [...(cases.get(cle) ?? []), f]);
  }
  const meme = (f: FaceMonde, g: FaceMonde) => {
    if (f.boucles.length !== g.boucles.length || !memeBoucle(f.boucles[0]!, g.boucles[0]!)) return false;
    const restes = g.boucles.slice(1);
    return f.boucles.slice(1).every((t) => { const i = restes.findIndex((u) => memeBoucle(t, u)); if (i < 0) return false; restes.splice(i, 1); return true; });
  };
  return fa.every((f) => {
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const c = cases.get(`${rang(f.centre.x) + x},${rang(f.centre.y) + y},${rang(f.centre.z) + z}`);
      const i = c?.findIndex((g) => meme(f, g)) ?? -1;
      if (c && i >= 0) { c.splice(i, 1); return true; }
    }
    return false;
  });
}

interface Copie { readonly o: Occurrence; readonly origine: Origine; readonly lucarnes: readonly Id[]; readonly peinte: boolean; readonly cotes: object }

/** Les copies prouvées parmi les objets nouveaux. */
function copiesProuvees(apres: Modele, coupe: Modele | null, nouveaux: readonly Occurrence[]): Copie[] {
  const sources = originaux(apres, coupe, new Set(nouveaux.map((o) => o.definition)));
  if (!sources.size) return [];
  const r: Copie[] = [], prises = new Set<Id>();
  for (const o of nouveaux) {
    const s = signatureGroupe(apres, o.id);
    const possibles = (sources.get(o.definition) ?? []).filter((x) => x.niveau === o.niveau && (x.famille === "escaliersV2"
      ? piecesEscalierV2Conservees(apres, x.fiche as ObjetEscalierV2, o)
      : s !== null && poseeSurPlace(x.fiche.signature) && formeSignee(s) === formeSignee(x.fiche.signature)));
    const origine = possibles[0];
    if (!origine || new Set(possibles.map(contenuFiche)).size > 1) continue;
    const T = deplacement(apres, origine, o);
    const cotes = T && deplacer(origine, T);
    if (!cotes) continue;
    // Une toiture ne se copie pas sans ses lucarnes : chacune doit avoir la sienne, au même endroit.
    const modele = coupe && !occurrence(apres, origine.fiche.occurrence) ? coupe : apres;
    const lucarnes = lucarnesDe(origine).map((l) => {
      const d = occurrence(modele, l.occurrence)?.definition;
      return nouveaux.find((x) => x.definition === d && !prises.has(x.id) && x.transformation.every((v, i) => Math.abs(v - o.transformation[i]!) <= 1e-9)
        && poseeSurPlace(l.signature) && formeSignee(signatureGroupe(apres, x.id) ?? "") === formeSignee(l.signature))?.id;
    });
    if (lucarnes.some((l) => l === undefined)) continue;
    lucarnes.forEach((l) => prises.add(l!));
    const intacte = (posee: string, id: Id) => sansTransformation(posee) === sansTransformation(signatureGroupe(apres, id) ?? "");
    const peinte = origine.famille !== "escaliersV2" && !(intacte(origine.fiche.signature, o.id) && lucarnesDe(origine).every((l, i) => intacte(l.signature, lucarnes[i]!)));
    r.push({ o, origine, lucarnes: lucarnes as Id[], peinte, cotes });
  }
  return r;
}

/**
 * Poids (octets) au-delà duquel les copies restent des formes : une Planche s'enregistre jusqu'à 8 Mo, et chaque copie avec
 * fiche a sa propre géométrie alors que les formes copiées partagent celle de l'original.
 */
export const POIDS_MAX_COPIES = 7_000_000;
/** En dessous, le dessin n'est pas pesé : une copie ordinaire n'attend rien. */
const POIDS_NEGLIGEABLE = 200_000;
/** Une géométrie reconstruite à sa place s'écrit avec plus de décimales que l'original (mesuré : 1,3 à 1,5 fois). */
const PLACE = 1.5;

function peser(apres: Modele, coupe: Modele | null, nouveaux: readonly Occurrence[]): CopiesTropLourdes | null {
  const definitions = originaux(apres, coupe, new Set(nouveaux.map((o) => o.definition)));
  if (!definitions.size) return null;
  const poids = new Map<Id, number>();
  const pese = (id: Id): number => {
    const connu = poids.get(id), d = apres.definitions[id];
    if (connu !== undefined || !d) return connu ?? 0;
    poids.set(id, 0);
    const p = JSON.stringify(d).length + Object.values(d.contenu.occurrences).reduce((s, o) => s + pese(o.definition), 0);
    poids.set(id, p);
    return p;
  };
  const menuiseries = new Set(Object.values(apres.annotations?.menuiseriesGenerees ?? {}).flatMap((g) => occurrence(apres, g.occurrence)?.definition ?? []));
  // Un même objet revient une fois par copie.
  const fois = new Map<Id, number>();
  let ajout = 0;
  for (const o of nouveaux) {
    if (definitions.has(o.definition)) fois.set(o.definition, (fois.get(o.definition) ?? 0) + 1);
    else if (!menuiseries.has(o.definition)) continue;
    ajout += pese(o.definition) * PLACE;
  }
  if (ajout <= POIDS_NEGLIGEABLE) return null;
  const reste = POIDS_MAX_COPIES - JSON.stringify(apres).length, copies = Math.max(0, ...fois.values());
  return ajout <= reste ? null : { copies, possibles: Math.max(0, Math.floor((reste / ajout) * copies)) };
}

const nouveauxObjets = (avant: Modele, apres: Modele): Occurrence[] => {
  const fichees = occurrencesFichees(apres);
  return Object.values(apres.racine.occurrences).filter((o) => !occurrence(avant, o.id) && !fichees.has(o.id));
};
/** À demander avant d'appliquer une opération : ses copies garderaient-elles leur fiche ? `null` : oui, ou il n'y en a pas. */
export function copiesTropLourdes(avant: Modele, apres: Modele, coupe: Modele | null = null): CopiesTropLourdes | null {
  const nouveaux = nouveauxObjets(avant, apres);
  return nouveaux.length ? peser(apres, coupe, nouveaux) : null;
}

/** Baies au numéro suivant de leur genre ; ni leur repère saisi ni leur menuiserie ne se recopient. */
function numeroteurDeBaies(m: Modele): (b: BaieMur) => BaieMur {
  const derniers = new Map<string, number>();
  for (const w of Object.values(m.annotations?.murs ?? {})) for (const b of w.baies ?? []) {
    const lu = /^([A-Z]+)(\d+)$/.exec(b.id);
    if (lu) derniers.set(lu[1]!, Math.max(derniers.get(lu[1]!) ?? 0, Number(lu[2])));
  }
  return ({ id: _i, repere: _r, menuiserie: _m, ...b }) => {
    const p = PREFIXES_BAIE[b.genre], n = (derniers.get(p) ?? 0) + 1;
    derniers.set(p, n);
    return { ...b, id: `${p}${n}` };
  };
}

const LETTRES: Readonly<Record<Famille, string>> = { murs: "w", dalles: "s", toitures: "t", escaliers: "e", escaliersV2: "e", gardeCorps: "k", rampes: "r" };

/** Reconstruit la copie d'après sa fiche, à sa place ; `null` : la Planche ne referait pas exactement ces faces. */
function refaire(m: Modele, { o, origine, lucarnes, cotes }: Copie): { modele: Modele; occurrences: readonly (readonly [Id, Id])[] } | null {
  const { famille } = origine, de = [o.id, ...lucarnes], fiche = { ...origine.fiche, ...cotes } as unknown;
  const sans = effacerEntites(m, de).modele, niveau = (o.niveau && m.annotations?.niveaux?.[o.niveau]) || null;
  // Dalle et toiture se posent depuis l'altitude brute du niveau : le décalage s'y ajoute.
  const brut = (contour: readonly Vec3[], decalage: number) => contour.map((q) => ({ ...q, z: niveau ? niveau.altitude : q.z - decalage }));
  const poser = () => {
    switch (famille) {
      case "dalles": { const d = fiche as Dalle; return poserDalle(sans, brut(d.contour, d.decalage), d.tremies.map((t) => brut(t, d.decalage)), d, niveau); }
      case "toitures": { const t = fiche as Toiture; return poserToitureAvec(sans, brut(t.contour, t.decalage), t, niveau, t.egout, t.lucarnes ?? []); }
      case "escaliers": { const e = fiche as Escalier; return poserEscalier(sans, e.a, e.b, e); }
      case "escaliersV2": { const e = fiche as ObjetEscalierV2; return poserObjetEscalierV2(sans, e.parametres, e.pose, e.version, e.sourceCourbe); }
      case "gardeCorps": { const g = fiche as GardeCorps; return poserGardeCorps(sans, g.chemin, g, o.niveau ?? null); }
      case "rampes": { const r = fiche as Rampe; return poserRampe(sans, r.points, r); }
      case "murs": return null;
    }
  };
  const r = poser();
  if (!r?.ok) return null;
  const posee = (r.modele.annotations![famille] as unknown as Readonly<Record<Id, Fiche>>)[r.id]!;
  const vers = [posee.occurrence, ...lucarnesDe({ ...origine, fiche: posee }).map((l) => l.occurrence)];
  if (vers.length !== de.length || !memesFaces(m, de, r.modele, vers)) return null;
  const modele = de.reduce((n, id, i) => reprendreAttributs(n, vers[i]!, occurrence(m, id), m.definitions[occurrence(m, id)!.definition]), r.modele);
  return { modele, occurrences: de.map((x, i) => [x, vers[i]!] as const) };
}

/** Ni étage lié, ni identité IFC, ni repère de l'original. */
const identiteNeuve = (o: Occurrence): Occurrence => ({ ...attributsCopiables(o), id: o.id, transformation: o.transformation, ...(o.niveau ? { niveau: o.niveau } : {}) });

const VOISIN = "d-voisin";
/**
 * Établi : chaque copie se reconstruit à part, dans un dessin réduit à elle et à ses voisins, puis tout rejoint le dessin
 * en une fois. Le noyau relit le dessin entier à chaque opération : un réseau de 500 copies ne serait pas praticable.
 */
/** Balises sans leur verrou : il protège l'ouvrage du dessin, pas la copie qu'on refait à part. */
const balisesLibres = (balises: Annotations["balises"] = {}): Annotations["balises"] =>
  Object.fromEntries(Object.entries(balises).map(([id, { verrouillee: _v, ...b }]) => [id, b]));

class Etabli {
  private prochain: number;
  private readonly retires = new Set<Id>();
  private readonly occurrences: Record<Id, Occurrence> = {};
  private readonly definitions: Record<Id, Definition> = {};
  private readonly mursReplaces = new Map<Id, Id>();
  /** Définitions quittées par un objet peint : effacées si plus rien ne les montre. */
  private readonly quittees = new Set<Id>();
  private readonly fiches: [Famille | "menuiseriesGenerees", Id, object | null][] = [];
  constructor(private readonly m: Modele) { this.prochain = m.prochainId; }

  occurrence(id: Id): Occurrence | undefined { return this.occurrences[id] ?? (this.retires.has(id) ? undefined : occurrence(this.m, id)); }
  nouvelId(prefixe: string): Id { return `${prefixe}${this.prochain++}`; }
  fiche(famille: Famille | "menuiseriesGenerees", id: Id, x: object | null): void { this.fiches.push([famille, id, x]); }
  avancer(r: Modele): void { this.prochain = Math.max(this.prochain, r.prochainId); }
  murRemplace(ancien: Id, nouveau: Id): void { this.mursReplaces.set(ancien, nouveau); }

  /**
   * Un ouvrage peint garde ses faces : son groupe reçoit sa propre définition, écrite à sa place, sans déplacement. Rend la
   * signature qu'il aura une fois dépeint, comme s'il venait d'être posé là (la pose ne peint aucune face).
   */
  fixer(o: Occurrence): string {
    const { verrouille, ...libre } = o, double = "o-double";
    // Un second exemplaire dans le dessin réduit : la définition de l'original n'est jamais touchée.
    const seul = rendreUnique(this.reduit([libre, { ...libre, id: double }]), o.id).modele, c = seul.definitions[occurrence(seul, o.id)!.definition]!.contenu;
    const m = transformer(seul, [...Object.keys(c.faces), ...Object.keys(c.aretes), ...Object.keys(c.occurrences)], o.transformation, { dans: o.id }).modele;
    const pose = { ...m, racine: { ...m.racine, occurrences: { [o.id]: { ...occurrence(m, o.id)!, transformation: IDENTITE, ...(verrouille ? { verrouille } : {}) } } } };
    this.quittees.add(o.definition);
    this.reprendre(pose, [], [o.id]);
    return geometrieSeule(signatureGroupe(pose, o.id)!);
  }

  /** Dessin réduit aux objets donnés, avec les niveaux et matières du projet. D'un mur voisin, seule la fiche est lue : son groupe est vide. */
  reduit(objets: readonly Occurrence[], murs: readonly Mur[] = [], voisins: readonly Mur[] = []): Modele {
    const definitions: Record<Id, Definition> = voisins.length ? { [VOISIN]: { id: VOISIN, nom: "", genre: "groupe", contenu: { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: {} } } } : {};
    const prendre = (id: Id): void => {
      const d = this.definitions[id] ?? this.m.definitions[id];
      if (!d || definitions[id]) return;
      definitions[id] = d;
      for (const x of Object.values(d.contenu.occurrences)) prendre(x.definition);
    };
    for (const o of objets) prendre(o.definition);
    const { niveaux, materiaux, balises, typesMurs, reglages, classementMetre } = this.m.annotations ?? ANNOTATIONS_VIDES;
    return {
      racine: { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: Object.fromEntries([...objets, ...voisins.map((w): Occurrence => ({ id: w.occurrence, definition: VOISIN, transformation: IDENTITE }))].map((o) => [o.id, o])) },
      definitions, prochainId: this.prochain,
      annotations: { ...ANNOTATIONS_VIDES, materiaux: materiaux ?? {}, balises: balisesLibres(balises), ...(niveaux ? { niveaux } : {}), ...(typesMurs ? { typesMurs } : {}), ...(reglages ? { reglages } : {}), ...(classementMetre ? { classementMetre } : {}), ...(murs.length ? { murs: Object.fromEntries([...murs, ...voisins].map((w) => [w.id, w])) } : {}) },
    };
  }

  /** Reprend d'un dessin réduit les objets reconstruits, à la place des anciens. */
  reprendre(r: Modele, anciens: readonly Id[], nouveaux: readonly Id[]): void {
    this.avancer(r);
    for (const id of anciens) { this.retires.add(id); delete this.occurrences[id]; }
    const prendre = (id: Id): void => {
      const d = r.definitions[id]!;
      if (this.definitions[id]) return;
      this.definitions[id] = d;
      for (const x of Object.values(d.contenu.occurrences)) prendre(x.definition);
    };
    for (const id of nouveaux) { const o = r.racine.occurrences[id]!; this.occurrences[id] = o; prendre(o.definition); }
  }

  /** Retire les groupes remplacés, même sous une balise verrouillée : ce sont ceux de la copie. */
  private effacer(m: Modele, ids: readonly Id[]): Modele {
    const a = m.annotations;
    if (!a || !Object.values(a.balises).some((b) => b.verrouillee)) return effacerEntites(m, ids).modele;
    const r = effacerEntites({ ...m, annotations: { ...a, balises: balisesLibres(a.balises) } }, ids).modele;
    return { ...r, annotations: { ...r.annotations!, balises: a.balises } };
  }

  /** Le dessin avec tout ce qui a été refait. */
  rendre(): Modele {
    const retires = [...this.retires].filter((id) => occurrence(this.m, id));
    // Les fiches d'abord : un ouvrage reconstruit garde la sienne quand son ancien groupe est effacé.
    const ecrit = modifierAnnotations(this.m, (a) => {
      for (const [ancien, nouveau] of this.mursReplaces) reporterClassementOccurrence(a, this.m, ancien, nouveau);
      for (const [famille, id, x] of this.fiches) {
        const t = a[famille] as unknown as Record<Id, object>;
        if (x) t[id] = x; else delete t[id];
      }
    }).modele;
    const pose: Modele = {
      ...ecrit, prochainId: Math.max(ecrit.prochainId, this.prochain),
      racine: { ...ecrit.racine, occurrences: { ...ecrit.racine.occurrences, ...this.occurrences } },
      definitions: { ...ecrit.definitions, ...this.definitions },
    };
    const net = retires.length ? this.effacer(pose, retires) : pose;
    if (!this.quittees.size) return net;
    const montrees = new Set([net.racine, ...Object.values(net.definitions).map((d) => d.contenu)].flatMap((c) => Object.values(c.occurrences).map((o) => o.definition)));
    return { ...net, definitions: Object.fromEntries(Object.entries(net.definitions).filter(([id]) => montrees.has(id) || !this.quittees.has(id))) };
  }
}

/** Marge (m) autour des axes : deux murs ne se raccordent que si leurs axes se touchent (bout à bout, en T ou en croix). */
const PORTEE = 0.1;
/** Côté (m) des cases où les murs sont rangés. */
const CASE = 10;
/** Murs rangés par lieu : seuls ceux dont les axes peuvent se toucher sont lus, sinon mille copies se liraient un million de fois. */
export class Voisinage {
  private readonly cases = new Map<string, number[]>();
  constructor(private readonly murs: readonly Mur[]) {
    murs.forEach((w, rang) => { for (const c of Voisinage.lieux(w)) { const l = this.cases.get(c); if (l) l.push(rang); else this.cases.set(c, [rang]); } });
  }
  private static boite(w: Mur) { const x = w.axe.map((p) => p.x), y = w.axe.map((p) => p.y); return [Math.min(...x) - PORTEE, Math.min(...y) - PORTEE, Math.max(...x) + PORTEE, Math.max(...y) + PORTEE] as const; }
  private static lieux(w: Mur): string[] {
    const [ax, ay, bx, by] = Voisinage.boite(w).map((v) => Math.floor(v / CASE)) as [number, number, number, number], r: string[] = [];
    for (let x = ax; x <= bx; x++) for (let y = ay; y <= by; y++) r.push(`${x},${y}`);
    return r;
  }
  /** Dans l'ordre du dessin : les raccords en dépendent. */
  de(w: Mur): Mur[] {
    const [ax, ay, bx, by] = Voisinage.boite(w), rangs = new Set(Voisinage.lieux(w).flatMap((c) => this.cases.get(c) ?? []));
    return [...rangs].sort((a, b) => a - b).map((r) => this.murs[r]!).filter((x) => {
      const [cx, cy, dx, dy] = Voisinage.boite(x);
      return x.id !== w.id && ax <= dx && cx <= bx && ay <= dy && cy <= by;
    });
  }
}
const cleEmpreinte = (w: Mur, voisins: readonly Mur[]): string => { const e = empreinteMur(w, voisins); return JSON.stringify([e.boucles, e.couches, e.erreur]); };

/**
 * À appeler après chaque opération, dans le même pas d'historique : `avant` est le dessin d'avant l'opération, `coupe` celui
 * du presse-papiers. Donne leur fiche aux copies prouvées, puis fait suivre les murs déplacés (et ces copies avec eux).
 */
export function suivreCopiesEtMurs(avant: Modele, apres: Modele, coupe: Modele | null = null): SuiviCopies {
  const nouveaux = nouveauxObjets(avant, apres), tropLourd = nouveaux.length ? peser(apres, coupe, nouveaux) : null;
  // Toutes ou aucune : une copie n'est jamais faite à moitié.
  if (tropLourd) return { ...suivreMursDeplacesAvecOccurrences(apres), tropLourd };
  const suivi = donnerFiches(apres, coupe, nouveaux), sansFiche = nouveaux.length ? copiesSansFiche(apres, coupe, nouveaux, suivi) : 0;
  return sansFiche ? { ...suivi, sansFiche } : suivi;
}

/** Une copie partage encore l'objet de son original : elle est comptée si lui avait une fiche et si elle n'en a pas. Un étage lié suit son étage, sans fiche à lui. */
function copiesSansFiche(apres: Modele, coupe: Modele | null, nouveaux: readonly Occurrence[], suivi: SuiviCopies): number {
  const sources = originaux(apres, coupe, new Set(nouveaux.map((o) => o.definition))), fichees = occurrencesFichees(suivi.modele);
  return nouveaux.filter((o) => sources.has(o.definition) && !o.copieDe && !fichees.has(suivi.occurrences[o.id] ?? o.id)).length;
}

function donnerFiches(apres: Modele, coupe: Modele | null, nouveaux: readonly Occurrence[]): SuiviCopies {
  const copies = nouveaux.length ? copiesProuvees(apres, coupe, nouveaux) : [];
  if (!copies.length) return suivreMursDeplacesAvecOccurrences(apres);
  const occurrences: Record<Id, Id> = {};
  const etabli = new Etabli(apres), neuve = numeroteurDeBaies(apres), murVrai = preuveDesMurs(apres, coupe);
  const aRefaire: MurCopie[] = [], peints: Mur[] = [];
  // Dans l'ordre des fiches d'origine : au croisement de deux murs, le plus ancien passe, dans la copie aussi.
  const rang = (c: Copie) => c.origine.fiche.id;
  for (const copie of [...copies].sort((a, b) => rang(a).localeCompare(rang(b), "fr", { numeric: true }))) {
    const { o, origine, lucarnes, peinte, cotes } = copie, { famille, fiche } = origine, objets = [o, ...lucarnes.map((l) => occurrence(apres, l)!)];
    if (famille === "murs") {
      if (!murVrai(fiche as Mur)) continue;
    } else {
      const reduit = etabli.reduit(objets.map(identiteNeuve)), r = refaire(reduit, copie);
      if (!r) continue;
      if (!peinte) {
        const vers = r.occurrences.map(([, y]) => y), f = Object.values((r.modele.annotations![famille] ?? {}) as unknown as Record<Id, Fiche>)[0]!;
        etabli.reprendre(r.modele, objets.map((x) => x.id), vers);
        etabli.fiche(famille, f.id, f);
        for (const [x, y] of r.occurrences) occurrences[x] = y;
        continue;
      }
    }
    // Un mur se reconstruit plus bas, avec ses raccords ; un ouvrage peint garde ses faces et reste « repris à la main ».
    const murAFaire = famille === "murs" && !peinte;
    const signer = (id: Id): string => (murAFaire ? "" : etabli.fixer(identiteNeuve(occurrence(apres, id)!)));
    const { escaliersTremies: _t, type, ...commun } = { ...fiche, ...cotes } as Fiche & Partial<Dalle> & Partial<Mur> & Partial<Toiture>;
    const baies = new Map<Id, Id>(), id = etabli.nouvelId(LETTRES[famille]);
    const neuf = {
      ...commun, id, occurrence: o.id, signature: signer(o.id),
      ...(type && (famille !== "murs" || apres.annotations?.typesMurs?.[type as Id]) ? { type } : {}),
      ...(commun.lucarnes ? { lucarnes: commun.lucarnes.map((l, i) => ({ ...l, occurrence: lucarnes[i]!, signature: signer(lucarnes[i]!) })) } : {}),
      ...(commun.baies ? { baies: commun.baies.map((b) => { const n = neuve(b); baies.set(b.id, n.id); return n; }) } : {}),
    };
    if (murAFaire) aRefaire.push({ copie, mur: neuf as unknown as Mur, baies });
    else {
      etabli.fiche(famille, id, neuf);
      if (famille === "murs") peints.push(neuf as unknown as Mur);
    }
  }
  const sousToiture = aRefaire.length + peints.length ? refaireMurs(apres, etabli, aRefaire, peints, coupe, nouveaux, occurrences) : [];
  const suivi = suivreMursDeplacesAvecOccurrences(sousToiture.reduce(regenerer, etabli.rendre()));
  for (const [x, y] of Object.entries(occurrences)) if (suivi.occurrences[y]) occurrences[x] = suivi.occurrences[y]!;
  return { modele: suivi.modele, occurrences: { ...suivi.occurrences, ...occurrences } };
}

/** La fiche d'un mur dit-elle vrai ? Il est reconstruit à sa place, avec ses voisins, aux niveaux d'aujourd'hui, et ses faces comparées. */
function preuveDesMurs(apres: Modele, coupe: Modele | null): (w: Mur) => boolean {
  const faits = new Map<string, boolean>(), lieux = new Map<Modele, { readonly etabli: Etabli; readonly murs: Voisinage }>();
  return (w) => {
    const vu = faits.get(w.occurrence);
    if (vu !== undefined) return vu;
    const m = occurrence(apres, w.occurrence) || !coupe ? apres : coupe, o = identiteNeuve(occurrence(m, w.occurrence)!);
    let lieu = lieux.get(m);
    if (!lieu) lieux.set(m, lieu = { etabli: new Etabli({ ...m, annotations: { ...ANNOTATIONS_VIDES, ...apres.annotations } }), murs: new Voisinage(mursDuModele(m)) });
    const r = reconstruireMur(lieu.etabli.reduit([o], [w], lieu.murs.de(w)), w.id);
    const vrai = !!r && memesFaces(m, [w.occurrence], r, [r.annotations!.murs![w.id]!.occurrence]);
    faits.set(w.occurrence, vrai);
    return vrai;
  };
}

interface MurCopie { readonly copie: Copie; readonly mur: Mur; readonly baies: ReadonlyMap<Id, Id> }

/** Les murs `peints` ne se reconstruisent pas, mais les autres se raccordent à eux. Reconstruit les murs copiés avec leurs raccords, leurs menuiseries, puis les murs du dessin qu'ils touchent. Rend les murs sous toiture à relire. */
function refaireMurs(apres: Modele, etabli: Etabli, demandes: readonly MurCopie[], peints: readonly Mur[], coupe: Modele | null, nouveaux: readonly Occurrence[], occurrences: Record<Id, Id>): Id[] {
  const mursAvant = mursDuModele(apres);
  const construire = (w: Mur, voisins: readonly Mur[], o: Occurrence): Modele | null => {
    const r = reconstruireMur(etabli.reduit([o], [w], voisins), w.id);
    if (r) etabli.avancer(r);
    return r;
  };
  // Un mur qui ne tient pas à sa place n'est pas prouvé : il redevient une forme, et ses voisins sont relus sans lui.
  const faits = new Map<Id, { readonly cle: string; readonly r: Modele | null }>();
  let gardes = demandes, tous: Voisinage;
  for (;;) {
    tous = new Voisinage([...mursAvant, ...peints, ...gardes.map((x) => x.mur)]);
    for (const { copie, mur } of gardes) {
      const voisins = tous.de(mur), cle = cleEmpreinte(mur, voisins);
      if (faits.get(mur.id)?.cle !== cle) faits.set(mur.id, { cle, r: construire(mur, voisins, identiteNeuve(copie.o)) });
    }
    const tiennent = gardes.filter((x) => faits.get(x.mur.id)!.r);
    if (tiennent.length === gardes.length) break;
    gardes = tiennent;
  }
  for (const x of gardes) {
    const r = faits.get(x.mur.id)!.r!, mur = r.annotations!.murs![x.mur.id]!;
    etabli.reprendre(r, [x.copie.o.id], [mur.occurrence]);
    occurrences[x.copie.o.id] = mur.occurrence;
    etabli.fiche("murs", mur.id, refaireMenuiseries(apres, etabli, { ...x, mur }, coupe, nouveaux, occurrences));
  }
  const sousToiture: Id[] = [], copies = new Voisinage([...peints, ...gardes.map((x) => x.mur)]), anciens = new Voisinage(mursAvant);
  for (const w of mursAvant) {
    if (!copies.de(w).length) continue;
    const voisins = tous.de(w);
    if (cleEmpreinte(w, voisins) === cleEmpreinte(w, anciens.de(w)) || verrouMur(apres, w) || !murIntact(apres, w)) continue;
    if (w.profilToiture) { sousToiture.push(w.id); continue; }
    const r = construire(w, voisins, occurrence(apres, w.occurrence)!);
    if (!r) continue;
    const mur = r.annotations!.murs![w.id]!;
    etabli.reprendre(r, [w.occurrence], [mur.occurrence]);
    etabli.fiche("murs", w.id, mur);
    etabli.murRemplace(w.occurrence, mur.occurrence);
    occurrences[w.occurrence] = mur.occurrence;
  }
  return sousToiture;
}

/** Une menuiserie copiée avec son mur est refaite dans la baie du nouveau mur ; copiée seule, elle reste une forme. */
function refaireMenuiseries(apres: Modele, etabli: Etabli, { copie, mur, baies }: MurCopie, coupe: Modele | null, nouveaux: readonly Occurrence[], occurrences: Record<Id, Id>): Mur {
  let w = mur;
  const lire = (n: Modele | null, id: Id): { g: MenuiserieGeneree; d: Id } | null => {
    const g = n?.annotations?.menuiseriesGenerees?.[id], o = g && n ? occurrence(n, g.occurrence) : undefined;
    return g && o && menuiserieIntacte(n!, g) ? { g, d: o.definition } : null;
  };
  for (const b of (copie.origine.fiche as Mur).baies ?? []) {
    const lu = b.menuiserie ? (lire(apres, b.menuiserie) ?? lire(coupe, b.menuiserie)) : null;
    const o = lu && nouveaux.find((x) => x.definition === lu.d && etabli.occurrence(x.id) && x.transformation.every((v, i) => Math.abs(v - copie.o.transformation[i]!) <= 1e-9));
    if (!lu || !o || formeSignee(signatureGroupe(apres, o.id) ?? "") !== formeSignee(lu.g.signature)) continue;
    const { id: _i, mur: _m, baie: _b, empreinte: _e, occurrence: _o, signature: _s, ...p } = lu.g, neuf = identiteNeuve(o);
    const r = poserMenuiserie(etabli.reduit([etabli.occurrence(w.occurrence)!], [w]), w.id, baies.get(b.id)!, p);
    if (!r.ok) continue;
    const g = r.modele.annotations!.menuiseriesGenerees![r.id]!;
    if (!memesFaces(apres, [o.id], r.modele, [g.occurrence])) continue;
    etabli.reprendre({ ...r.modele, racine: { ...r.modele.racine, occurrences: { [g.occurrence]: avecAttributs(r.modele, g.occurrence, neuf) } } }, [o.id], [g.occurrence]);
    etabli.fiche("menuiseriesGenerees", g.id, g);
    occurrences[o.id] = g.occurrence;
    w = r.modele.annotations!.murs![w.id]!;
  }
  return w;
}
/** Nom, matière, balise et données de l'objet copié, sur l'objet reconstruit. */
const avecAttributs = (m: Modele, id: Id, ancienne: Occurrence): Occurrence => occurrence(reprendreAttributs(m, id, ancienne, undefined), id)!;
