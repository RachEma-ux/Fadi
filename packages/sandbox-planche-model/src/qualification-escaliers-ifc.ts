/**
 * LOD-P9. Qualification des escaliers natifs de la Planche sur P.118 : relevé pur des volées (`releverEscaliersP118`) et
 * des tracés de paliers (`stairLanding`), puis relecture d'un export IFC de la Planche et de son réexport isolé.
 *
 * Ce qui est relu, par identifiant source et GlobalId, jamais par nom ni par rang : classe, corps (représentation
 * `Body`), contenance unique dans un étage, altitude locale de cet étage, unité du projet, agrégation `IfcStair` →
 * `IfcStairFlight` / `IfcSlab` (`LANDING`), conservation du GlobalId au réexport. Rien n'est réparé, rien n'est déduit :
 * une décomposition absente reste « non évaluée » ; la parenté d'un palier n'est jamais tirée de son nom. Le lecteur IFC
 * commun n'est pas modifié : seule la carte STEP (`lireStep`) est relue ici.
 */
import type { ReleveEscaliersP118 } from "./escaliers-p118.js";
import { type ArgStep, type EntiteIfcStep, candidatGlobalIdStep, enumDe, listeDe, lireStep, nombreDe, refDe, refsDe, texteDe } from "./ifc-step.js";
import { type SchemaIfc, SCHEMAS_IFC } from "./ifc-structure.js";

// ——— Relevé des tracés de paliers ———

type Objet = Record<string, unknown>;
const objet = (x: unknown): Objet | null => (x !== null && typeof x === "object" && !Array.isArray(x) ? (x as Objet) : null);
const texte = (x: unknown) => (typeof x === "string" && x.trim() ? x : null);
const nombre = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
const positif = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : null);

export interface TracePalierP118 {
  readonly id: string | null;
  readonly niveau: string;
  readonly revision: string | null;
  /** Sommets distincts du contour fermé, dans le repère de floorDesign ; `null` si le contour n'est pas vérifiable. */
  readonly sommets: number | null;
  /** Cote haute relative au niveau du tracé (`baseOffset` + `height`), en mètres ; `null` si non vérifiable. */
  readonly coteHaute: number | null;
  readonly statut: "documenté" | "non évalué";
  readonly motifs: readonly string[];
}

/**
 * Tracés marqués `stairLanding` de chaque niveau de floorDesign : niveau, révision, contour et cote haute contrôlés.
 * Aucune parenté avec une volée n'est déduite du nom ou de la position : elle n'est pas déclarée par la source.
 */
export function releverPaliersP118(document: unknown): readonly TracePalierP118[] {
  const niveaux = objet(objet(objet(objet(document)?.["domains"])?.["floorDesign"])?.["levels"]);
  const r: TracePalierP118[] = [];
  for (const [niveau, valeur] of Object.entries(niveaux ?? {})) {
    const etage = objet(valeur);
    const chemins = Array.isArray(etage?.["paths"]) ? (etage!["paths"] as unknown[]) : [];
    for (const brut of chemins) {
      const p = objet(brut);
      if (p?.["stairLanding"] !== true) continue;
      const motifs: string[] = [];
      const id = texte(p["id"]);
      if (!id) motifs.push("id absent ou invalide");
      if (etage?.["id"] !== niveau) motifs.push("niveau du tracé incohérent");
      const revision = texte(p["designRevision"]);
      if (!revision) motifs.push("designRevision absent ou invalide");
      const pts = Array.isArray(p["points"]) ? (p["points"] as unknown[]) : [];
      const lus = pts.map((x) => (Array.isArray(x) && x.length === 2 && nombre(x[0]) !== null && nombre(x[1]) !== null ? `${x[0]},${x[1]}` : null));
      const distincts = new Set(lus.filter((x): x is string => x !== null)).size;
      const contourOk = p["closed"] === true && lus.every((x) => x !== null) && distincts >= 3;
      if (!contourOk) motifs.push("contour fermé non vérifiable");
      const base = nombre(p["baseOffset"]), haut = positif(p["height"]);
      if (base === null || haut === null) motifs.push("cote haute non vérifiable");
      r.push({ id, niveau, revision, sommets: contourOk ? distincts : null, coteHaute: base !== null && haut !== null ? base + haut : null,
        statut: motifs.length ? "non évalué" : "documenté", motifs });
    }
  }
  return r;
}

// ——— Relecture IFC ———

/** Correspondance fournie par la qualification source : identifiant natif → GlobalId écrit par l'Atelier. */
export interface AttenduEscalierIfc {
  readonly sourceId: string;
  readonly globalId: string;
}

export interface DemandeEscaliersIfc {
  readonly piece: string;
  readonly version: string;
  readonly schema: SchemaIfc;
  readonly releve: ReleveEscaliersP118;
  readonly paliers: readonly TracePalierP118[];
  readonly attendus: readonly AttenduEscalierIfc[];
  /** Altitude locale (m) de chaque niveau source, relevée à la source. */
  readonly altitudes: Readonly<Record<string, number>>;
  /** Export IFC de la Planche. */
  readonly contenu: string;
  /** Réexport isolé (réimport dans une Planche vierge, puis export). */
  readonly reexport?: { readonly contenu: string };
}

export type MotifEscalierIfc =
  | "releve-non-documente" | "reference-de-plan" | "globalid-absent" | "globalid-ambigu" | "export-illisible" | "unite-ifc-non-concordante"
  | "objet-absent-de-l-export" | "classe-inattendue" | "corps-absent" | "contenance-non-unique" | "altitude-etage-divergente"
  | "decomposition-absente" | "decomposition-ambigue" | "partie-non-reconnue" | "identifiant-absent" | "palier-sans-classe-landing" | "parente-palier-non-declaree" | "identite-non-conservee";

export interface LigneEscalierIfc {
  readonly genre: "volee" | "palier";
  /** Identifiant source ; `null` = absent du relevé, la ligne reste non évaluée et n'est rattachée à aucun objet. */
  readonly sourceId: string | null;
  readonly niveau: string;
  readonly statutReleve: string;
  readonly globalId: string | null;
  /** Classe IFC relue dans l'export, sinon `null`. */
  readonly classe: string | null;
  /** Corps `Body` porté par l'objet, ou par toutes les pièces qu'il agrège, dont au moins une volée. */
  readonly corps: boolean;
  /** GlobalId de l'étage de contenance unique, sinon `null`. */
  readonly etage: string | null;
  readonly altitudeEtage: number | null;
  /** Altitude de l'étage de contenance égale à celle du niveau source ; la cote de l'objet lui-même n'est pas contrôlée. */
  readonly zLocal: boolean;
  /** Agrégation relue sous l'objet, ou sous l'escalier qui porte la volée : volées et paliers ; `null` = non évaluée (aucune décomposition écrite, ou ambiguë). */
  readonly decomposition: { readonly volees: number; readonly paliers: number } | null;
  /** GlobalId, classe, escalier porteur, corps, contenance et décomposition retrouvés au réexport ; `null` sans réexport. */
  readonly conserve: boolean | null;
  readonly statut: "qualifiée" | "non évaluée" | "hors décompte physique";
  readonly motifs: readonly MotifEscalierIfc[];
}

export interface RapportEscaliersIfc {
  readonly piece: string;
  readonly version: string;
  readonly schema: SchemaIfc;
  readonly unite: boolean;
  readonly lignes: readonly LigneEscalierIfc[];
  readonly bilan: {
    readonly entrees: number; readonly documentees: number; readonly nonEvaluees: number; readonly referencesPlan: number;
    readonly liaisons: number; readonly contremarches: number; readonly paliersDeclares: number; readonly tracesPaliers: number;
    readonly voleesQualifiees: number; readonly paliersQualifies: number; readonly perdusAuReexport: number;
  };
  /** Acceptation LOD 300 des escaliers de P.118 : « NE » tant que la décomposition volée / palier n'est pas prouvée. */
  readonly acceptationP118: "NE" | "OK";
  readonly motifs: readonly string[];
}

/** Carte d'un export : produits par GlobalId (uniques), contenance, agrégations, unité. `null` si illisible. */
function lireExport(contenu: string, schema: SchemaIfc) {
  let fichier: ReturnType<typeof lireStep>;
  try { fichier = lireStep(contenu); } catch { return null; }
  if (fichier.schema !== schema) return null;
  const { entites } = fichier;
  const parGuid = new Map<string, EntiteIfcStep | null>();
  const contenus = new Map<number, number[]>();
  const agregats = new Map<number, number[]>();
  /** Nombre de fois où un objet est cité comme membre d'une agrégation : au-delà d'une, sa parenté est ambiguë. */
  const citations = new Map<number, number>();
  /** Dernier objet qui agrège une pièce ; n'est lu que si la pièce est citée une seule fois. */
  const parents = new Map<number, number>();
  for (const e of entites.values()) {
    const g = candidatGlobalIdStep(e);
    if (g !== null) parGuid.set(g, parGuid.has(g) ? null : e);
    if (e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE") {
      const etage = refDe(e.args[5]);
      for (const id of refsDe(e.args[4])) contenus.set(id, [...(contenus.get(id) ?? []), ...(etage === null ? [] : [etage])]);
    }
    if (e.type === "IFCRELAGGREGATES") {
      const parent = refDe(e.args[4]);
      if (parent !== null) agregats.set(parent, [...(agregats.get(parent) ?? []), ...refsDe(e.args[5])]);
      for (const id of refsDe(e.args[5])) {
        citations.set(id, (citations.get(id) ?? 0) + 1);
        if (parent !== null) parents.set(id, parent);
      }
    }
  }
  const suivre = (a: ArgStep | undefined, type: string) => {
    const id = refDe(a);
    const e = id === null ? undefined : entites.get(id);
    return e?.type === type ? e : undefined;
  };
  const projets = [...entites.values()].filter((e) => e.type === "IFCPROJECT");
  const unites = projets.length === 1 ? suivre(projets[0]!.args[8], "IFCUNITASSIGNMENT") : undefined;
  const longueurs = refsDe(unites?.args[0]).map((id) => entites.get(id)).filter((u) => enumDe(u?.args[1]) === "LENGTHUNIT");
  const unite = longueurs.length === 1 && longueurs[0]?.type === "IFCSIUNIT" && longueurs[0].args[2] === null && enumDe(longueurs[0].args[3]) === "METRE";
  function corps(e: EntiteIfcStep): boolean {
    const forme = suivre(e.args[6], "IFCPRODUCTDEFINITIONSHAPE");
    return listeDe(forme?.args[2]).some((r) => {
      const rep = suivre(r, "IFCSHAPEREPRESENTATION");
      return !!rep && texteDe(rep.args[1]) === "Body" && listeDe(rep.args[3]).length > 0;
    });
  }
  function produit(guid: string) {
    const e = parGuid.get(guid);
    // Un GlobalId répété est noté dans les ambiguïtés du fichier : il n'identifie plus rien.
    if (e === null || fichier.ambiguites?.globalIds.has(guid)) return { etat: "ambigu" as const };
    if (e === undefined) return { etat: "absent" as const };
    // Une volée citée une seule fois sous un IfcStair est lue avec lui : c'est lui qui porte l'étage et la décomposition.
    const parent = e.type === "IFCSTAIRFLIGHT" && citations.get(e.id) === 1 ? entites.get(parents.get(e.id)!) : undefined;
    const porteur = parent?.type === "IFCSTAIR" ? parent : e;
    const etages = [...new Set([...(contenus.get(porteur.id) ?? []), ...(contenus.get(e.id) ?? [])])];
    const etage = etages.length === 1 ? entites.get(etages[0]!) : undefined;
    const ids = agregats.get(porteur.id) ?? [];
    const enfants = ids.map((id) => entites.get(id));
    const genre = (x: EntiteIfcStep | undefined) => (x?.type === "IFCSTAIRFLIGHT" ? "volee"
      : x?.type === "IFCSLAB" && enumDe(x.args[8]) === "LANDING" ? "palier" : x?.type === "IFCMEMBER" || x?.type === "IFCRAILING" ? "accessoire" : null);
    const volees = enfants.filter((x) => genre(x) === "volee").length;
    const paliers = enfants.filter((x) => genre(x) === "palier").length;
    const ambigue = fichier.ambiguites?.parentsAgregations.has(porteur.id) === true || enfants.some((x, i) => {
      const g = x && candidatGlobalIdStep(x);
      return !x || !g || parGuid.get(g) !== x || fichier.ambiguites?.globalIds.has(g) === true || citations.get(ids[i]!) !== 1;
    });
    // Un IfcStair décomposé par la Planche ne porte pas de corps : ses pièces le portent, toutes.
    const corpsDesParties = volees > 0 && !ambigue && enfants.every((x) => !!x && corps(x));
    return {
      etat: "present" as const, classe: e.type, corps: corps(e) || (porteur === e && corpsDesParties), escalier: porteur === e ? null : candidatGlobalIdStep(porteur), landing: e.type === "IFCSLAB" && enumDe(e.args[8]) === "LANDING",
      etage: etage?.type === "IFCBUILDINGSTOREY" ? texteDe(etage.args[0]) : null,
      altitude: etage?.type === "IFCBUILDINGSTOREY" ? nombreDe(etage.args[9]) : null,
      decomposition: volees + paliers > 0 && !ambigue ? { volees, paliers } : null,
      ambigue, nonReconnue: enfants.some((x) => genre(x) === null),
    };
  }
  return { unite, produit };
}

/**
 * Relit un export IFC de la Planche (et son réexport isolé) pour les volées et les paliers de P.118. Une volée est
 * qualifiée si elle est documentée au relevé et relue en `IfcStair`, ou en `IfcStairFlight` d'un `IfcStair`, avec un corps, une contenance unique dans
 * l'étage de son niveau source (même altitude locale) et l'unité métrique ; sans réexport conservé, elle ne l'est pas.
 * Les références de plan sont hors décompte physique. Un palier est relu de même, mais sa classe et sa parenté ne sont
 * jamais supposées : un proxy n'est pas un `IfcSlab` `LANDING`.
 */
export function qualifierEscaliersIfc(d: DemandeEscaliersIfc): RapportEscaliersIfc {
  const motifsGlobaux: string[] = [];
  const premier = SCHEMAS_IFC.includes(d.schema) ? lireExport(d.contenu, d.schema) : null;
  const second = d.reexport ? lireExport(d.reexport.contenu, d.schema) : null;
  if (!premier) motifsGlobaux.push("export illisible ou d'un autre schéma");
  if (d.reexport && !second) motifsGlobaux.push("réexport illisible ou d'un autre schéma");
  const guids = new Map<string, string | null>();
  for (const a of d.attendus) guids.set(a.sourceId, guids.has(a.sourceId) ? null : a.globalId);
  const unite = premier?.unite === true;

  const relire = (genre: "volee" | "palier", sourceId: string | null, niveau: string, statutReleve: string, motifsReleve: MotifEscalierIfc[], horsDecompte: boolean): LigneEscalierIfc => {
    const motifs: MotifEscalierIfc[] = [...motifsReleve];
    if (sourceId === null) {
      return { genre, sourceId, niveau, statutReleve, globalId: null, classe: null, corps: false, etage: null, altitudeEtage: null, zLocal: false,
        decomposition: null, conserve: null, statut: "non évaluée", motifs: [...motifs, "identifiant-absent"] };
    }
    const globalId = guids.get(sourceId) ?? null;
    if (!guids.has(sourceId)) motifs.push("globalid-absent");
    else if (globalId === null) motifs.push("globalid-ambigu");
    if (!premier) motifs.push("export-illisible");
    else if (!unite) motifs.push("unite-ifc-non-concordante");
    const p = globalId && premier ? premier.produit(globalId) : null;
    const present = p?.etat === "present" ? p : null;
    if (p?.etat === "absent") motifs.push("objet-absent-de-l-export");
    if (p?.etat === "ambigu") motifs.push("globalid-ambigu");
    // Une volée est un IfcStair à elle seule, ou une IfcStairFlight agrégée par un IfcStair identifié.
    const classeOk = genre !== "volee" || present?.classe === "IFCSTAIR" || (present?.classe === "IFCSTAIRFLIGHT" && present.escalier !== null);
    if (present && !classeOk) motifs.push("classe-inattendue");
    if (present && genre === "palier" && !present.landing) motifs.push("palier-sans-classe-landing");
    if (present && !present.corps) motifs.push("corps-absent");
    if (present && present.etage === null) motifs.push("contenance-non-unique");
    const attendue = d.altitudes[niveau];
    const zLocal = !!present && present.altitude !== null && attendue !== undefined && present.altitude === attendue;
    if (present && present.etage !== null && !zLocal) motifs.push("altitude-etage-divergente");
    if (present && genre === "volee" && present.decomposition === null) motifs.push(present.ambigue ? "decomposition-ambigue" : "decomposition-absente");
    if (present && genre === "volee" && !present.ambigue && present.nonReconnue) motifs.push("partie-non-reconnue");
    if (genre === "palier") motifs.push("parente-palier-non-declaree");
    let conserve: boolean | null = null;
    if (d.reexport) {
      const s = globalId && second ? second.produit(globalId) : null;
      conserve = !!present && s?.etat === "present" && s.classe === present.classe && s.escalier === present.escalier && s.corps === present.corps
        && s.etage !== null && s.altitude === present.altitude
        && s.decomposition?.volees === present.decomposition?.volees && s.decomposition?.paliers === present.decomposition?.paliers;
      if (present && !conserve) motifs.push("identite-non-conservee");
    }
    const ifcOk = !!present && unite && present.corps && present.etage !== null && zLocal && classeOk && conserve !== false;
    const statut = horsDecompte ? "hors décompte physique"
      // Un palier n'est jamais qualifié tant que la source ne déclare pas sa volée : sa parenté n'est pas supposée.
      : genre === "volee" && statutReleve.startsWith("documenté") && ifcOk ? "qualifiée" : "non évaluée";
    return { genre, sourceId, niveau, statutReleve, globalId, classe: present?.classe ?? null, corps: present?.corps ?? false,
      etage: present?.etage ?? null, altitudeEtage: present?.altitude ?? null, zLocal, decomposition: present?.decomposition ?? null,
      conserve, statut, motifs: [...new Set(motifs)] };
  };

  const lignes: LigneEscalierIfc[] = [];
  for (const e of d.releve.entrees) {
    const ref = e.statut === "référence de plan";
    const motifs: MotifEscalierIfc[] = ref ? ["reference-de-plan"] : e.statut === "documentée" ? [] : ["releve-non-documente"];
    lignes.push(relire("volee", e.id || null, e.niveau, e.statut === "documentée" ? "documenté" : e.statut, motifs, ref));
  }
  for (const p of d.paliers) {
    lignes.push(relire("palier", p.id || null, p.niveau, p.statut, p.statut === "documenté" ? [] : ["releve-non-documente"], false));
  }
  const entrees = d.releve.entrees;
  const volees = lignes.filter((l) => l.genre === "volee");
  if (volees.every((l) => l.decomposition === null)) motifsGlobaux.push("décomposition volée / palier non prouvée : aucune agrégation IfcStair → IfcStairFlight relue");
  else {
    const sans = volees.filter((l) => l.statut === "qualifiée" && l.decomposition === null).length;
    if (sans) motifsGlobaux.push(`décomposition volée / palier non prouvée pour ${sans} volée(s) qualifiée(s)`);
  }
  const bilan = {
    entrees: entrees.length,
    documentees: entrees.filter((e) => e.statut === "documentée").length,
    nonEvaluees: entrees.filter((e) => e.statut === "non évaluée").length,
    referencesPlan: entrees.filter((e) => e.statut === "référence de plan").length,
    liaisons: d.releve.liaisons.length,
    contremarches: d.releve.liaisons.reduce((n, l) => n + l.contremarches, 0),
    paliersDeclares: d.releve.liaisons.reduce((n, l) => n + l.paliers.length, 0),
    tracesPaliers: d.paliers.length,
    voleesQualifiees: volees.filter((l) => l.statut === "qualifiée").length,
    paliersQualifies: lignes.filter((l) => l.genre === "palier" && l.statut === "qualifiée").length,
    perdusAuReexport: lignes.filter((l) => l.classe !== null && l.conserve === false).length,
  };
  // « OK » exige que chaque entrée et chaque tracé soit relu, sans aucun motif, et que les paliers déclarés soient qualifiés.
  const complet = lignes.length === bilan.entrees + bilan.tracesPaliers && bilan.nonEvaluees === 0
    && bilan.voleesQualifiees === bilan.documentees && bilan.voleesQualifiees > 0
    && bilan.paliersQualifies === bilan.tracesPaliers && bilan.paliersQualifies >= bilan.paliersDeclares;
  const acceptationP118 = motifsGlobaux.length === 0 && complet
    && lignes.every((l) => l.statut === "hors décompte physique" || (l.statut === "qualifiée" && l.conserve === true && l.motifs.length === 0)) ? "OK" : "NE";
  return { piece: d.piece, version: d.version, schema: d.schema, unite, lignes, bilan, acceptationP118, motifs: motifsGlobaux };
}
