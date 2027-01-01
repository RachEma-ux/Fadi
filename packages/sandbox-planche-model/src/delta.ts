/**
 * Lot 7 — persistance par commandes : différence structurelle entre deux modèles de la Planche (`DeltaPlanche`),
 * application de cette différence, empreinte reproductible du modèle, lecture validée d'un modèle sérialisé.
 *
 * Une opération de la Planche (un pas d'historique) devient une commande `planche.operation { delta, empreinteApres }`
 * du contrat de l'Atelier : le serveur applique le même delta avec cette fonction pure et refuse le lot si l'empreinte
 * obtenue n'est pas celle annoncée (la Planche a changé entre-temps : 409). Les tables sont des `Record<Id, …>` :
 * une entrée du delta est la valeur d'après, ou `null` pour une suppression ; une clé absente est inchangée.
 */
import { portePrototype, sansCleReservee } from "./cles-reservees.js";
import { estSchemasParametriques, type SchemasParametriques } from "./schema-parametrique.js";
import { type NoteProjet, estNoteProjet, estNotesProjet } from "./reperage-feuille.js";
import { estTableEchelles } from "./echelles.js";
import { estTableCalques, estTablePlumes } from "./sorties.js";
import { estEmplacement } from "./emplacement.js";
import { estControleCourbe } from "./courbes-libres.js";
import { estPointDeBase } from "./point-de-base.js";
import { sontPointsControle } from "./controle-position.js";
import { estComposantDynamique } from "./composants-dynamiques.js";
import { type RepereEnregistre, repereEnregistreValide } from "./reperes.js";
import { estNiveau } from "./niveaux.js";
import { estLocal } from "./locaux.js";
import { estMetadonneesCalepinage } from "./calepinage.js";
import { estMur } from "./murs.js";
import { estDalle, type Dalle } from "./dalles.js";
import { estToiture, type Toiture } from "./toitures.js";
import { estAppareilElectrique, estCableElectrique, estCircuit, type AppareilElectrique, type CableElectrique, type Circuit } from "./reseaux-electriques.js";
import { estObjetEscalierV2, type ObjetEscalierV2 } from "./objet-escalier-v2.js";
import { estEscalier, type Escalier } from "./escaliers.js";
import { estGardeCorps, type GardeCorps } from "./garde-corps.js";
import { estMenuiserieGeneree, type MenuiserieGeneree } from "./menuiseries-generees.js";
import { estSolPlinthes, type SolPlinthes } from "./sols-plinthes.js";
import { estRampe, type Rampe } from "./rampes.js";
import { estVariante, variantesCoherentes, type Variante } from "./variantes.js";
import { estTypeMur, type TypeMur } from "./types-murs.js";
import { estMotif } from "./plan-vectoriel.js";
import { estFeuille } from "./feuilles.js";
import { estVolumeCompose, volumesCoherents } from "./volume-compose-refs.js";
import { estReserve, type Reserve } from "./reserves.js";
import { estPointVisite, lirePointsClient, type PointVisite } from "./points-visite.js";
import { estFond, estOriginalFond, type Fond, type OriginalFond } from "./fonds.js";
import { estImageTexture, estTextureMatiere, type ImageTexture } from "./textures.js";
import { lireColoris } from "./coloris.js";
import { estJour, estSurfaceMatiere } from "./surface-matiere.js";
import { lireParametres } from "./matieres-parametriques.js";
import { estCalageTexture } from "./calage-texture.js";
import { estReference, type Reference } from "./references.js";
import { lireVisiteClient } from "./visite-client.js";
import { estReglagesEnveloppe, type ReglagesEnveloppe } from "./enveloppe.js";
import { estPlanDeVol, type PlanDeVol } from "./plan-de-vol.js";
import { estParcoursVisite, type ParcoursVisite } from "./parcours-visite.js";
import { estReglagesPresentation, type ReglagesPresentation } from "./presentation.js";
import { estEnsembleExigences, type EnsembleExigences } from "./exigences-bim.js";
import { estClassementMetre, type ClassementMetre } from "./metre-classe.js";
import { estDonneesZones, type DonneesZonesThermiques } from "./zones-thermiques.js";
import type { Annotations, Balise, CorrespondanceImport, Cote, Extrusion, Guide, LienPiece, Local, Feuille, Materiau, MotifHachure, Mur, Niveau, PlanDeCoupe, ReglagesPlanche, Repere, Scene, TexteAnnotation } from "./annotations.js";
import type { Arete, Contexte, Courbe, Definition, Face, Id, Modele, Occurrence, Sommet } from "./geometrie-libre.js";
import { estClasseIfcDefinition, estClassifications, estIdentiteIfc, estJeuxProprietesIfc, estStatutTravaux } from "./geometrie-libre.js";

export type DeltaTable<T> = Readonly<Record<Id, T | null>>;

export interface DeltaContexte {
  readonly sommets?: DeltaTable<Sommet>;
  readonly aretes?: DeltaTable<Arete>;
  readonly faces?: DeltaTable<Face>;
  readonly courbes?: DeltaTable<Courbe>;
  readonly occurrences?: DeltaTable<Occurrence>;
}

export interface DeltaAnnotations {
  readonly guides?: DeltaTable<Guide>;
  readonly cotes?: DeltaTable<Cote>;
  readonly textes?: DeltaTable<TexteAnnotation>;
  readonly plansDeCoupe?: DeltaTable<PlanDeCoupe>;
  readonly materiaux?: DeltaTable<Materiau>;
  readonly balises?: DeltaTable<Balise>;
  readonly scenes?: DeltaTable<Scene>;
  readonly extrusions?: DeltaTable<Extrusion>;
  readonly pieces?: DeltaTable<LienPiece>;
  readonly reperes?: DeltaTable<RepereEnregistre>;
  readonly correspondances?: DeltaTable<CorrespondanceImport>;
  readonly niveaux?: DeltaTable<Niveau>;
  readonly locaux?: DeltaTable<Local>;
  readonly murs?: DeltaTable<Mur>;
  readonly motifs?: DeltaTable<MotifHachure>;
  readonly notes?: DeltaTable<NoteProjet>;
  readonly feuilles?: DeltaTable<Feuille>;
  readonly reserves?: DeltaTable<Reserve>;
  readonly pointsVisite?: DeltaTable<PointVisite>;
  readonly dalles?: DeltaTable<Dalle>;
  readonly toitures?: DeltaTable<Toiture>;
  readonly escaliers?: DeltaTable<Escalier>;
  readonly escaliersV2?: DeltaTable<ObjetEscalierV2>;
  readonly gardeCorps?: DeltaTable<GardeCorps>;
  readonly rampes?: DeltaTable<Rampe>;
  readonly menuiseriesGenerees?: DeltaTable<MenuiserieGeneree>;
  readonly solsPlinthes?: DeltaTable<SolPlinthes>;
  readonly variantes?: DeltaTable<Variante>;
  readonly typesMurs?: DeltaTable<TypeMur>;
  readonly fonds?: DeltaTable<Fond>;
  readonly imagesVariation?: DeltaTable<OriginalFond>;
  readonly textures?: DeltaTable<ImageTexture>;
  readonly references?: DeltaTable<Reference>;
  readonly circuits?: DeltaTable<Circuit>;
  readonly appareils?: DeltaTable<AppareilElectrique>;
  readonly cables?: DeltaTable<CableElectrique>;
  /** `null` = repère retiré ; absent = inchangé. */
  readonly repere?: Repere | null;
  readonly reglages?: ReglagesPlanche | null;
  readonly enveloppe?: ReglagesEnveloppe | null;
  readonly planDeVol?: PlanDeVol | null;
  readonly parcoursVisite?: ParcoursVisite | null;
  readonly presentation?: ReglagesPresentation | null;
  readonly exigencesBim?: EnsembleExigences | null;
  readonly schemasParametriques?: SchemasParametriques | null;
  readonly zonesThermiques?: DonneesZonesThermiques | null;
  readonly classementMetre?: ClassementMetre | null;
}

export interface DeltaPlanche {
  readonly racine?: DeltaContexte;
  /** Définitions (groupes, composants) remplacées entières : leur contenu est un contexte complet. */
  readonly definitions?: DeltaTable<Definition>;
  readonly annotations?: DeltaAnnotations;
  readonly prochainId?: number;
}

const CLES_CONTEXTE = ["sommets", "aretes", "faces", "courbes", "occurrences"] as const;
const CLES_ANNOTATIONS = ["guides", "cotes", "textes", "plansDeCoupe", "materiaux", "balises", "scenes", "extrusions", "pieces", "reperes", "correspondances", "niveaux", "locaux", "murs", "dalles", "toitures", "escaliers", "escaliersV2", "gardeCorps", "rampes", "menuiseriesGenerees", "solsPlinthes", "variantes", "typesMurs", "motifs", "notes", "feuilles", "reserves", "pointsVisite", "fonds", "imagesVariation", "textures", "references", "circuits", "appareils", "cables"] as const;

function differenceTable<T>(a: Readonly<Record<Id, T>> | undefined, b: Readonly<Record<Id, T>> | undefined): DeltaTable<T> | undefined {
  if (a === b) return undefined;
  const aa = a ?? {};
  const bb = b ?? {};
  const d: Record<Id, T | null> = {};
  let n = 0;
  for (const id of Object.keys(aa)) {
    if (!(id in bb)) {
      d[id] = null;
      n++;
    } else if (aa[id] !== bb[id] && serialisationStable(aa[id]) !== serialisationStable(bb[id])) {
      d[id] = bb[id]!;
      n++;
    }
  }
  for (const id of Object.keys(bb)) {
    if (!(id in aa)) {
      d[id] = bb[id]!;
      n++;
    }
  }
  return n ? d : undefined;
}

function appliquerTable<T>(table: Readonly<Record<Id, T>> | undefined, d: DeltaTable<T> | undefined): Readonly<Record<Id, T>> | undefined {
  if (!d) return table;
  const r: Record<Id, T> = { ...(table ?? {}) };
  for (const [id, v] of Object.entries(d)) {
    if (v === null) delete r[id];
    else r[id] = v;
  }
  return r;
}

const memeValeur = (a: unknown, b: unknown) => a === b || serialisationStable(a) === serialisationStable(b);

/** Ce qui change de `avant` à `apres`, ou `null` si les deux modèles sont identiques. */
export function differencePlanche(avant: Modele, apres: Modele): DeltaPlanche | null {
  if (avant === apres) return null;
  const delta: { -readonly [K in keyof DeltaPlanche]: DeltaPlanche[K] } = {};
  const racine: { -readonly [K in keyof DeltaContexte]: DeltaContexte[K] } = {};
  let r = false;
  for (const k of CLES_CONTEXTE) {
    const d = differenceTable(avant.racine[k] as Readonly<Record<Id, unknown>>, apres.racine[k] as Readonly<Record<Id, unknown>>);
    if (d) {
      (racine as Record<string, unknown>)[k] = d;
      r = true;
    }
  }
  if (r) delta.racine = racine;
  const defs = differenceTable(avant.definitions, apres.definitions);
  if (defs) delta.definitions = defs;
  const an: { -readonly [K in keyof DeltaAnnotations]: DeltaAnnotations[K] } = {};
  let a = false;
  const aa: Partial<Annotations> = avant.annotations ?? {};
  const ab: Partial<Annotations> = apres.annotations ?? {};
  for (const k of CLES_ANNOTATIONS) {
    const d = differenceTable(aa[k] as Readonly<Record<Id, unknown>> | undefined, ab[k] as Readonly<Record<Id, unknown>> | undefined);
    if (d) {
      (an as Record<string, unknown>)[k] = d;
      a = true;
    }
  }
  if (!memeValeur(aa.repere, ab.repere)) {
    an.repere = ab.repere ?? null;
    a = true;
  }
  if (!memeValeur(aa.reglages, ab.reglages)) {
    an.reglages = ab.reglages ?? null;
    a = true;
  }
  if (!memeValeur(aa.enveloppe, ab.enveloppe)) {
    an.enveloppe = ab.enveloppe ?? null;
    a = true;
  }
  if (!memeValeur(aa.planDeVol, ab.planDeVol)) {
    an.planDeVol = ab.planDeVol ?? null;
    a = true;
  }
  if (!memeValeur(aa.parcoursVisite, ab.parcoursVisite)) {
    an.parcoursVisite = ab.parcoursVisite ?? null;
    a = true;
  }
  if (!memeValeur(aa.presentation, ab.presentation)) {
    an.presentation = ab.presentation ?? null;
    a = true;
  }
  if (!memeValeur(aa.exigencesBim, ab.exigencesBim)) {
    an.exigencesBim = ab.exigencesBim ?? null;
    a = true;
  }
  if (!memeValeur(aa.schemasParametriques, ab.schemasParametriques)) { an.schemasParametriques = ab.schemasParametriques ?? null; a = true; }
  if (!memeValeur(aa.zonesThermiques, ab.zonesThermiques)) {
    an.zonesThermiques = ab.zonesThermiques ?? null;
    a = true;
  }
  if (!memeValeur(aa.classementMetre, ab.classementMetre)) {
    an.classementMetre = ab.classementMetre ?? null;
    a = true;
  }
  if (a) delta.annotations = an;
  if (avant.prochainId !== apres.prochainId) delta.prochainId = apres.prochainId;
  return Object.keys(delta).length ? delta : null;
}

/** Applique un delta : le modèle d'arrivée (le modèle de départ n'est pas modifié). */
export function appliquerDeltaPlanche(m: Modele, delta: DeltaPlanche): Modele {
  let racine: Contexte = m.racine;
  if (delta.racine) {
    const r = { ...m.racine } as { -readonly [K in keyof Contexte]: Contexte[K] };
    for (const k of CLES_CONTEXTE) (r as Record<string, unknown>)[k] = appliquerTable(m.racine[k] as Readonly<Record<Id, unknown>>, delta.racine[k] as DeltaTable<unknown> | undefined);
    racine = r;
  }
  const definitions = (appliquerTable(m.definitions, delta.definitions) ?? {}) as Readonly<Record<Id, Definition>>;
  let annotations = m.annotations;
  if (delta.annotations) {
    const an = { ...(m.annotations ?? annotationsVides()) } as Record<string, unknown>;
    for (const k of CLES_ANNOTATIONS) an[k] = appliquerTable((m.annotations?.[k] ?? {}) as Readonly<Record<Id, unknown>>, delta.annotations[k] as DeltaTable<unknown> | undefined) ?? {};
    // Un delta de classement ou de mur ne crée pas une table de scènes absente.
    if (!m.annotations?.scenes && !delta.annotations.scenes) delete an["scenes"];
    // Table facultative (D-196) : absente plutôt que vide, comme la produit le noyau.
    if (Object.keys(an["extrusions"] as object).length === 0) delete an["extrusions"];
    if (an["pieces"] !== undefined && Object.keys(an["pieces"] as object).length === 0) delete an["pieces"];
    if (an["reperes"] !== undefined && Object.keys(an["reperes"] as object).length === 0) delete an["reperes"];
    if (an["correspondances"] !== undefined && Object.keys(an["correspondances"] as object).length === 0) delete an["correspondances"];
    if (an["niveaux"] !== undefined && Object.keys(an["niveaux"] as object).length === 0) delete an["niveaux"];
    if (an["locaux"] !== undefined && Object.keys(an["locaux"] as object).length === 0) delete an["locaux"];
    if (an["murs"] !== undefined && Object.keys(an["murs"] as object).length === 0) delete an["murs"];
    if (an["motifs"] !== undefined && Object.keys(an["motifs"] as object).length === 0) delete an["motifs"];
    if (an["notes"] !== undefined && Object.keys(an["notes"] as object).length === 0) delete an["notes"];
    if (an["feuilles"] !== undefined && Object.keys(an["feuilles"] as object).length === 0) delete an["feuilles"];
    if (an["reserves"] !== undefined && Object.keys(an["reserves"] as object).length === 0) delete an["reserves"];
    if (an["pointsVisite"] !== undefined && Object.keys(an["pointsVisite"] as object).length === 0) delete an["pointsVisite"];
    if (an["dalles"] !== undefined && Object.keys(an["dalles"] as object).length === 0) delete an["dalles"];
    if (an["toitures"] !== undefined && Object.keys(an["toitures"] as object).length === 0) delete an["toitures"];
    if (an["escaliers"] !== undefined && Object.keys(an["escaliers"] as object).length === 0) delete an["escaliers"];
    if (an["escaliersV2"] !== undefined && Object.keys(an["escaliersV2"] as object).length === 0) delete an["escaliersV2"];
    if (an["gardeCorps"] !== undefined && Object.keys(an["gardeCorps"] as object).length === 0) delete an["gardeCorps"];
    if (an["rampes"] !== undefined && Object.keys(an["rampes"] as object).length === 0) delete an["rampes"];
    if (an["menuiseriesGenerees"] !== undefined && Object.keys(an["menuiseriesGenerees"] as object).length === 0) delete an["menuiseriesGenerees"];
    if (an["solsPlinthes"] !== undefined && Object.keys(an["solsPlinthes"] as object).length === 0) delete an["solsPlinthes"];
    if (an["variantes"] !== undefined && Object.keys(an["variantes"] as object).length === 0) delete an["variantes"];
    if (an["typesMurs"] !== undefined && Object.keys(an["typesMurs"] as object).length === 0) delete an["typesMurs"];
    if (an["fonds"] !== undefined && Object.keys(an["fonds"] as object).length === 0) delete an["fonds"];
    if (an["references"] !== undefined && Object.keys(an["references"] as object).length === 0) delete an["references"];
    for (const k of ["imagesVariation", "textures", "circuits", "appareils", "cables"]) if (an[k] !== undefined && Object.keys(an[k] as object).length === 0) delete an[k];
    if (delta.annotations.repere !== undefined) {
      if (delta.annotations.repere === null) delete an["repere"];
      else an["repere"] = delta.annotations.repere;
    }
    if (delta.annotations.reglages !== undefined) {
      if (delta.annotations.reglages === null) delete an["reglages"];
      else an["reglages"] = delta.annotations.reglages;
    }
    if (delta.annotations.enveloppe !== undefined) {
      if (delta.annotations.enveloppe === null) delete an["enveloppe"];
      else an["enveloppe"] = delta.annotations.enveloppe;
    }
    if (delta.annotations.planDeVol !== undefined) {
      if (delta.annotations.planDeVol === null) delete an["planDeVol"];
      else an["planDeVol"] = delta.annotations.planDeVol;
    }
    if (delta.annotations.parcoursVisite !== undefined) {
      if (delta.annotations.parcoursVisite === null) delete an["parcoursVisite"];
      else an["parcoursVisite"] = delta.annotations.parcoursVisite;
    }
    if (delta.annotations.presentation !== undefined) {
      if (delta.annotations.presentation === null) delete an["presentation"];
      else an["presentation"] = delta.annotations.presentation;
    }
    if (delta.annotations.exigencesBim !== undefined) {
      if (delta.annotations.exigencesBim === null) delete an["exigencesBim"];
      else an["exigencesBim"] = delta.annotations.exigencesBim;
    }
    if (delta.annotations.schemasParametriques !== undefined) {
      if (delta.annotations.schemasParametriques === null) delete an["schemasParametriques"];
      else an["schemasParametriques"] = delta.annotations.schemasParametriques;
    }
    if (delta.annotations.zonesThermiques !== undefined) {
      if (delta.annotations.zonesThermiques === null) delete an["zonesThermiques"];
      else an["zonesThermiques"] = delta.annotations.zonesThermiques;
    }
    if (delta.annotations.classementMetre !== undefined) {
      if (delta.annotations.classementMetre === null) delete an["classementMetre"];
      else an["classementMetre"] = delta.annotations.classementMetre;
    }
    annotations = an as unknown as Annotations;
  }
  return { racine, definitions, prochainId: delta.prochainId ?? m.prochainId, ...(annotations ? { annotations } : {}) };
}

const annotationsVides = (): Annotations => ({ guides: {}, cotes: {}, textes: {}, plansDeCoupe: {}, materiaux: {}, balises: {} });

// ---------------------------------------------------------------------------------------------------------------
// Empreinte et lecture validée

/** Sérialisation JSON à clés triées (l'ordre des clés d'un objet n'est pas garanti d'un côté à l'autre). */
export function serialisationStable(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(serialisationStable).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${serialisationStable(o[k])}`)
    .join(",")}}`;
}

/**
 * Forme canonique pour l'empreinte : sections d'annotations vides retirées, `annotations` absent quand il ne reste rien.
 * Deux modèles équivalents (annotations absentes ou vides) ont ainsi la même empreinte, d'où qu'ils viennent.
 */
export function canoniquePlanche(m: Modele): Modele {
  if (!m.annotations) return m;
  const an: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(m.annotations as unknown as Record<string, unknown>)) {
    if (v === undefined || v === null) continue;
    if (typeof v === "object" && !Array.isArray(v) && Object.keys(v as object).length === 0) continue;
    an[k] = v;
  }
  const { annotations: _a, ...reste } = m;
  void _a;
  return Object.keys(an).length ? { ...reste, annotations: an as unknown as Annotations } : reste;
}

/** FNV-1a 64 bits (deux moitiés de 32 bits) sur la sérialisation stable de la forme canonique : 16 caractères hexadécimaux. */
export function empreintePlanche(m: Modele): string {
  const texte = serialisationStable(canoniquePlanche(m));
  let h1 = 0x811c9dc5;
  let h2 = 0xcbf29ce4;
  for (let i = 0; i < texte.length; i++) {
    const c = texte.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ((c * 31 + (h1 & 0xff)) & 0xffff), 0x01000193) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v) && !portePrototype(v);
const estNombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const estId = (v: unknown): v is Id => typeof v === "string" && v.length > 0 && v.length <= 64;
const estVec3 = (v: unknown): boolean => estObjet(v) && estNombre(v["x"]) && estNombre(v["y"]) && estNombre(v["z"]);
const estBoucle = (v: unknown): boolean => Array.isArray(v) && v.length >= 3 && v.every(estId);

/** Validateurs d'entités (valeurs reçues d'un client : jamais crues sur parole). */
export const validateursEntites: Record<(typeof CLES_CONTEXTE)[number], (id: Id, v: unknown) => boolean> = {
  sommets: (id, v) => estObjet(v) && v["id"] === id && estVec3(v["position"]),
  aretes: (id, v) => estObjet(v) && v["id"] === id && estId(v["a"]) && estId(v["b"]) && v["a"] !== v["b"] && (v["courbe"] === undefined || estId(v["courbe"])) && (v["mesureeTelemetre"] === undefined || (estNombre(v["mesureeTelemetre"]) && (v["mesureeTelemetre"] as number) > 0)),
  faces: (id, v) => estObjet(v) && v["id"] === id && estBoucle(v["exterieur"]) && Array.isArray(v["trous"]) && v["trous"].every(estBoucle) && estVec3(v["normale"]) && (v["calage"] === undefined || estCalageTexture(v["calage"])),
  courbes: (id, v) => estObjet(v) && v["id"] === id && ["cercle", "polygone", "arc", "libre"].includes(v["genre"] as string) && Array.isArray(v["aretes"]) && v["aretes"].every(estId) && estVec3(v["centre"]) && estNombre(v["rayon"]) && estVec3(v["normale"]) && (v["controle"] === undefined || estControleCourbe(v["controle"])),
  occurrences: (id, v) => estObjet(v) && v["id"] === id && estId(v["definition"]) && Array.isArray(v["transformation"]) && v["transformation"].length === 16 && v["transformation"].every(estNombre) && (v["niveau"] === undefined || estId(v["niveau"])) && (v["statut"] === undefined || estStatutTravaux(v["statut"])) && (v["ifc"] === undefined || estIdentiteIfc(v["ifc"])) && (v["copieDe"] === undefined || estId(v["copieDe"])) && sansCleReservee(v["donnees"]),
};

/** Lien de surface étendue (D-196) : genre, sources, vecteur ou distance, instantanés de positions — jamais cru sur parole. */
export function estExtrusion(id: Id, v: unknown): boolean {
  if (!estObjet(v) || v["id"] !== id) return false;
  const positions = (t: unknown) => estObjet(t) && Object.entries(t).every(([k, p]) => estId(k) && estVec3(p));
  const sources = v["sources"];
  if (!Array.isArray(sources) || sources.length === 0 || !sources.every(estId)) return false;
  if (typeof v["symetrique"] !== "boolean" || !positions(v["sommetsSources"]) || !positions(v["sommetsCrees"])) return false;
  if (!estNombre(v["faces"]) || !Number.isInteger(v["faces"]) || (v["faces"] as number) < 0) return false;
  if (v["genre"] === "balayage") return estVec3(v["vecteur"]);
  if (v["genre"] === "couronne") return estNombre(v["distance"]);
  return false;
}

/** (Lot L11) Lien pièce ↔ arête source : identifiants, positions, instantané de la pièce — jamais cru sur parole. */
export function estLienPiece(id: Id, v: unknown): boolean {
  if (!estObjet(v) || v["id"] !== id) return false;
  if (!estId(v["arete"]) || !estId(v["a"]) || !estId(v["b"]) || v["a"] === v["b"] || !estVec3(v["posA"]) || !estVec3(v["posB"])) return false;
  const onglet = (o: unknown) => o === undefined || (estObjet(o) && estId(o["arete"]) && estId(o["sommet"]) && estVec3(o["pos"]));
  if (!onglet(v["ongletDebut"]) || !onglet(v["ongletFin"])) return false;
  if (!estId(v["definition"]) || typeof v["empreinte"] !== "string") return false;
  const m = v["transformation"];
  if (!Array.isArray(m) || m.length !== 16 || !m.every(estNombre)) return false;
  return v["haut"] === undefined || estVec3(v["haut"]);
}

const estPointSection = (p: unknown): boolean => estObjet(p) && estNombre(p["y"]) && estNombre(p["z"]);
const estBoucleSection = (b: unknown): boolean => Array.isArray(b) && b.length >= 3 && b.every(estPointSection);

/** (Lot L11) Métadonnées de pièce portées par une définition : section, source, placement, longueur. */
export function estMetadonneesPiece(v: unknown): boolean {
  if (!estObjet(v) || typeof v["designation"] !== "string" || !estNombre(v["longueur"])) return false;
  const s = v["section"];
  if (!estObjet(s) || !estBoucleSection(s["exterieur"]) || !Array.isArray(s["trous"]) || !s["trous"].every(estBoucleSection)) return false;
  const src = v["source"];
  if (!estObjet(src) || !(src["genre"] === "saisie" || (src["genre"] === "catalogue" && typeof src["source"] === "string" && typeof src["edition"] === "string"))) return false;
  if (src["masseLineique"] !== undefined && !(estNombre(src["masseLineique"]) && (src["masseLineique"] as number) > 0)) return false;
  const p = v["placement"];
  if (!estObjet(p) || !["centre", "haut-gauche", "haut-droite", "bas-droite", "bas-gauche"].includes(p["point"] as string)) return false;
  if (typeof p["rotation90"] !== "boolean" || !estNombre(p["decalageDebut"]) || !estNombre(p["decalageFin"])) return false;
  if (p["position"] !== undefined && !["centre", "exterieur", "interieur"].includes(p["position"] as string)) return false;
  if (p["rotationAxe"] !== undefined && !estNombre(p["rotationAxe"])) return false;
  return v["cote"] === undefined || v["cote"] === -1 || v["cote"] === 0 || v["cote"] === 1;
}

function estContexte(c: unknown): c is Contexte {
  if (!estObjet(c)) return false;
  for (const k of CLES_CONTEXTE) {
    const table = c[k];
    if (!estObjet(table)) return false;
    for (const [id, v] of Object.entries(table)) if (!validateursEntites[k](id, v)) return false;
  }
  // Références internes : arêtes vers des sommets du contexte, boucles de faces vers des sommets.
  const ctx = c as unknown as Contexte;
  for (const a of Object.values(ctx.aretes)) if (!ctx.sommets[a.a] || !ctx.sommets[a.b]) return false;
  for (const f of Object.values(ctx.faces)) for (const b of [f.exterieur, ...f.trous]) for (const s of b) if (!ctx.sommets[s]) return false;
  return true;
}

const estDefinition = (id: Id, d: unknown): d is Definition =>
  estObjet(d) && d["id"] === id && typeof d["nom"] === "string" && (d["genre"] === "groupe" || d["genre"] === "composant") && estContexte(d["contenu"]) && (d["piece"] === undefined || estMetadonneesPiece(d["piece"])) && (d["dynamique"] === undefined || estComposantDynamique(d["dynamique"])) && (d["volumeCompose"] === undefined || estVolumeCompose(d["volumeCompose"])) && (d["classeIfc"] === undefined || estClasseIfcDefinition(d["classeIfc"])) && (d["proprietesIfc"] === undefined || estJeuxProprietesIfc(d["proprietesIfc"])) && (d["classifications"] === undefined || estClassifications(d["classifications"])) && (d["calepinage"] === undefined || estMetadonneesCalepinage(d["calepinage"])) && (d["provenanceMetre"] === undefined || d["provenanceMetre"] === "mur" || d["provenanceMetre"] === "groupement") && sansCleReservee(d["donnees"]);

/** Modèle de la Planche lu d'une valeur quelconque (JSON reçu, brouillon), ou `null` s'il est mal formé : chaque sommet, arête, face, courbe, occurrence et définition est vérifié, ainsi que les références internes. */
export function lireModelePlanche(brut: unknown, motif?: (raison: string) => void): Modele | null {
  if (!estObjet(brut) || !estContexte(brut["racine"]) || !estObjet(brut["definitions"]) || !estNombre(brut["prochainId"]) || !Number.isInteger(brut["prochainId"]) || (brut["prochainId"] as number) < 0) return null;
  const definitions = brut["definitions"];
  for (const [id, d] of Object.entries(definitions)) if (!estDefinition(id, d)) return null;
  const occurrences = (c: Contexte) => Object.values(c.occurrences);
  for (const o of [...occurrences(brut["racine"]), ...Object.values(definitions).flatMap((d) => occurrences((d as Definition).contenu))]) if (!definitions[o.definition]) return null;
  // (F04) Volumes composés : définitions citées présentes, aucun volume qui se contient.
  if (!volumesCoherents(definitions as Readonly<Record<Id, Definition>>)) return null;
  const an = brut["annotations"];
  if (an !== undefined && !estObjet(an)) return null;
  if (an) {
    for (const k of CLES_ANNOTATIONS) if (an[k] !== undefined && !(estObjet(an[k]) && Object.entries(an[k] as object).every(([id, v]) => estObjet(v) && v["id"] === id))) return null;
    if (an["extrusions"] !== undefined && !Object.entries(an["extrusions"] as object).every(([id, v]) => estExtrusion(id, v))) return null;
    if (an["pieces"] !== undefined && !Object.entries(an["pieces"] as object).every(([id, v]) => estLienPiece(id, v))) return null;
    if (an["reperes"] !== undefined && !Object.entries(an["reperes"] as object).every(([id, v]) => repereEnregistreValide(v) && v.id === id)) return null;
    if (an["niveaux"] !== undefined && !Object.entries(an["niveaux"] as object).every(([id, v]) => estNiveau(id, v))) return null;
    if (an["locaux"] !== undefined && !(estObjet(an["locaux"]) && Object.entries(an["locaux"]).every(([id, v]) => estLocal(id, v)))) return null;
    if (an["murs"] !== undefined && !(estObjet(an["murs"]) && Object.entries(an["murs"]).every(([id, v]) => estMur(id, v)))) return null;
    if (an["motifs"] !== undefined && !(estObjet(an["motifs"]) && Object.entries(an["motifs"]).every(([id, v]) => estMotif(id, v)))) return null;
    if (an["notes"] !== undefined && !estNotesProjet(an["notes"])) return null;
    if (an["feuilles"] !== undefined && !(estObjet(an["feuilles"]) && Object.entries(an["feuilles"]).every(([id, v]) => estFeuille(id, v)))) return null;
    if (an["reserves"] !== undefined && !(estObjet(an["reserves"]) && Object.entries(an["reserves"]).every(([id, v]) => estReserve(id, v)))) return null;
    if (an["pointsVisite"] !== undefined && !(estObjet(an["pointsVisite"]) && Object.entries(an["pointsVisite"]).every(([id, v]) => estPointVisite(id, v)))) return null;
    if (an["dalles"] !== undefined && !(estObjet(an["dalles"]) && Object.entries(an["dalles"]).every(([id, v]) => estDalle(id, v)))) return null;
    if (an["toitures"] !== undefined && !(estObjet(an["toitures"]) && Object.entries(an["toitures"]).every(([id, v]) => estToiture(id, v)))) return null;
    if (an["escaliers"] !== undefined && !(estObjet(an["escaliers"]) && Object.entries(an["escaliers"]).every(([id, v]) => estEscalier(id, v)))) return null;
    if (an["escaliersV2"] !== undefined) {
      if (!estObjet(an["escaliersV2"])) return null;
      const droite = an["escaliers"] as Readonly<Record<Id, Escalier>> | undefined;
      const occupees = new Set(Object.values(droite ?? {}).map(e => e.occurrence));
      for (const [id, v] of Object.entries(an["escaliersV2"])) {
        if (!estObjetEscalierV2(id, v) || occupees.has(v.occurrence) || droite?.[id]) return null;
        occupees.add(v.occurrence);
      }
    }
    if (an["gardeCorps"] !== undefined && !(estObjet(an["gardeCorps"]) && Object.entries(an["gardeCorps"]).every(([id, v]) => estGardeCorps(id, v)))) return null;
    if (an["rampes"] !== undefined && !(estObjet(an["rampes"]) && Object.entries(an["rampes"]).every(([id, v]) => estRampe(id, v)))) return null;
    if (an["menuiseriesGenerees"] !== undefined && !(estObjet(an["menuiseriesGenerees"]) && Object.entries(an["menuiseriesGenerees"]).every(([id, v]) => estMenuiserieGeneree(id, v)))) return null;
    if (an["solsPlinthes"] !== undefined && !(estObjet(an["solsPlinthes"]) && Object.entries(an["solsPlinthes"]).every(([id, v]) => estSolPlinthes(id, v)))) return null;
    if (an["typesMurs"] !== undefined && !(estObjet(an["typesMurs"]) && Object.entries(an["typesMurs"]).every(([id, v]) => estTypeMur(id, v)))) return null;
    if (an["variantes"] !== undefined && !(estObjet(an["variantes"]) && Object.entries(an["variantes"]).every(([id, v]) => estVariante(id, v)) && variantesCoherentes(an as never))) return null;
    if (an["imagesVariation"] !== undefined && !(estObjet(an["imagesVariation"]) && Object.entries(an["imagesVariation"]).every(([id, v]) => estOriginalFond(v) && v.id === id))) return null;
    if (an["fonds"] !== undefined && !(estObjet(an["fonds"]) && Object.entries(an["fonds"]).every(([id, v]) => estFond(id, v)))) return null;
    if (an["textures"] !== undefined && !(estObjet(an["textures"]) && Object.entries(an["textures"]).every(([id, v]) => estImageTexture(id, v)))) return null;
    if (an["materiaux"] !== undefined && estObjet(an["materiaux"]) && Object.values(an["materiaux"]).some((x) => estObjet(x) && ((x["texture"] !== undefined && !estTextureMatiere(x["texture"])) || (x["parametrique"] !== undefined && lireParametres(x["parametrique"]) === null) || (x["coloris"] !== undefined && lireColoris(x["coloris"]) === null) || (x["surface"] !== undefined && !estSurfaceMatiere(x["surface"])) || (x["lueLe"] !== undefined && !estJour(x["lueLe"]))))) return null;
    if (an["references"] !== undefined && !(estObjet(an["references"]) && Object.entries(an["references"]).every(([id, v]) => estReference(id, v)))) return null;
    if (an["circuits"] !== undefined && !(estObjet(an["circuits"]) && Object.entries(an["circuits"]).every(([id, v]) => estCircuit(id, v)))) return null;
    if (an["appareils"] !== undefined && !(estObjet(an["appareils"]) && Object.entries(an["appareils"]).every(([id, v]) => estAppareilElectrique(id, v)))) return null;
    if (an["cables"] !== undefined && !(estObjet(an["cables"]) && Object.entries(an["cables"]).every(([id, v]) => estCableElectrique(id, v)))) return null;
    if (an["repere"] !== undefined && !(estObjet(an["repere"]) && estVec3(an["repere"]["origine"]))) return null;
    if (an["enveloppe"] !== undefined && !estReglagesEnveloppe(an["enveloppe"])) return null;
    if (an["planDeVol"] !== undefined && !estPlanDeVol(an["planDeVol"])) return null;
    if (an["parcoursVisite"] !== undefined && !estParcoursVisite(an["parcoursVisite"])) return null;
    if (an["visiteClient"] !== undefined && !lireVisiteClient(an["visiteClient"])) return null;
    if (an["pointsClient"] !== undefined && !lirePointsClient(an["pointsClient"])) return null;
    if (an["presentation"] !== undefined && !estReglagesPresentation(an["presentation"])) return null;
    if (an["exigencesBim"] !== undefined && !estEnsembleExigences(an["exigencesBim"])) return null;
    if (an["schemasParametriques"] !== undefined && !estSchemasParametriques(an["schemasParametriques"])) return null;
    if (an["classementMetre"] !== undefined && !estClassementMetre(an["classementMetre"])) return null;
    if (an["zonesThermiques"] !== undefined && !estDonneesZones(an["zonesThermiques"])) return null;
    if (an["reglages"] !== undefined && !(estObjet(an["reglages"]) && sansCleReservee(an["reglages"]["donneesExtensions"]) && (an["reglages"]["emplacement"] === undefined || estEmplacement(an["reglages"]["emplacement"])) && (an["reglages"]["pointDeBase"] === undefined || estPointDeBase(an["reglages"]["pointDeBase"])) && (an["reglages"]["pointsControle"] === undefined || sontPointsControle(an["reglages"]["pointsControle"])) && (an["reglages"]["echellesAgence"] === undefined || estTableEchelles(an["reglages"]["echellesAgence"])) && (an["reglages"]["plumesAgence"] === undefined || estTablePlumes(an["reglages"]["plumesAgence"])) && (an["reglages"]["calquesAgence"] === undefined || estTableCalques(an["reglages"]["calquesAgence"])))) return null;
  }
  const modele = brut as unknown as Modele;
  const ids = new Set<string>(), supports = new Set<string>();
  for (const local of Object.values(modele.annotations?.locaux ?? {})) {
    if (!local.ifc) continue;
    const { globalId, support } = local.ifc;
    if (ids.has(globalId)) {
      motif?.("globalid-local-ifc-duplique");
      return null;
    }
    ids.add(globalId);
    if (support) {
      // Un sol déformé ou retiré se dit sur le local (`mesurerLocal`) : la Planche reste lisible.
      if (supports.has(support.occurrence)) {
        motif?.("support-local-ifc-partage");
        return null;
      }
      supports.add(support.occurrence);
    }
  }
  return modele;
}

/** Forme d'un delta reçu : tables d'objets ou de `null`, `prochainId` entier ; le contenu des entrées n'est pas revalidé ici. */
export function estDeltaPlanche(v: unknown): v is DeltaPlanche {
  if (!estObjet(v)) return false;
  const table = (t: unknown, valide: (id: Id, x: unknown) => boolean = (_id, x) => estObjet(x)) => estObjet(t) && Object.entries(t).every(([id, x]) => x === null || valide(id, x));
  if (v["racine"] !== undefined && (!estObjet(v["racine"]) || !Object.entries(v["racine"]).every(([k, t]) => (CLES_CONTEXTE as readonly string[]).includes(k) && table(t, validateursEntites[k as (typeof CLES_CONTEXTE)[number]])))) return false;
  if (v["definitions"] !== undefined && !table(v["definitions"], (id, x) => estDefinition(id, x))) return false;
  if (v["annotations"] !== undefined) {
    const an = v["annotations"];
    if (!estObjet(an)) return false;
    for (const [k, t] of Object.entries(an)) {
      if ((CLES_ANNOTATIONS as readonly string[]).includes(k)) {
        if (!(k === "extrusions" ? table(t, estExtrusion) : k === "pieces" ? table(t, estLienPiece) : k === "reperes" ? table(t, (id, x) => repereEnregistreValide(x) && x.id === id) : k === "niveaux" ? table(t, estNiveau) : k === "locaux" ? table(t, estLocal) : k === "murs" ? table(t, estMur) : k === "dalles" ? table(t, estDalle) : k === "toitures" ? table(t, estToiture) : k === "escaliers" ? table(t, estEscalier) : k === "escaliersV2" ? table(t, estObjetEscalierV2) : k === "variantes" ? table(t, estVariante) : k === "gardeCorps" ? table(t, estGardeCorps) : k === "rampes" ? table(t, estRampe) : k === "menuiseriesGenerees" ? table(t, estMenuiserieGeneree) : k === "solsPlinthes" ? table(t, estSolPlinthes) : k === "typesMurs" ? table(t, estTypeMur) : k === "motifs" ? table(t, estMotif) : k === "notes" ? table(t, estNoteProjet) : k === "feuilles" ? table(t, estFeuille) : k === "reserves" ? table(t, estReserve) : k === "pointsVisite" ? table(t, estPointVisite) : k === "fonds" ? table(t, estFond) : k === "imagesVariation" ? table(t, (id, x) => estOriginalFond(x) && x.id === id) : k === "textures" ? table(t, estImageTexture) : k === "materiaux" ? table(t, (_id, x) => estObjet(x) && (x["texture"] === undefined || estTextureMatiere(x["texture"])) && (x["parametrique"] === undefined || lireParametres(x["parametrique"]) !== null) && (x["coloris"] === undefined || lireColoris(x["coloris"]) !== null) && (x["surface"] === undefined || estSurfaceMatiere(x["surface"])) && (x["lueLe"] === undefined || estJour(x["lueLe"]))) : k === "references" ? table(t, estReference) : k === "circuits" ? table(t, estCircuit) : k === "appareils" ? table(t, estAppareilElectrique) : k === "cables" ? table(t, estCableElectrique) : table(t))) return false;
      } else if (k === "repere" || k === "reglages") {
        if (!(t === null || (estObjet(t) && sansCleReservee(t["donneesExtensions"])))) return false;
      } else if (k === "enveloppe") {
        if (!(t === null || estReglagesEnveloppe(t))) return false;
      } else if (k === "planDeVol") {
        if (!(t === null || estPlanDeVol(t))) return false;
      } else if (k === "parcoursVisite") {
        if (!(t === null || estParcoursVisite(t))) return false;
      } else if (k === "presentation") {
        if (!(t === null || estReglagesPresentation(t))) return false;
      } else if (k === "exigencesBim") {
        if (!(t === null || estEnsembleExigences(t))) return false;
      } else if (k === "schemasParametriques") {
        if (!(t === null || estSchemasParametriques(t))) return false;
      } else if (k === "classementMetre") {
        if (!(t === null || estClassementMetre(t))) return false;
      } else if (k === "zonesThermiques") {
        if (!(t === null || estDonneesZones(t))) return false;
      } else return false;
    }
  }
  if (v["prochainId"] !== undefined && !(typeof v["prochainId"] === "number" && Number.isInteger(v["prochainId"]) && v["prochainId"] >= 0)) return false;
  return Object.keys(v).every((k) => ["racine", "definitions", "annotations", "prochainId"].includes(k));
}
