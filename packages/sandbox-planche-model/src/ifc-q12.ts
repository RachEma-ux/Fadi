import { empreintePlanche, lireModelePlanche } from "./delta.js";
import { sha256Hex } from "./empreinte.js";
import { boiteOccurrence, modeleVide, type Modele } from "./geometrie-libre.js";
import {
  lireGrapheIfcQ12, verifierBaieIfcQ12, verifierProduitIfcQ12, verifierTremieIfcQ12,
  type GrapheIfcQ12, type MotifIfcQ12,
} from "./ifc-q12-admission.js";
import {
  EMPREINTE_CORPUS_Q12, exporterReconstructionQ12, PSET_Q12, VERSION_Q12,
  type ProduitQ12, type ReconstructionQ12,
} from "./ifc-q12-export.js";
import { mesurerProduitsIfcQ12, type MetreProduitQ12 } from "./ifc-q12-quantites.js";
import { lireExtrusionIfcQ12 } from "./ifc-q12-surfaces.js";
import { texteIfcDe } from "./ifc-structure.js";
import { listeDe, refDe, texteDe, type ArgStep, type EntiteIfcStep } from "./ifc-step.js";
import { reconstruireCorpusQ12 } from "./q12-corpus.js";

export type MotifQualificationIfcQ12 = MotifIfcQ12 |
  "corpus-inconnu" | "preuve-corpus-invalide" | "preuve-produit-invalide" |
  "identifiant-pris" | "cible-non-vide" | "produit-divergent" |
  "geometrie-divergente" | "vide-hors-hote" | "export-non-qualifiable" | "metre-divergent" |
  "reconstruction-modifiee";

interface RefusQualificationQ12 {
  readonly ok: false;
  readonly motif: MotifQualificationIfcQ12;
  readonly sourceId?: string;
}

type ResultatQualificationQ12<T> = ({ readonly ok: true } & T) | RefusQualificationQ12;

const corpusVerifie = Symbol("corpus IFC Q12 vérifié");
interface EmpreintesReference {
  readonly dessin: string;
  readonly inventaire: string;
}
export type ReferenceIfcQ12 = ReconstructionQ12 & { readonly [corpusVerifie]: EmpreintesReference };

function empreintesReference(reference: ReconstructionQ12): EmpreintesReference {
  return { dessin: empreintePlanche(reference.modele), inventaire: sha256Hex(JSON.stringify([reference.provenance, reference.niveaux])) };
}

function referenceValide(reference: ReferenceIfcQ12): boolean {
  const attendu = reference[corpusVerifie];
  if (!attendu) return false;
  const courant = empreintesReference(reference);
  return courant.dessin === attendu.dessin && courant.inventaire === attendu.inventaire;
}

/** Le corpus du parcours Q12 est la révision versionnée, vérifiée sur ses octets avant décodage. */
export function preparerCorpusIfcQ12(texte: string): ResultatQualificationQ12<{ readonly reference: ReferenceIfcQ12 }> {
  if (sha256Hex(texte) !== EMPREINTE_CORPUS_Q12) return { ok: false, motif: "corpus-inconnu" };
  try {
    const reference = reconstruireCorpusQ12(JSON.parse(texte));
    if (!reference.ok) return { ok: false, motif: "preuve-corpus-invalide" };
    return { ok: true, reference: { ...reference, [corpusVerifie]: empreintesReference(reference) } };
  } catch {
    return { ok: false, motif: "preuve-corpus-invalide" };
  }
}

export function exporterIfcQ12(
  reference: ReferenceIfcQ12,
  options: { readonly nom: string; readonly maintenant: Date },
): ResultatQualificationQ12<ReturnType<typeof exporterReconstructionQ12> & {
  readonly provenance: ReconstructionQ12["provenance"];
  readonly niveaux: ReconstructionQ12["niveaux"];
  readonly metres: readonly MetreProduitQ12[];
}> {
  try {
    if (!referenceValide(reference)) return { ok: false, motif: "reconstruction-modifiee" };
    const exporte = exporterReconstructionQ12(reference, options);
    const lu = lireGrapheIfcQ12(exporte.contenu);
    if (!lu.ok) return lu;
    if (!produitsConnus(lu.graphe, exporte.produits)) return { ok: false, motif: "produit-divergent" };
    const mesure = mesurerProduitsIfcQ12(reference.modele, exporte.contenu, lu.graphe, exporte.produits);
    if (!mesure.ok) return mesure;
    return { ok: true, ...exporte, metres: mesure.metres, provenance: reference.provenance, niveaux: reference.niveaux };
  } catch {
    return { ok: false, motif: "export-non-qualifiable" };
  }
}

type IndexPreuves = ReadonlyMap<number, readonly EntiteIfcStep[]>;

function produitsConnus(graphe: GrapheIfcQ12, preuves: readonly ProduitQ12[]): boolean {
  const vides = new Set(preuves.flatMap(p => p.vides));
  const objets = new Set(preuves.map(p => p.globalId));
  for (const entite of graphe.entites.values()) {
    const globalId = texteDe(entite.args[0]) ?? "";
    if ((entite.type === "IFCOPENINGELEMENT" || entite.type === "IFCOPENINGSTANDARDCASE"
      || graphe.relationsVides.has(entite.id)) && !vides.has(globalId)) return false;
    if (/^IFC(WALL|DOOR|WINDOW|SLAB)(STANDARDCASE|ELEMENTEDCASE)?$/.test(entite.type) && !objets.has(globalId)) return false;
  }
  return true;
}

function indexerPreuves(graphe: GrapheIfcQ12): IndexPreuves {
  const preuves = new Map<number, EntiteIfcStep[]>();
  for (const rel of graphe.entites.values()) {
    if (rel.type !== "IFCRELDEFINESBYPROPERTIES") continue;
    const jeu = graphe.entites.get(refDe(rel.args[5]) ?? 0);
    if (jeu?.type !== "IFCPROPERTYSET" || texteDe(jeu.args[2]) !== PSET_Q12) continue;
    for (const arg of listeDe(rel.args[4])) {
      const id = refDe(arg);
      if (id === null) continue;
      const existantes = preuves.get(id);
      if (existantes) existantes.push(jeu);
      else preuves.set(id, [jeu]);
    }
  }
  return preuves;
}

function lirePreuve(graphe: GrapheIfcQ12, index: IndexPreuves, produit: number): Map<string, string> | null {
  const jeux = index.get(produit);
  if (jeux?.length !== 1) return null;
  const champs = new Map<string, string>();
  for (const arg of listeDe(jeux[0]!.args[4])) {
    const propriete = graphe.entites.get(refDe(arg) ?? 0);
    const nom = texteDe(propriete?.args[0]);
    const valeur = propriete?.args[2];
    if (!nom || champs.has(nom) || propriete?.type !== "IFCPROPERTYSINGLEVALUE" ||
      !valeur || typeof valeur !== "object" || !("valeur" in valeur) || valeur.type !== "IFCTEXT") return null;
    const texte = texteDe(valeur.valeur);
    if (texte === null) return null;
    champs.set(nom, texte);
  }
  return champs;
}

function preuveConforme(
  graphe: GrapheIfcQ12, index: IndexPreuves, produit: number, attendu: Readonly<Record<string, string>>,
): boolean {
  const lu = lirePreuve(graphe, index, produit);
  return lu !== null && lu.size === Object.keys(attendu).length &&
    Object.entries(attendu).every(([cle, valeur]) => lu.get(cle) === valeur);
}

function parentsAgreges(graphe: GrapheIfcQ12): ReadonlyMap<number, readonly number[]> {
  const parents = new Map<number, number[]>();
  for (const relation of graphe.entites.values()) {
    if (relation.type !== "IFCRELAGGREGATES") continue;
    const parent = refDe(relation.args[4]);
    if (parent === null) continue;
    for (const arg of listeDe(relation.args[5])) {
      const enfant = refDe(arg);
      if (enfant === null) continue;
      const attaches = parents.get(enfant);
      if (attaches) attaches.push(parent);
      else parents.set(enfant, [parent]);
    }
  }
  return parents;
}

function cheminNiveau(
  graphe: GrapheIfcQ12, parents: ReadonlyMap<number, readonly number[]>, niveau: EntiteIfcStep,
): string[] | null {
  let enfant = niveau.id;
  const identites: string[] = [];
  for (const classe of ["IFCBUILDING", "IFCSITE", "IFCPROJECT"]) {
    const ascendants = parents.get(enfant);
    if (ascendants?.length !== 1) return null;
    const parent = graphe.entites.get(ascendants[0]!);
    const identite = texteDe(parent?.args[0]);
    if (parent?.type !== classe || !identite) return null;
    identites.push(identite);
    enfant = parent.id;
  }
  return parents.has(enfant) ? null : identites;
}

/** Le contrôle porte sur les valeurs du graphe, indépendamment de la numérotation STEP. */
function signatureGeometrique(
  graphe: GrapheIfcQ12, produit: EntiteIfcStep, dimensions = false,
): string {
  const visites = new Set<number>();
  function valeur(arg: ArgStep | undefined): unknown {
    if (arg === null || typeof arg !== "object") return arg;
    if (Array.isArray(arg)) return arg.map(valeur);
    if ("valeur" in arg) return [arg.type, valeur(arg.valeur)];
    if (!("ref" in arg)) return arg;
    if (visites.has(arg.ref) || visites.size > 32) throw Error("placement ou représentation IFC récursive");
    const entite = graphe.entites.get(arg.ref);
    if (!entite) throw Error("représentation IFC absente");
    visites.add(arg.ref);
    const resultat = [entite.type, entite.args.map(valeur)];
    visites.delete(arg.ref);
    return resultat;
  }
  return JSON.stringify([valeur(produit.args[5]), valeur(produit.args[6]),
    ...(dimensions ? [valeur(produit.args[8]), valeur(produit.args[9])] : [])]);
}

function verifierRelationsEtForme(
  graphe: GrapheIfcQ12, attendu: GrapheIfcQ12, index: IndexPreuves, preuve: ProduitQ12, modele: Modele,
): RefusQualificationQ12 | null {
  const sourceId = preuve.sourceId;
  const produit = graphe.parGlobalId.get(preuve.globalId);
  const produitAttendu = attendu.parGlobalId.get(preuve.globalId);
  if (!produit || !produitAttendu || produit.type !== preuve.classe.toUpperCase()) {
    return { ok: false, motif: "produit-divergent", sourceId };
  }
  if (!preuveConforme(graphe, index, produit.id, {
    IdentifiantSource: sourceId, IdentifiantNatif: preuve.idNatif, OccurrenceNative: preuve.occurrence,
  })) return { ok: false, motif: "preuve-produit-invalide", sourceId };

  const baie = preuve.hote !== undefined;
  if (baie) {
    const hote = graphe.parGlobalId.get(preuve.hote!);
    if (!hote) return { ok: false, motif: "hote-contradictoire", sourceId };
    const resultat = verifierBaieIfcQ12(graphe, produit.id, hote.id);
    if (!resultat.ok) return { ...resultat, sourceId };
    if (texteDe(resultat.vide.args[0]) !== preuve.vides[0]) return { ok: false, motif: "hote-contradictoire", sourceId };
    if (texteDe(resultat.niveau.args[0]) !== preuve.niveau) return { ok: false, motif: "niveau-contradictoire", sourceId };
  } else {
    const resultat = verifierProduitIfcQ12(graphe, produit.id);
    if (!resultat.ok) return { ...resultat, sourceId };
    if (texteDe(resultat.niveau.args[0]) !== preuve.niveau) return { ok: false, motif: "niveau-contradictoire", sourceId };
  }

  for (const globalId of preuve.vides) {
    const vide = graphe.parGlobalId.get(globalId);
    const videAttendu = attendu.parGlobalId.get(globalId);
    if (!vide || !videAttendu) return { ok: false, motif: "relation-vide-absente", sourceId };
    if (!baie) {
      const resultat = verifierTremieIfcQ12(graphe, vide.id, produit.id);
      if (!resultat.ok) return { ...resultat, sourceId };
    }
    if (signatureGeometrique(graphe, vide) !== signatureGeometrique(attendu, videAttendu)) {
      const volume = lireExtrusionIfcQ12(graphe, vide);
      const boite = boiteOccurrence(modele, preuve.occurrence);
      // Un point au-delà de la boîte atteste une sortie du corps. Pour les autres
      // divergences, le profil ne suffit pas à conclure où se trouve le vide.
      const pas = 1e-6;
      const hors = volume && boite && (volume.base < boite.min.z - pas
        || volume.base + volume.hauteur > boite.max.z + pas
        || volume.anneau.some(p => p.x < boite.min.x - pas || p.x > boite.max.x + pas
          || p.y < boite.min.y - pas || p.y > boite.max.y + pas));
      return { ok: false, motif: hors ? "vide-hors-hote" : "geometrie-divergente", sourceId };
    }
  }

  if (signatureGeometrique(graphe, produit, baie) !== signatureGeometrique(attendu, produitAttendu, baie)) {
    return { ok: false, motif: "geometrie-divergente", sourceId };
  }
  return null;
}

function identifiantsNatifs(modele: Modele): ReadonlySet<string> {
  const annotation = modele.annotations;
  return new Set([
    ...Object.keys(modele.racine.occurrences),
    ...Object.keys(annotation?.murs ?? {}),
    ...Object.keys(annotation?.dalles ?? {}),
    ...Object.keys(annotation?.niveaux ?? {}),
    ...Object.values(annotation?.murs ?? {}).flatMap(m => (m.baies ?? []).map(b => b.id)),
  ]);
}

/** L’entrée qualifiée est explicite. En cas de refus, le modèle cible demeure intact. */
export function importerIfcQ12(
  cible: Modele, donnees: string | Uint8Array, reference: ReferenceIfcQ12,
): ResultatQualificationQ12<{
  readonly modele: Modele;
  readonly reference: ReferenceIfcQ12;
  readonly provenance: ReconstructionQ12["provenance"];
  readonly niveaux: ReconstructionQ12["niveaux"];
  readonly produits: readonly ProduitQ12[];
  readonly metres: readonly MetreProduitQ12[];
}> {
  if (!referenceValide(reference)) return { ok: false, motif: "reconstruction-modifiee" };
  let fichier: string;
  try {
    fichier = texteIfcDe(donnees);
  } catch {
    return { ok: false, motif: "step-illisible" };
  }
  const lu = lireGrapheIfcQ12(fichier);
  if (!lu.ok) return lu;
  const graphe = lu.graphe;
  const projet = [...graphe.entites.values()].find(e => e.type === "IFCPROJECT");
  const index = indexerPreuves(graphe);
  if (graphe.schema !== "IFC4X3_ADD2" || Object.values(graphe.unites).some(facteur => facteur !== 1) || !projet
    || !preuveConforme(graphe, index, projet.id, {
      Format: VERSION_Q12, Corpus: reference.provenance.nativeId, VersionCorpus: reference.provenance.sourceVersion,
      EmpreinteCorpus: EMPREINTE_CORPUS_Q12, EmpreinteDessin: reference[corpusVerifie].dessin, Statut: reference.provenance.statut,
    })) return { ok: false, motif: "preuve-corpus-invalide" };

  const pris = identifiantsNatifs(cible);
  for (const niveau of reference.niveaux) {
    if (niveau.id !== null && pris.has(niveau.id)) return { ok: false, motif: "identifiant-pris", sourceId: niveau.sourceId };
    for (const o of niveau.objets) {
      if (o.etat === "admis" && (pris.has(o.id) || pris.has(o.occurrence))) {
        return { ok: false, motif: "identifiant-pris", sourceId: o.sourceId };
      }
    }
  }
  if (empreintePlanche(cible) !== empreintePlanche(modeleVide())) return { ok: false, motif: "cible-non-vide" };

  const exportAttendu = exporterIfcQ12(reference, { nom: "Planche", maintenant: new Date(0) });
  if (!exportAttendu.ok) return exportAttendu;
  const resultatAttendu = lireGrapheIfcQ12(exportAttendu.contenu);
  if (!resultatAttendu.ok) return resultatAttendu;
  const attendu = resultatAttendu.graphe;
  if (!produitsConnus(graphe, exportAttendu.produits)) return { ok: false, motif: "produit-divergent" };
  try {
    const niveaux = new Set(exportAttendu.produits.map(p => p.niveau));
    const parents = parentsAgreges(graphe);
    const parentsAttendus = parentsAgreges(attendu);
    for (const id of niveaux) {
      const niveau = graphe.parGlobalId.get(id);
      const niveauAttendu = attendu.parGlobalId.get(id);
      if (!niveau || !niveauAttendu || niveau.type !== "IFCBUILDINGSTOREY"
        || niveau.args[9] !== niveauAttendu.args[9]
        || signatureGeometrique(graphe, niveau) !== signatureGeometrique(attendu, niveauAttendu)) {
        return { ok: false, motif: "niveau-contradictoire" };
      }
      const chemin = cheminNiveau(graphe, parents, niveau);
      const cheminAttendu = cheminNiveau(attendu, parentsAttendus, niveauAttendu);
      if (chemin === null || cheminAttendu === null || chemin.some((a, i) => a !== cheminAttendu[i])) {
        return { ok: false, motif: "niveau-contradictoire" };
      }
    }
    for (const preuve of exportAttendu.produits) {
      const refus = verifierRelationsEtForme(graphe, attendu, index, preuve, reference.modele);
      if (refus) return refus;
    }
  } catch {
    return { ok: false, motif: "geometrie-divergente" };
  }
  const mesure = mesurerProduitsIfcQ12(reference.modele, fichier, graphe, exportAttendu.produits);
  if (!mesure.ok) return mesure;
  const modele = lireModelePlanche(JSON.parse(JSON.stringify(reference.modele)));
  if (!modele || empreintePlanche(modele) !== reference[corpusVerifie].dessin) return { ok: false, motif: "preuve-corpus-invalide" };
  return { ok: true, modele, reference: { ...reference, modele }, provenance: reference.provenance,
    niveaux: reference.niveaux, produits: exportAttendu.produits, metres: mesure.metres };
}
