/**
 * Variantes nommées de la Planche (cas 4, lot C1, étape 5 : D3-F3-027, « Mener des variantes nommées commutables dans une
 * même Planche » ; maquettes `c1-etape-5a-variantes.png` et `c1-etape-5b-comparer.png`, validées le 29.11.2026). Pur : ni
 * React, ni DOM.
 *
 * La base est commune à toutes les variantes. Une variante (`annotations.variantes`, préfixe « v ») porte ses entités
 * propres de la racine (objets, et géométrie libre créée pendant qu'elle est active) et les objets de la base qu'elle
 * masque. Une arête reprise par une face tracée ailleurs (base ou autre variante) devient commune. Au plus une variante est active ; aucune = la base seule. Une entité propre à une variante n'est rendue que
 * quand cette variante est active ; un objet masqué par la variante active n'est pas rendu. Ce qu'on dessine va dans la
 * variante active (`suivreVariante`, appelé après chaque opération) ; un objet de la base effacé pendant qu'une variante
 * est active est masqué par elle, jamais effacé de la base. « Recopier dans la variante » remplace un objet de la base par
 * une copie propre à la variante (l'original est masqué). « Retenir dans la base » verse la variante dans la base : ses
 * entités propres deviennent communes, les objets qu'elle masque sont effacés ; les autres variantes restent.
 *
 * Le comparatif (`comparerVariantes`) lit, pour la base et chaque variante, le modèle vu par elle (`modeleDeVariante`) avec
 * les fonctions des tableaux existants : aucun nouveau calcul, aucun classement.
 */
import type { Annotations, Local } from "./annotations.js";
import { CLE_CONTEXTE_SITE, masquageDe } from "./contexte-site.js";
import { type Id, type Modele, copier, definirDonneesOccurrence, ecrireRacineEtAnnotations, effacerEntites, modifierAnnotations, poserCalagesFaces, positionsFace, remplacerFaces, verrouillerOccurrences } from "./geometrie-libre.js";
import { locauxTries, numeroSuivant, tableauLocaux } from "./locaux.js";
import { MAX_AFFECTATIONS_METRE_CLASSE } from "./metre-classe.js";
import { longueurAxe, mursDuModele } from "./murs.js";
import { modeleDeVariante, varianteActive, variantesDuModele } from "./variantes-vue.js";

export * from "./variantes-vue.js";

export interface Variante {
  readonly id: Id;
  readonly nom: string;
  /** Entités de la racine propres à la variante (occurrences, faces, arêtes). */
  readonly propres: readonly Id[];
  /** Objets (occurrences) de la base masqués par la variante, et sols de la base où elle a déjà sa pièce. */
  readonly masques: readonly Id[];
  /** Variante active (au plus une). */
  readonly active?: true;
}

export const NOM_VARIANTE_MAX = 60;
/** Deux sols à la même cote (m), et surface commune (m²) à partir de laquelle ils occupent la même place. */
const EPS_NIVEAU_LOCAL = 1e-3;
const AIRE_COMMUNE_MIN = 1e-4;

export type ErreurVariante = "nom" | "nom-pris" | "absente" | "base" | "objet";
export type ResultatVariante = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurVariante };

const refus = (erreur: ErreurVariante): ResultatVariante => ({ ok: false, erreur });

/** Variante dont l'entité de la racine est propre, ou `null` (entité de la base). */
export function varianteDe(m: Modele, id: Id): Variante | null {
  return variantesDuModele(m).find((v) => v.propres.includes(id)) ?? null;
}

/** Retire des entités, même verrouillées : le contexte du site l'est, et une variante le masque ou en porte une copie. */
const retirer = (m: Modele, ids: readonly Id[]): Modele => {
  const tenus = ids.filter((id) => m.racine.occurrences[id]?.verrouille);
  return effacerEntites(tenus.length > 0 ? verrouillerOccurrences(m, tenus, false).modele : m, ids).modele;
};

/** Copies du contexte sans le bâti masqué (GEO-007) que porte la variante, et contextes entiers qu'elles remplacent. */
const masquagesDe = (m: Modele, v: Variante) => {
  const copies = v.propres.filter((id) => masquageDe(m, id));
  return { copies, sources: copies.map((id) => masquageDe(m, id)!.source), batiments: copies.reduce((n, id) => n + masquageDe(m, id)!.codes.length, 0) };
};

const nomValide = (nom: string): boolean => nom.trim() !== "" && nom.length <= NOM_VARIANTE_MAX;
const nomPris = (m: Modele, nom: string, sauf?: Id): boolean => variantesDuModele(m).some((v) => v.id !== sauf && v.nom.trim().toLocaleLowerCase("fr") === nom.trim().toLocaleLowerCase("fr"));

/** Nom proposé pour une nouvelle variante : « A », « B »… la première lettre libre (rien d'autre n'est supposé). */
export function nomSuivant(m: Modele): string {
  for (let k = 0; k < 26; k++) {
    const nom = String.fromCharCode(65 + k);
    if (!nomPris(m, nom)) return nom;
  }
  return String(variantesDuModele(m).length + 1);
}

/** Tables d'objets du bâtiment rattachées à une occurrence : recopiées avec l'objet. */
const TABLES_OBJETS = ["murs", "dalles", "toitures", "escaliers", "gardeCorps", "rampes"] as const;

/**
 * Copie en place des objets donnés (occurrences de la racine) : chaque copie reçoit son propre groupe et, s'il en a une,
 * l'annotation de l'objet du bâtiment (mur, dalle, toiture, escalier) recopiée sur la copie. Rend les copies dans l'ordre.
 */
function copierObjets(m: Modele, occurrences: readonly Id[]): { modele: Modele; copies: Id[] } | null {
  if (occurrences.length === 0) return { modele: m, copies: [] };
  // Les originaux sont donnés à la copie dans l'ordre de leurs identifiants : les copies naissent dans ce même ordre, ce
  // qui les apparie sans dépendre de l'ordre de la sélection.
  const num = (id: Id) => Number(id.replace(/\D/g, "")) || 0;
  const ordreOriginaux = [...occurrences].sort((a, b) => num(a) - num(b));
  // Un objet verrouillé se recopie aussi (le contexte du site l'est) : l'original et sa copie gardent leur verrou.
  const tenus = ordreOriginaux.filter((o) => m.racine.occurrences[o]?.verrouille);
  const r = copier(tenus.length > 0 ? verrouillerOccurrences(m, tenus, false).modele : m, ordreOriginaux, { x: 0, y: 0, z: 0 });
  const nouvelles = r.rapport.crees.filter((id) => r.modele.racine.occurrences[id] && !m.racine.occurrences[id]);
  if (nouvelles.length !== occurrences.length) return null;
  const triees = [...nouvelles].sort((a, b) => num(a) - num(b));
  const copieDe = new Map(ordreOriginaux.map((o, i) => [o, triees[i]!]));
  let modele = tenus.length > 0 ? verrouillerOccurrences(r.modele, [...tenus, ...tenus.map((o) => copieDe.get(o)!)], true).modele : r.modele;
  const an = modele.annotations;
  if (an && TABLES_OBJETS.some((k) => Object.values((an[k] ?? {}) as Record<Id, { occurrence: Id }>).some((e) => copieDe.has(e.occurrence)))) {
    modele = modifierAnnotations(modele, (a, nouvelId) => {
      for (const k of TABLES_OBJETS) {
        const table = a[k] as Record<Id, { id: Id; occurrence: Id; signature?: string }>;
        for (const e of Object.values(table)) {
          const copie = copieDe.get(e.occurrence);
          if (!copie) continue;
          const id = nouvelId(e.id.charAt(0));
          // Même contenu, même place : la signature de l'original vaut pour la copie, et un ouvrage modifié à la main le reste.
          table[id] = { ...e, id, occurrence: copie };
        }
      }
    }).modele;
  }
  return { modele, copies: occurrences.map((o) => copieDe.get(o)!) };
}

/** Locaux posés sur un sol propre à cette variante. */
const locauxPropres = (m: Modele, v: Variante): Local[] => {
  const propres = new Set(v.propres);
  return locauxTries(m).filter((l) => propres.has(l.face) && m.racine.faces[l.face]);
};

/** Copie en place des locaux donnés, chacun sur son propre sol (même matière, même balise) et avec le numéro suivant ; rend les sols copiés. */
function copierLocaux(m: Modele, locaux: readonly Local[]): { modele: Modele; faces: Id[] } | null {
  let modele = m;
  const faces: Id[] = [];
  for (const l of locaux) {
    const f = m.racine.faces[l.face]!;
    const p = positionsFace(m.racine, f);
    const r = remplacerFaces(modele, [], [{ boucles: [p.exterieur, ...p.trous], normale: f.normale, materiauRecto: f.materiauRecto, materiauVerso: f.materiauVerso, balise: f.balise, masquee: f.masquee }], []).modele;
    const face = Object.keys(r.racine.faces).filter((x) => !modele.racine.faces[x]);
    if (face.length !== 1) return null;
    const numero = numeroSuivant(r);
    modele = modifierAnnotations(f.calage ? poserCalagesFaces(r, new Map([[face[0]!, f.calage]])).modele : r, (a, nouvelId) => {
      const id = nouvelId("l");
      a.locaux[id] = { ...l, id, face: face[0]!, numero };
    }).modele;
    faces.push(face[0]!);
  }
  return { modele, faces };
}

/** Surface commune, en plan, de deux sols à la même cote (m²) ; 0 pour deux sols qui se touchent seulement. */
function surfaceCommune(m: Modele, a: Id, b: Id): number {
  const [pa, pb] = [a, b].map((id) => positionsFace(m.racine, m.racine.faces[id]!));
  if (Math.abs(pa!.exterieur[0]!.z - pb!.exterieur[0]!.z) > EPS_NIVEAU_LOCAL) return 0;
  const cotes = (p: ReturnType<typeof positionsFace>) => [p.exterieur, ...p.trous].flatMap((c) => c.map((s, i) => [s, c[(i + 1) % c.length]!] as const));
  const [ca, cb] = [cotes(pa!), cotes(pb!)];
  // Bandes horizontales entre deux sommets ou croisements : la largeur commune y varie en ligne droite, le milieu suffit.
  const ys = [...ca, ...cb].map(([s]) => s.y);
  for (const [p, q] of ca) for (const [r, s] of cb) {
    const d = (q.x - p.x) * (s.y - r.y) - (q.y - p.y) * (s.x - r.x);
    if (Math.abs(d) < 1e-12) continue;
    const t = ((r.x - p.x) * (s.y - r.y) - (r.y - p.y) * (s.x - r.x)) / d;
    if (t > 0 && t < 1) ys.push(p.y + t * (q.y - p.y));
  }
  ys.sort((x, y) => x - y);
  const coupes = (c: typeof ca, y: number) => c.flatMap(([p, q]) => (p.y > y) !== (q.y > y) ? [p.x + ((y - p.y) * (q.x - p.x)) / (q.y - p.y)] : []).sort((x, z) => x - z);
  let aire = 0;
  for (let i = 1; i < ys.length; i++) {
    const h = ys[i]! - ys[i - 1]!;
    if (h < 1e-9) continue;
    const y = (ys[i]! + ys[i - 1]!) / 2, xa = coupes(ca, y), xb = coupes(cb, y);
    for (let j = 1; j < xa.length; j += 2) for (let k = 1; k < xb.length; k += 2) aire += h * Math.max(0, Math.min(xa[j]!, xb[k]!) - Math.max(xa[j - 1]!, xb[k - 1]!));
  }
  return aire;
}

/**
 * Nouvelle variante depuis l'active (un pas) : elle reprend les objets masqués de l'active et une copie de ses objets
 * propres et de ses locaux (le reste de la géométrie libre de l'active n'est pas recopié : il se fondrait avec
 * l'original). Elle devient active.
 */
export function creerVariante(m: Modele, nom: string): ResultatVariante {
  if (!nomValide(nom)) return refus("nom");
  if (nomPris(m, nom)) return refus("nom-pris");
  const source = varianteActive(m);
  const objets = source ? source.propres.filter((id) => m.racine.occurrences[id]) : [];
  const o = copierObjets(m, objets);
  const c = o && copierLocaux(o.modele, source ? locauxPropres(m, source) : []);
  if (!o || !c) return refus("objet");
  // Un contexte propre à l'active, masqué par elle : la copie du groupe entier le remplace dans la nouvelle variante.
  const copieDe = new Map(objets.map((x, i) => [x, o.copies[i]!]));
  let depart = c.modele;
  for (const copie of o.copies) {
    const masquage = masquageDe(depart, copie), source = masquage && copieDe.get(masquage.source);
    if (source) depart = definirDonneesOccurrence(depart, copie, { [CLE_CONTEXTE_SITE]: { ...depart.racine.occurrences[copie]!.donnees![CLE_CONTEXTE_SITE] as object, masquage: { ...masquage, source } } }).modele;
  }
  let id = "";
  const modele = modifierAnnotations(depart, (a, nouvelId) => {
    id = nouvelId("v");
    for (const v of Object.values(a.variantes)) if (v.active) a.variantes[v.id] = { id: v.id, nom: v.nom, propres: v.propres, masques: v.masques };
    a.variantes[id] = { id, nom: nom.trim(), propres: [...o.copies, ...c.faces], masques: source ? source.masques.map((x) => copieDe.get(x) ?? x) : [], active: true };
  }).modele;
  return { ok: true, modele: partagerContours(m, modele), id };
}

/** Rend active la variante donnée, ou la base (`null`) : un pas d'annulation. */
export function activerVariante(m: Modele, id: Id | null): ResultatVariante {
  if (id !== null && !m.annotations?.variantes?.[id]) return refus("absente");
  if ((varianteActive(m)?.id ?? null) === id) return { ok: true, modele: m, id: id ?? "" };
  const modele = modifierAnnotations(m, (a) => {
    for (const v of Object.values(a.variantes)) {
      const { active: _a, ...reste } = v;
      a.variantes[v.id] = v.id === id ? { ...reste, active: true } : reste;
    }
  }).modele;
  return { ok: true, modele, id: id ?? "" };
}

export function renommerVariante(m: Modele, id: Id, nom: string): ResultatVariante {
  const v = m.annotations?.variantes?.[id];
  if (!v) return refus("absente");
  if (!nomValide(nom)) return refus("nom");
  if (nomPris(m, nom, id)) return refus("nom-pris");
  const modele = modifierAnnotations(m, (a) => {
    a.variantes[id] = { ...v, nom: nom.trim() };
  }).modele;
  return { ok: true, modele, id };
}

/** Efface des entités de la racine, avec les locaux posés sur les sols effacés : sinon ils resteraient en « contour ouvert ». */
function effacerAvecLocaux(m: Modele, ids: readonly Id[]): Modele {
  if (ids.length === 0) return m;
  const parties = new Set(ids);
  const locaux = locauxTries(m).filter((l) => parties.has(l.face));
  const sans = locaux.length > 0 ? modifierAnnotations(m, (a) => { for (const l of locaux) delete a.locaux[l.id]; }).modele : m;
  return retirer(sans, ids);
}

/** Supprime une variante et ses entités propres ; la base et les autres variantes ne changent pas. Active : la base revient. */
export function supprimerVariante(m: Modele, id: Id): ResultatVariante {
  const v = m.annotations?.variantes?.[id];
  if (!v) return refus("absente");
  const presentes = v.propres.filter((x) => m.racine.occurrences[x] || m.racine.faces[x] || m.racine.aretes[x]);
  const sans = effacerAvecLocaux(m, presentes);
  const modele = modifierAnnotations(sans, (a) => {
    delete a.variantes[id];
  }).modele;
  return { ok: true, modele, id };
}

/** Ce que « Retenir dans la base » ferait : entités ajoutées à la base, objets de la base effacés (aperçu avant accord). */
export function apercuRetenir(m: Modele, id: Id): { readonly ajoutees: number; readonly effaces: number; /** Bâtiments masqués par la variante, qui reviennent. */ readonly batiments: number } | null {
  const v = m.annotations?.variantes?.[id];
  if (!v) return null;
  const { copies, sources, batiments } = masquagesDe(m, v);
  const existe = (x: Id) => !!(m.racine.occurrences[x] || m.racine.faces[x] || m.racine.aretes[x]);
  return { ajoutees: v.propres.filter((x) => existe(x) && !copies.includes(x)).length, effaces: v.masques.filter((x) => (m.racine.occurrences[x] || m.racine.faces[x]) && !sources.includes(x)).length, batiments };
}

/**
 * Retenir dans la base (un pas, après aperçu et accord) : les entités propres de la variante deviennent communes, les
 * objets qu'elle masque sont effacés ; la variante disparaît, les autres restent (sans les objets effacés). Une autre
 * variante qui a déjà son local à la même place garde le sien : le local retenu y est masqué, jamais compté en double.
 * Le bâti du site qu'elle masquait n'est jamais effacé : le contexte entier revient (GEO-007).
 */
export function retenirVariante(m: Modele, id: Id): ResultatVariante {
  const v = m.annotations?.variantes?.[id];
  if (!v) return refus("absente");
  const { copies, sources } = masquagesDe(m, v);
  const effaces = v.masques.filter((x) => (m.racine.occurrences[x] || m.racine.faces[x]) && !sources.includes(x));
  const sans = effacerAvecLocaux(m, [...effaces, ...copies]);
  const parti = new Set(effaces);
  const retenus = locauxPropres(m, v).map((l) => l.face);
  const modele = modifierAnnotations(sans, (a) => {
    delete a.variantes[id];
    for (const autre of Object.values(a.variantes)) {
      const siens = locauxPropres(m, autre).map((l) => l.face);
      const doubles = retenus.filter((f) => siens.some((s) => surfaceCommune(m, f, s) > AIRE_COMMUNE_MIN));
      if (doubles.length > 0 || autre.masques.some((x) => parti.has(x))) a.variantes[autre.id] = { ...autre, masques: [...autre.masques.filter((x) => !parti.has(x)), ...doubles] };
    }
  }).modele;
  return { ok: true, modele, id };
}

/**
 * Recopier dans la variante active (un pas) : chaque objet de la base donné est masqué par la variante et remplacé par une
 * copie propre à elle, à modifier ensuite. Sans variante active, ou pour un objet qui n'est pas de la base : refus.
 */
export function recopierDansVariante(m: Modele, occurrences: readonly Id[]): ResultatVariante & { readonly copies?: readonly Id[] } {
  const v = varianteActive(m);
  if (!v) return refus("base");
  const objets = occurrences.filter((o) => m.racine.occurrences[o]);
  if (objets.length === 0 || objets.some((o) => varianteDe(m, o) !== null)) return refus("objet");
  const c = copierObjets(m, objets);
  if (!c) return refus("objet");
  const modele = modifierAnnotations(c.modele, (a) => {
    const cur = a.variantes[v.id]!;
    a.variantes[v.id] = { ...cur, propres: [...cur.propres, ...c.copies], masques: [...cur.masques, ...objets.filter((o) => !cur.masques.includes(o))] };
  }).modele;
  return { ok: true, modele, id: v.id, copies: c.copies };
}

const idsRacine = (m: Modele): Set<Id> => new Set([...Object.keys(m.racine.occurrences), ...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);

export class LimiteAffectationsMetreClasse extends RangeError {
  constructor() {
    super("La variante dépasserait la limite des affectations du métré classé.");
  }
}

/**
 * Après une opération (même pas d'historique) : avec une variante active, les entités nouvelles de la racine lui sont
 * propres ; un objet de la base effacé par l'opération revient, masqué par elle ; les entités propres qui ont disparu sont
 * oubliées. Sans variante active : seules les listes sont tenues à jour.
 */
export function suivreVariante(avant: Modele, apres: Modele): Modele {
  return partagerContours(avant, suivreListes(avant, apres));
}

/**
 * Le noyau n'a qu'une arête entre deux sommets : une face de la base tracée sur le contour d'une face de la variante A la
 * reprend. Propre à A, cette arête cacherait le contour dans la base, et la supprimer avec A effacerait la face de la base.
 * Seules les faces nouvelles comptent : une face de la base que A coupe ou perce reprend son contour quand A disparaît.
 */
function partagerContours(avant: Modele, m: Modele): Modele {
  const neuves = Object.values(m.racine.faces).filter((f) => !avant.racine.faces[f.id]);
  if (neuves.length === 0) return m;
  const vs = variantesDuModele(m).filter((v) => v.propres.some((x) => m.racine.aretes[x]));
  if (vs.length === 0) return m;
  const cle = (a: Id, b: Id) => (a < b ? `${a} ${b}` : `${b} ${a}`);
  const aretes = new Map<string, { id: Id; variante: Id }>();
  for (const v of vs) for (const id of v.propres) {
    const a = m.racine.aretes[id];
    if (a) aretes.set(cle(a.a, a.b), { id, variante: v.id });
  }
  const de = new Map(variantesDuModele(m).flatMap((v) => v.propres.filter((x) => m.racine.faces[x]).map((x) => [x, v.id] as const)));
  const communes = new Set<Id>();
  for (const f of neuves) for (const b of [f.exterieur, ...f.trous]) b.forEach((s, i) => {
    const a = aretes.get(cle(s, b[(i + 1) % b.length]!));
    if (a && a.variante !== de.get(f.id)) communes.add(a.id);
  });
  if (communes.size === 0) return m;
  return modifierAnnotations(m, (a) => {
    for (const v of Object.values(a.variantes)) if (v.propres.some((x) => communes.has(x))) a.variantes[v.id] = { ...v, propres: v.propres.filter((x) => !communes.has(x)) };
  }).modele;
}

function suivreListes(avant: Modele, apres: Modele): Modele {
  const vs = variantesDuModele(apres);
  if (vs.length === 0) return apres;
  const active = vs.find((v) => v.active) ?? null;
  const ids = idsRacine(apres);
  const anciens = idsRacine(avant);
  const nouveaux = active ? [...ids].filter((id) => !anciens.has(id)) : [];
  const propresAvant = new Set(variantesDuModele(avant).flatMap((v) => v.propres));
  const restaurer = active ? Object.values(avant.racine.occurrences).filter((o) => !apres.racine.occurrences[o.id] && !propresAvant.has(o.id) && avant.definitions[o.definition]) : [];
  const perimes = vs.some((v) => v.propres.some((x) => !ids.has(x)) || v.masques.some((x) => !ids.has(x) && !restaurer.some((o) => o.id === x)));
  if (nouveaux.length === 0 && restaurer.length === 0 && !perimes) return apres;
  // Un objet restauré retrouve ses définitions (et celles de son contenu) si l'effacement les a retirées.
  let base = apres;
  if (restaurer.length > 0) {
    const definitions: Record<Id, Modele["definitions"][Id]> = { ...apres.definitions };
    const pile = restaurer.map((o) => o.definition);
    while (pile.length > 0) {
      const d = pile.pop()!;
      if (definitions[d] || !avant.definitions[d]) continue;
      definitions[d] = avant.definitions[d]!;
      for (const enfant of Object.values(avant.definitions[d]!.contenu.occurrences)) pile.push(enfant.definition);
    }
    base = { ...apres, definitions };
  }
  // Un objet du bâtiment (mur, dalle, toiture, escalier) régénéré par l'opération change d'occurrence et son annotation
  // suit le remplaçant : la base retrouve son annotation d'avant, le remplaçant (propre à la variante) reçoit la sienne.
  const restaures = new Set(restaurer.map((o) => o.id));
  const reprises: { k: (typeof TABLES_OBJETS)[number]; avant: { id: Id; occurrence: Id }; apres: { id: Id; occurrence: Id } | null }[] = [];
  for (const k of TABLES_OBJETS) {
    const tAvant = (avant.annotations?.[k] ?? {}) as Readonly<Record<Id, { id: Id; occurrence: Id }>>;
    const tApres = (apres.annotations?.[k] ?? {}) as Readonly<Record<Id, { id: Id; occurrence: Id }>>;
    for (const e of Object.values(tAvant)) {
      if (!restaures.has(e.occurrence)) continue;
      const e2 = tApres[e.id] ?? null;
      if (!e2 || e2.occurrence !== e.occurrence) reprises.push({ k, avant: e, apres: e2 });
    }
  }
  const classement = apres.annotations?.classementMetre;
  let classementRetabli: typeof classement;
  if (classement && reprises.length) {
    const reprisesAvecRemplacant = new Set(reprises.filter(r => r.apres && ids.has(r.apres.occurrence)).map(r => r.avant.occurrence));
    const dejaClassees = new Set(classement.affectations.filter(({ chemin }) => chemin.length === 1).map(({ chemin }) => chemin[0]));
    const aRetablir = (avant.annotations?.classementMetre?.affectations ?? []).filter(({ chemin }) =>
      chemin.length === 1 && reprisesAvecRemplacant.has(chemin[0]!) && !dejaClassees.has(chemin[0]));
    if (classement.affectations.length + aRetablir.length > MAX_AFFECTATIONS_METRE_CLASSE) {
      throw new LimiteAffectationsMetreClasse();
    }
    if (aRetablir.length) {
      classementRetabli = Object.freeze({ ...classement, affectations: Object.freeze([...classement.affectations, ...aRetablir]) });
    }
  }
  return ecrireRacineEtAnnotations(base, (occurrences, a, nouvelId) => {
    for (const o of restaurer) occurrences.set(o.id, o);
    if (classementRetabli) a.classementMetre = classementRetabli;
    for (const r of reprises) {
      const table = a[r.k] as Record<Id, { id: Id; occurrence: Id }>;
      table[r.avant.id] = r.avant;
      if (r.apres && ids.has(r.apres.occurrence)) {
        const id = nouvelId(r.avant.id.charAt(0));
        table[id] = { ...r.apres, id };
      }
    }
    const present = (x: Id) => ids.has(x) || restaurer.some((o) => o.id === x);
    for (const v of Object.values(a.variantes)) {
      const propres = v.propres.filter(present);
      const masques = v.masques.filter(present);
      if (active && v.id === active.id) {
        propres.push(...nouveaux.filter((x) => !propres.includes(x)));
        masques.push(...restaurer.map((o) => o.id).filter((x) => !masques.includes(x)));
      }
      a.variantes[v.id] = { ...v, propres, masques };
    }
  }).modele;
}

export interface ColonneComparatif {
  /** `null` = la base. */
  readonly variante: Id | null;
  readonly nom: string;
  /** Locaux fermés (mesurés). */
  readonly locaux: number;
  /** Surface des locaux fermés (m²). */
  readonly surfaceLocaux: number;
  /** Longueur d'axe des murs (m). */
  readonly murs: number;
  /** Baies posées dans les murs. */
  readonly baies: number;
}

/** Comparatif base / variantes : les mêmes fonctions que les tableaux de la Planche (locaux, murs, baies). Aucun classement. */
export function comparerVariantes(m: Modele): ColonneComparatif[] {
  const colonne = (variante: Id | null, nom: string): ColonneComparatif => {
    const mv = modeleDeVariante(m, variante);
    const t = tableauLocaux(mv);
    const murs = mursDuModele(mv);
    return { variante, nom, locaux: t.evalues, surfaceLocaux: t.total, murs: murs.reduce((s, w) => s + longueurAxe(w), 0), baies: murs.reduce((s, w) => s + (w.baies?.length ?? 0), 0) };
  };
  return [colonne(null, ""), ...variantesDuModele(m).map((v) => colonne(v.id, v.nom))];
}

/** Variante reçue (document, delta) : jamais crue sur parole. */
export function estVariante(id: Id, v: unknown): v is Variante {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const d = v as Record<string, unknown>;
  const liste = (x: unknown): boolean => Array.isArray(x) && x.length <= 100000 && x.every((e) => typeof e === "string" && e.length > 0 && e.length <= 64);
  return d["id"] === id && typeof d["nom"] === "string" && nomValide(d["nom"]) && liste(d["propres"]) && liste(d["masques"]) && (d["active"] === undefined || d["active"] === true);
}

/** Au plus une variante active dans un document. */
export function variantesCoherentes(a: Annotations | undefined): boolean {
  return Object.values(a?.variantes ?? {}).filter((v) => v.active).length <= 1;
}
