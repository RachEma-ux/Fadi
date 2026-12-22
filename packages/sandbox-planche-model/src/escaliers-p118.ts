/**
 * Relevé documentaire des volées du modèle natif P.118, sans créer d'objet.
 * Les coordonnées restent dans le repère de floorDesign, les altitudes sont
 * celles des niveaux source (aucune assimilation à un sol fini de la Planche).
 * Une liaison documentée ne vaut ni validation structurelle ni visa LOD 300.
 */
type Objet = Record<string, unknown>;
const objet = (x: unknown): Objet | null =>
  x !== null && typeof x === "object" && !Array.isArray(x) ? x as Objet : null;
const texte = (x: unknown) => typeof x === "string" && x.trim() ? x : null;
const nombre = (x: unknown) => typeof x === "number" && Number.isFinite(x) ? x : null;
const positif = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x > 0 ? x : null;
const entier = (x: unknown) => typeof x === "number" && Number.isSafeInteger(x) && x > 0 ? x : null;
function point(x: unknown): readonly [number, number] | null {
  if (!Array.isArray(x) || x.length !== 2) return null;
  const a = nombre(x[0]), b = nombre(x[1]);
  return a === null || b === null ? null : [a, b];
}

function lireVolee(brut: unknown, niveau: string, index: number) {
  const s = objet(brut);
  return {
    niveau, index, id: texte(s?.id), revision: texte(s?.designRevision),
    referencePlan: typeof s?.planReferenceOnly === "boolean" ? s.planReferenceOnly : null,
    groupe: texte(s?.stairGroup), depart: texte(s?.sourceLevel), arrivee: texte(s?.targetLevel),
    a: point(s?.a), b: point(s?.b), largeur: positif(s?.width), hauteur: positif(s?.height),
    decalage: nombre(s?.baseOffset), epaisseurPaillasse: positif(s?.waistThickness),
    marches: entier(s?.steps), contremarches: entier(s?.risers),
  };
}

type Volee = ReturnType<typeof lireVolee>;
export type EntreeEscalierP118 = Volee & {
  readonly statut: "référence de plan" | "non évaluée" | "documentée";
  readonly motifs: readonly string[];
};

export interface LiaisonEscalierP118 {
  readonly groupe: string;
  readonly depart: string;
  readonly arrivee: string;
  readonly altitudeDepart: number;
  readonly altitudeArrivee: number;
  readonly volees: readonly string[];
  readonly contremarches: number;
  readonly paliers: readonly number[];
}

export interface ReleveEscaliersP118 {
  readonly source: { readonly nativeId: string | null; readonly version: string | null; readonly bloc: string | null };
  readonly entrees: readonly EntreeEscalierP118[];
  readonly liaisons: readonly LiaisonEscalierP118[];
  /** Anomalies du document, y compris un niveau sans tableau de volées. */
  readonly motifs: readonly string[];
}

const champs = {
  id: "id", revision: "designRevision", referencePlan: "planReferenceOnly", groupe: "stairGroup",
  depart: "sourceLevel", arrivee: "targetLevel", a: "a", b: "b", largeur: "width",
  hauteur: "height", decalage: "baseOffset", epaisseurPaillasse: "waistThickness",
  marches: "steps", contremarches: "risers",
} as const;

/** Les seuls départs qualifiables ici ont une fiche explicite meta.stairA. */
function verifierLiaison(
  niveau: string, niveaux: Objet, volees: Volee[], motifs: string[],
): LiaisonEscalierP118 | null {
  const depart = objet(niveaux[niveau]);
  const meta = objet(depart?.meta);
  const fiche = objet(meta?.stairA);
  const arrivee = texte(fiche?.endLevel);
  const cible = arrivee && Object.hasOwn(niveaux, arrivee) ? objet(niveaux[arrivee]) : null;
  const bas = nombre(depart?.elevation), haut = nombre(cible?.elevation);
  const distribution = fiche?.distribution, paliers = fiche?.landings;
  const total = entier(fiche?.risers);
  if (fiche?.physicalOutgoing !== true || !arrivee || cible?.id !== arrivee ||
      bas === null || haut === null || haut <= bas || haut - bas !== fiche.rise) {
    motifs.push("liaison de niveaux absente ou incohérente");
    return null;
  }
  if (!Array.isArray(distribution) || distribution.length !== volees.length ||
      !Array.isArray(paliers) || paliers.length !== volees.length - 1 ||
      paliers.some(p => positif(p) === null) || total === null) {
    motifs.push("distribution, paliers ou total des contremarches non vérifiables");
    return null;
  }
  // Contrôler les déclarations dans l'ordre des décalages, jamais selon
  // l'ordre des niveaux ni à partir de la numérotation des identifiants.
  if (volees.some(v => v.decalage === null)) {
    motifs.push("ordre des volées non vérifiable");
    return null;
  }
  const ordonnees = [...volees].sort((a, b) => a.decalage! - b.decalage!);
  let z = 0, somme = 0;
  const ids: string[] = [];
  for (const [i, v] of ordonnees.entries()) {
    if (!v.id || v.depart !== niveau || v.arrivee !== arrivee || v.revision !== meta?.stairARevision ||
        v.decalage !== z || v.hauteur === null || v.largeur !== fiche.nominalWidth ||
        v.contremarches === null || v.contremarches !== distribution[i]) {
      motifs.push("volées incompatibles avec la fiche de départ ou discontinues");
      return null;
    }
    ids.push(v.id);
    somme += v.contremarches;
    z += v.hauteur;
  }
  if (somme !== total || z !== fiche.rise) {
    motifs.push("total de contremarches ou dénivelé incohérent");
    return null;
  }
  return { groupe: "A", depart: niveau, arrivee, altitudeDepart: bas, altitudeArrivee: haut,
    volees: ids, contremarches: total, paliers: [...paliers] };
}

export function releverEscaliersP118(document: unknown): ReleveEscaliersP118 {
  const racine = objet(document);
  const source = { nativeId: texte(racine?.nativeId), version: texte(racine?.sourceVersion), bloc: texte(racine?.sourceBlock) };
  const conception = objet(objet(racine?.domains)?.floorDesign);
  const niveaux = objet(conception?.levels);
  const motifs: string[] = [];
  const liaisons: LiaisonEscalierP118[] = [];
  const lignes: { v: Volee; raisons: string[] }[] = [];
  const comptes = new Map<string, number>();
  if (!niveaux || !Object.keys(niveaux).length) {
    return { source, entrees: [], liaisons, motifs: ["domains.floorDesign.levels absent ou vide"] };
  }
  const provenance = !!(source.nativeId && source.version && source.bloc);
  if (!provenance) motifs.push("provenance du modèle incomplète");
  const etudeA = objet(objet(conception?.meta)?.stairAV818);
  const unites = objet(etudeA?.checks)?.modelMetres === true;
  if (!unites) motifs.push("unité du relevé A non documentée");
  const groupes = new Map<string, typeof lignes>();
  for (const [niveau, valeur] of Object.entries(niveaux)) {
    const etage = objet(valeur);
    if (!Array.isArray(etage?.stairs)) {
      motifs.push(niveau + " : tableau stairs absent ou invalide");
      continue;
    }
    const groupe: typeof lignes = [];
    for (const [index, brut] of etage.stairs.entries()) {
      const v = lireVolee(brut, niveau, index);
      const raisons: string[] = [];
      if (v.id) comptes.set(v.id, (comptes.get(v.id) ?? 0) + 1);
      const ligne = { v, raisons };
      lignes.push(ligne);
      if (v.referencePlan === true) continue;
      if (objet(brut)?.kind !== "stairs") raisons.push("nature de la volée invalide");
      for (const cle of Object.keys(champs) as (keyof typeof champs)[]) {
        if (v[cle] === null) raisons.push(champs[cle] + " absent ou invalide");
      }
      if (v.a && v.b && v.a[0] === v.b[0] && v.a[1] === v.b[1]) raisons.push("axe de longueur nulle");
      if (etage.id !== niveau || (v.depart && v.depart !== niveau)) raisons.push("niveau de départ incohérent");
      if (v.groupe && v.groupe !== "A") raisons.push("liaison du groupe non qualifiée");
      if (v.referencePlan === false && v.groupe === "A") groupe.push(ligne);
    }
    if (groupe.length) groupes.set(niveau, groupe);
    else if (objet(objet(etage.meta)?.stairA)?.physicalOutgoing === true) {
      motifs.push(niveau + " : départ A déclaré sans volée physique identifiable");
    }
  }
  for (const { v, raisons } of lignes) {
    if (v.id && (comptes.get(v.id) ?? 0) > 1) raisons.push("identifiant de volée dupliqué");
  }
  for (const [niveau, groupe] of groupes) {
    const erreurs: string[] = [];
    if (!provenance || !unites) erreurs.push("source ou unité non vérifiable");
    if (groupe.some(l => l.v.revision !== etudeA?.revision)) erreurs.push("révision incompatible avec l’étude A");
    if (groupe.some(l => l.raisons.length)) erreurs.push("liaison contenant une volée invalide");
    const liaison = erreurs.length ? null : verifierLiaison(niveau, niveaux, groupe.map(l => l.v), erreurs);
    if (liaison) liaisons.push(liaison);
    else for (const l of groupe) l.raisons.push(...erreurs);
  }
  const entrees = lignes.map(({ v, raisons }): EntreeEscalierP118 => ({
    ...v, motifs: raisons,
    statut: v.referencePlan === true ? "référence de plan" : raisons.length ? "non évaluée" : "documentée",
  }));
  return { source, entrees, liaisons, motifs };
}
