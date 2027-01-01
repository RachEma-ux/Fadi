/**
 * Escaliers IFC décomposés, relus puis réécrits : un `IfcStair` sans corps propre et l'agrégation de ses pièces (volées,
 * paliers, supports). Le document ne porte que les pièces ; chacune garde la preuve scellée de ce que le fichier disait.
 *
 * À l'export, l'escalier n'est réécrit que si toutes ses pièces sont là, une seule fois, à leur étage, de même forme et
 * dans la même position relative. Rien n'est recalculé ni réparé : ce qui n'est plus vrai n'est pas écrit et figure dans
 * les pertes, avec la pièce concernée. Une modification annulée rend la preuve valable à nouveau.
 */
import { sha256Hex } from "./empreinte.js";
import { composer, IDENTITE, identifierOccurrencesIfc, inverserMatrice, type Id, type IdentiteIfc, type Matrice4, type Modele } from "./geometrie-libre.js";
import { candidatGlobalIdStep, dependDeDefinitionRepetee, enumDe, listeDe, nombreDe, refDe, refsDe, texteDe, type EntiteIfcStep, type FichierStep } from "./ifc-step.js";
import { echelleDeclaree, empreintesTopologiquesDe, estMatrice, longueursConservees, memeMatrice } from "./qualification-baies-ifc.js";
import { texteCanonique } from "./versions-l7.js";

/** Valeurs propres d'un IfcStairFlight, telles qu'écrites dans le fichier (mètres) ; `null` = absente. */
export interface FouleeLueIfc {
  readonly contremarches: number | null;
  readonly marches: number | null;
  readonly hauteur: number | null;
  readonly giron: number | null;
}
export interface MembreEscalierIfc {
  readonly globalId: string;
  readonly nom: string | null;
}
export interface LienEscalierIfc {
  readonly escalier: string;
  readonly nom: string | null;
  readonly type: string | null;
  readonly relation: string;
  readonly membres: readonly MembreEscalierIfc[];
}
export interface PieceEscalierLue {
  readonly globalId: string;
  /** Type écrit : `LANDING` pour un palier, type de la volée pour un IfcStairFlight. */
  readonly type: string | null;
  readonly foulee: FouleeLueIfc | null;
  readonly lien: LienEscalierIfc | null;
}
/** Pièce posée : la preuve ne vaut que pour cette occurrence, à cet étage, avec cette pose et cette forme. */
export interface PieceEscalierPosee extends PieceEscalierLue {
  readonly occurrence: Id;
  readonly niveau: Id | null;
  readonly transformation: Matrice4;
  readonly forme: string;
  readonly sceau: string;
}

/** Ce qui a changé dans le document depuis l'import : connu avant l'export. */
export type MotifEscalierModifie = "piece-deformee" | "piece-deplacee" | "piece-absente" | "piece-copiee" | "piece-autre-etage" | "escalier-en-double" | "preuve-invalide";
export type MotifPerteEscalier = MotifEscalierModifie
  | "agregation-non-attestee" | "agregation-incomplete" | "escalier-avec-corps" | "type-non-represente" | "piece-non-importee" | "identite-reservee";
export interface PerteEscalierIfc<M extends MotifPerteEscalier = MotifPerteEscalier> {
  readonly escalier: string | null;
  readonly nomEscalier: string | null;
  readonly piece: string | null;
  readonly nomPiece: string | null;
  readonly motif: M;
}

const guidValide = (v: unknown): v is string => typeof v === "string" && /^[0-3][0-9A-Za-z_$]{21}$/.test(v);
const TYPES_VOLEE = new Set(["STRAIGHT", "WINDER", "SPIRAL", "CURVED", "FREEFORM", "NOTDEFINED"]);
const TYPES_ESCALIER = new Set([
  "STRAIGHT_RUN_STAIR", "TWO_STRAIGHT_RUN_STAIR", "QUARTER_WINDING_STAIR", "QUARTER_TURN_STAIR", "HALF_WINDING_STAIR",
  "HALF_TURN_STAIR", "TWO_QUARTER_WINDING_STAIR", "TWO_QUARTER_TURN_STAIR", "THREE_QUARTER_WINDING_STAIR",
  "THREE_QUARTER_TURN_STAIR", "SPIRAL_STAIR", "DOUBLE_RETURN_STAIR", "CURVED_RUN_STAIR", "TWO_CURVED_RUN_STAIR", "NOTDEFINED",
]);
const typePieceValide = (v: unknown): v is string => typeof v === "string" && (v === "LANDING" || TYPES_VOLEE.has(v));
/** Type d'un IfcStairFlight : jamais une valeur libre du document ni du fichier. `utilisateur` : son nom de type l'explique. */
export const typeVoleeIfc = (type: string | null, utilisateur = false): string => `.${type !== null && TYPES_VOLEE.has(type) ? type : utilisateur ? "USERDEFINED" : "NOTDEFINED"}.`;
/** Fin des arguments d'IfcStair : jamais une valeur libre du fichier. */
export const typeEscalierIfc = (type: string | null): string => `.${type !== null && TYPES_ESCALIER.has(type) ? type : "NOTDEFINED"}.`;

const compteValide = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;

function indexer(table: Map<number, EntiteIfcStep[]>, cle: number | null, e: EntiteIfcStep) {
  if (cle === null) return;
  const liste = table.get(cle);
  if (liste) liste.push(e);
  else table.set(cle, [e]);
}

/** `lus` : entités dont le corps a été lu. Rend les pièces d'escalier par numéro d'entité. */
export function lireEscaliers(f: FichierStep, lus: ReadonlySet<number>): { pieces: Map<number, PieceEscalierLue>; pertes: PerteEscalierIfc[] } {
  const pieces = new Map<number, PieceEscalierLue>();
  const pertes: PerteEscalierIfc[] = [];
  const entites = [...f.entites.values()];
  const escaliers = entites.filter((e) => e.type === "IFCSTAIR");
  const propres = entites.filter((e) => e.type === "IFCSTAIRFLIGHT" || (e.type === "IFCSLAB" && enumDe(e.args[8]) === "LANDING"));
  if (!escaliers.length && !propres.length) return { pieces, pertes };

  const guids = new Map<string, number>();
  const parParent = new Map<number, EntiteIfcStep[]>();
  const parMembre = new Map<number, EntiteIfcStep[]>();
  const contenances = new Map<number, EntiteIfcStep[]>();
  for (const e of entites) {
    const g = candidatGlobalIdStep(e);
    if (g !== null) guids.set(g, (guids.get(g) ?? 0) + 1);
    if (e.type === "IFCRELAGGREGATES") {
      indexer(parParent, refDe(e.args[4]), e);
      for (const id of refsDe(e.args[5])) indexer(parMembre, id, e);
    }
    if (e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE") for (const id of refsDe(e.args[4])) indexer(contenances, id, e);
  }
  const identite = (e: EntiteIfcStep | undefined): string | null => {
    const g = e ? candidatGlobalIdStep(e) : null;
    return guidValide(g) && guids.get(g) === 1 && !f.ambiguites?.globalIds.has(g) ? g : null;
  };

  const liens = new Map<number, LienEscalierIfc>();
  for (const escalier of escaliers) {
    const relations = parParent.get(escalier.id) ?? [];
    const exclue = f.ambiguites?.parentsAgregations.has(escalier.id) === true;
    if (!relations.length && !exclue) continue;
    const guid = candidatGlobalIdStep(escalier), nom = texteDe(escalier.args[2]);
    const perdre = (motif: MotifPerteEscalier, piece?: EntiteIfcStep) => pertes.push({ escalier: guid, nomEscalier: nom,
      piece: piece ? candidatGlobalIdStep(piece) : null, nomPiece: piece ? texteDe(piece.args[2]) : null, motif });
    // Un escalier qui porte lui-même un corps est posé comme objet : ses pièces ne lui sont pas rattachées.
    if (escalier.args[6] !== null) { perdre("escalier-avec-corps"); continue; }
    const relation = relations[0], contenance = contenances.get(escalier.id) ?? [];
    const structure = f.entites.get(refDe(contenance[0]?.args[5]) ?? -1);
    if (exclue || relations.length !== 1 || !identite(escalier) || !identite(relation) || contenance.length !== 1 || !identite(structure)
      || !["IFCBUILDINGSTOREY", "IFCBUILDING"].includes(structure!.type) || parMembre.has(escalier.id)
      || f.ambiguites?.contenances.has(escalier.id) || f.ambiguites?.agregations.has(escalier.id)
      || dependDeDefinitionRepetee(f, { ref: relation!.id }, { ref: structure!.id })) {
      perdre("agregation-non-attestee");
      continue;
    }
    const refs = listeDe(relation!.args[5]).map((a) => refDe(a));
    const membres: MembreEscalierIfc[] = [];
    let complet = refs.length > 0 && new Set(refs).size === refs.length;
    for (const ref of refs) {
      const piece = ref === null ? undefined : f.entites.get(ref);
      const g = identite(piece);
      if (!piece || !g || !lus.has(piece.id) || parMembre.get(piece.id)!.length !== 1 || parParent.has(piece.id)
        || contenances.has(piece.id) || f.ambiguites?.agregations.has(piece.id)) {
        perdre("agregation-incomplete", piece);
        complet = false;
      } else membres.push({ globalId: g, nom: texteDe(piece.args[2]) });
    }
    if (!refs.length) perdre("agregation-incomplete");
    if (!complet) continue;
    const type = enumDe(escalier.args[8]);
    if (type !== null && !TYPES_ESCALIER.has(type)) perdre("type-non-represente");
    const lien: LienEscalierIfc = { escalier: guid!, nom, type, relation: identite(relation)!, membres };
    for (const ref of refs) liens.set(ref!, lien);
  }

  const facteur = echelleDeclaree(entites, f);
  const compte = (v: number | null) => (compteValide(v) ? v : null);
  const longueur = (v: number | null) => (v !== null && facteur !== null && Number.isFinite(v * facteur) && v * facteur > 0 ? v * facteur : null);
  for (const id of new Set([...liens.keys(), ...propres.map((e) => e.id)])) {
    const e = f.entites.get(id)!;
    const globalId = identite(e);
    if (!globalId || !lus.has(id) || dependDeDefinitionRepetee(f, { ref: id })) continue;
    const volee = e.type === "IFCSTAIRFLIGHT";
    const type = volee ? enumDe(e.args[12]) : e.type === "IFCSLAB" && enumDe(e.args[8]) === "LANDING" ? "LANDING" : null;
    const lue = volee ? { contremarches: compte(nombreDe(e.args[8])), marches: compte(nombreDe(e.args[9])),
      hauteur: longueur(nombreDe(e.args[10])), giron: longueur(nombreDe(e.args[11])) } : null;
    const foulee = lue && Object.values(lue).some((v) => v !== null) ? lue : null;
    pieces.set(id, { globalId, type: typePieceValide(type) ? type : null, foulee, lien: liens.get(id) ?? null });
  }
  return { pieces, pertes };
}

const sceller = (p: Omit<PieceEscalierPosee, "sceau">) => sha256Hex(texteCanonique(p));

/** À l'import : note l'occurrence, l'étage, la pose et la forme pour lesquels la lecture vaut. */
export function scellerEscaliers(m: Modele, poses: readonly Id[], pertes: PerteEscalierIfc[]): Modele {
  const identites: Record<Id, IdentiteIfc> = {};
  const formeDe = empreintesTopologiquesDe(m);
  const poseesParGuid = new Set(poses.map((id) => m.racine.occurrences[id]?.ifc?.globalId));
  const refuses = new Set<string>();
  for (const id of poses) {
    const lien = m.racine.occurrences[id]?.ifc?.escalier?.lien;
    if (!lien || refuses.has(lien.escalier)) continue;
    const manquants = lien.membres.filter((x) => !poseesParGuid.has(x.globalId));
    if (!manquants.length) continue;
    refuses.add(lien.escalier);
    for (const x of manquants) pertes.push({ escalier: lien.escalier, nomEscalier: lien.nom, piece: x.globalId, nomPiece: x.nom, motif: "piece-non-importee" });
  }
  for (const id of poses) {
    const o = m.racine.occurrences[id];
    const lue = o?.ifc?.escalier;
    const forme = o && lue ? formeDe(o.definition) : null;
    if (!o?.ifc || !lue || forme === null) continue;
    const { globalId, type, foulee, lien } = lue;
    const posee = { globalId, type, foulee, lien: lien && refuses.has(lien.escalier) ? null : lien,
      occurrence: id, niveau: o.niveau ?? null, transformation: o.transformation, forme };
    identites[id] = { ...o.ifc, escalier: { ...posee, sceau: sceller(posee) } };
  }
  return Object.keys(identites).length ? identifierOccurrencesIfc(m, identites).modele : m;
}

/** Document ou delta reçu : jamais cru sur parole. */
function preuveValide(v: unknown): v is PieceEscalierPosee {
  if (!v || typeof v !== "object") return false;
  const { sceau, ...p } = v as PieceEscalierPosee;
  const nomValide = (n: unknown) => n === null || typeof n === "string";
  const mesure = (n: unknown) => n === null || (typeof n === "number" && Number.isFinite(n) && n > 0);
  const compte = (n: unknown) => n === null || compteValide(n);
  const lien = p.lien, foulee = p.foulee;
  return typeof sceau === "string" && guidValide(p.globalId) && estMatrice(p.transformation) && typeof p.forme === "string"
    && (p.type === null || typePieceValide(p.type)) && nomValide(p.niveau) && typeof p.occurrence === "string"
    && (foulee === null || (typeof foulee === "object" && [foulee.contremarches, foulee.marches].every(compte) && [foulee.hauteur, foulee.giron].every(mesure)))
    && (lien === null || (typeof lien === "object" && guidValide(lien.escalier) && guidValide(lien.relation) && nomValide(lien.nom) && nomValide(lien.type)
      && Array.isArray(lien.membres) && lien.membres.length > 0 && lien.membres.every((x) => !!x && guidValide(x.globalId) && nomValide(x.nom))))
    && sceau === sceller(p);
}

export interface GroupeEscalierIfc {
  readonly lien: LienEscalierIfc;
  readonly niveau: Id | null;
  readonly pieces: readonly Id[];
}

/**
 * Ce qui reste vrai des escaliers importés, parmi les objets écrits. Les valeurs propres d'une pièce (type, foulée)
 * exigent sa forme et ses longueurs d'origine ; l'escalier exige en plus toutes ses pièces, déplacées d'un même mouvement.
 */
export function preparerEscaliersImportes(m: Modele, ecrits: ReadonlySet<Id>) {
  const intactes = new Map<Id, PieceEscalierPosee>();
  const groupes: GroupeEscalierIfc[] = [];
  const pertes: PerteEscalierIfc<MotifEscalierModifie>[] = [];
  const parEscalier = new Map<string, { id: Id; piece: PieceEscalierPosee }[]>();
  const quantites = new Map<string, number>();
  const occurrences = Object.values(m.racine.occurrences);
  if (!occurrences.some((o) => o.ifc?.escalier)) return { intactes, groupes, pertes };
  for (const o of occurrences) if (o.ifc) quantites.set(o.ifc.globalId, (quantites.get(o.ifc.globalId) ?? 0) + 1);
  const formeDe = empreintesTopologiquesDe(m);
  const mouvements = new Map<Id, Matrice4 | null>();
  for (const o of occurrences) {
    const recue: unknown = o.ifc?.escalier;
    if (recue === undefined || !ecrits.has(o.id)) continue;
    const nomPiece = o.nom ?? m.definitions[o.definition]?.nom ?? null;
    if (!preuveValide(recue) || recue.globalId !== o.ifc!.globalId) {
      pertes.push({ escalier: null, nomEscalier: null, piece: o.ifc!.globalId, nomPiece, motif: "preuve-invalide" });
      continue;
    }
    // Copie : la preuve reste celle de l'original.
    if (recue.occurrence !== o.id) continue;
    const inverse = inverserMatrice(recue.transformation);
    const mouvement = inverse && longueursConservees(recue.transformation, o.transformation) ? composer(o.transformation, inverse) : null;
    mouvements.set(o.id, mouvement);
    if (mouvement && formeDe(o.definition) === recue.forme) intactes.set(o.id, recue);
    else if (!recue.lien && (recue.type !== null || recue.foulee)) pertes.push({ escalier: null, nomEscalier: null, piece: recue.globalId, nomPiece, motif: "piece-deformee" });
    if (recue.lien) parEscalier.set(recue.lien.escalier, [...(parEscalier.get(recue.lien.escalier) ?? []), { id: o.id, piece: recue }]);
  }
  for (const [escalier, liste] of parEscalier) {
    const { lien, niveau } = liste[0]!.piece;
    const avant = pertes.length;
    const perdre = (piece: MembreEscalierIfc | null, motif: MotifEscalierModifie) =>
      pertes.push({ escalier, nomEscalier: lien!.nom, piece: piece?.globalId ?? null, nomPiece: piece?.nom ?? null, motif });
    // Même fichier importé deux fois : rien ne dit quel exemplaire garde l'identité, aucun n'est réuni.
    if (new Set(liste.map((x) => x.piece.globalId)).size < liste.length) { perdre(null, "escalier-en-double"); continue; }
    if (liste.some((x) => texteCanonique(x.piece.lien) !== texteCanonique(lien) || x.piece.niveau !== niveau)) perdre(null, "preuve-invalide");
    const reference = mouvementCommun(liste.map((x) => mouvements.get(x.id)).filter((x): x is Matrice4 => !!x));
    const presentes = new Map(liste.map((x) => [x.piece.globalId, x] as const));
    for (const membre of lien!.membres) {
      const x = presentes.get(membre.globalId);
      if (!x) { perdre(membre, "piece-absente"); continue; }
      if (quantites.get(membre.globalId) !== 1) perdre(membre, "piece-copiee");
      if ((m.racine.occurrences[x.id]!.niveau ?? null) !== x.piece.niveau) perdre(membre, "piece-autre-etage");
      if (!intactes.has(x.id)) perdre(membre, "piece-deformee");
      else if (!memeMatrice(mouvements.get(x.id)!, reference)) perdre(membre, "piece-deplacee");
    }
    if (pertes.length === avant) groupes.push({ lien: lien!, niveau, pieces: lien!.membres.map((x) => presentes.get(x.globalId)!.id) });
  }
  return { intactes, groupes, pertes };
}

/** Mouvement du plus grand nombre de pièces ; à égalité, l'absence de mouvement, pour nommer la pièce vraiment déplacée. */
function mouvementCommun(mouvements: readonly Matrice4[]): Matrice4 {
  let meilleur = IDENTITE, voix = 0;
  for (const candidat of [IDENTITE, ...mouvements]) {
    const n = mouvements.filter((x) => memeMatrice(x, candidat)).length;
    if (n > voix) [meilleur, voix] = [candidat, n];
  }
  return meilleur;
}
