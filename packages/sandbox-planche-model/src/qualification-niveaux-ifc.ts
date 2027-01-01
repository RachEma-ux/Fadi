/** LOD-P4. Relevé d'un export Planche, sans réparation de l'import ni attribution d'un datum. */
import { globalIdsNiveaux } from "./echanges-ifc.js";
import type { Modele } from "./geometrie-libre.js";
import {
  type ArgStep, type EntiteIfcStep, type FichierStep, candidatGlobalIdStep, dependDeDefinitionRepetee,
  enumDe, lireStep, listeDe, nombreDe, refDe, refsDe, texteDe,
} from "./ifc-step.js";
import { DEFINITION_DUPLIQUEE, type GroupeToiture, preparerToitures } from "./ifc-toiture-importee.js";
import { classeurIfc, lireIfcStructure, type SchemaIfc, SCHEMAS_IFC } from "./ifc-structure.js";
import { coordonneeIfcPlanche, creerLecteurQualificationIfc } from "./lecture-qualification-ifc.js";

/** Correspondance fournie par la qualification source, avant toute relecture de la Planche. */
export interface PreuveNiveauIfc {
  readonly sourceId: string;
  readonly planId: string;
  readonly niveauId: string;
  readonly altitude: number | null;
  readonly unite: "m" | null;
  readonly repere: "local" | "cadastral" | "geographic" | null;
  readonly datum: string | null;
  /** Altitude déclarée de l'origine locale dans le datum vertical. */
  readonly reference: number | null;
  /** GlobalId des objets importés qui attestent le rattachement, jamais des noms ou des rangs. */
  readonly temoins: readonly string[];
}

interface EtatIfc {
  readonly modele: Modele;
  readonly contenu: string;
}

export interface DemandeNiveauxIfc extends EtatIfc {
  readonly piece: string;
  readonly version: string;
  readonly schema: SchemaIfc;
  readonly preuves: readonly PreuveNiveauIfc[];
  readonly reexport?: EtatIfc;
}

type MotifNiveauIfc =
  | typeof DEFINITION_DUPLIQUEE
  | "source-absente-ou-contradictoire" | "listes-absentes" | "identifiant-invalide" | "identifiant-duplique"
  | "niveau-sans-correspondance" | "identifiant-du-plan-divergent" | "altitude-non-declaree" | "altitude-divergente"
  | "lien-ifc-non-concordant" | "unite-ifc-non-concordante" | "placement-non-concordant"
  | "repere-non-concordant" | "datum-absent" | "datum-divergent" | "identite-non-conservee";

function identifiant(id: string): boolean {
  return typeof id === "string" && !!id && id.trim() === id && !Object.hasOwn(Object.prototype, id) && id !== "prototype";
}

function uniques<T>(valeurs: Iterable<T>, cle: (v: T) => string | null) {
  const index = new Map<string, T | null>();
  for (const v of valeurs) {
    const id = cle(v);
    if (id !== null) index.set(id, index.has(id) ? null : v);
  }
  return index;
}

function lireExport(contenu: string, schema: SchemaIfc) {
  let fichier: FichierStep;
  try {
    fichier = lireStep(contenu);
  } catch {
    return null;
  }
  if (fichier.schema !== schema || !SCHEMAS_IFC.includes(schema)) return null;
  const { entites } = fichier;
  const parGuid = uniques(entites.values(), candidatGlobalIdStep);
  // Ne pas recopier les grands tableaux de géométrie à chaque recherche.
  const parType = new Map<string, EntiteIfcStep[]>();
  const types = new Set(["IFCPROJECT", "IFCSITE", "IFCBUILDING", "IFCBUILDINGSTOREY", "IFCRELAGGREGATES",
    "IFCUNITASSIGNMENT", "IFCMAPCONVERSION", "IFCPROJECTEDCRS", "IFCRELCONTAINEDINSPATIALSTRUCTURE"]);
  for (const e of entites.values()) {
    if (!types.has(e.type)) continue;
    const liste = parType.get(e.type) ?? [];
    liste.push(e);
    parType.set(e.type, liste);
  }
  const unique = (type: string) => {
    const liste = parType.get(type) ?? [];
    return liste.length === 1 ? liste[0] : undefined;
  };
  const suivre = (arg: ArgStep | undefined, type: string) => {
    const id = refDe(arg);
    const e = id === null ? undefined : entites.get(id);
    return e?.type === type ? e : undefined;
  };

  // Le lecteur des produits exige un corps pour contrôler l'unité. Un étage, même vide, n'en a pas.
  const projet = unique("IFCPROJECT");
  const unites = suivre(projet?.args[8], "IFCUNITASSIGNMENT");
  const longueurs = refsDe(unites?.args[0]).map((id) => entites.get(id))
    .filter((u) => enumDe(u?.args[1]) === "LENGTHUNIT");
  const metre = longueurs[0];
  const unite = unites !== undefined && unites === unique("IFCUNITASSIGNMENT") && longueurs.length === 1
    && metre?.type === "IFCSIUNIT" && metre.args[2] === null && enumDe(metre.args[3]) === "METRE";

  const site = unique("IFCSITE");
  const batiment = unique("IFCBUILDING");
  const occupes = new Set((parType.get("IFCRELCONTAINEDINSPATIALSTRUCTURE") ?? []).map(e => refDe(e.args[5])));
  const parents = new Map<number, (number | null)[]>();
  for (const rel of parType.get("IFCRELAGGREGATES") ?? []) {
    // Les IfcSpace sont agrégés à leur étage, sans contenance directe. Ils ne prouvent pas un lien d'occurrence.
    const parent = refDe(rel.args[4]);
    if (parent !== null) occupes.add(parent);
    for (const enfant of refsDe(rel.args[5])) {
      const liste = parents.get(enfant) ?? [];
      liste.push(parent);
      parents.set(enfant, liste);
    }
  }
  function enfantDe(e: EntiteIfcStep | undefined, parent: EntiteIfcStep | undefined) {
    const liens = e && parents.get(e.id);
    return !!parent && liens?.length === 1 && liens[0] === parent.id;
  }

  function placement(e: EntiteIfcStep | undefined, parent: EntiteIfcStep | null) {
    const p = suivre(e?.args[5], "IFCLOCALPLACEMENT");
    if (!p) return null;
    if (parent === null ? p.args[0] !== null : suivre(p.args[0], "IFCLOCALPLACEMENT")?.id !== refDe(parent.args[5])) return null;
    const axes = suivre(p.args[1], "IFCAXIS2PLACEMENT3D");
    if (!axes || axes.args[1] !== null || axes.args[2] !== null) return null;
    const point = suivre(axes.args[0], "IFCCARTESIANPOINT");
    const xyz = listeDe(point?.args[0]);
    return xyz.length === 3 && xyz[0] === 0 && xyz[1] === 0 ? nombreDe(xyz[2]) : null;
  }

  const hierarchie = enfantDe(site, projet) && enfantDe(batiment, site);
  const origine = !!site && placement(site, null) === 0 && placement(batiment, site) === 0;
  const conversion = unique("IFCMAPCONVERSION");
  const crs = suivre(conversion?.args[1], "IFCPROJECTEDCRS");
  const contexte = suivre(conversion?.args[0], "IFCGEOMETRICREPRESENTATIONCONTEXT");
  // L'écrivain relie le contexte et le site au même repère d'origine.
  const siteLocal = suivre(site?.args[5], "IFCLOCALPLACEMENT");
  const datum = schema !== "IFC2X3" && crs && conversion && contexte && refsDe(projet?.args[7]).includes(contexte.id)
    && origine && refDe(contexte.args[4]) === refDe(siteLocal?.args[1])
    && crs === unique("IFCPROJECTEDCRS") && refDe(crs.args[6]) === metre?.id && nombreDe(conversion.args[7]) === 1
    ? { nom: texteDe(crs.args[3]), reference: nombreDe(conversion.args[4]) } : null;

  // Les relations exclues par le lecteur ne figurent plus dans l'index des parents.
  // Vérifier les ascendants de cet étage, jamais le SET de ses frères.
  function ambigu(e: EntiteIfcStep | undefined) {
    return !!e && (fichier.ambiguites?.agregations.has(e.id) || dependDeDefinitionRepetee(fichier, { ref: e.id })
      || parents.get(e.id)?.some(id => id !== null && fichier.definitionsRepetees?.has(id)));
  }
  const origineAmbigue = fichier.ambiguites?.projetExclu || ambigu(projet) || ambigu(site) || ambigu(batiment);
  // Un parent d'agrégation exclue ne peut pas attester un étage vide.
  // Les étages voisins et les autres membres du bâtiment restent indépendants.
  function etageAmbigu(guid: string, sansTemoin: boolean) {
    const e = parGuid.get(guid);
    return !!(origineAmbigue || fichier.ambiguites?.globalIds.has(guid) || ambigu(e ?? undefined)
      || (sansTemoin && e && fichier.ambiguites?.parentsAgregations.has(e.id)));
  }
  function etage(guid: string) {
    const e = parGuid.get(guid);
    if (!hierarchie || !batiment || e?.type !== "IFCBUILDINGSTOREY" || !enfantDe(e, batiment)) return null;
    return { vide: !occupes.has(e.id), elevation: nombreDe(e.args[9]), placement: origine ? placement(e, batiment) : null };
  }
  function estPan(id: string) {
    const e = parGuid.get(id);
    return e?.type === "IFCSLAB" && (parents.has(e.id) || enumDe(e.args[8]) === "ROOF");
  }
  function corpsPan(id: string) {
    const forme = suivre(parGuid.get(id)?.args[6], "IFCPRODUCTDEFINITIONSHAPE");
    const reps = listeDe(forme?.args[2]);
    const rep = reps.length === 1 && suivre(reps[0], "IFCSHAPEREPRESENTATION");
    if (!rep || texteDe(rep.args[1]) !== "Body") return false;
    const items = listeDe(rep.args[3]);
    const type = texteDe(rep.args[2]);
    return items.length === 1 && (schema === "IFC2X3"
      ? type === "SurfaceModel" && !!suivre(items[0], "IFCSHELLBASEDSURFACEMODEL")
      : type === "Tessellation" && !!suivre(items[0], "IFCTRIANGULATEDFACESET"));
  }
  // Un étage attendu que le lecteur a explicitement exclu reste refusé sur
  // sa propre ligne. Sa disparition de la carte ne rend pas les autres absents.
  const exclu = (id: string) => !parGuid.has(id) && fichier.ambiguites?.globalIds.has(id);
  return { etage, etageAmbigu, estPan, corpsPan, unite, datum, exclu, ambiguites: fichier.ambiguites,
    nombre: parType.get("IFCBUILDINGSTOREY")?.length ?? 0 };
}

type LienPan = GroupeToiture["lien"];

/** Comparer les preuves scellées du modèle aux agrégations effectivement relues.
 * Le GUID d'étage est propre à chaque émission, ceux du toit et de la relation suivent le pan. */
function verifierPans(modele: Modele, contenu: string, refuses: Set<string>, initiaux?: ReadonlyMap<string, LienPan>) {
  const occurrences = modele.racine.occurrences;
  const { groupes, typesRoof } = preparerToitures(modele, Object.values(occurrences));
  const valides = new Map<string, LienPan>();
  if (!groupes.length) return valides;
  let lecture: ReturnType<typeof lireIfcStructure>;
  try {
    lecture = lireIfcStructure(contenu);
  } catch {
    return valides;
  }
  const toitsRefuses = new Set<string>();
  for (const perte of lecture.pertesToitures ?? []) {
    if (perte.motif !== DEFINITION_DUPLIQUEE) continue;
    if (perte.toit) toitsRefuses.add(perte.toit);
    if (perte.pan) refuses.add(perte.pan);
  }
  if (lecture.echelle !== 1) return valides;
  const pans = uniques(lecture.pansToiture ?? [], p => p.pan);
  const maillages = uniques(lecture.objets, o => o.globalId);
  for (const { lien, pans: ids } of groupes) {
    const correspond = (autre: LienPan | undefined) => autre?.toit === lien.toit
      && autre.relation === lien.relation && autre.membres === lien.membres;
    for (const id of ids) {
      const guid = occurrences[id]!.ifc!.globalId;
      if (toitsRefuses.has(lien.toit)) refuses.add(guid);
      const lu = pans.get(guid);
      if (!typesRoof.has(id) || !lu?.roof || !lu.lien) continue;
      const mesh = maillages.get(guid);
      if (mesh?.classe !== "IfcSlab" || mesh.etage !== lu.lien.etage || mesh.positions.length % 3
        || !mesh.positions.every(Number.isFinite)
        || mesh.triangles.some(i => !Number.isInteger(i) || i < 0 || i >= mesh.positions.length / 3)) continue;
      if (correspond(lu.lien) && (!initiaux || correspond(initiaux.get(guid)))) valides.set(guid, lu.lien);
    }
  }
  return valides;
}

function verifierExport({ modele, contenu }: EtatIfc, schema: SchemaIfc, preuves: readonly PreuveNiveauIfc[],
  retour?: ReadonlyMap<string, LienPan>) {
  const niveaux = Object.values(modele.annotations?.niveaux ?? {});
  const parId = uniques(niveaux, n => n.id);
  const objets = Object.values(modele.racine.occurrences);
  const parObjet = uniques(objets, o => o.ifc?.globalId ?? null);
  const occupes = new Set(objets.map(o => o.niveau));
  const classe = classeurIfc(modele);
  const exportLu = lireExport(contenu, schema);
  const lecteur = preuves.some(p => p.temoins.length) && exportLu
    ? creerLecteurQualificationIfc(contenu, lireIfcStructure) : null;
  const refuses = new Set<string>();
  const pans = lecteur ? verifierPans(modele, contenu, refuses, retour) : new Map<string, LienPan>();
  const systeme = modele.annotations?.reglages?.pointDeBase?.systemeVertical;
  const datum = exportLu?.datum;
  const globalIds = globalIdsNiveaux(niveaux);
  const etages = preuves.map(p => {
    // Au retour, chercher le niveau réel par la contenance des objets, même si son id a changé.
    // Tous les témoins doivent converger vers ce même niveau et être relus dans le STEP.
    const niveauId = retour ? parObjet.get(p.temoins[0] ?? "")?.niveau : p.niveauId;
    const niveau = niveauId ? parId.get(niveauId) : undefined;
    const globalId = niveau ? globalIds.get(niveau.id) ?? null : null;
    const etage = globalId && exportLu ? exportLu.etage(globalId) : null;
    const z = niveau && Number.isFinite(niveau.altitude) ? coordonneeIfcPlanche(niveau.altitude) : null;
    const elevation = z !== null && etage?.elevation === z;
    const placement = z !== null && etage?.placement === z;
    const unite = p.unite === "m" && !!exportLu?.unite;
    // Un membre peut avoir disparu avant le premier témoin refusé. Évaluer
    // le motif sur tout le groupe indépendamment de l'ordre du court-circuit.
    const doublon = !!(globalId && exportLu?.etageAmbigu(globalId, !p.temoins.length)) || p.temoins.some(id =>
      refuses.has(id) || exportLu?.ambiguites?.globalIds.has(id)
      || parObjet.get(id)?.donnees?.ifc?.refusToiture === DEFINITION_DUPLIQUEE);
    const temoins = !doublon && (p.temoins.length > 0
      ? new Set(p.temoins).size === p.temoins.length && p.temoins.every(id => {
          const o = parObjet.get(id);
          if (!o || !niveau || o.niveau !== niveau.id || !lecteur) return false;
          const demande = { occurrenceId: o.id, niveau };
          // Une preuve perdue ne doit jamais se rabattre sur une contenance directe du pan.
          if (o.donnees?.ifc?.toiture !== undefined || retour?.has(id) || exportLu?.estPan(id)) {
            const lien = pans.get(id);
            return !!lien && lien.etage === globalId && !!exportLu?.corpsPan(id) && lecteur.lireIdentite({
              ...demande, globalId: lien.toit, classe: "IfcRoof",
            }).ok;
          }
          return lecteur.lireIdentite({ ...demande, globalId: id, classe: classe(o.id).classe }).ok;
        })
      : !retour && !occupes.has(p.niveauId) && !!etage?.vide);
    const manqueDatum = !p.datum?.trim() || !systeme?.trim() || !datum?.nom?.trim()
      || !Number.isFinite(p.reference) || !Number.isFinite(datum.reference);
    const datumConcordant = !manqueDatum && p.datum === systeme && systeme === datum?.nom
      && p.reference !== null && coordonneeIfcPlanche(p.reference) === datum.reference;
    return {
      niveau, globalId: etage ? globalId : null, unite, elevation, placement, temoins, doublon,
      altitude: etage?.elevation, manqueDatum, datumConcordant, datumLu: datum?.nom ?? null,
    };
  });
  const exclus = exportLu?.ambiguites ? niveaux.filter(n => exportLu.exclu(globalIds.get(n.id) ?? "")).length : 0;
  return { etages, pans, exhaustif: exportLu?.nombre === niveaux.length - exclus && niveaux.length === preuves.length };
}

/**
 * La cote locale et le datum ne sont pas interchangeables. Le réexport est évalué sur les mêmes
 * identifiants et témoins importés. Des compteurs locaux qui coïncident ne prouvent rien à eux seuls.
 */
export function qualifierNiveauxIfc(demande: DemandeNiveauxIfc) {
  const { piece, version, schema, preuves, reexport } = demande;
  const sources = uniques(preuves, p => p.sourceId);
  const cibles = uniques(preuves, p => p.niveauId);
  const initial = verifierExport(demande, schema, preuves);
  const retour = reexport && verifierExport(reexport, schema, preuves, initial.pans);
  const parRetour = uniques(retour?.etages ?? [], e => e.temoins ? e.globalId : null);
  const motifs: MotifNiveauIfc[] = [];
  if (!piece?.trim() || !version?.trim()) motifs.push("source-absente-ou-contradictoire");
  if (!preuves.length) motifs.push("listes-absentes");
  if (!initial.exhaustif) motifs.push("niveau-sans-correspondance");

  const lignes = preuves.map((p, index) => {
    const { sourceId, niveauId, repere } = p;
    const lu = initial.etages[index]!;
    const { niveau, globalId, unite, elevation, placement } = lu;
    const refus = new Set(motifs);
    if (![sourceId, niveauId, p.planId].every(identifiant)) refus.add("identifiant-invalide");
    if (!sources.get(sourceId) || !cibles.get(niveauId) || niveau === null) refus.add("identifiant-duplique");
    if (p.planId !== sourceId) refus.add("identifiant-du-plan-divergent");
    if (!niveau) refus.add("niveau-sans-correspondance");
    if (!globalId || !lu.temoins) refus.add("lien-ifc-non-concordant");
    if (lu.doublon) refus.add(DEFINITION_DUPLIQUEE);
    const identite = refus.size === 0;
    if (!Number.isFinite(p.altitude) || !Number.isFinite(niveau?.altitude) || !Number.isFinite(lu.altitude)) {
      refus.add("altitude-non-declaree");
    } else if (p.altitude !== niveau?.altitude || !elevation) refus.add("altitude-divergente");
    if (!placement) refus.add("placement-non-concordant");
    if (!unite) refus.add("unite-ifc-non-concordante");
    if (repere !== "local") refus.add("repere-non-concordant");
    const zLocal = refus.size === 0;
    if (!lu.datumConcordant) refus.add(lu.manqueDatum ? "datum-absent" : "datum-divergent");
    const apres = retour?.etages[index];
    if (apres?.doublon) refus.add(DEFINITION_DUPLIQUEE);
    const globalIdReexport = identite && apres?.temoins && apres.globalId && parRetour.get(apres.globalId)
      ? apres.globalId : null;
    if (retour && !retour.exhaustif) refus.add("niveau-sans-correspondance");
    const conserve = !!retour?.exhaustif && globalIdReexport !== null && globalIdReexport === globalId
      && apres?.niveau?.id === niveauId;
    // L'identité peut être conservée malgré une unité ou une cote altérée au retour.
    const memeCote = apres?.niveau?.altitude === p.altitude;
    const zLocalReexport = zLocal && globalIdReexport !== null && !!apres?.unite && apres.elevation && apres.placement && memeCote;
    // Le datum du premier STEP ne couvre pas le retour. Signaler sa perte même si le lien d'étage est rompu.
    if (apres && !apres.datumConcordant) refus.add(apres.manqueDatum ? "datum-absent" : "datum-divergent");
    const datum = zLocal && lu.datumConcordant
      && (!retour || (retour.exhaustif && zLocalReexport && !!apres?.datumConcordant));
    if (apres && globalIdReexport) {
      if (!apres.unite) refus.add("unite-ifc-non-concordante");
      if (!apres.placement) refus.add("placement-non-concordant");
      if (!apres.elevation || !memeCote) refus.add("altitude-divergente");
    }
    if (!conserve) refus.add("identite-non-conservee");
    return { sourceId, niveauId, globalId, globalIdReexport, repere, identite, zLocal, zLocalReexport, unite, elevation, placement, datum, conserve,
      altitudeLocaleMetres: zLocal ? p.altitude : null, datumVertical: datum ? lu.datumLu : null,
      motifs: [...refus] };
  });
  return { piece, version, schema, lignes, motifs, acceptationP118: "NE" as const };
}
