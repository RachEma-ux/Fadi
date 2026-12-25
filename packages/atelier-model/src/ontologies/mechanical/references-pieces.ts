/**
 * Référence des pièces et arbre des assemblages (DA-10-13, DA-10-15). Fonctions pures.
 *
 * Une référence désigne une seule définition de pièce dans le projet : même géométrie copiée, même matériau. Les pièces
 * identiques qui la portent sont ses occurrences ; référence, révision, origine et matériau y changent ensemble.
 * Le numéro d'un assemblage (1, 1.1, 1.1.2) se déduit de l'arbre ; seul est
 * écrit son rang dans l'assemblage qui le contient, dans l'ordre de l'ajout : renommer ne change aucun numéro.
 */
import { ErreurCommande, effetsVides, type ResultatCommande } from "../../commandes/base.js";
import type { Definition, ModeleAtelier, Occurrence, ParamsAssemblage, ProvenancePiece } from "../../modele.js";
import { objetsSuivis } from "../../suivis.js";

type Piece = Occurrence<"piece-mecanique">;
type Assemblage = Occurrence<"assemblage">;

/** Deux références qui ne diffèrent que par la casse ou les espaces du bord sont la même. */
export const cleReference = (reference: string): string => reference.trim().toLowerCase();

const memesNombres = (a: readonly number[], b: readonly number[]): boolean => a === b || (a.length === b.length && a.every((v, i) => v === b[i]));
const memeGeometrie = (a: Piece, b: Piece): boolean =>
  a.params.empreinteBrep !== null && b.params.empreinteBrep !== null
    ? a.params.empreinteBrep === b.params.empreinteBrep
    : memesNombres(a.params.maillage.indices, b.params.maillage.indices) && memesNombres(a.params.maillage.positions, b.params.maillage.positions);
const memeDefinition = (a: Piece, b: Piece): boolean => a.params.materiau === b.params.materiau && memeGeometrie(a, b);

const pieceDe = (etat: ModeleAtelier, id: string): Piece | undefined => {
  const o = etat.objets[id];
  return o?.classe === "piece-mecanique" ? o : undefined;
};

/** Occurrences de la même pièce : celles qui portent sa référence, elle comprise ; elle seule sans référence. */
export function piecesDeReference(etat: ModeleAtelier, piece: Piece): Piece[] {
  if (piece.params.reference === null) return [piece];
  const cle = cleReference(piece.params.reference);
  return objetsSuivis(etat.objets).pieces.filter((o) => o.id === piece.id || (o.params.reference !== null && cleReference(o.params.reference) === cle && memeDefinition(o, piece)));
}

/** Pièces rangées par référence. */
export type ReferencesPortees = Map<string, Piece[]>;
export function referencesPortees(pieces: readonly Piece[]): ReferencesPortees {
  const portees: ReferencesPortees = new Map();
  for (const o of pieces) porter(portees, o);
  return portees;
}
export function porter(portees: ReferencesPortees, o: Piece): void {
  if (o.params.reference === null) return;
  const cle = cleReference(o.params.reference);
  const liste = portees.get(cle);
  if (liste) liste.push(o);
  else portees.set(cle, [o]);
}

/** Pièce différente qui empêche celle-ci de prendre cette référence ; aucune quand une pièce identique la porte déjà. */
export function pieceQuiPorte(portees: ReferencesPortees, piece: Piece, reference: string): Piece | null {
  const autres = (portees.get(cleReference(reference)) ?? []).filter((o) => o.id !== piece.id);
  return autres.some((o) => memeDefinition(o, piece)) ? null : (autres[0] ?? null);
}

/** Pièce différente qui empêche de donner cette référence à la pièce, ou null ; garder la sienne n'est jamais refusé. */
export function referencePrise(etat: ModeleAtelier, piece: Piece, reference: string): Piece | null {
  const actuelle = pieceDe(etat, piece.id)?.params.reference;
  if (actuelle && cleReference(actuelle) === cleReference(reference)) return null;
  return pieceQuiPorte(referencesPortees(objetsSuivis(etat.objets).pieces), piece, reference);
}

/** Doublon d'un ancien projet : pièce différente qui porte la même référence que celle-ci. Signalé, jamais bloquant. */
export function doublonDeReference(etat: ModeleAtelier, piece: Piece): Piece | null {
  if (piece.params.reference === null) return null;
  const cle = cleReference(piece.params.reference);
  return objetsSuivis(etat.objets).pieces.find((o) => o.id !== piece.id && o.params.reference !== null && cleReference(o.params.reference) === cle && !memeDefinition(o, piece)) ?? null;
}

export function libelleProvenance(etat: ModeleAtelier, provenance: ProvenancePiece | undefined): string | null {
  if (!provenance) return null;
  if (provenance.type === "conception") return "conception";
  return `${etat.definitions[provenance.catalogueId]?.nom ?? provenance.catalogueId} : ${provenance.designation}`;
}

const memeProvenance = (a: ProvenancePiece | undefined, b: ProvenancePiece | undefined): boolean =>
  a === b || (!!a && !!b && a.type === b.type && (a.type !== "catalogue" || b.type !== "catalogue" || (a.catalogueId === b.catalogueId && a.designation === b.designation)));

/** La désignation est une ligne de ce catalogue. */
export function designationConnue(catalogue: Definition | undefined, designation: string): boolean {
  const lignes = (catalogue?.params as { lignes?: { valeurs: Record<string, unknown> }[] } | undefined)?.lignes ?? [];
  return lignes.some((l) => String(l.valeurs["designation"] ?? "").trim() === designation);
}

function controlerProvenance(etat: ModeleAtelier, provenance: ProvenancePiece | undefined): void {
  if (provenance?.type !== "catalogue") return;
  const catalogue = etat.definitions[provenance.catalogueId];
  if (catalogue?.classe !== "catalogue") throw new ErreurCommande("precondition", "provenance.catalogueId", `catalogue inconnu : ${provenance.catalogueId}`);
  if (!designationConnue(catalogue, provenance.designation)) throw new ErreurCommande("precondition", "provenance.designation", `« ${provenance.designation} » n'est pas une désignation du catalogue « ${catalogue.nom} »`);
}

/**
 * Après commande : une pièce créée ou dont la référence a changé ne prend pas la référence d'une pièce différente, et
 * ses occurrences la suivent. L'unicité ne se contrôle que quand la référence change : le doublon d'un ancien projet ne
 * bloque ni son matériau, ni sa révision, ni son origine.
 */
export function controlerReferences(avant: ModeleAtelier, etat: ModeleAtelier): ResultatCommande {
  const effets = effetsVides();
  if (avant.objets === etat.objets) return { etat, effets };
  const changees = objetsSuivis(etat.objets).pieces.filter((o) => {
    const q = avant.objets[o.id];
    if (q === o) return false;
    if (q?.classe !== "piece-mecanique") return true;
    return q.params.reference !== o.params.reference || q.params.revision !== o.params.revision || q.params.materiau !== o.params.materiau || !memeProvenance(q.params.provenance, o.params.provenance);
  });
  if (!changees.length) return { etat, effets };
  const portees = referencesPortees(objetsSuivis(etat.objets).pieces);
  const directes = new Set(changees.map((o) => o.id));
  const origines = objetsSuivis(avant.objets).pieces.flatMap((o) => o.params.provenance ?? []);
  // Une seule copie de la table, écrite au fil des pièces.
  const objets = { ...etat.objets };
  const suivant: ModeleAtelier = { ...etat, objets };
  const alignees = new Set<string>();
  for (const { id } of changees) {
    let o = pieceDe(suivant, id)!;
    const q = pieceDe(avant, id);
    if (o.params.reference !== null && !cleReference(o.params.reference)) throw new ErreurCommande("invalide", "reference", "référence vide : indiquer une référence");
    // Une copie garde l'origine de son modèle, même si le catalogue a changé depuis.
    if (o.params.provenance && !origines.some((x) => memeProvenance(x, o.params.provenance))) controlerProvenance(suivant, o.params.provenance);
    const ancienne = q && q.params.reference !== null ? cleReference(q.params.reference) : null;
    const nouvelle = o.params.reference === null ? null : cleReference(o.params.reference);
    // Déjà alignée par une pièce identique de ce lot, et sans autre référence quittée : tout relire pour chaque copie
    // coûterait le carré de leur nombre.
    if (alignees.has(id) && (ancienne === null || ancienne === nouvelle)) continue;
    // Les pièces identiques suivent ; une pièce différente qui porte la même référence dans un ancien projet n'est pas touchée.
    const suiveuses = new Map<string, Piece>();
    if (q && ancienne !== null) for (const x of portees.get(ancienne) ?? []) if (x.id !== id && !directes.has(x.id) && memeDefinition(x, q)) suiveuses.set(x.id, x);
    if (nouvelle !== null && nouvelle !== ancienne) {
      const autre = pieceQuiPorte(portees, o, nouvelle);
      if (autre) {
        const asm = autre.params.assemblageId ? suivant.objets[autre.params.assemblageId] : undefined;
        throw new ErreurCommande("precondition", "reference", `${o.params.reference} est déjà la référence de « ${autre.params.nom} »${asm?.classe === "assemblage" ? ` (${asm.params.nom})` : ""} : choisir une autre référence`);
      }
      const identiques = portees.get(nouvelle)!.map((x) => pieceDe(suivant, x.id)!).filter((x) => x.id !== id && !suiveuses.has(x.id) && memeDefinition(x, o));
      // Une pièce qui rejoint une référence reprend ce qu'elle ne dit pas elle-même.
      const modele = identiques[0];
      if (modele) o = { ...o, params: { ...o.params, ...(o.params.revision || !modele.params.revision ? {} : { revision: modele.params.revision }), ...(o.params.provenance || !modele.params.provenance ? {} : { provenance: modele.params.provenance }) } };
      for (const x of identiques) suiveuses.set(x.id, x);
    }
    const { reference, materiau, revision, provenance } = o.params;
    for (const x of [id, ...suiveuses.keys()]) {
      alignees.add(x);
      const y = pieceDe(suivant, x)!;
      if (y.params.reference === reference && y.params.materiau === materiau && y.params.revision === revision && memeProvenance(y.params.provenance, provenance)) continue;
      const { revision: _r, provenance: _p, ...reste } = y.params;
      void _r; void _p;
      objets[x] = { ...y, params: { ...reste, reference, materiau, ...(revision ? { revision } : {}), ...(provenance ? { provenance } : {}) } };
      effets.modifies.push(x);
    }
  }
  return effets.modifies.length ? { etat: suivant, effets } : { etat, effets };
}

// ---------------------------------------------------------------------------
// Arbre des assemblages
// ---------------------------------------------------------------------------

const PREMIER_NIVEAU = "";
const conteneurDe = (etat: ModeleAtelier, a: Assemblage): string => (a.params.parentId && etat.objets[a.params.parentId]?.classe === "assemblage" ? a.params.parentId : PREMIER_NIVEAU);

interface Contenu { pieces: Piece[]; assemblages: Assemblage[] }

/** Contenu direct de chaque assemblage et du premier niveau. */
function contenus(etat: ModeleAtelier): Map<string, Contenu> {
  const r = new Map<string, Contenu>();
  const de = (id: string): Contenu => {
    let c = r.get(id);
    if (!c) r.set(id, (c = { pieces: [], assemblages: [] }));
    return c;
  };
  for (const a of objetsSuivis(etat.objets).assemblages) de(conteneurDe(etat, a)).assemblages.push(a);
  for (const p of objetsSuivis(etat.objets).pieces) if (p.params.assemblageId) de(p.params.assemblageId).pieces.push(p);
  return r;
}

const dernierNumero = (c: Contenu): number => Math.max(0, ...c.pieces.map((p) => p.params.numero ?? 0), ...c.assemblages.map((a) => a.params.rang ?? 0));

/** Rang de chaque sous-assemblage ; un assemblage d'un ancien projet, sans rang écrit, vient après, par identifiant. */
function rangsDe(c: Contenu): [Assemblage, number][] {
  let suivant = dernierNumero(c);
  const sans = c.assemblages.filter((a) => a.params.rang === undefined).sort((a, b) => (a.id < b.id ? -1 : 1));
  const avec = c.assemblages.filter((a) => a.params.rang !== undefined);
  return [...avec.map((a): [Assemblage, number] => [a, a.params.rang!]), ...sans.map((a): [Assemblage, number] => [a, ++suivant])].sort((x, y) => x[1] - y[1] || (x[0].id < y[0].id ? -1 : 1));
}

/** Sous-assemblages directs, dans l'ordre de leurs numéros. */
export function sousAssemblagesDe(etat: ModeleAtelier, assemblageId: string): Assemblage[] {
  const c = contenus(etat).get(assemblageId);
  return c ? rangsDe(c).map(([a]) => a) : [];
}

/**
 * Numéro de chaque assemblage (1, 1.1, 1.1.2), dans l'ordre de l'arbre. Pièces et sous-assemblages d'un même contenant
 * suivent une seule suite : la pièce 2 de l'assemblage 1.1 est 1.1.2, et aucun sous-assemblage ne porte ce numéro.
 */
export function numerosAssemblages(etat: ModeleAtelier): Map<string, string> {
  const tout = contenus(etat);
  const numeros = new Map<string, string>();
  const poser = (conteneur: string, prefixe: string): void => {
    const c = tout.get(conteneur);
    if (c) for (const [a, rang] of rangsDe(c)) {
      numeros.set(a.id, `${prefixe}${rang}`);
      poser(a.id, `${prefixe}${rang}.`);
    }
  };
  poser(PREMIER_NIVEAU, "");
  return numeros;
}

/** « Numéroter les pièces » : pièces d'abord, sous-assemblages ensuite, chacun dans l'ordre déjà connu ; les pièces sans numéro suivent. */
export function suiteDe(etat: ModeleAtelier, assemblageId: string): { pieces: Piece[]; assemblages: Assemblage[] } {
  const c = contenus(etat).get(assemblageId) ?? { pieces: [], assemblages: [] };
  return { pieces: [...c.pieces].sort((a, b) => (a.params.numero ?? Infinity) - (b.params.numero ?? Infinity) || (a.id < b.id ? -1 : 1)), assemblages: rangsDe(c).map(([a]) => a) };
}

/**
 * Après commande : ce qui entre dans un assemblage y prend le numéro qui suit le dernier, sans changer celui des autres.
 * Une pièce sans numéro attend « Numéroter les pièces ». Un numéro saisi déjà pris est refusé.
 */
export function suivreNumeros(avant: ModeleAtelier, etat: ModeleAtelier): ResultatCommande {
  const effets = effetsVides();
  if (avant.objets === etat.objets) return { etat, effets };
  const suivis = objetsSuivis(etat.objets);
  const assemblages = suivis.assemblages.filter((a) => a !== avant.objets[a.id]);
  const pieces = suivis.pieces.filter((p) => p !== avant.objets[p.id] && p.params.numero !== null && p.params.assemblageId);
  if (!assemblages.length && !pieces.length) return { etat, effets };
  const entres = new Set<string>();
  const saisis: { id: string; conteneur: string; numero: number }[] = [];
  for (const a of assemblages) {
    const q = avant.objets[a.id];
    if (q?.classe !== "assemblage" || conteneurDe(avant, q) !== conteneurDe(etat, a)) entres.add(a.id);
    else if (a.params.rang !== undefined && q.params.rang !== a.params.rang) saisis.push({ id: a.id, conteneur: conteneurDe(etat, a), numero: a.params.rang });
  }
  for (const p of pieces) {
    const q = avant.objets[p.id];
    if (q?.classe === "piece-mecanique" && q.params.assemblageId !== p.params.assemblageId) entres.add(p.id);
    else if (q?.classe !== "piece-mecanique" || q.params.numero !== p.params.numero) saisis.push({ id: p.id, conteneur: p.params.assemblageId!, numero: p.params.numero! });
  }
  if (!entres.size && !saisis.length) return { etat, effets };
  const objets = { ...etat.objets };
  const ecrire = (o: Piece | Assemblage, numero: number): void => {
    objets[o.id] = o.classe === "assemblage" ? { ...o, params: { ...o.params, rang: numero } } : { ...o, params: { ...o.params, numero } };
    effets.modifies.push(o.id);
  };
  for (const [id, c] of contenus(etat)) {
    const arrives = [...c.pieces, ...c.assemblages].filter((o) => entres.has(o.id));
    const pris = saisis.filter((s) => s.conteneur === id);
    if (!arrives.length && !pris.length) continue;
    const deja: Contenu = { pieces: c.pieces.filter((o) => !entres.has(o.id)), assemblages: c.assemblages.filter((o) => !entres.has(o.id)) };
    // Les rangs d'un ancien projet s'écrivent à la première arrivée : ils ne bougeront plus.
    const rangs = rangsDe(deja);
    if (arrives.length) for (const [a, rang] of rangs) if (a.params.rang === undefined) ecrire(a, rang);
    let dernier = Math.max(dernierNumero(deja), ...rangs.map(([, rang]) => rang));
    for (const s of pris) {
      const autre = deja.pieces.find((p) => p.id !== s.id && p.params.numero === s.numero) ?? rangs.find(([a, rang]) => a.id !== s.id && rang === s.numero)?.[0];
      if (!autre) continue;
      // Une copie posée à côté de son modèle, dans le même assemblage, prend la suite.
      const o = etat.objets[s.id]!;
      if (!avant.objets[s.id] && o.classe === "piece-mecanique") ecrire(o, ++dernier);
      else throw new ErreurCommande("precondition", "numero", `le numéro ${s.numero} est déjà celui de « ${autre.params.nom} » dans cet assemblage`);
    }
    for (const o of arrives) ecrire(o, ++dernier);
  }
  return effets.modifies.length ? { etat: { ...etat, objets }, effets } : { etat, effets };
}

const arrondi = (v: number): number => Math.round(v * 1e9) / 1e9;

function memeRepere(a: ParamsAssemblage, b: ParamsAssemblage): boolean {
  return a.position.x === b.position.x && a.position.y === b.position.y && a.angle.value === b.angle.value && a.z === b.z;
}

/**
 * Après commande : un assemblage ne se contient pas lui-même ; quand celui qui le contenait est supprimé, il remonte d'un
 * niveau ; un assemblage déplacé ou tourné emporte ses sous-assemblages, sauf ceux que la commande a déjà déplacés.
 */
export function suivreArbre(avant: ModeleAtelier, etat: ModeleAtelier): ResultatCommande {
  const effets = effetsVides();
  if (avant.objets === etat.objets || !objetsSuivis(etat.objets).assemblages.some((a) => a.params.parentId)) return { etat, effets };
  const objets = { ...etat.objets };
  for (const a of objetsSuivis(etat.objets).assemblages) {
    const vus = new Set([a.id]);
    for (let p = a.params.parentId; p; ) {
      if (vus.has(p) && a === avant.objets[a.id]) break; // le refus vise l'assemblage changé, pas les autres
      if (vus.has(p)) throw new ErreurCommande("precondition", "parentId", `« ${a.params.nom} » ne peut pas être contenu dans lui-même ou dans l'un de ses sous-assemblages`);
      vus.add(p);
      const o = etat.objets[p];
      p = o?.classe === "assemblage" ? o.params.parentId : undefined;
    }
    let parent = a.params.parentId;
    while (parent && etat.objets[parent]?.classe !== "assemblage") {
      const ancien = avant.objets[parent];
      parent = ancien?.classe === "assemblage" ? ancien.params.parentId : undefined;
    }
    if (parent === a.params.parentId) continue;
    const { parentId: _p, ...reste } = a.params;
    void _p;
    objets[a.id] = { ...a, params: parent ? { ...reste, parentId: parent } : reste };
    effets.modifies.push(a.id);
  }
  // Du haut vers le bas : un sous-assemblage emporté emporte à son tour les siens.
  for (const id of [...numerosAssemblages({ ...etat, objets: { ...objets } }).keys()]) {
    const a = objets[id] as Assemblage;
    const parentId = a.params.parentId;
    const parent = parentId ? objets[parentId] : undefined;
    const q = avant.objets[id], qp = parentId ? avant.objets[parentId] : undefined;
    if (parent?.classe !== "assemblage" || q?.classe !== "assemblage" || qp?.classe !== "assemblage") continue;
    if (q.params.parentId !== parentId || !memeRepere(q.params, a.params) || memeRepere(qp.params, parent.params)) continue;
    const tour = parent.params.angle.value - qp.params.angle.value;
    const c = Math.cos((tour * Math.PI) / 180), s = Math.sin((tour * Math.PI) / 180);
    const dx = a.params.position.x - qp.params.position.x, dy = a.params.position.y - qp.params.position.y;
    objets[id] = { ...a, params: { ...a.params,
      position: { ...a.params.position, x: arrondi(parent.params.position.x + c * dx - s * dy), y: arrondi(parent.params.position.y + s * dx + c * dy) },
      angle: { ...a.params.angle, value: arrondi(a.params.angle.value + tour) },
      z: arrondi(a.params.z + parent.params.z - qp.params.z) } };
    effets.modifies.push(id);
    if (a.niveauId) effets.niveauxTouches.push(a.niveauId);
  }
  return effets.modifies.length ? { etat: { ...etat, objets }, effets } : { etat, effets };
}
