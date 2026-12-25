import { Fragment, type ReactNode } from "react";
import { accord, CLASSES, type ParamsParClasse } from "@parcours/atelier-model";

/**
 * Noms affichés des paramètres dans la liste de l'inspecteur : chaque paramètre du modèle a le sien, un paramètre ajouté
 * sans nom ne compile pas. Les objets métier modifiés par sections (`modification/`) portent leurs propres libellés.
 */
type ClasseParSections =
  | "noyau:ascenseur" | "poutre" | "trame" | "plaque" | "assemblage-structurel" | "soudure" | "armature" | "coulage"
  | "element-bois" | "ossature" | "panneau-clt" | "assemblage-bois" | "tole"
  | "segment-reseau" | "raccord-reseau" | "vanne" | "equipement-reseau" | "support-reseau" | "terrain";
type ClasseListee = Exclude<keyof ParamsParClasse, ClasseParSections>;
type ClesDe<T> = T extends unknown ? keyof T & string : never;
type Cle = ClesDe<ParamsParClasse[ClasseListee]>;

const LIBELLES: Record<Cle, string> = {
  a: "Point de départ",
  aireDeclaree: "Aire déclarée",
  aire: "Aire",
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
  brep: "Géométrie exacte",
  caracteristique: "Caractéristique",
  categorie: "Catégorie",
  centre: "Centre",
  champ: "Texte lu sur l'objet",
  chantier: "Soudure de chantier",
  cintre: "Haut cintré",
  code: "Code",
  contour: "Contour",
  contremarches: "Contremarches",
  cordon: "Cordon",
  cote: "Côté de la soudure",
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
  ea: "Direction secondaire, première pièce",
  eb: "Direction secondaire, seconde pièce",
  echelle: "Échelle",
  empreinte: "Emprise",
  empreinteBrep: "Empreinte de la géométrie exacte",
  emprise: "Emprise",
  entraxeBarreaux: "Entraxe des barreaux",
  entraxeMontants: "Entraxe des montants",
  entraxeTraverses: "Entraxe des traverses",
  epaisseur: "Épaisseur",
  epaisseurCoupe: "Épaisseur de coupe",
  epaisseurPaillasse: "Épaisseur de paillasse",
  epaisseurProfil: "Épaisseur du profilé",
  epaisseurVitrage: "Épaisseur du vitrage",
  etat: "État",
  etiquette: "Position de l'étiquette",
  exterieur: "Mur extérieur",
  externe: "Référence externe",
  faces: "Faces",
  famille: "Famille",
  ferme: "Fermé",
  fin: "Fin",
  fixe: "Pièce fixe",
  fleche: "Flèche",
  fonctionsTrous: "Trous déclarés",
  format: "Format du fichier",
  forme: "Forme",
  formeId: "Forme de la section",
  globalId: "GlobalId d'origine",
  groupe: "Groupe",
  hauteur: "Hauteur",
  hauteurAFranchir: "Hauteur à franchir",
  hoteId: "Objet hôte",
  ifcClasse: "Classe IFC d'origine",
  inclinaison: "Extrusion oblique",
  largeur: "Largeur",
  largeurProfil: "Largeur du profil",
  longueur: "Longueur",
  maillage: "Maillage",
  marches: "Marches",
  masseVolumique: "Masse volumique",
  materiau: "Matériau",
  menuiserie: "Menuiserie",
  miroir: "Symétrisé",
  moteur: "Moteur de géométrie",
  motif: "Motif de hachure",
  motifLignes: "Lignes du motif",
  murHoteId: "Mur hôte",
  niveauArriveeId: "Niveau d'arrivée",
  niveauDepartId: "Niveau de départ",
  niveauHautId: "Niveau haut",
  niveaux: "Niveaux de subdivision",
  nom: "Nom",
  nombrePoints: "Points du relevé",
  notes: "Notes",
  numero: "Numéro",
  objetId: "Objet visé",
  operation: "Opération",
  origine: "Origine",
  ouvrant: "Sens d'ouverture",
  pa: "Point sur la première pièce",
  parametre: "Paramètre de rugosité",
  parentId: "Contenu dans",
  pas: "Pas de décimation",
  pb: "Point sur la seconde pièce",
  pente: "Pente",
  peripherique: "Soudure périphérique",
  phaseChantier: "Phase de chantier",
  point: "Point",
  points: "Points du tracé",
  polygones: "Polygones",
  pose: "Pose dans l'assemblage",
  position: "Position",
  pourId: "Réseau prévu",
  prefixe: "Préfixe",
  procede: "Procédé",
  profilVertical: "Profil vertical",
  profondeur: "Profondeur",
  profondeurProfil: "Profondeur du profil",
  provenance: "Origine",
  rang: "Rang",
  rayon: "Rayon",
  rayonB: "Demi-petit axe",
  reference: "Référence",
  referencePlanSeulement: "Référence de plan seulement",
  references: "Références",
  remplissage: "Remplissage",
  renflement: "Courbure du mur",
  renflements: "Segments en arc",
  repere: "Repère de l'ouverture",
  retombee: "Retombée de rive",
  revision: "Révision",
  role: "Rôle",
  rotation: "Angle du grand axe",
  sens: "Sens de l'épaisseur",
  sommets: "Sommets",
  source: "Fichier source",
  sourceId: "Objet d'origine",
  statut: "Statut",
  statutConception: "Statut de conception",
  stries: "Stries",
  suspendu: "Suspendu",
  taille: "Taille",
  tangentes: "Tangentes",
  texte: "Texte",
  tolerance: "Tolérance",
  trous: "Trous",
  type: "Type",
  usage: "Usage",
  valeur: "Valeur",
  versionMoteur: "Version du moteur",
  volume: "Volume",
  z: "Hauteur sur le niveau",
};

type NomsPropres = { [C in ClasseListee]?: Partial<Record<ClesDe<ParamsParClasse[C]>, string>> };
/** Même clé, autre sens selon la classe. */
const PROPRES: NomsPropres = {
  porte: { position: "Position sur le mur (0–1)" },
  fenetre: { position: "Position sur le mur (0–1)" },
  ouverture: { position: "Position sur le mur (0–1)" },
  assemblage: { numero: "Préfixe des références", position: "Position du repère" },
  liaison: { type: "Type de liaison", a: "Première pièce", b: "Seconde pièce", etat: "Diagnostic du solveur" },
  solide: { sourceId: "Esquisse d'origine" },
  esquisse: { sourceId: "Objet hachuré" },
  "nuage-de-points": { points: "Points gardés" },
  "surface-libre": { origine: "Objet d'origine" },
};

/** Noms des valeurs contenues dans un paramètre composé (retombée, étendue, référence externe…). */
const INTERNES: Record<string, string> = { direction: "Direction", min: "Du point", max: "au point", plus: "Écart supérieur", moins: "Écart inférieur", referenceId: "Référence", revisionSource: "Publication", aVerifier: "À vérifier", profil: "Profil" };

export function libelleChamp(classe: string, cle: string): string {
  const propre = (PROPRES as Record<string, Record<string, string> | undefined>)[classe]?.[cle];
  return propre ?? (LIBELLES as Record<string, string>)[cle] ?? INTERNES[cle] ?? cle;
}

/** Tous les noms affichables, pour contrôler leur traduction. */
export const TOUS_LES_LIBELLES: readonly string[] = [...new Set([...Object.values(LIBELLES), ...Object.values(PROPRES).flatMap((p) => Object.values(p as Record<string, string>)), ...Object.values(INTERNES)])];

/** Unité d'un nombre que le modèle garde nu ; vide quand la grandeur n'en a pas (compte, position 0–1, échelle). */
export function uniteDe(classe: string, cle: string, params: Record<string, unknown>): string {
  if (cle === "volume") return "m³";
  if (cle === "aire") return "m²";
  if (cle === "z" || cle === "coupeZ") return "m";
  if (classe === "liaison" && cle === "valeur") return params["type"] === "pivot" || params["type"] === "angle" ? "°" : "m";
  if (classe === "annotation-fabrication" && cle === "valeur") return "µm";
  return "";
}

const nombre = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(3).replace(/\.?0+$/, "").replace(".", ","));
const estVecteur = (v: object): v is { x: number; y: number; z?: number } => "x" in v && "y" in v;
/** Directions sans unité (vecteurs unitaires) ; les autres coordonnées sont en mètres. */
const DIRECTIONS = new Set(["da", "db", "ea", "eb"]);

const COMPTES: Record<string, [string, string]> = {
  points: ["point", "points"], contour: ["point", "points"], profil: ["point", "points"], emprise: ["point", "points"], empreinte: ["point", "points"],
  sommets: ["sommet", "sommets"], faces: ["face", "faces"], polygones: ["polygone", "polygones"], trous: ["trou", "trous"],
};

/** Valeur lisible d'un paramètre composé : jamais l'écriture technique de l'objet. */
export function valeurLisible(classe: string, cle: string, v: unknown): ReactNode {
  if (v === null || v === undefined || v === "") return "non évaluée";
  if (typeof v === "number") return <span translate="no">{nombre(v)}</span>;
  if (typeof v === "boolean") return v ? "oui" : "non";
  if (typeof v === "string") return cle === "brep" ? <span>{`${nombre(Math.round((v.length * 3) / 4096))} ko`}</span> : <span translate="no">{v}</span>;
  if (Array.isArray(v)) {
    if (cle === "references") return v.length ? <span translate="no">{v.join(", ")}</span> : "aucune";
    const [un, plusieurs] = COMPTES[cle] ?? ["élément", "éléments"];
    return accord(v.length, un, plusieurs);
  }
  const o = v as Record<string, unknown>;
  if ("value" in o && "unit" in o) return <span translate="no">{`${nombre(o["value"] as number)} ${String(o["unit"])}`}</span>;
  if (cle === "masseVolumique") return <span translate="no">{`${nombre(o["valeur"] as number)} kg/m³ · ${String(o["source"])}`}</span>;
  if (cle === "operation") return <span>{String(o["libelle"] || o["type"])}</span>;
  if (cle === "origine" && "classe" in o) return <><span>{CLASSES[o["classe"] as keyof typeof CLASSES]?.libelle ?? String(o["classe"])}</span> <span translate="no">{String(o["id"])}</span></>;
  if (estVecteur(o)) {
    const xyz = `x ${nombre(o.x)} · y ${nombre(o.y)}${typeof o.z === "number" ? ` · z ${nombre(o.z)}` : ""}${DIRECTIONS.has(cle) ? "" : " m"}`;
    const tour = "rx" in o ? ` · ${nombre((Math.hypot(...["rx", "ry", "rz"].map((k) => Number((v as Record<string, unknown>)[k]))) * 180) / Math.PI)}°` : "";
    return <span translate="no">{xyz + tour}</span>;
  }
  return Object.entries(o).map(([k, x], i) => <Fragment key={k}>{i > 0 && " · "}<span>{libelleChamp(classe, k)}</span> {cle === "tolerance" && typeof x === "number" ? <span translate="no">{`${nombre(x)} m`}</span> : valeurLisible(classe, k, x)}</Fragment>);
}
