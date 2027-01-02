/**
 * Origine d'un objet venu d'un fichier IFC ou du site : elle suit l'objet quand on l'éclate, qu'on regroupe ses faces ou
 * qu'on le range ailleurs. Sans elle, un terrain importé éclaté puis regroupé deviendrait une forme quelconque.
 *
 * Deux places, jamais montrées ni exportées :
 * - sur l'objet (donnée `origine-objets`, clé `objet`) : ce dont il vient ;
 * - sur un contexte (la définition, ou les données du projet pour la racine, clé `libre`) : ce dont viennent les faces et
 *   arêtes nues qu'il contient, qui ne portent rien elles-mêmes. Elle s'efface quand il n'y reste plus de géométrie nue.
 *
 * Ces traces ne couvrent pas toutes les commandes : un volume calculé (union, coque…) est un objet neuf. Le dessin garde
 * donc aussi, clé `site-importe` des données du projet, la mémoire d'avoir contenu un site, même effacé ou annulé.
 */
import type { Definition, DonneesExtensions, Id, Modele, Occurrence } from "./geometrie-libre.js";
import { ANNOTATIONS_VIDES, REGLAGES_DEFAUT, type Cote } from "./annotations.js";
import { CLE_CONTEXTE_SITE } from "./contexte-site.js";
import { CLE_CONTOURS_ETUDE } from "./contours-etude.js";
import { CLE_DONNEES_IFC } from "./echanges-l6.js";
import { CLE_PROVENANCE_SOL } from "./etude-solaire.js";
import { CLE_TERRAIN_SITE } from "./terrain-site.js";

export const CLE_ORIGINE_OBJETS = "origine-objets";

export interface OrigineSuivie {
  /** Objet du site, du voisinage ou de la parcelle, reconnu par sa marque ou sa classe. */
  readonly site?: true;
  /** Contours d'une étude de site insérés : posés à leur vraie place (`true`) ou sans calage (`false`) ; absent : autre origine. */
  readonly contoursCales?: boolean;
  /** Classes IFC lues dans le fichier. */
  readonly classes?: readonly string[];
  /** Classes des contenants lues dans le fichier ; absentes : import qui ne les enregistrait pas. */
  readonly parents?: readonly string[];
  /** Les contenants mènent à un bâtiment. */
  readonly batiment?: true;
  /** Crédits du relief chargé, tels que GeoData les a rendus, ou relus d'un IFC de Fadi : ils suivent ses faces quand on l'éclate. */
  readonly credits?: readonly string[];
  /**
   * Repère des crédits : un numéro tiré au hasard, qui ne dit rien du relief. Il suit les crédits quand on copie, groupe ou
   * éclate ; dans une session, il reste avec la phrase neutre, et chacun ne rend un crédit qu'au relief qui porte son repère.
   */
  readonly repereCredit?: string;
}

/** Classes IFC du terrain, du sous-sol, des abords et des ouvrages linéaires. */
export const CLASSE_IFC_SITE = /^IFC(SITE|GEO|BOREHOLE|EARTHWORKS|REINFORCEDSOIL|ALIGNMENT|LINEAR|REFERENT|ROAD|RAILWAY|BRIDGE|MARINE|FACILITY|PAVEMENT|COURSE|KERB|TRACK)/i;
/** Marques des objets qui décrivent le site, son voisinage ou la parcelle. */
export const estMarqueSite = (cle: string): boolean =>
  [CLE_TERRAIN_SITE, CLE_CONTEXTE_SITE, CLE_CONTOURS_ETUDE, "limite-cadastrale", CLE_PROVENANCE_SOL, "site", "contexte-analyses", "gabarits-servitudes"].includes(cle);
/** Objets du site désignés depuis les données du projet de l'extension, sans marque sur l'objet. */
const OBJETS_DESIGNES: Readonly<Record<string, readonly string[]>> = { "contexte-analyses": ["contexte.objet"], "gabarits-servitudes": ["gabarit.objet", "servitudes.zones"] };

const objetDe = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const textesDe = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(textesDe) : []);

export function objetsDuSiteDesignes(m: Modele): ReadonlySet<string> {
  const projet = m.annotations?.reglages?.donneesExtensions ?? {};
  return new Set(Object.entries(OBJETS_DESIGNES).flatMap(([ext, cles]) => cles.flatMap((c) => textesDe(projet[ext]?.[c]))));
}

const liste = (donnees: DonneesExtensions | undefined, cle: "objet" | "libre"): readonly OrigineSuivie[] => {
  const v = objetDe(donnees?.[CLE_ORIGINE_OBJETS])[cle];
  return Array.isArray(v) ? (v as readonly OrigineSuivie[]) : [];
};

export function unirOrigines(...listes: readonly (readonly OrigineSuivie[])[]): readonly OrigineSuivie[] {
  const r = new Map<string, OrigineSuivie>();
  for (const o of listes.flat()) r.set(JSON.stringify([o.site, o.contoursCales, o.classes, o.parents, o.batiment, o.credits, o.repereCredit]), o);
  return [...r.values()];
}

/**
 * Cotes de la grille d'un terrain chargé, d'après les données de son groupe ; `altitudeZero` : celle de son chargement.
 * Une grille posée avant que chaque cote porte son zéro n'est connue que par cette liste.
 */
export function cotesDuGroupe(o: Pick<Occurrence, "donnees">): { readonly ids: readonly Id[]; readonly altitudeZero: number } {
  const { cotes, zero } = objetDe(o.donnees?.[CLE_TERRAIN_SITE]);
  return { ids: Array.isArray(cotes) ? cotes.filter((c): c is Id => typeof c === "string") : [], altitudeZero: typeof zero === "number" ? zero : 0 };
}
/** Ce que lit, à la place du crédit, l'invité d'une session qui n'a pas reçu l'emplacement : ni source, ni position. */
export const CREDIT_A_DEMANDER = "Crédit du relief : à demander à l'hôte de la session.";
/** La même phrase, telle que l'écrit un invité dont l'interface est en anglais. */
export const CREDIT_A_DEMANDER_ANGLAIS = "Terrain credit: ask the session host.";
/** Crédits des sources d'un terrain chargé, une fois chacun. */
export function creditsDuGroupe(o: Pick<Occurrence, "donnees">): readonly string[] {
  const { sources } = objetDe(o.donnees?.[CLE_TERRAIN_SITE]);
  return textesUniques((Array.isArray(sources) ? sources : []).map((s) => objetDe(s)["attribution"]));
}
/** Repère des crédits d'un terrain chargé, s'il en a reçu un. */
export function repereDuGroupe(o: Pick<Occurrence, "donnees">): string | undefined {
  const { repereCredit } = objetDe(o.donnees?.[CLE_TERRAIN_SITE]);
  return estRepereCredit(repereCredit) ? repereCredit : undefined;
}
/** Seule forme d'un repère : trente-deux chiffres hexadécimaux, sans place pour un texte ni une position. */
export const estRepereCredit = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{32}$/.test(v);

/** Le dessin où `une` a repris chaque origine enregistrée, sur les objets, les composants et les faces nues ; le même si rien ne change. */
function reprendreOrigines(m: Modele, une: (o: OrigineSuivie) => OrigineSuivie, porteurDe: (d: DonneesExtensions | undefined) => DonneesExtensions | undefined = (d) => d): Modele {
  const donnees = (d: DonneesExtensions | undefined): DonneesExtensions | undefined => {
    let r = porteurDe(d);
    for (const cle of ["objet", "libre"] as const) {
      const avant = liste(d, cle), apres = avant.map(une);
      if (apres.some((o, i) => o !== avant[i])) r = avecOrigines(r, cle, unirOrigines(apres));
    }
    return r;
  };
  const table = <T extends { readonly donnees?: DonneesExtensions }>(t: Readonly<Record<Id, T>>, f: (x: T) => T): Readonly<Record<Id, T>> => {
    const e = Object.entries(t).map(([id, x]) => [id, f(x)] as const);
    return e.some(([id, x]) => x !== t[id]) ? Object.fromEntries(e) : t;
  };
  const porteur = <T extends { readonly donnees?: DonneesExtensions }>(x: T): T => { const d = donnees(x.donnees); return d === x.donnees ? x : { ...x, donnees: d! }; };
  const contexte = <C extends { readonly occurrences: Readonly<Record<Id, Occurrence>> }>(c: C): C => { const occurrences = table(c.occurrences, porteur); return occurrences === c.occurrences ? c : { ...c, occurrences }; };
  const racine = contexte(m.racine);
  const definitions = table(m.definitions, (d) => { const a = porteur(d), contenu = contexte(a.contenu); return contenu === a.contenu ? a : { ...a, contenu }; });
  const reglages = m.annotations?.reglages, projet = donnees(reglages?.donneesExtensions);
  if (racine === m.racine && definitions === m.definitions && projet === reglages?.donneesExtensions) return m;
  return { ...m, racine, definitions, ...(projet === reglages?.donneesExtensions ? {} : { annotations: { ...m.annotations!, reglages: { ...reglages!, donneesExtensions: projet! } } }) };
}
/** Le dessin où chaque phrase neutre laisse la place à `credits` : la phrase traduite, dans les fichiers écrits par un invité. */
export const remplacerPhraseNeutre = (m: Modele, credits: readonly string[]): Modele =>
  credits.length ? reprendreOrigines(m, (o) => (o.credits?.includes(CREDIT_A_DEMANDER) ? { ...o, credits: textesUniques(o.credits.flatMap((c) => (c === CREDIT_A_DEMANDER ? credits : [c]))) } : o)) : m;

/** Toutes les données qui peuvent porter des crédits, objets masqués et composants non posés compris. */
const porteursDe = (m: Modele): readonly { readonly donnees?: DonneesExtensions | undefined }[] => [
  ...[m.racine, ...Object.values(m.definitions).map((d) => d.contenu)].flatMap((c) => Object.values(c.occurrences)),
  ...Object.values(m.definitions), { donnees: m.annotations?.reglages?.donneesExtensions }];
const nommes = (credits: unknown): boolean => Array.isArray(credits) && credits.some((c) => c !== CREDIT_A_DEMANDER);

/** Le dessin où chaque relief crédité porte un repère, tiré par `tirer` ; le même s'ils en ont tous un. */
export function repererCredits(m: Modele, tirer: () => string): Modele {
  return reprendreOrigines(m, (o) => (nommes(o.credits) && !estRepereCredit(o.repereCredit) ? { ...o, repereCredit: tirer() } : o),
    (d) => (d && creditsDuGroupe({ donnees: d }).length && !repereDuGroupe({ donnees: d }) ? { ...d, [CLE_TERRAIN_SITE]: { ...objetDe(d[CLE_TERRAIN_SITE]), repereCredit: tirer() } } : d));
}

/**
 * `recu`, où une phrase neutre laisse la place aux crédits que `local` garde sous le même repère. Un repère absent, inconnu ou
 * porté par des crédits différents ne prouve rien : la phrase reste, car un crédit incomplet vaut mieux qu'un crédit faux.
 */
export function rendreCredits(recu: Modele, local: Modele): Modele {
  const connus = new Map<string, readonly string[] | null>();
  const noter = (repere: unknown, credits: readonly string[]) => {
    if (!estRepereCredit(repere) || !nommes(credits)) return;
    const deja = connus.get(repere);
    connus.set(repere, deja === undefined || (deja && JSON.stringify(deja) === JSON.stringify(credits)) ? credits : null);
  };
  for (const { donnees } of porteursDe(local)) {
    if (!donnees) continue;
    noter(repereDuGroupe({ donnees }), creditsDuGroupe({ donnees }));
    for (const o of [...liste(donnees, "objet"), ...liste(donnees, "libre")]) if (Array.isArray(o.credits)) noter(o.repereCredit, o.credits);
  }
  if (!connus.size) return recu;
  return reprendreOrigines(recu, (o) => {
    const credits = o.repereCredit && o.credits?.length === 1 && o.credits[0] === CREDIT_A_DEMANDER ? connus.get(o.repereCredit) : null;
    return credits ? { ...o, credits } : o;
  });
}
const textesUniques = (l: readonly unknown[]): readonly string[] => [...new Set(l.flatMap((x) => (typeof x === "string" && x.trim() ? [x.trim()] : [])))];
/** Relue d'un fichier, la phrase écrite en anglais redevient la phrase neutre, pas un crédit nommé. */
const phraseLue = (v: unknown): unknown => (typeof v === "string" && v.trim() === CREDIT_A_DEMANDER_ANGLAIS ? CREDIT_A_DEMANDER : v);
/** Crédits lus dans un fichier, donc modifiables à la main : textes seuls, vingt au plus, coupés à mille caractères. */
export const creditsLus = (valeurs: readonly unknown[]): readonly string[] =>
  textesUniques(valeurs.map(phraseLue)).slice(0, CREDITS_LUS_MAX).map((c) => (c.length > 1000 ? `${c.slice(0, 999)}…` : c));
const CREDITS_LUS_MAX = 20;
/** Crédits différents d'un fichier qu'aucun objet ne reprend : ceux qui suivent le vingtième. `parObjet` : les textes lus sur chacun. */
export function creditsNonRepris(parObjet: Iterable<readonly unknown[]>): number {
  const repris = new Set<string>(), tous = new Set<string>();
  for (const valeurs of parObjet) textesUniques(valeurs.map(phraseLue)).forEach((c, i) => { tous.add(c); if (i < CREDITS_LUS_MAX) repris.add(c); });
  return tous.size - repris.size;
}
/** Cote lue sur le terrain (grille ou altitude d'un point) : elle porte le zéro du terrain, copiée ou non. */
export const estCoteDuTerrain = (c: Cote): boolean => c.genre === "niveau" && c.altitudeZero !== undefined;

type Porteur = Pick<Definition, "donnees" | "classeIfc">;

/** Ce dont vient l'objet : ses données IFC, ses marques et celles reçues d'un objet éclaté ; vide : dessiné dans la Planche. */
export function originesObjet(o: Occurrence, d: Porteur | undefined, designes: ReadonlySet<string>): readonly OrigineSuivie[] {
  const r: OrigineSuivie[] = [...liste(o.donnees, "objet"), ...liste(d?.donnees, "objet")];
  const choisie = objetDe(d?.classeIfc)["classe"];
  for (const donnees of [o.donnees, d?.donnees]) {
    const contours = donnees?.[CLE_CONTOURS_ETUDE];
    if (contours !== undefined) r.push({ site: true, contoursCales: objetDe(contours)["placement"] === "cale" });
  }
  if (designes.has(o.id) || [...Object.keys(o.donnees ?? {}), ...Object.keys(d?.donnees ?? {})].some((cle) => cle !== CLE_CONTOURS_ETUDE && estMarqueSite(cle)) || (typeof choisie === "string" && CLASSE_IFC_SITE.test(choisie))) {
    const credits = creditsDuGroupe(o), repereCredit = repereDuGroupe(o);
    r.push({ site: true, ...(credits.length ? { credits, ...(repereCredit ? { repereCredit } : {}) } : {}) });
  }
  const ifc = d?.donnees?.[CLE_DONNEES_IFC], lue = objetDe(objetDe(ifc)["origine"]);
  if (o.ifc || o.donnees?.[CLE_DONNEES_IFC] || ifc) {
    const classes = [o.ifc, ifc, lue].map(objetDe).flatMap((x) => (typeof x["classe"] === "string" ? [x["classe"]] : []));
    r.push({ classes: [...new Set(classes)], ...(Array.isArray(lue["parents"]) ? { parents: lue["parents"].map(String) } : {}), ...(lue["batiment"] === true ? { batiment: true as const } : {}) });
  }
  return unirOrigines(r);
}

/** Ce dont viennent les faces et arêtes nues d'un contexte (`null` : la racine). */
export const originesLibres = (m: Modele, d: Pick<Definition, "donnees"> | null | undefined): readonly OrigineSuivie[] =>
  liste(d === null ? m.annotations?.reglages?.donneesExtensions : d?.donnees, "libre");

/** Données avec l'origine posée sous `cle` ; une liste vide l'efface. */
export function avecOrigines(donnees: DonneesExtensions | undefined, cle: "objet" | "libre", origines: readonly OrigineSuivie[]): DonneesExtensions | undefined {
  const { [CLE_ORIGINE_OBJETS]: mienne, ...autres } = donnees ?? {};
  const { [cle]: _avant, ...reste } = objetDe(mienne);
  const suite = origines.length ? { ...reste, [cle]: origines } : reste;
  const r = Object.keys(suite).length ? { ...autres, [CLE_ORIGINE_OBJETS]: suite } : autres;
  return Object.keys(r).length ? r : undefined;
}

/** Origines de tous les contenants d'un chemin d'occurrences, racine vers feuille. */
export function originesChemin(m: Modele, chemin: readonly Id[]): readonly OrigineSuivie[] {
  const designes = objetsDuSiteDesignes(m), r: (readonly OrigineSuivie[])[] = [];
  let c = m.racine;
  for (const id of chemin) {
    const o = c.occurrences[id], d = o && m.definitions[o.definition];
    if (!o || !d) break;
    r.push(originesObjet(o, d, designes));
    c = d.contenu;
  }
  return unirOrigines(...r);
}

/**
 * **Liste blanche** des classes d'un objet venu d'un fichier IFC. `IfcBuildingElementProxy` et `IfcCivilElement` n'y
 * sont pas : bien des logiciels y rangent le terrain ; `IfcBuilding` et `IfcSpace` ne sont pas des ouvrages.
 */
const CLASSES_IMPORTEES: ReadonlySet<string> = new Set([
  "WALL", "WALLSTANDARDCASE", "WALLELEMENTEDCASE", "SLAB", "SLABSTANDARDCASE", "SLABELEMENTEDCASE", "ROOF", "BEAM", "BEAMSTANDARDCASE", "COLUMN", "COLUMNSTANDARDCASE", "DOOR", "DOORSTANDARDCASE",
  "WINDOW", "WINDOWSTANDARDCASE", "STAIR", "STAIRFLIGHT", "RAMP", "RAMPFLIGHT", "RAILING", "COVERING", "CURTAINWALL", "PLATE", "PLATESTANDARDCASE", "MEMBER", "MEMBERSTANDARDCASE", "FOOTING", "PILE",
  "CHIMNEY", "SHADINGDEVICE", "BUILDINGELEMENTPART", "ELEMENTASSEMBLY", "FURNISHINGELEMENT", "FURNITURE", "SYSTEMFURNITUREELEMENT", "TRANSPORTELEMENT", "DISTRIBUTIONELEMENT", "FLOWTERMINAL", "FLOWSEGMENT", "FLOWFITTING",
].map((c) => `IFC${c}`));

/** Classe d'un ouvrage de bâtiment ; un objet générique, un espace ou une classe inconnue n'en est pas une. */
export const estClasseOuvrage = (classe: string | undefined): boolean => classe !== undefined && CLASSES_IMPORTEES.has(classe.toUpperCase());

export type MotifOrigine = "site" | "ifc" | "ancien";
/**
 * Classe et origine d'un objet, jamais son nom : du site dès qu'une de ses classes ou un de ses contenants l'est, même
 * reclassé à la main, éclaté puis regroupé ; venu d'un fichier IFC, il ne passe que si sa classe et tous ses contenants
 * sont connus et mènent à un bâtiment. Sans origine enregistrée (import antérieur), rien ne le prouve : il reste dans la
 * Planche.
 */
export function motifOrigine({ site, classes = [], parents, batiment, credits }: OrigineSuivie): MotifOrigine | null {
  if (site || [...classes, ...(parents ?? [])].some((c) => CLASSE_IFC_SITE.test(c))) return "site";
  // Des crédits seuls, relus d'un IFC, ne disent rien de l'origine : la classe lue la dit à côté.
  if (credits && !classes.length && !parents) return null;
  if (!parents) return "ancien";
  return batiment && classes.length > 0 && classes.every(estClasseOuvrage) && parents.every((c) => c.toUpperCase() === "IFCSPACE" || estClasseOuvrage(c)) ? null : "ifc";
}
/** Le motif le plus grave d'une liste d'origines. */
export const pireMotif = (origines: readonly OrigineSuivie[]): MotifOrigine | null => { const l = origines.map(motifOrigine); return (["site", "ancien", "ifc"] as const).find((x) => l.includes(x)) ?? null; };

/**
 * Crédits à porter sur tout ce qui montre le relief hors de la Planche (image, feuille, plan, présentation, glTF, IFC, DXF,
 * OBJ) : ceux que GeoData a rendus avec chaque source, tels quels, une fois chacun. Le relief éclaté, regroupé ou rangé
 * dans un autre objet garde les siens. Aucun relief, ou un relief masqué : liste vide.
 */
export function mentionsTerrainSite(m: Modele): readonly string[] {
  return textesUniques([...creditsLibres(m), ...creditsObjets(m)(Object.values(m.racine.occurrences))]);
}
/** Crédits du relief que montrent des objets de la racine, à toute profondeur ; masqués exclus. */
export const creditsDesObjets = (m: Modele): ((ids: readonly Id[]) => readonly string[]) => {
  const lire = creditsObjets(m);
  return (ids) => textesUniques(lire(ids.flatMap((id) => m.racine.occurrences[id] ?? [])));
};
/** Crédits des faces nues de la racine. */
export const creditsLibres = (m: Modele): readonly string[] => textesUniques(originesLibres(m, null).flatMap((o) => o.credits ?? []));

const creditsObjets = (m: Modele) => {
  const designes = objetsDuSiteDesignes(m);
  return (occurrences: readonly Occurrence[]): unknown[] => {
    const vues = new Set<Id>(), credits: unknown[] = [];
    const lire = (origines: readonly OrigineSuivie[]) => { for (const o of origines) if (Array.isArray(o.credits)) credits.push(...o.credits); };
    const visiter = (liste: readonly Occurrence[]) => {
      for (const o of liste) {
        if (o.masquee) continue;
        const d = m.definitions[o.definition];
        lire(originesObjet(o, d, designes));
        if (!d || vues.has(d.id)) continue;
        vues.add(d.id);
        lire(originesLibres(m, d));
        visiter(Object.values(d.contenu.occurrences));
      }
    };
    visiter(occurrences);
    return credits;
  };
};

const CLE_SITE_IMPORTE = "site-importe";
/** Le dessin a reçu un jour un objet du site ou d'origine non prouvée : posé une fois, jamais retiré. */
const marque = (m: Modele): boolean => objetDe(m.annotations?.reglages?.donneesExtensions?.[CLE_ORIGINE_OBJETS])[CLE_SITE_IMPORTE] === true;

/** L'objet ou les faces nues de sa définition viennent du site ou d'une origine non prouvée. Rapide sans donnée. */
function objetDuSite(m: Modele, o: Occurrence, designes: ReadonlySet<string>): boolean {
  const d = m.definitions[o.definition];
  if (!designes.has(o.id) && !o.ifc && !o.donnees && !d?.donnees && !d?.classeIfc) return false;
  return pireMotif([...originesObjet(o, d, designes), ...originesLibres(m, d)]) !== null;
}

/**
 * Le dessin contient, ou a contenu, un site importé. Un volume calculé à partir du terrain (union, coque, composant
 * remplacé…) peut alors ne garder aucune trace de son origine : l'import dans Studio le demande au lieu de le supposer.
 */
export function aContenuSite(m: Modele): boolean {
  if (marque(m) || pireMotif(originesLibres(m, null)) !== null) return true;
  if (Object.values(m.annotations?.correspondances ?? {}).some((c) => c.format === "ifc" && !c.origines)) return true;
  const designes = objetsDuSiteDesignes(m);
  return [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)].some((c) => Object.values(c.occurrences).some((o) => objetDuSite(m, o, designes)));
}

/** Pose la marque ; le même modèle s'il la porte déjà. */
export function marquerSiteImporte(m: Modele): Modele {
  if (marque(m)) return m;
  const annotations = m.annotations ?? ANNOTATIONS_VIDES, reglages = annotations.reglages ?? REGLAGES_DEFAUT, donnees = reglages.donneesExtensions ?? {};
  return { ...m, annotations: { ...annotations, reglages: { ...reglages, donneesExtensions: { ...donnees, [CLE_ORIGINE_OBJETS]: { ...objetDe(donnees[CLE_ORIGINE_OBJETS]), [CLE_SITE_IMPORTE]: true } } } } };
}

/** `apres` garde la mémoire du site : marqué dès que lui ou l'état dont il vient en contient, ou en a contenu, un. */
export const suivreSiteImporte = (avant: Modele, apres: Modele): Modele => (marque(apres) || !(aContenuSite(avant) || aContenuSite(apres)) ? apres : marquerSiteImporte(apres));
