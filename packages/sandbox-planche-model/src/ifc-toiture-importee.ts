/** Retour IFC des toits décomposés. Le type de dalle et l'agrégation sont deux faits indépendants. */
import { sha256Hex } from "./empreinte.js";
import { definirDonneesOccurrence, type Id, type Modele } from "./geometrie-libre.js";
import {
  candidatGlobalIdStep as guid, dependDeDefinitionRepetee, enumDe, listeDe, refDe, refsDe, texteDe,
  type EntiteIfcStep, type FichierStep,
} from "./ifc-step.js";
import { texteCanonique } from "./versions-l7.js";

export const DEFINITION_DUPLIQUEE = "definition-step-dupliquee";

export interface PerteToitureIfc {
  readonly pan: string | null;
  readonly toit: string | null;
  readonly motif: string;
}

interface Agregation {
  readonly toit: string;
  readonly nom: string | null;
  readonly type: string | null;
  readonly relation: string;
  readonly etage: string;
  /** Ensemble complet, indépendant de l'ordre des références dans le SET. */
  readonly membres: string;
}

interface PanLu {
  readonly pan: string;
  readonly roof: boolean;
  readonly lien: Agregation | null;
}

export interface ToituresLues {
  readonly pansToiture?: readonly PanScelle[];
  readonly pertesToitures?: readonly PerteToitureIfc[];
  /** Noms donnés par le fichier aux toitures de `pertesToitures`, par GlobalId. */
  readonly nomsToitures?: ReadonlyMap<string, string>;
}

const guidValide = (v: unknown): v is string => typeof v === "string" && /^[0-3][0-9A-Za-z_$]{21}$/.test(v);
const membres = (pans: string[]) => sha256Hex(pans.sort().join("|"));
const unique = <T>(liste: readonly T[] | undefined) => liste?.length === 1 ? liste[0] : undefined;

function ajouter<T>(table: Map<number, T[]>, cle: number, valeur: T) {
  const liste = table.get(cle);
  if (liste) liste.push(valeur);
  else table.set(cle, [valeur]);
}

/** Vérifier les références de la forme et du placement, sans interpréter leur géométrie. */
function referencesResolues(fichier: FichierStep, racine: EntiteIfcStep) {
  const visites = new Set<number>();
  const pile = [...racine.args];
  while (pile.length) {
    const arg = pile.pop();
    if (Array.isArray(arg)) {
      for (const element of arg) pile.push(element);
      continue;
    }
    const id = refDe(arg);
    if (id === null || visites.has(id)) continue;
    const e = fichier.entites.get(id);
    if (!e) return false;
    visites.add(id);
    for (const a of e.args) pile.push(a);
  }
  return true;
}

/** Atelier place le pan dans l'étage. Planche écrit son maillage en coordonnées monde. */
function placementConcordant(fichier: FichierStep, produit: EntiteIfcStep, niveau: EntiteIfcStep, toit?: EntiteIfcStep) {
  const cible = refDe(niveau.args[5]);
  const pl = fichier.entites.get(refDe(produit.args[5]) ?? -1);
  if (produit.args[5] === null && produit.args[6] === null) return true;
  if (pl?.type !== "IFCLOCALPLACEMENT" || !referencesResolues(fichier, pl)) return false;
  const parent = refDe(pl.args[0]);
  if (pl.args[0] !== null && !(parent !== null && (parent === cible || parent === refDe(toit?.args[5])))) return false;
  const visites = new Set<number>();
  let courant: EntiteIfcStep | undefined = pl;
  while (courant) {
    if (visites.has(courant.id) || courant.type !== "IFCLOCALPLACEMENT"
      || fichier.entites.get(refDe(courant.args[1]) ?? -1)?.type !== "IFCAXIS2PLACEMENT3D") return false;
    visites.add(courant.id);
    if (courant.args[0] === null) return true;
    courant = fichier.entites.get(refDe(courant.args[0]) ?? -1);
  }
  return false;
}

function hierarchieConcordante(niveau: EntiteIfcStep, parents: Map<number, EntiteIfcStep[]>, fichier: FichierStep) {
  const visites = new Set<number>();
  let enfant = niveau;
  while (parents.has(enfant.id)) {
    if (visites.has(enfant.id)) return false;
    visites.add(enfant.id);
    const relation = unique(parents.get(enfant.id));
    const parent = fichier.entites.get(refDe(relation?.args[4]) ?? -1);
    if (!parent) return false;
    enfant = parent;
  }
  return true;
}

/** Résoudre les références avant que la lecture des maillages n'aplatisse la hiérarchie. */
export function lireToitures(_contenu: string, fichier: FichierStep, objets: readonly { globalId: string }[]): ToituresLues {
  const { entites } = fichier;
  const toits: EntiteIfcStep[] = [];
  const dalles: EntiteIfcStep[] = [];
  for (const e of entites.values()) {
    if (e.type === "IFCROOF" && e.args[6] === null) toits.push(e);
    if (e.type === "IFCSLAB") dalles.push(e);
  }
  if (!toits.length && !fichier.ambiguites && !dalles.some(e => enumDe(e.args[8]) === "ROOF")) return {};

  const parents = new Map<number, EntiteIfcStep[]>();
  const decompositions = new Map<number, EntiteIfcStep[]>();
  const contenances = new Map<number, EntiteIfcStep[]>();
  const occurrences = new Map<string, number>();
  for (const e of entites.values()) {
    const id = guid(e);
    if (guidValide(id)) occurrences.set(id, (occurrences.get(id) ?? 0) + 1);
    if (e.type === "IFCRELAGGREGATES") {
      const parent = refDe(e.args[4]);
      if (parent !== null) ajouter(decompositions, parent, e);
      for (const enfant of refsDe(e.args[5])) ajouter(parents, enfant, e);
    }
    if (e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE") {
      for (const enfant of refsDe(e.args[4])) ajouter(contenances, enfant, e);
    }
  }
  const atteste = (id: string | null): id is string =>
    guidValide(id) && occurrences.get(id) === 1 && !fichier.ambiguites?.globalIds.has(id);
  // Remonter les relations par enfant, sans suivre les autres membres de la
  // contenance ou les étages frères. Seul le SET du toit doit être complet.
  const refus = new Set<number>();
  function chaineAmbigue(refs: number[]) {
    if (!fichier.ambiguites) return false;
    const visites = new Set<number>();
    while (refs.length) {
      const id = refs.pop()!;
      if (visites.has(id)) continue;
      visites.add(id);
      if (fichier.ambiguites.agregations.has(id) || fichier.ambiguites.contenances.has(id)
        || dependDeDefinitionRepetee(fichier, { ref: id })) return true;
      for (const r of parents.get(id) ?? []) {
        const parent = refDe(r.args[4]);
        if (parent !== null) refs.push(parent);
      }
      for (const r of contenances.get(id) ?? []) {
        const parent = refDe(r.args[5]);
        if (parent !== null) refs.push(parent);
      }
    }
    return false;
  }
  const maillages = new Set(objets.map(o => o.globalId));
  const pertes: PerteToitureIfc[] = [];
  const liens = new Map<number, Agregation>();
  const pansToiture: PanScelle[] = [];
  for (const parent of toits) {
    const toit = guid(parent);
    const relations = decompositions.get(parent.id);
    const relation = unique(relations);
    const enfants = (relations ?? []).flatMap(r => refsDe(r.args[5]));
    if (fichier.ambiguites?.parentsAgregations.has(parent.id) || chaineAmbigue([parent.id, ...enfants])) {
      // L'agrégation reste non attestée pour les consommateurs historiques.
      // Le second motif en précise la cause et suit les pans survivants.
      pertes.push({ toit, pan: null, motif: "agregation-non-attestee" },
        { toit, pan: null, motif: DEFINITION_DUPLIQUEE });
      for (const id of enfants) refus.add(id);
      continue;
    }
    const contenance = unique(contenances.get(parent.id));
    const niveau = entites.get(refDe(contenance?.args[5]) ?? -1);
    const etage = niveau && guid(niveau);
    const idRelation = relation && guid(relation);
    if (!contenance || !atteste(guid(contenance)) || listeDe(contenance.args[4]).some(a => {
      const ref = refDe(a);
      return ref === null || (!entites.has(ref) && !fichier.definitionsRepetees?.has(ref));
    })
      || !relation || !atteste(toit) || !idRelation || !atteste(idRelation) || parents.has(parent.id)
      || niveau?.type !== "IFCBUILDINGSTOREY" || !etage || !atteste(etage)
      || !hierarchieConcordante(niveau, parents, fichier) || !placementConcordant(fichier, parent, niveau)) {
      pertes.push({ toit, pan: null, motif: "agregation-non-attestee" });
      continue;
    }
    const refs = refsDe(relation.args[5]);
    const ids: string[] = [];
    for (const ref of refs) {
      const dalle = entites.get(ref);
      if (dalle?.type !== "IFCSLAB" || unique(parents.get(ref)) !== relation
        || decompositions.has(ref) || contenances.has(ref)) break;
      const forme = entites.get(refDe(dalle.args[6]) ?? -1);
      if (forme?.type !== "IFCPRODUCTDEFINITIONSHAPE" || !referencesResolues(fichier, forme)
        || !placementConcordant(fichier, dalle, niveau, parent)) break;
      const id = guid(dalle);
      if (!atteste(id) || !maillages.has(id)) break;
      ids.push(id);
    }
    if (!ids.length || ids.length !== listeDe(relation.args[5]).length) {
      pertes.push({ toit, pan: null, motif: "agregation-incomplete" });
      continue;
    }
    const lien = { toit, relation: idRelation, etage, membres: membres(ids),
      nom: texteDe(parent.args[2]), type: enumDe(parent.args[8]) };
    if (!lien.type || !TYPES_TOIT.has(lien.type)) pertes.push({ pan: null, toit, motif: "type-toit-non-represente" });
    for (const ref of refs) liens.set(ref, lien);
  }
  for (const dalle of dalles) {
    const pan = guid(dalle);
    const roof = enumDe(dalle.args[8]) === "ROOF";
    const lien = liens.get(dalle.id) ?? null;
    // Le lecteur exclut aussi les relations répétées et les toits répétés.
    // Les pans encore lisibles doivent conserver leur refus sans hériter d'un type.
    // Le refus ne vise qu'un pan établi : type ROOF, lien attesté ou parent d'agrégation IfcRoof (lu ou exclu).
    // Une dalle ordinaire sous une définition répétée garde sa seule perte de lecture générale.
    const estToit = (id: number | null) => id !== null
      && (entites.get(id)?.type === "IFCROOF" || !!fichier.ambiguites?.typesExclus?.get(id)?.has("IFCROOF"));
    const parentsLus = parents.get(dalle.id)?.map(r => refDe(r.args[4])) ?? [];
    const parentsExclus = [...(fichier.ambiguites?.parentsDesMembres?.get(dalle.id) ?? [])];
    const panEtabli = roof || !!lien || [...parentsLus, ...parentsExclus].some(estToit);
    const parentExclu = panEtabli && (fichier.ambiguites?.agregations.has(dalle.id) || parentsLus.some(parent =>
      parent !== null && fichier.definitionsRepetees?.has(parent)));
    if (refus.has(dalle.id) || parentExclu || (roof && !lien && chaineAmbigue([dalle.id]))) {
      pertes.push({ pan, toit: null, motif: DEFINITION_DUPLIQUEE });
      continue;
    }
    if (!roof && !lien) continue;
    if (!atteste(pan) || !maillages.has(pan)) {
      pertes.push({ pan, toit: lien?.toit ?? null, motif: "pan-non-atteste" });
      continue;
    }
    if (!roof && lien) pertes.push({ pan, toit: lien.toit, motif: "type-roof-absent" });
    if (!lien) pertes.push({ pan, toit: null, motif: "agregation-absente" });
    pansToiture.push(sceller({ pan, roof, lien }));
  }
  const nomsToitures = new Map<string, string>();
  for (const e of toits) {
    const id = guid(e), nom = texteDe(e.args[2])?.trim();
    if (id && nom && pertes.some(p => p.toit === id)) nomsToitures.set(id, nom);
  }
  return { ...(pansToiture.length ? { pansToiture } : {}), ...(pertes.length ? { pertesToitures: pertes } : {}), ...(nomsToitures.size ? { nomsToitures } : {}) };
}

interface PanPose extends PanLu {
  readonly occurrence: Id;
  readonly niveau: Id | null;
  readonly empreinte: string;
}

type PanScelle = PanLu & { readonly empreinte: string };

function verifierPan(valeur: unknown): valeur is PanLu {
  if (!valeur || typeof valeur !== "object" || Array.isArray(valeur)) return false;
  const p = valeur as PanLu;
  const a = p.lien;
  return guidValide(p.pan) && typeof p.roof === "boolean" && (a === null || (!!a
    && guidValide(a.toit) && guidValide(a.relation) && guidValide(a.etage)
    && (a.nom === null || typeof a.nom === "string") && (a.type === null || typeof a.type === "string")
    && typeof a.membres === "string"));
}

function sceller<T extends PanLu>(p: T) {
  return { ...p, empreinte: sha256Hex(texteCanonique(p)) };
}

function preuveValide(valeur: unknown): valeur is PanScelle {
  if (!verifierPan(valeur)) return false;
  const { empreinte, ...pan } = valeur as PanScelle;
  return empreinte === sha256Hex(texteCanonique(pan));
}

/** La clé IFC est réservée aux échanges et exclue des propriétés d'extension exportées. */
export function poserToitures(modele: Modele, lecture: ToituresLues & {
  readonly objets: readonly { globalId: string; etage: string | null }[];
}, poses: readonly Id[], pertes: PerteToitureIfc[]) {
  const refus = new Set(lecture.pertesToitures?.filter(p => p.motif === DEFINITION_DUPLIQUEE).map(p => p.pan));
  if (!lecture.pansToiture && !refus.size) return modele;
  if (lecture.pansToiture !== undefined && !Array.isArray(lecture.pansToiture)) {
    pertes.push({ pan: null, toit: null, motif: "lecture-non-concordante" });
    return modele;
  }
  const etages = new Map(lecture.objets.map(o => [o.globalId, o.etage]));
  const parGuid = new Map<string, PanLu>();
  for (const p of lecture.pansToiture ?? []) {
    if (!preuveValide(p) || (p.lien && p.lien.etage !== etages.get(p.pan))) {
      pertes.push({ pan: p?.pan ?? null, toit: p?.lien?.toit ?? null, motif: "lecture-non-concordante" });
      continue;
    }
    parGuid.set(p.pan, p);
  }
  for (const id of poses) {
    const occ = modele.racine.occurrences[id];
    if (occ?.ifc?.classe !== "IfcSlab") continue;
    if (refus.has(occ.ifc.globalId)) {
      modele = definirDonneesOccurrence(modele, id, {
        ...occ.donnees, ifc: { ...occ.donnees?.ifc, refusToiture: DEFINITION_DUPLIQUEE },
      }).modele;
      continue;
    }
    const source = parGuid.get(occ.ifc.globalId);
    if (!source) continue;
    const niveau = occ.niveau ?? null;
    const { pan, roof, lien } = source;
    if (lien && !niveau) pertes.push({ pan, toit: lien.toit, motif: "niveau-non-importe" });
    const toiture = sceller({ pan, roof, lien, occurrence: id, niveau });
    modele = definirDonneesOccurrence(modele, id, {
      ...occ.donnees, ifc: { ...occ.donnees?.ifc, toiture },
    }).modele;
    parGuid.delete(pan);
  }
  for (const p of parGuid.values()) pertes.push({ pan: p.pan, toit: p.lien?.toit ?? null, motif: "pan-non-importe" });
  return modele;
}

function panPose(valeur: unknown): valeur is PanPose {
  return preuveValide(valeur) && "occurrence" in valeur && typeof valeur.occurrence === "string"
    && "niveau" in valeur && (valeur.niveau === null || typeof valeur.niveau === "string");
}

export interface GroupeToiture {
  readonly lien: Agregation;
  readonly niveau: Id;
  readonly pans: Id[];
}

/** Revalider aussi après copie, suppression partielle ou déplacement vers un autre étage. */
export function preparerToitures(m: Modele, maillages: readonly { id: Id }[]) {
  const pertes: PerteToitureIfc[] = [];
  const pansLus = new Set<Id>();
  const typesRoof = new Set<Id>();
  const groupes = new Map<string, GroupeToiture>();
  const conflits = new Set<string>();
  const occurrences = m.racine.occurrences;
  const quantites = new Map<string, number>();
  for (const occ of Object.values(occurrences)) {
    const id = occ.ifc?.globalId;
    if (id) quantites.set(id, (quantites.get(id) ?? 0) + 1);
  }
  for (const { id } of maillages) {
    const occ = occurrences[id];
    if (occ?.ifc?.classe === "IfcSlab" && occ.donnees?.ifc?.refusToiture === DEFINITION_DUPLIQUEE) {
      pertes.push({ pan: occ.ifc.globalId, toit: null, motif: DEFINITION_DUPLIQUEE });
      continue;
    }
    const preuve = occ?.donnees?.ifc?.toiture;
    if (preuve === undefined) continue;
    // Même une copie qui a perdu son lien ne peut pas partager le GlobalId du site.
    if (occ?.ifc?.classe === "IfcSlab") pansLus.add(id);
    if (!panPose(preuve) || occ?.ifc?.classe !== "IfcSlab" || preuve.occurrence !== id
      || preuve.pan !== occ.ifc.globalId || quantites.get(preuve.pan) !== 1) {
      pertes.push({ pan: occ?.ifc?.globalId ?? null, toit: null, motif: "pan-non-concordant" });
      continue;
    }
    if (preuve.roof) typesRoof.add(id);
    const { lien, niveau, pan } = preuve;
    if (!lien) continue;
    if (!niveau || occ.niveau !== niveau || !m.annotations?.niveaux?.[niveau]) {
      pertes.push({ pan, toit: lien.toit, motif: "niveau-non-concordant" });
      continue;
    }
    const groupe = groupes.get(lien.toit);
    if (groupe) {
      if (groupe.niveau !== niveau || texteCanonique(groupe.lien) !== texteCanonique(lien)) conflits.add(lien.toit);
      groupe.pans.push(id);
    } else groupes.set(lien.toit, { lien, niveau, pans: [id] });
  }
  const gardes: GroupeToiture[] = [];
  const reserves = new Set<string>();
  for (const { lien } of groupes.values()) {
    for (const id of [lien.toit, lien.relation]) {
      if (reserves.has(id) || quantites.has(id)) conflits.add(id);
      reserves.add(id);
    }
  }
  for (const groupe of groupes.values()) {
    const { lien, pans } = groupe;
    if (conflits.has(lien.toit) || conflits.has(lien.relation)
      || membres(pans.map(id => occurrences[id]!.ifc!.globalId)) !== lien.membres) {
      pertes.push({ pan: null, toit: lien.toit, motif: "agregation-non-concordante" });
    } else gardes.push(groupe);
  }
  return { pansLus, typesRoof, groupes: gardes, pertes };
}

// IfcRoofTypeEnum (ShapeType obligatoire en IFC2X3). Ne jamais interpoler une valeur libre.
const TYPES_TOIT = new Set([
  "FLAT_ROOF", "SHED_ROOF", "GABLE_ROOF", "HIP_ROOF", "HIPPED_GABLE_ROOF", "GAMBREL_ROOF",
  "MANSARD_ROOF", "BARREL_ROOF", "RAINBOW_ROOF", "BUTTERFLY_ROOF", "PAVILION_ROOF",
  "DOME_ROOF", "FREEFORM", "NOTDEFINED",
]);

export function typeToitIfc(type: string | null, ifc2x3: boolean) {
  return type && TYPES_TOIT.has(type) ? `.${type}.` : ifc2x3 ? ".NOTDEFINED." : "$";
}
