import { Fragment, type ReactNode } from "react";
import { accord, CLASSES, type ParamsParClasse } from "@parcours/atelier-model";
import { NOMBRES, nombreEcran } from "../../../../lib/i18n";

/**
 * Noms affichés des paramètres dans la liste de l'inspecteur : chaque paramètre du modèle a le sien, un paramètre ajouté
 * sans nom ne compile pas. La comparaison de versions et la résolution des conflits lisent la même table.
 */
type ClesDe<T> = T extends unknown ? keyof T & string : never;
type Cle = ClesDe<ParamsParClasse[keyof ParamsParClasse]>;

const LIBELLES: Record<Cle, string> = {
  a: "Point de départ",
  aire: "Aire",
  aireDeclaree: "Aire déclarée",
  alignement: "Alignement",
  allege: "Allège",
  angle: "Angle",
  angleDebut: "Angle de début",
  angleFin: "Angle de fin",
  assemblageId: "Assemblage",
  attache: "Point d'attache",
  axeDe: "Axe associé",
  b: "Point d'arrivée",
  bornes: "Étendue",
  boulons: "Boulons",
  brep: "Géométrie exacte",
  caracteristique: "Caractéristique",
  categorie: "Catégorie",
  centre: "Centre",
  champ: "Texte lu sur l'objet",
  chantier: "Soudure de chantier",
  cintre: "Haut cintré",
  classe: "Classe déclarée",
  code: "Code",
  contour: "Contour",
  contremarches: "Contremarches",
  cordon: "Cordon",
  cote: "Côté de la soudure",
  couches: "Couches",
  couleur: "Couleur",
  coupeZ: "Hauteur de coupe",
  crinolineDepuis: "Crinoline à partir de",
  da: "Axe sur la première pièce",
  db: "Axe sur la seconde pièce",
  ddl: "Degrés de liberté",
  debut: "Début",
  decalage: "Décalage",
  decalageBase: "Décalage de base",
  degrade: "Dégradé",
  depouille: "Dépouille",
  diagnostic: "Diagnostic du solveur",
  diametre: "Diamètre",
  ea: "Direction secondaire, première pièce",
  eb: "Direction secondaire, seconde pièce",
  echelle: "Échelle",
  elements: "Éléments reliés",
  empreinte: "Emprise",
  empreinteBrep: "Empreinte de la géométrie exacte",
  emprise: "Emprise",
  entraxe: "Entraxe",
  entraxeBarreaux: "Entraxe des barreaux",
  entraxeMontants: "Entraxe des montants",
  entraxeTraverses: "Entraxe des traverses",
  epaisseur: "Épaisseur",
  epaisseurCoupe: "Épaisseur de coupe",
  epaisseurPaillasse: "Épaisseur de paillasse",
  epaisseurProfil: "Épaisseur du profilé",
  epaisseurVitrage: "Épaisseur du vitrage",
  espacement: "Espacement",
  essence: "Essence",
  etat: "État",
  etiquette: "Position de l'étiquette",
  exterieur: "Mur extérieur",
  externe: "Référence externe",
  faces: "Faces",
  famille: "Famille",
  ferme: "Fermé",
  files: "Files",
  fin: "Fin",
  fixe: "Pièce fixe",
  fleche: "Flèche",
  fluide: "Fluide",
  fonctionsTrous: "Trous déclarés",
  format: "Format du fichier",
  forme: "Forme",
  formeId: "Forme de la section",
  gaineId: "Gaine",
  generation: "Dernière génération",
  genre: "Genre",
  globalId: "GlobalId d'origine",
  gorge: "Gorge",
  groupe: "Groupe",
  hauteur: "Hauteur",
  hauteurAFranchir: "Hauteur à franchir",
  hoteId: "Objet hôte",
  ifcClasse: "Classe IFC d'origine",
  inclinaison: "Extrusion oblique",
  intermittente: "Soudure intermittente",
  largeur: "Largeur",
  largeurProfil: "Largeur du profil",
  longueur: "Longueur",
  maillage: "Maillage",
  marches: "Marches",
  masseVolumique: "Masse volumique",
  materiau: "Matériau",
  materiauNom: "Nuance ou classe",
  menuiserie: "Menuiserie",
  miroir: "Symétrisé",
  moteur: "Moteur de géométrie",
  motif: "Motif de hachure",
  motifLignes: "Lignes du motif",
  murHoteId: "Mur hôte",
  murIds: "Murs du noyau",
  nature: "Nature",
  niveauArriveeId: "Niveau d'arrivée",
  niveauDepartId: "Niveau de départ",
  niveauHautId: "Niveau haut",
  niveaux: "Niveaux de subdivision",
  nom: "Nom",
  nombre: "Nombre",
  nombrePoints: "Points du relevé",
  notes: "Notes",
  nuance: "Nuance",
  numero: "Numéro",
  objetId: "Objet visé",
  operation: "Opération",
  origine: "Origine",
  ossatureId: "Ossature d'origine",
  ouvrant: "Sens d'ouverture",
  pa: "Point sur la première pièce",
  parametre: "Paramètre de rugosité",
  parentId: "Contenu dans",
  pas: "Pas de décimation",
  pb: "Point sur la seconde pièce",
  pente: "Pente",
  peripherique: "Soudure périphérique",
  phaseChantier: "Phase de chantier",
  platine: "Platine",
  pliage: "Table de pliage",
  plis: "Plis",
  point: "Point",
  points: "Points du tracé",
  polygones: "Polygones",
  porteId: "Segment porté",
  ports: "Raccordements",
  pose: "Pose dans l'assemblage",
  position: "Position",
  pourId: "Réseau prévu",
  prefabrique: "Élément préfabriqué",
  prefixe: "Préfixe",
  procede: "Procédé",
  profil: "Ligne de catalogue",
  profilVertical: "Profil vertical",
  profondeur: "Profondeur",
  profondeurProfil: "Profondeur du profil",
  provenance: "Origine",
  quincaillerie: "Quincaillerie",
  rang: "Rang",
  rangs: "Rangs",
  rayon: "Rayon",
  rayonB: "Demi-petit axe",
  rayonInterieur: "Rayon intérieur",
  reference: "Référence",
  referencePlanSeulement: "Référence de plan seulement",
  references: "Références",
  remplissage: "Remplissage",
  renflement: "Courbure du mur",
  renflements: "Segments en arc",
  repere: "Repère de l'objet",
  retombee: "Retombée de rive",
  revision: "Révision",
  role: "Rôle",
  rotation: "Angle du grand axe",
  section: "Section",
  sectionLisse: "Section des lisses",
  sectionMontant: "Section des montants",
  sens: "Sens de l'épaisseur",
  sommets: "Sommets",
  source: "Fichier source",
  sourceId: "Objet d'origine",
  specificationId: "Spécification",
  statut: "Statut",
  statutConception: "Statut de conception",
  stries: "Stries",
  suspendu: "Suspendu",
  systeme: "Système",
  taille: "Taille",
  tangentes: "Tangentes",
  texte: "Texte",
  tolerance: "Tolérance",
  trameId: "Trame d'origine",
  tremies: "Trémies du noyau",
  trous: "Trous",
  type: "Type",
  usage: "Usage",
  valeur: "Valeur",
  versionMoteur: "Version du moteur",
  volume: "Volume",
  z: "Hauteur sur le niveau",
  za: "Altitude au départ",
  zb: "Altitude à l'arrivée",
};

type NomsPropres = { [C in keyof ParamsParClasse]?: Partial<Record<ClesDe<ParamsParClasse[C]>, string>> };
/** Même clé, autre sens selon la classe. */
const PROPRES: NomsPropres = {
  porte: { position: "Position sur le mur (0–1)" },
  fenetre: { position: "Position sur le mur (0–1)" },
  ouverture: { position: "Position sur le mur (0–1)" },
  assemblage: { numero: "Préfixe des références", position: "Position du repère" },
  liaison: { type: "Type de liaison", a: "Première pièce", b: "Seconde pièce", etat: "Diagnostic du solveur" },
  soudure: { a: "Premier élément", b: "Second élément" },
  "assemblage-bois": { a: "Première pièce", b: "Seconde pièce" },
  "panneau-clt": { pose: "Pose du panneau" },
  trame: { origine: "Point d'origine" },
  solide: { sourceId: "Esquisse d'origine" },
  esquisse: { sourceId: "Objet hachuré" },
  "nuage-de-points": { points: "Points gardés" },
  "surface-libre": { origine: "Objet d'origine" },
};

/** Noms des valeurs contenues dans un paramètre composé (retombée, étendue, référence externe…). */
const INTERNES: Record<string, string> = {
  direction: "Direction", min: "Du point", max: "au point", plus: "Écart supérieur", moins: "Écart inférieur", referenceId: "Référence", revisionSource: "Publication", aVerifier: "À vérifier",
  epaisseurAile: "Épaisseur d'aile", masseLineique: "Masse linéique", designation: "Désignation", catalogueId: "Catalogue", diametreNominal: "Diamètre nominal", rangees: "Rangées", parRangee: "Boulons par rangée", facteurK: "Facteur K",
  poteaux: "Poteaux", poutres: "Poutres",
};
/** Ce qu'un objet porte hors de ses paramètres, tel que la comparaison de versions le nomme. */
const COMMUNS: Record<string, string> = { niveauId: "Niveau", calqueId: "Calque", groupeId: "Groupe", definitionId: "Type d'objet", phase: "Phase", proprietes: "Propriétés" };

export function libelleChamp(classe: string, cle: string): string {
  const propre = (PROPRES as Record<string, Record<string, string> | undefined>)[classe]?.[cle];
  return propre ?? (LIBELLES as Record<string, string>)[cle] ?? COMMUNS[cle] ?? INTERNES[cle] ?? cle;
}

/** Tous les noms affichables, pour contrôler leur traduction. */
export const TOUS_LES_LIBELLES: readonly string[] = [...new Set([...Object.values(LIBELLES), ...Object.values(PROPRES).flatMap((p) => Object.values(p as Record<string, string>)), ...Object.values(COMMUNS), ...Object.values(INTERNES)])];

/** Unité d'un nombre que le modèle garde nu ; vide quand la grandeur n'en a pas (compte, position 0–1, échelle). */
export function uniteDe(classe: string, cle: string, params: Record<string, unknown>): string {
  if (cle === "volume") return "m³";
  if (cle === "aire") return "m²";
  if (cle === "z" || cle === "za" || cle === "zb" || cle === "coupeZ") return "m";
  if (classe === "liaison" && cle === "valeur") return params["type"] === "pivot" || params["type"] === "angle" ? "°" : "m";
  if (classe === "annotation-fabrication" && cle === "valeur") return "µm";
  return "";
}

/** Bruit de calcul d'une position (mètres) ou d'une valeur courante : en dessous, la valeur est nulle. */
const BRUIT = 1e-7;
/** Volumes et inerties : une petite pièce compte en milliardièmes de mètre cube. */
const BRUIT_VOLUME = 1e-15;
/**
 * Nombre lu à l'écran, au format `NOMBRES` : `decimales` chiffres après la virgule, davantage quand la valeur se lirait
 * sinon « 0 » ou perdrait ses chiffres (0,00004 m³). Un zéro affiché est un vrai zéro.
 */
export function nombreEcrit(v: number, decimales = 3, options: { bruit?: number; milliers?: boolean } = {}): string {
  const taille = Math.abs(v), useGrouping = options.milliers ?? true;
  if (taille < (options.bruit ?? BRUIT)) return "0";
  return v.toLocaleString(NOMBRES, taille < 10 ** (1 - decimales) ? { maximumSignificantDigits: 3, useGrouping } : { maximumFractionDigits: decimales, useGrouping });
}
export const volumeEcrit = (v: number, decimales = 3): string => nombreEcrit(v, decimales, { bruit: BRUIT_VOLUME });

const nombre = (v: number, bruit = BRUIT) => nombreEcran(nombreEcrit(v, 3, { bruit, milliers: false }));
const estVecteur = (v: object): v is { x: number; y: number; z?: number } => "x" in v && "y" in v;
/** Directions sans unité (vecteurs unitaires) ; les autres coordonnées sont en mètres. */
const DIRECTIONS = new Set(["da", "db", "ea", "eb"]);

const COMPTES: Record<string, [string, string]> = {
  points: ["point", "points"], contour: ["point", "points"], profil: ["point", "points"], emprise: ["point", "points"], empreinte: ["point", "points"],
  sommets: ["sommet", "sommets"], faces: ["face", "faces"], polygones: ["polygone", "polygones"], trous: ["trou", "trous"],
};

export function libelleClasse(classe: string): string {
  return (CLASSES as Record<string, { libelle: string } | undefined>)[classe]?.libelle ?? classe;
}

/** Valeur lisible d'un paramètre composé : jamais l'écriture technique de l'objet. */
export function valeurLisible(classe: string, cle: string, v: unknown): ReactNode {
  if (v === null || v === undefined || v === "") return "non évaluée";
  if (typeof v === "number") return <span translate="no">{nombre(v, cle === "volume" ? BRUIT_VOLUME : BRUIT)}</span>;
  if (typeof v === "boolean") return v ? "oui" : "non";
  if (typeof v === "string") return cle === "brep" ? <span>{`${nombre(Math.round((v.length * 3) / 4096))} ko`}</span> : <span translate="no">{v}</span>;
  if (Array.isArray(v)) {
    if (cle === "references") return v.length ? <span translate="no">{v.join(", ")}</span> : "aucune";
    const [un, plusieurs] = COMPTES[cle] ?? ["élément", "éléments"];
    return accord(v.length, un, plusieurs);
  }
  const o = v as Record<string, unknown>;
  // Tolérances et cotes de fabrication : gardées en mètres, saisies et lues en millimètres.
  if (classe === "annotation-fabrication" && o["unit"] === "m") return <span translate="no">{`${nombre((o["value"] as number) * 1000)} mm`}</span>;
  if ("value" in o && "unit" in o) return <span translate="no">{`${nombre(o["value"] as number)} ${String(o["unit"])}`}</span>;
  if (cle === "masseVolumique") return <span translate="no">{`${nombre(o["valeur"] as number)} kg/m³ · ${String(o["source"])}`}</span>;
  if (cle === "operation") return <span>{String(o["libelle"] || o["type"])}</span>;
  if (cle === "origine" && "classe" in o) return <><span>{libelleClasse(String(o["classe"]))}</span> <span translate="no">{String(o["id"])}</span></>;
  if (estVecteur(o)) {
    const xyz = `x ${nombre(o.x)} · y ${nombre(o.y)}${typeof o.z === "number" ? ` · z ${nombre(o.z)}` : ""}${DIRECTIONS.has(cle) ? "" : " m"}`;
    const tour = "rx" in o ? ` · ${nombre((Math.hypot(...["rx", "ry", "rz"].map((k) => Number((v as Record<string, unknown>)[k]))) * 180) / Math.PI)}°` : "";
    return <span translate="no">{xyz + tour}</span>;
  }
  return Object.entries(o).map(([k, x], i) => <Fragment key={k}>{i > 0 && " · "}<span>{libelleChamp(classe, k)}</span> {cle === "tolerance" && typeof x === "number" ? <span translate="no">{`${nombre(x * 1000)} mm`}</span> : valeurLisible(classe, k, x)}</Fragment>);
}
