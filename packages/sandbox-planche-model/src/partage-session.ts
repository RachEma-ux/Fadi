import { ranger } from "./cles-reservees.js";
import { REGLAGES_DEFAUT, type Annotations, type Local, type ReglagesPlanche } from "./annotations.js";
import { serialisationStable, type DeltaAnnotations, type DeltaPlanche } from "./delta.js";
import { fichesPerimees, TABLES_OUVRAGES } from "./fiches-ouvrages.js";
import type { Fond } from "./fonds.js";
import type { Contexte, Definition, DonneesExtensions, Id, JeuProprietesIfc, Modele, Occurrence } from "./geometrie-libre.js";
import { solLocalIfc } from "./locaux.js";
import { CLE_ORIGINE_OBJETS, CREDIT_A_DEMANDER, creditsDuGroupe, estRepereCredit, rendreCredits, repereDuGroupe, type OrigineSuivie } from "./origine-objets.js";
import { empreinteFaces } from "./preuve-ouvrage.js";
import { CLE_TERRAIN_SITE } from "./terrain-site.js";
import { CLE_TRACE_RESERVEE, definitionSansTrace, garderTraces, occurrenceSansTrace, rendreTraces, reserverTraces } from "./traces-reservees.js";
import { jeuxProprietesDe } from "./proprietes-ifc.js";
import type { ChampFiche, FicheProjet } from "./versions-l7.js";

/**
 * Ce qu'une session de dessin transmet aux invités (arbitrages du 22 décembre 2026) : **refus par défaut**.
 *
 * - Le point de base et l'Emplacement ne partent que s'ils ont été annoncés à l'hôte à l'ouverture (`PositionAnnoncee`,
 *   gardée avec la session). Une annonce absente (rien à annoncer, hôte d'une version antérieure, session ouverte avant
 *   cette règle) vaut « position non partagée » : même posés pendant la session, ils restent chez l'hôte. Les fonds calés
 *   sur des coordonnées suivent le point de base ; le terrain et le contexte du site suivent l'Emplacement. Les tracés de
 *   l'étude solaire ont leur règle (`traces-reservees.ts`).
 * - Pour le reste, seuls partent les champs **déclarés ici sans position**. Un champ, une donnée d'extension ou une
 *   section que cette version ne connaît pas reste chez l'hôte, adresse, parcelle et lieu compris.
 *
 * - Les propriétés IFC, lues dans un fichier ou saisies, portent des noms et des valeurs libres (adresse, coordonnées) :
 *   seuls les oui ou non et les mesures d'un ouvrage partent (`proprietePart`), les autres sont comptés
 *   (`proprietesNonPartagees`) et annoncées à l'hôte.
 *
 * - La fiche d'un ouvrage modifié à la main (`fiches-ouvrages.ts`) décrit encore sa place d'avant : elle reste chez l'hôte,
 *   l'invité voit l'ouvrage comme un groupe. Seul un dessin entier permet d'en juger : une opération seule ne le dit pas,
 *   c'est l'auteur de l'opération qui la compose entre deux dessins déjà transmissibles.
 *
 * Même règle des deux côtés : le navigateur ne l'envoie pas, le serveur le retire de ce qu'il reçoit et de ce qu'il
 * rend. L'hôte garde ses valeurs (`rendreReserve`), l'invité ne les a jamais. Limite : un texte libre (note, nom, titre
 * de feuille) et la géométrie dessinée partent tels quels. Pur, sans rien inventer.
 */

export const POSITIONS_ANNONCEES = ["point", "emplacement", "les-deux"] as const;
/** Ce que l'hôte a vu annoncé avant d'ouvrir la session ; `null` = position non partagée. */
export type PositionAnnoncee = (typeof POSITIONS_ANNONCEES)[number] | null;
/** Annonce reçue ; absente ou illisible = position non partagée. */
export const lirePositionAnnoncee = (v: unknown): PositionAnnoncee => POSITIONS_ANNONCEES.find((x) => x === v) ?? null;
const avecPoint = (p: PositionAnnoncee) => p === "point" || p === "les-deux";
const avecEmplacement = (p: PositionAnnoncee) => p === "emplacement" || p === "les-deux";

/** Position déjà dans le dessin, à annoncer à l'hôte avant d'ouvrir ; `null` = rien. */
export function positionPartagee(m: Modele): PositionAnnoncee {
  const r = m.annotations?.reglages;
  return r?.pointDeBase ? (r.emplacement ? "les-deux" : "point") : r?.emplacement ? "emplacement" : null;
}

/** Sections d'annotations sans position ; `fonds` et `reglages` sont filtrés à part. Une section nouvelle se déclare ici.
 *  `visiteClient` et `pointsClient` n'en sont pas : seul le serveur les écrit, dans la copie d'un lien. */
const SECTIONS: Readonly<Record<Exclude<keyof Annotations, "visiteClient" | "pointsClient">, true>> = {
  guides: true, cotes: true, textes: true, plansDeCoupe: true, materiaux: true, balises: true, repere: true, reperes: true,
  correspondances: true, scenes: true, reglages: true, extrusions: true, pieces: true, niveaux: true, locaux: true, murs: true,
  dalles: true, toitures: true, escaliers: true, escaliersV2: true, gardeCorps: true, rampes: true, menuiseriesGenerees: true,
  solsPlinthes: true, variantes: true, typesMurs: true, motifs: true, notes: true, feuilles: true, reserves: true, pointsVisite: true, fonds: true,
  imagesVariation: true, textures: true, references: true, circuits: true, appareils: true, cables: true, enveloppe: true,
  planDeVol: true, parcoursVisite: true, presentation: true, exigencesBim: true, zonesThermiques: true,
  schemasParametriques: true, classementMetre: true,
};
type ReglageFiltre = "pointDeBase" | "pointsControle" | "emplacement" | "ficheProjet" | "donneesExtensions";
/** Réglages sans position ; les autres sont filtrés à part (les points de contrôle ne partent jamais : ils disent où est la parcelle). */
const REGLAGES: Readonly<Record<Exclude<keyof ReglagesPlanche, ReglageFiltre>, true>> = {
  accrochageLongueur: true, accrochageAngle: true, extremitesTexte: true, alignerTexte: true, extremitesCote: true, alignerCote: true,
  formatCote: true, styleCote: true, stylesCote: true, uniteSaisie: true, parametres: true, ressautMax: true, controle: true,
  reglesPieces: true, balisesReservees: true, gabarit: true, revision: true, dossiersScenes: true, echellesAgence: true,
  plumesAgence: true, calquesAgence: true,
};
const FICHE: ReadonlySet<ChampFiche> = new Set<ChampFiche>(["projet", "numero", "maitreOuvrage", "auteur"]);

/** Données de Fadi posées sur les objets et les composants (fabrication, bois, coupes, IFC lu, outils livrés avec la Planche). */
const DONNEES_OBJET = new Set([
  "bois", "bois-assemblages", "bois-percages", "fabrication", "ifc", "f10-faces-coupe", "f10-grille-niveaux", "controles", "coordination-structure",
  "escaliers", "parois", "plans", "releve-exactitude", "securite-accessibilite", "surfaces-programme", "surfaces-reglementaires", "toitures", "trame-axes", CLE_TRACE_RESERVEE,
]);
/** Données qui situent le terrain, de même portée que l'Emplacement : elles partent avec lui. */
const DONNEES_EMPLACEMENT = new Set(["contexte-site", "terrain-site", "c2-d7-diagramme-solaire"]);
/** Données de Fadi rangées dans le projet. */
const DONNEES_PROJET = new Set([
  "planche-c3-programme", "planche-c3-surfaces", "planche-c3-dossier", "planche-c3-decisions", "planche-c3-accessibilite",
  "planche-c5-revue", "planche-c5-coordination", "planche-c5-visites",
]);

/** Deuxième contrôle, dans les données déclarées : noms de champ qui situent un terrain, sans casse, accent ni séparateur. */
const CHAMPS_POSITION = new Set(["lat", "lon", "lng", "long", "latlng", "lnglat", "gps", "crs", "srid", "npa", "lieu", "commune", "localite", "emprise", "bbox"]);
const PARTIES_POSITION = [
  "latitude", "longitude", "geolocali", "geolocati", "coordonnee", "coordinate", "easting", "northing", "epsg", "egrid", "wgs84",
  "pointdebase", "emplacement", "adresse", "address", "parcel", "cadastr", "codepostal", "postalcode", "titrefoncier",
];
const nomChamp = (k: string) => k.normalize("NFD").replace(/[^A-Za-z0-9]/g, "").toLowerCase();
const situeNom = (k: string) => { const n = nomChamp(k); return CHAMPS_POSITION.has(n) || PARTIES_POSITION.some((x) => n.includes(x)); };
const REPERES_TERRAIN = new Set(["geographic", "cadastral"]);

function situe(v: unknown, profondeur = 0): boolean {
  if (typeof v !== "object" || v === null) return false;
  // Données plus profondes que ce que l'on sait lire : réservées plutôt que transmises sans contrôle.
  if (profondeur > 32) return true;
  if (Array.isArray(v)) return v.some((x) => situe(x, profondeur + 1));
  return Object.entries(v).some(([k, x]) => situeNom(k) || (typeof x === "string" && REPERES_TERRAIN.has(x)) || situe(x, profondeur + 1));
}

/** Jeux IFC normalisés d'un ouvrage ; un jeu d'un autre nom (site, bâtiment, logiciel, agence) reste chez l'hôte. */
const OUVRAGES_IFC = "Wall|Slab|Roof|Door|Window|Column|Beam|Member|Plate|Stair|StairFlight|Ramp|RampFlight|Railing|Covering|CurtainWall|Footing|Pile|Space|OpeningElement|BuildingElementProxy";
const JEU_IFC = new RegExp(`^(?:Pset_(${OUVRAGES_IFC})Common|Qto_(${OUVRAGES_IFC})BaseQuantities|BaseQuantities)$`);
const CLASSE_OUVRAGE = new RegExp(`^Ifc(${OUVRAGES_IFC})(?:StandardCase|ElementedCase)?$`);
/** Propriétés oui ou non de ces jeux. Un texte libre ne part jamais, quel que soit son nom : il peut porter une adresse. */
const OUI_NON_IFC = new Set([
  "Combustible", "IsExternal", "LoadBearing", "ExtendToStructure", "Compartmentation", "HandicapAccessible", "FireExit", "SelfClosing",
  "SmokeStop", "HasDrive", "HasSillExternal", "HasSillInternal", "HasNonSkidSurface",
]);
/** Mesures de ces jeux, avec la plus grande valeur admise : au-delà, ce peut être une coordonnée. */
const LONGUEUR_MAX = 10_000, MESURE_MAX = 100_000;
const MESURES_IFC = new Map<string, number>([
  ...["PitchAngle", "Slope", "Span", "Roll", "TotalThickness", "NumberOfRiser", "NumberOfTreads", "RiserHeight", "TreadLength", "NosingLength",
    "WalkingLineOffset", "TreadLengthAtOffset", "TreadLengthAtInnerSide", "WaistThickness", "Headroom", "RequiredHeadroom", "RequiredSlope", "Height",
    "Diameter", "Length", "Width", "Depth", "Perimeter", "GrossPerimeter", "NetPerimeter", "FinishCeilingHeight", "FinishFloorHeight",
    "ThermalTransmittance", "GlazingAreaFraction"].map((x) => [x, LONGUEUR_MAX] as const),
  ...["Area", "CrossSectionArea", "OuterSurfaceArea", "TotalSurfaceArea", "ProjectedArea", "GrossSurfaceArea", "NetSurfaceArea", "GrossFootprintArea",
    "NetFootprintArea", "GrossSideArea", "NetSideArea", "GrossArea", "NetArea", "GrossFloorArea", "NetFloorArea", "GrossWallArea", "NetWallArea",
    "GrossCeilingArea", "NetCeilingArea", "GrossVolume", "NetVolume", "GrossWeight", "NetWeight"].map((x) => [x, MESURE_MAX] as const),
]);
/** Une propriété part si son jeu, son nom et sa valeur sont ceux d'un ouvrage de cette classe (`null` : objet dessiné ici). */
function proprietePart(classe: string | null, jeu: string, nom: string, valeur: unknown): boolean {
  const j = JEU_IFC.exec(jeu), c = classe === null ? null : CLASSE_OUVRAGE.exec(classe);
  if (!j || (classe !== null && (!c || (j[1] ?? j[2] ?? c[1]) !== c[1]))) return false;
  if (OUI_NON_IFC.has(nom)) return typeof valeur === "boolean" || valeur === null || valeur === "vrai" || valeur === "faux" || valeur === "inconnu";
  const max = MESURES_IFC.get(nom);
  if (max === undefined) return false;
  const n = typeof valeur === "string" && /^-?\d+(?:\.\d+)?(?:e-?\d+)?$/i.test(valeur) ? Number(valeur) : valeur;
  return n === null || (typeof n === "number" && Math.abs(n) <= max);
}
/** Une classe qui n'est pas un texte n'est celle d'aucun ouvrage : rien ne part à ce titre. */
const classeSure = (c: unknown): string | null => (c === undefined ? null : typeof c === "string" ? c : "");
/** Classe écrite dans le fichier reçu ; `null` pour un objet dessiné ici. */
const classeLue = (d: Pick<Definition, "donnees"> | undefined): string | null => {
  return classeSure(d?.donnees?.["ifc"]?.["classe"]);
};
/** Clés de `donnees.ifc` déclarées ; `proprietes` et `types` sont triés propriété par propriété. */
const CLES_IFC = new Set(["globalId", "classe", "etage", "toiture", "refusToiture", "decoupesNonFaites", "enPartie"]);
const JEUX_LUS = new Set(["proprietes", "types"]);
/**
 * Origine d'un objet importé (`origine-ifc.ts`, `origine-objets.ts`) : elle dit seulement si l'objet vient du site ou d'un
 * bâtiment, et suit le dessin chez l'invité, sans quoi une copie perdrait cette mise en garde. Rien d'autre que des noms
 * de classe n'y part, et l'empreinte des faces quand elle est à jour (`empreinteAJour`).
 */
const CHAMPS_ORIGINE = new Set(["objet", "libre", "site-importe", "site", "contoursCales", "classe", "classes", "parents", "batiment", "repereCredit"]);
const estOrigine = (v: unknown, champ = "", profondeur = 0): boolean =>
  champ === "repereCredit" ? estRepereCredit(v) : v === true || v === false || (typeof v === "string" && /^(?:Ifc[A-Za-z0-9]{1,60}|IFC[A-Z0-9]{1,60})?$/.test(v))
  || (typeof v === "object" && v !== null && profondeur < 5 && (Array.isArray(v) ? v.every((x) => estOrigine(x, champ, profondeur + 1)) : Object.entries(v).every(([k, x]) => CHAMPS_ORIGINE.has(k) && estOrigine(x, k, profondeur + 1))));
const empreintes = new WeakMap<Contexte, string>();
/**
 * L'empreinte des faces au moment d'un import ou d'un classement (`preuve-ouvrage.ts`) dépend de leur place. Égale à celle
 * des faces transmises, elle n'apprend rien ; périmée, elle permettrait de vérifier où l'objet se trouvait avant que
 * l'hôte ne le déplace : elle reste chez lui. L'invité lit le même résultat, « à vérifier », sans elle.
 */
const NEUTRES = JSON.stringify([CREDIT_A_DEMANDER]);
/** Porte un crédit nommé ; la phrase qui le remplace chez un invité n'en est pas un. */
const aCredits = (v: unknown): boolean => typeof v === "object" && v !== null && "credits" in v && JSON.stringify(v.credits) !== NEUTRES;
const creditsNeutres = (v: unknown): unknown => (aCredits(v) ? { ...(v as object), credits: [CREDIT_A_DEMANDER] } : v);
const sansCredits = (v: unknown): unknown => { if (typeof v !== "object" || v === null || !("credits" in v)) return v; const { credits: _c, ...reste } = v as Record<string, unknown>; return reste; };
/** Phrase laissée à la place d'un terrain retenu, avec le repère de ses crédits. */
const phraseSeule = (d: DonneesExtensions): OrigineSuivie => {
  const repereCredit = repereDuGroupe({ donnees: d });
  return { credits: [CREDIT_A_DEMANDER], ...(repereCredit ? { repereCredit } : {}) };
};
const uniques = (l: readonly unknown[]): readonly unknown[] => [...new Map(l.map((x) => [JSON.stringify(x), x])).values()];
function empreinteAJour(faces: unknown, c: Contexte | undefined): boolean {
  if (!c) return false;
  let e = empreintes.get(c);
  if (e === undefined) empreintes.set(c, (e = empreinteFaces(c)));
  return faces === e;
}
const estObjet = (v: unknown): v is Readonly<Record<string, unknown>> => typeof v === "object" && v !== null && !Array.isArray(v);
type JeuxLus = Readonly<Record<string, Readonly<Record<string, unknown>>>>;
const estJeuxLus = (v: unknown): v is JeuxLus => typeof v === "object" && v !== null && !Array.isArray(v) && Object.values(v).every((j) => typeof j === "object" && j !== null && !Array.isArray(j));

/** `valeurs` : les propriétés elles-mêmes quand `jeux` porte leurs types IFC, qui suivent le même sort. */
function separerJeux(classe: string | null, jeux: JeuxLus, valeurs: JeuxLus | null): { readonly partage: JeuxLus; readonly reserve: JeuxLus } {
  const partage: Record<string, Record<string, unknown>> = {}, reserve: Record<string, Record<string, unknown>> = {};
  for (const [jeu, entrees] of Object.entries(jeux)) for (const [nom, v] of Object.entries(entrees)) {
    const lues = valeurs && Object.hasOwn(valeurs, jeu) ? valeurs[jeu]! : {};
    const part = valeurs ? /^IFC[A-Z0-9]{1,60}$/.test(typeof v === "string" ? v : "") && proprietePart(classe, jeu, nom, Object.hasOwn(lues, nom) ? lues[nom] : undefined) : proprietePart(classe, jeu, nom, v);
    ranger(part ? partage : reserve, jeu, nom, v);
  }
  return { partage, reserve };
}
/** Jeux saisis sans leurs propriétés réservées ; un jeu qui n'en garde aucune ne part pas. */
function jeuxPartages(classe: string | null, jeux: readonly JeuProprietesIfc[]): readonly JeuProprietesIfc[] {
  const r = jeux.flatMap((j) => {
    const proprietes = j.proprietes.filter((x) => proprietePart(classe, j.nom, x.nom, x.valeur));
    return proprietes.length === j.proprietes.length && JEU_IFC.test(j.nom) ? [j] : proprietes.length ? [{ ...j, proprietes }] : [];
  });
  return r.length === jeux.length && r.every((j, i) => j === jeux[i]) ? jeux : r;
}
/** Jeux de l'hôte dans leur ordre, valeurs transmises reprises de la session ; ses propriétés réservées restent. */
function rendreJeux(classe: string | null, recus: readonly JeuProprietesIfc[], locaux: readonly JeuProprietesIfc[]): readonly JeuProprietesIfc[] {
  const reste = new Map(recus.map((j) => [j.nom, j]));
  const r: JeuProprietesIfc[] = [];
  for (const l of locaux) {
    const recu = reste.get(l.nom);
    reste.delete(l.nom);
    const lues = new Map(recu?.proprietes.map((x) => [x.nom, x]));
    const gardees = l.proprietes.flatMap((x) => {
      const y = lues.get(x.nom);
      lues.delete(x.nom);
      return y ? [y] : proprietePart(classe, l.nom, x.nom, x.valeur) ? [] : [x];
    });
    const proprietes = [...gardees, ...lues.values()];
    if (recu || proprietes.length || !JEU_IFC.test(l.nom)) r.push({ ...(recu ?? l), proprietes });
  }
  return [...r, ...reste.values()];
}

/** Propriétés IFC que les invités ne reçoivent pas, comptées une fois par composant. */
export function proprietesNonPartagees(m: Modele): number {
  let n = 0;
  for (const id of Object.keys(m.definitions)) for (const j of jeuxProprietesDe(m, id)) for (const x of j.proprietes) if (!proprietePart(classeLue(m.definitions[id]), j.nom, x.nom, x.valeur)) n++;
  return n;
}

/** Sépare des données d'extension : ce qui part (`partage`) et ce qui reste chez l'hôte (`reserve`), clé par clé. */
function separer(d: DonneesExtensions | undefined, projet: boolean, p: PositionAnnoncee, contenu?: Contexte): { partage?: DonneesExtensions; reserve?: DonneesExtensions } {
  const partage: Record<string, Record<string, unknown>> = {}, reserve: Record<string, Record<string, unknown>> = {};
  const declarees = projet ? DONNEES_PROJET : DONNEES_OBJET;
  for (const [extension, entrees] of Object.entries(d ?? {})) for (const [cle, valeur] of Object.entries(entrees)) {
    if (!projet && extension === "ifc") {
      if (JEUX_LUS.has(cle) && estJeuxLus(valeur)) {
        const c = entrees["classe"], lues = entrees["proprietes"];
        const s = separerJeux(classeSure(c), valeur, cle === "types" ? (estJeuxLus(lues) ? lues : {}) : null), retenues = Object.keys(s.reserve).length > 0;
        ranger(partage, extension, cle, retenues ? s.partage : valeur);
        if (retenues) ranger(reserve, extension, cle, s.reserve);
      } else if (cle === "origine") {
        const { faces, ...reste } = estObjet(valeur) ? valeur : { faces: undefined };
        if (!estObjet(valeur) || !estOrigine(reste)) ranger(reserve, extension, cle, valeur);
        else if (faces === undefined || empreinteAJour(faces, contenu)) ranger(partage, extension, cle, valeur);
        else {
          ranger(partage, extension, cle, reste);
          ranger(reserve, extension, cle, { faces });
        }
      }
      else ranger(CLES_IFC.has(cle) && !situe({ [cle]: valeur }) ? partage : reserve, extension, cle, valeur);
      continue;
    }
    if (extension === CLE_ORIGINE_OBJETS) {
      // Un crédit de relief est un texte libre : il suit la règle de l'emplacement. Sans elle, une phrase neutre le remplace ;
      // la mise en garde, elle, part toujours.
      const retenu = Array.isArray(valeur) && !avecEmplacement(p) && valeur.some(aCredits), part = retenu ? uniques(valeur.map(creditsNeutres)) : valeur;
      const sain = CHAMPS_ORIGINE.has(cle) && estOrigine(Array.isArray(part) ? part.map(sansCredits) : part, cle);
      ranger(sain ? partage : reserve, extension, cle, sain ? part : valeur);
      if (sain && retenu) ranger(reserve, extension, cle, valeur);
      continue;
    }
    const part = (!projet && avecEmplacement(p) && DONNEES_EMPLACEMENT.has(extension)) || (declarees.has(extension) && !situe({ [cle]: valeur }));
    ranger(part ? partage : reserve, extension, cle, valeur);
  }
  // Un terrain chargé porte ses crédits avec sa position : retenu, il laisse la même phrase.
  if (!projet && reserve[CLE_TERRAIN_SITE] && creditsDuGroupe({ donnees: d! }).length) {
    const objet = partage[CLE_ORIGINE_OBJETS]?.["objet"];
    ranger(partage, CLE_ORIGINE_OBJETS, "objet", uniques([...(Array.isArray(objet) ? objet : []), phraseSeule(d!)]));
  }
  return { ...(Object.keys(partage).length ? { partage } : {}), ...(Object.keys(reserve).length ? { reserve } : {}) };
}
const joindreJeux = (a: JeuxLus, b: JeuxLus): JeuxLus => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((j) => [j, { ...a[j], ...b[j] }]));
/** Origines gardées avec leurs crédits, puis celles que la session a ajoutées ; une origine partie sans son crédit n'est pas répétée. */
const joindreOrigines = (recues: readonly unknown[], gardees: readonly unknown[]): readonly unknown[] => {
  const connues = new Set(gardees.flatMap((o) => [JSON.stringify(o), JSON.stringify(creditsNeutres(o))]));
  return [...gardees, ...recues.filter((o) => !connues.has(JSON.stringify(o)))];
};
const joindre = (partage: DonneesExtensions | undefined, reserve: DonneesExtensions): DonneesExtensions =>
  Object.fromEntries([...new Set([...Object.keys(partage ?? {}), ...Object.keys(reserve)])].map((x) => {
    const p = partage?.[x], q = reserve[x], r: Record<string, unknown> = { ...p, ...q };
    if (x === "ifc") for (const cle of JEUX_LUS) if (estJeuxLus(p?.[cle]) && estJeuxLus(q?.[cle])) r[cle] = joindreJeux(p[cle], q[cle]);
    if (x === "ifc" && estObjet(p?.["origine"]) && estObjet(q?.["origine"])) r["origine"] = { ...p["origine"], ...q["origine"] };
    if (x === CLE_ORIGINE_OBJETS) for (const cle of Object.keys(q ?? {})) if (Array.isArray(p?.[cle]) && Array.isArray(q![cle])) r[cle] = joindreOrigines(p[cle], q![cle]);
    // La phrase laissée à la place d'un terrain retenu s'efface devant lui.
    if (x === CLE_ORIGINE_OBJETS && reserve[CLE_TERRAIN_SITE] && Array.isArray(r["objet"])) {
      const phrase = JSON.stringify(phraseSeule(reserve)), objet = r["objet"].filter((o) => JSON.stringify(o) !== phrase);
      if (objet.length) r["objet"] = objet; else delete r["objet"];
    }
    return [x, r] as const;
  }).filter(([x, r]) => x !== CLE_ORIGINE_OBJETS || Object.keys(r).length));

type Porteur = { readonly donnees?: DonneesExtensions };
const alleger = (p: PositionAnnoncee) => <T extends Porteur>(x: T, contenu?: Contexte): T => {
  const s = separer(x.donnees, false, p, contenu);
  if (!s.reserve) return x;
  const { donnees: _d, ...reste } = x;
  return { ...reste, ...(s.partage ? { donnees: s.partage } : {}) } as T;
};
const table = <T>(t: Readonly<Record<Id, T>>, f: (x: T) => T): Readonly<Record<Id, T>> => {
  let change = false;
  const r = Object.fromEntries(Object.entries(t).map(([id, x]) => { const y = f(x); change ||= y !== x; return [id, y]; }));
  return change ? r : t;
};
const contextePartage = (c: Contexte, p: PositionAnnoncee): Contexte => {
  const occurrences = table<Occurrence>(c.occurrences, (o) => alleger(p)(o));
  return occurrences === c.occurrences ? c : { ...c, occurrences };
};
const classePerimee = (d: Definition): boolean => d.classeIfc?.faces !== undefined && !empreinteAJour(d.classeIfc.faces, d.contenu);
const sansEmpreintePerimee = (d: Definition): Definition => {
  if (!d.classeIfc || !classePerimee(d)) return d;
  const { faces: _f, ...classeIfc } = d.classeIfc;
  return { ...d, classeIfc };
};
const definitionPartagee = (p: PositionAnnoncee) => (d: Definition): Definition => {
  const a = alleger(p)(sansEmpreintePerimee(d), d.contenu), contenu = contextePartage(a.contenu, p), jeux = a.proprietesIfc && jeuxPartages(classeLue(d), a.proprietesIfc);
  return contenu === a.contenu && jeux === a.proprietesIfc ? a : { ...a, contenu, ...(jeux ? { proprietesIfc: jeux } : {}) };
};
/** Entrées gardées d'un objet ; le même objet si tout passe. */
const garder = <T extends object>(o: T, passe: (cle: string, valeur: unknown) => boolean): T => {
  const e = Object.entries(o), g = e.filter(([k, v]) => passe(k, v));
  return g.length === e.length ? o : (Object.fromEntries(g) as T);
};
/** Fond calé sur des coordonnées (système, coefficients, fichier de calage) : il situe le terrain comme le point de base. */
const fondRetenu = (f: Fond | null, p: PositionAnnoncee): f is Fond => f !== null && f.geo !== undefined && !avecPoint(p);

function reglagesPartages(r: ReglagesPlanche, p: PositionAnnoncee): ReglagesPlanche {
  const passe = garder(r, (k) => Object.hasOwn(REGLAGES, k) || k === "ficheProjet" || k === "donneesExtensions" || (k === "pointDeBase" && avecPoint(p)) || (k === "emplacement" && avecEmplacement(p)));
  const s = separer(r.donneesExtensions, true, p);
  const fiche: FicheProjet | undefined = r.ficheProjet && garder(r.ficheProjet, (k) => FICHE.has(k as ChampFiche));
  const lieuRetenu = passe.emplacement?.lieu !== undefined;
  if (fiche === r.ficheProjet && !lieuRetenu && !s.reserve) return passe;
  const { ficheProjet: _f, emplacement, donneesExtensions: _d, ...reste } = passe;
  const { lieu: _l, ...lieu } = emplacement ?? { lieu: "" };
  return { ...reste, ...(fiche && Object.keys(fiche).length ? { ficheProjet: fiche } : {}),
    ...(emplacement ? { emplacement: lieu as typeof emplacement } : {}), ...(s.partage ? { donneesExtensions: s.partage } : {}) };
}

/**
 * Local lu dans un fichier IFC : l'invité reçoit de quoi le mesurer. Les libellés du fichier, la cote qu'il donnait, son
 * empreinte et ses points d'origine restent chez l'hôte : ils diraient d'où vient le sol, ou où il était avant d'être
 * déplacé. L'empreinte de la forme part tant qu'elle est celle du sol transmis ; sans elle, le local est « non évalué »
 * des deux côtés.
 */
function localPartage(l: Local, m: Modele | null): Local {
  if (!l.ifc) return l;
  const { support } = l.ifc, ifc = l.ifc, mesure = (v: number | null, max: number) => (v !== null && v <= max ? v : null);
  const partage: Local = { ...l, ifc: { classe: ifc.classe, reference: ifc.reference, globalId: ifc.globalId, etageGlobalId: ifc.etageGlobalId, referenceEtage: ifc.referenceEtage,
    referenceRelation: ifc.referenceRelation, niveauId: ifc.niveauId, coteSource: null, coteImportee: null, name: null, longName: null, code: null, numero: null,
    aireDeclaree: mesure(ifc.aireDeclaree, MESURE_MAX), aireNette: mesure(ifc.aireNette, MESURE_MAX), hauteur: mesure(ifc.hauteur, LONGUEUR_MAX),
    ...(support ? { support: { occurrence: support.occurrence, definition: support.definition, ...(support.empreinte && (!m || solLocalIfc(m, l)) ? { empreinte: support.empreinte } : {}) } } : {}) } };
  return serialisationStable(partage) === serialisationStable(l) ? l : partage;
}

/** Dessin transmis à la session : le modèle sans ce qui est réservé à l'hôte (le même objet s'il n'y a rien à retirer). */
export function modelePartage(entier: Modele, p: PositionAnnoncee): Modele {
  const m = avecEmplacement(p) ? entier : reserverTraces(entier);
  const racine = contextePartage(m.racine, p), definitions = table(m.definitions, definitionPartagee(p));
  let annotations = m.annotations && garder(m.annotations, (k) => Object.hasOwn(SECTIONS, k));
  if (annotations?.fonds) {
    const fonds = garder(annotations.fonds, (_k, f) => !fondRetenu(f as Fond, p));
    if (fonds !== annotations.fonds) annotations = { ...annotations, fonds };
  }
  if (annotations?.reglages) {
    const reglages = reglagesPartages(annotations.reglages, p);
    if (reglages !== annotations.reglages) annotations = { ...annotations, reglages };
  }
  const perimees = annotations && fichesPerimees(m);
  if (annotations && perimees) {
    const suite: Record<string, unknown> = { ...annotations };
    for (const [t, ids] of perimees) suite[t] = garder(annotations[t]!, (id) => !ids.has(id));
    annotations = suite as unknown as Annotations;
  }
  if (annotations?.locaux) {
    const locaux = table(annotations.locaux, (l) => localPartage(l, m));
    if (locaux !== annotations.locaux) annotations = { ...annotations, locaux };
  }
  if (racine === m.racine && definitions === m.definitions && annotations === m.annotations) return m;
  return { ...m, racine, definitions, ...(annotations ? { annotations } : {}) };
}

/** Même règle sur une opération : appliquée au dessin transmis, elle rend un dessin transmis. */
export function deltaPartage(d: DeltaPlanche, p: PositionAnnoncee): DeltaPlanche {
  const occurrences = d.racine?.occurrences, entier = avecEmplacement(p);
  const ou = <T>(f: (x: T) => T) => (x: T | null) => (x === null ? x : f(x));
  let annotations: DeltaAnnotations | undefined = d.annotations && garder(d.annotations, (k) => Object.hasOwn(SECTIONS, k));
  // Un fond que l'hôte cale pendant la session quitte le dessin transmis.
  if (annotations?.fonds) annotations = { ...annotations, fonds: table(annotations.fonds, (f) => (fondRetenu(f, p) ? null : f)) };
  if (annotations?.locaux) annotations = { ...annotations, locaux: table(annotations.locaux, (l) => l && localPartage(l, null)) };
  if (annotations?.reglages) annotations = { ...annotations, reglages: reglagesPartages(annotations.reglages, p) };
  return {
    ...d,
    ...(occurrences ? { racine: { ...d.racine, occurrences: table(occurrences, ou<Occurrence>((o) => alleger(p)(entier ? o : occurrenceSansTrace(o)))) } } : {}),
    ...(d.definitions ? { definitions: table(d.definitions, ou<Definition>((x) => definitionPartagee(p)(entier ? x : definitionSansTrace(x)))) } : {}),
    ...(annotations ? { annotations } : {}),
  };
}

/**
 * Dessin obtenu par une opération enregistrée, ramené à ce que la session partage. Une opération lue seule ne dit pas tout
 * d'un tracé (le nom de sa balise, sa forme) : le dessin, si. Un participant n'en retire aucun ; l'hôte, oui.
 */
export function dessinOperation(avant: Modele, apres: Modele, p: PositionAnnoncee, hote: boolean): Modele {
  if (avecEmplacement(p)) return apres;
  return reserverTraces(hote ? apres : garderTraces(avant, apres));
}

/** L'opération pose-t-elle une position que l'annonce ne couvre pas ? Refusée à un invité, retenue chez l'hôte. */
export function poseHorsAnnonce(d: DeltaPlanche, p: PositionAnnoncee): boolean {
  const r = d.annotations?.reglages;
  return (r?.pointDeBase !== undefined && !avecPoint(p)) || (r?.emplacement !== undefined && !avecEmplacement(p));
}

/**
 * Fiches d'ouvrage que la session n'a pas pour la seule raison qu'elles y sont périmées : l'hôte les garde. Une fiche
 * retirée par un participant, ou dont il a effacé l'ouvrage, reste retirée ; une fiche déjà périmée chez l'hôte n'a
 * jamais été transmise, personne n'a donc pu la retirer.
 */
function rendreFiches(recu: Modele, local: Modele): Modele {
  const absentes: Record<string, Record<Id, unknown>> = {};
  for (const t of TABLES_OUVRAGES) for (const [id, f] of Object.entries(local.annotations?.[t] ?? {})) {
    if (recu.annotations?.[t]?.[id]) continue;
    const groupes: (Id | null)[] = "occurrence" in f ? [f.occurrence] : [f.occurrenceSol, f.occurrencePlinthe];
    if (groupes.every((o) => o === null || recu.racine.occurrences[o] || !local.racine.occurrences[o])) (absentes[t] ??= {})[id] = f;
  }
  if (!Object.keys(absentes).length) return recu;
  const avec = (tables: Readonly<Record<string, Record<Id, unknown>>>): Modele => {
    const base = recu.annotations ?? { guides: {}, cotes: {}, textes: {}, plansDeCoupe: {}, materiaux: {}, balises: {} };
    const suite: Record<string, unknown> = { ...base };
    for (const [t, x] of Object.entries(tables)) suite[t] = { ...(base[t as keyof Annotations] as object | undefined), ...x };
    return { ...recu, annotations: suite as unknown as Annotations };
  };
  const deja = fichesPerimees(local), perimees = fichesPerimees(avec(absentes)), rendues: Record<string, Record<Id, unknown>> = {};
  for (const t of TABLES_OUVRAGES) for (const [id, f] of Object.entries(absentes[t] ?? {})) if (deja?.get(t)?.has(id) || perimees?.get(t)?.has(id)) (rendues[t] ??= {})[id] = f;
  return Object.keys(rendues).length ? avec(rendues) : recu;
}

/**
 * Rend à un dessin reçu de la session ce que `local` garde pour lui ; un objet retiré par la session reste retiré. Un relief
 * copié, groupé ou éclaté par un invité revient sous un autre objet, avec la phrase neutre et le repère de ses crédits : ceux que
 * `local` garde sous ce repère la remplacent. Le relief d'un autre participant garde la phrase.
 * `traces` : tracés solaires gardés depuis le début de la session, pour un objet effacé puis rétabli.
 */
export function rendreReserve(recu: Modele, local: Modele, p: PositionAnnoncee, traces?: Readonly<Record<Id, Definition>>): Modele {
  const rendu = rendreParObjet(recu, local, p);
  return rendreCredits(avecEmplacement(p) ? rendu : rendreTraces(rendu, local, traces), local);
}
function rendreParObjet(recuSeul: Modele, local: Modele, p: PositionAnnoncee): Modele {
  const recu = rendreFiches(recuSeul, local);
  const rendre = <T extends Porteur>(x: T, y: T | undefined, contenu?: Contexte): T => {
    const s = y && separer(y.donnees, false, p, contenu);
    return s?.reserve ? { ...x, donnees: joindre(x.donnees, s.reserve) } : x;
  };
  const contexte = (c: Contexte, l: Contexte | undefined): Contexte => {
    const occurrences = table(c.occurrences, (o) => rendre(o, l?.occurrences[o.id]));
    return occurrences === c.occurrences ? c : { ...c, occurrences };
  };
  const racine = contexte(recu.racine, local.racine);
  const definitions = table(recu.definitions, (d) => {
    const l = local.definitions[d.id], rendue = rendre(d, l, l?.contenu);
    // L'empreinte gardée ne vaut que pour la classe que l'hôte avait posée.
    const memeClasse = l?.classeIfc && classePerimee(l) && d.classeIfc?.faces === undefined && d.classeIfc?.classe === l.classeIfc.classe && d.classeIfc.type === l.classeIfc.type;
    const a = memeClasse ? { ...rendue, classeIfc: l.classeIfc! } : rendue, contenu = contexte(a.contenu, l?.contenu);
    // Un invité qui modifie une propriété pose les jeux sans celles qu'il ne voit pas : l'hôte les garde.
    const locaux = l && a.proprietesIfc ? jeuxProprietesDe(local, d.id) : [];
    const jeux = locaux.some((j) => j.proprietes.some((x) => !proprietePart(classeLue(l), j.nom, x.nom, x.valeur))) ? rendreJeux(classeLue(l), a.proprietesIfc!, locaux) : a.proprietesIfc;
    return contenu === a.contenu && jeux === a.proprietesIfc ? a : { ...a, contenu, ...(jeux ? { proprietesIfc: jeux } : {}) };
  });
  const lr = local.annotations?.reglages, r = recu.annotations?.reglages;
  let reglages = r;
  if (lr) {
    const transmis = reglagesPartages(lr, p);
    // Des réglages retirés par la session ne font pas perdre à l'hôte ce qu'il n'avait pas transmis.
    const base: ReglagesPlanche = r ?? REGLAGES_DEFAUT;
    const { adresse, parcelle } = lr.ficheProjet ?? {}, lieu = lr.emplacement?.lieu, s = separer(lr.donneesExtensions, true, p);
    const gardes = Object.fromEntries(Object.entries(lr).filter(([k]) => k !== "ficheProjet" && k !== "donneesExtensions" && !Object.hasOwn(transmis, k)));
    const suite: ReglagesPlanche = { ...base, ...gardes,
      ...(adresse || parcelle ? { ficheProjet: { ...base.ficheProjet, ...(adresse ? { adresse } : {}), ...(parcelle ? { parcelle } : {}) } } : {}),
      ...(lieu && transmis.emplacement && base.emplacement ? { emplacement: { ...base.emplacement, lieu } } : {}),
      ...(s.reserve ? { donneesExtensions: joindre(base.donneesExtensions, s.reserve) } : {}) };
    if (serialisationStable(suite) !== serialisationStable(base)) reglages = suite;
  }
  // La provenance d'un local importé ne se modifie pas en session : celle de l'hôte est rendue entière.
  const ll = local.annotations?.locaux, rl = recu.annotations?.locaux;
  const locauxRendus = ll && rl && table(rl, (l) => { const h = ll[l.id]?.ifc; return h && l.ifc && h.globalId === l.ifc.globalId && serialisationStable(h) !== serialisationStable(l.ifc) ? { ...l, ifc: h } : l; });
  const fondsGardes = Object.entries(local.annotations?.fonds ?? {}).filter(([, f]) => fondRetenu(f, p));
  const sections = Object.entries(local.annotations ?? {}).filter(([k]) => !Object.hasOwn(SECTIONS, k));
  if (racine === recu.racine && definitions === recu.definitions && reglages === r && locauxRendus === rl && !fondsGardes.length && !sections.length) return recu;
  const vides = { guides: {}, cotes: {}, textes: {}, plansDeCoupe: {}, materiaux: {}, balises: {} };
  const annotations: Annotations | undefined = recu.annotations || reglages || fondsGardes.length || sections.length
    ? { ...(recu.annotations ?? vides), ...Object.fromEntries(sections), ...(locauxRendus ? { locaux: locauxRendus } : {}), ...(reglages ? { reglages } : {}), ...(fondsGardes.length ? { fonds: { ...recu.annotations?.fonds, ...Object.fromEntries(fondsGardes) } } : {}) }
    : undefined;
  return { ...recu, racine, definitions, ...(annotations ? { annotations } : {}) };
}

/** Le point de base et l'Emplacement transmis sont-ils les mêmes ? Seul l'hôte d'une session les change. */
export function memePositionPartagee(a: Modele, b: Modele): boolean {
  const cle = (m: Modele) => { const r = m.annotations?.reglages, { lieu: _l, ...e } = r?.emplacement ?? { lieu: "" }; return serialisationStable({ pointDeBase: r?.pointDeBase ?? null, emplacement: r?.emplacement ? e : null }); };
  return cle(a) === cle(b);
}

/** `apres` avec le point de base et l'Emplacement de `avant` : ce qu'un invité garde d'une opération qui les touchait. */
export function avecPositionDe(avant: Modele, apres: Modele): Modele {
  const r = apres.annotations?.reglages, a = avant.annotations?.reglages;
  if (!apres.annotations || (!r && !a)) return apres;
  if (!r) return { ...apres, annotations: { ...apres.annotations, reglages: a! } };
  const { pointDeBase: _p, emplacement: _e, ...reste } = r;
  return { ...apres, annotations: { ...apres.annotations, reglages: { ...reste, ...(a?.pointDeBase ? { pointDeBase: a.pointDeBase } : {}), ...(a?.emplacement ? { emplacement: a.emplacement } : {}) } } };
}
