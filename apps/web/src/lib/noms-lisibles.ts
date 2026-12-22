import { LANGUE, traduireAffichage, type Langue } from "./i18n";

/**
 * Noms internes à l'écran : un refus du modèle ou du serveur cite parfois le champ en cause par son nom de code
 * (« operandes[0].extrusion.hauteur : … », « « epaisseur » doit être un nombre », « hauteur_mm absente du catalogue »).
 * Le code reste dans l'erreur, les fichiers et l'API ; seul le texte montré à une personne prend le nom lisible.
 */
const NOMS: Readonly<Record<string, readonly [fr: string, en: string]>> = {
  a: ["Premier point", "First point"],
  aire: ["Aire", "Area"],
  allege: ["Allège", "Sill"],
  altitude: ["Altitude", "Elevation"],
  angle: ["Angle", "Angle"],
  angleDeg: ["Angle (degrés)", "Angle (degrees)"],
  auteur: ["Auteur", "Author"],
  axe: ["Axe", "Axis"],
  b: ["Second point", "Second point"],
  brep: ["Volume exact", "Exact solid"],
  categorie: ["Catégorie", "Category"],
  centre: ["Centre", "Centre"],
  code: ["Code", "Code"],
  colonnes: ["Colonnes", "Columns"],
  comparaison: ["Comparaison", "Comparison"],
  contour: ["Contour", "Outline"],
  contremarches: ["Contremarches", "Risers"],
  controle: ["Points de contrôle", "Control points"],
  couleur: ["Couleur", "Colour"],
  debord: ["Débord", "Overhang"],
  decalageBase: ["Décalage de la base", "Base offset"],
  degreU: ["Degré de la surface en U", "Surface degree in U"],
  degreV: ["Degré de la surface en V", "Surface degree in V"],
  description: ["Description", "Description"],
  designation: ["Désignation", "Designation"],
  diametre: ["Diamètre", "Diameter"],
  direction: ["Direction", "Direction"],
  discipline: ["Discipline", "Discipline"],
  distance: ["Distance", "Distance"],
  echelle: ["Échelle", "Scale"],
  elevation: ["Altitude", "Elevation"],
  entraxe: ["Entraxe", "Spacing"],
  epaisseur: ["Épaisseur", "Thickness"],
  epaisseurMarche: ["Épaisseur de marche", "Tread thickness"],
  epaisseurPalier: ["Épaisseur du palier", "Landing thickness"],
  epaisseurPaillasse: ["Épaisseur de la paillasse", "Waist thickness"],
  espacement: ["Espacement", "Spacing"],
  extrusion: ["Extrusion", "Extrusion"],
  facteur: ["Facteur", "Factor"],
  fichier: ["Fichier", "File"],
  fluide: ["Fluide", "Fluid"],
  hauteur: ["Hauteur", "Height"],
  hauteurAFranchir: ["Hauteur à franchir", "Height to climb"],
  height: ["Hauteur", "Height"],
  largeur: ["Largeur", "Width"],
  length: ["Longueur", "Length"],
  libelle: ["Libellé", "Label"],
  lignes: ["Lignes", "Rows"],
  longueur: ["Longueur", "Length"],
  materiau: ["Matériau", "Material"],
  niveauId: ["Niveau", "Level"],
  niveauArriveeId: ["Niveau d’arrivée", "Arrival level"],
  niveauDepartId: ["Niveau de départ", "Start level"],
  niveauHautId: ["Niveau haut", "Top level"],
  nom: ["Nom", "Name"],
  nomFichier: ["Fichier", "File"],
  nombre: ["Nombre", "Number"],
  numero: ["Numéro", "Number"],
  opacite: ["Opacité", "Opacity"],
  operandes: ["Opérande", "Operand"],
  origine: ["Origine", "Origin"],
  pas: ["Pas", "Spacing"],
  poids: ["Poids", "Weights"],
  pose: ["Position", "Position"],
  position: ["Position", "Position"],
  profil: ["Profil", "Profile"],
  profils: ["Profils", "Profiles"],
  profondeur: ["Profondeur", "Depth"],
  rayon: ["Rayon", "Radius"],
  rayonExterieur: ["Rayon extérieur", "Outer radius"],
  rayonInterieur: ["Rayon intérieur", "Inner radius"],
  reference: ["Référence", "Reference"],
  repereSource: ["Repère source", "Source frame"],
  restrictions: ["Restrictions d’utilisation", "Usage restrictions"],
  resultat: ["Résultat", "Result"],
  rotation: ["Rotation", "Rotation"],
  solide: ["Solide", "Solid"],
  solides: ["Solides", "Solids"],
  sommets: ["Sommets", "Vertices"],
  source: ["Source", "Source"],
  symbole: ["Symbole", "Symbol"],
  systeme: ["Système", "System"],
  texte: ["Texte", "Text"],
  thickness: ["Épaisseur", "Thickness"],
  titre: ["Titre", "Title"],
  tolerance: ["Tolérance", "Tolerance"],
  trajet: ["Trajet", "Path"],
  translation: ["Translation", "Translation"],
  triangles: ["Triangles", "Triangles"],
  trous: ["Trous", "Holes"],
  type: ["Type", "Type"],
  unite: ["Unité", "Unit"],
  valeur: ["Valeur", "Value"],
  version: ["Version", "Version"],
  width: ["Largeur", "Width"],
  z0: ["Cote de base", "Base level"],
};

/** Élément numéroté cité avant le champ : « exigences[0].libelle » se lit « Libellé (exigence 1) ». */
const RANGS: Readonly<Record<string, readonly [fr: string, en: string]>> = {
  cibles: ["cible", "target"],
  contraintes: ["contrainte", "constraint"],
  exigences: ["exigence", "requirement"],
  operandes: ["opérande", "operand"],
  pieces: ["pièce", "part"],
  profils: ["profil", "profile"],
  sommets: ["sommet", "vertex"],
  trous: ["trou", "hole"],
  versions: ["version", "version"],
  walls: ["mur", "wall"],
};

/** Usages d'une donnée, tels que l'écran des droits les nomme. */
const USAGES: Readonly<Record<string, readonly [fr: string, en: string]>> = {
  telechargement: ["téléchargement", "download"],
  stockage: ["stockage", "storage"],
};

/** Colonnes numériques des catalogues : « hauteur_mm » se lit « hauteur (mm) » ; la colonne du fichier ne change pas. */
const COLONNES: Readonly<Record<string, readonly [fr: string, en: string]>> = {
  diametre_exterieur_mm: ["diamètre extérieur (mm)", "outer diameter (mm)"],
  epaisseur_aile_mm: ["épaisseur d’aile (mm)", "flange thickness (mm)"],
  epaisseur_ame_mm: ["épaisseur d’âme (mm)", "web thickness (mm)"],
  epaisseur_mm: ["épaisseur (mm)", "thickness (mm)"],
  hauteur_mm: ["hauteur (mm)", "height (mm)"],
  largeur_mm: ["largeur (mm)", "width (mm)"],
};

const propre = <T,>(table: Readonly<Record<string, T>>, cle: string): T | undefined => (Object.hasOwn(table, cle) ? table[cle] : undefined);

/** Nom lisible d'un chemin de champ, ou null si un seul des noms utiles est inconnu : rien n'est inventé. */
export function nomLisible(chemin: string, langue: Langue = LANGUE): string | null {
  const l = langue === "en" ? 1 : 0;
  const pas = chemin.split(".").map((p) => /^([A-Za-z_][A-Za-z0-9_]*)((?:\[\d+\])*)$/.exec(p));
  if (pas.some((p) => !p)) return null;
  const noms = pas.map((p) => ({ cle: p![1]!, rang: /\[(\d+)\]$/.exec(p![2]!)?.[1] }));
  let i = noms.length - 1;
  let axe = "";
  if (i > 0 && /^[xyz]$/.test(noms[i]!.cle)) axe = `, ${noms[i--]!.cle}`;
  const dernier = noms[i]!;
  const rangDe = (n: { cle: string; rang?: string | undefined }) => {
    const nom = n.rang === undefined ? undefined : propre(RANGS, n.cle);
    return nom ? `${nom[l]} ${Number(n.rang) + 1}` : null;
  };
  const enTete = rangDe(dernier);
  const nom = enTete ? enTete[0]!.toUpperCase() + enTete.slice(1) : dernier.rang === undefined ? propre(NOMS, dernier.cle)?.[l] : undefined;
  if (!nom) return null;
  // L'élément numéroté le plus proche situe le champ ; un rang sans nom connu laisse le chemin tel quel.
  let parent = "";
  for (let k = i - 1; k >= 0; k--) {
    if (noms[k]!.rang === undefined) continue;
    const r = rangDe(noms[k]!);
    if (!r) return null;
    parent = ` (${r})`;
    break;
  }
  return `${nom}${axe}${parent}`;
}

const CHEMIN = /(^|refusée? : |— )([A-Za-z_][A-Za-z0-9_]*(?:\[\d+\])*(?:\.[A-Za-z_][A-Za-z0-9_]*(?:\[\d+\])*)*) : /;
/** Rang de la commande dans un lot : la personne n'a lancé qu'une action, ce chemin ne lui dit rien. */
const COMMANDE = /(^|refusée? : )commands\[\d+\](?:\.([A-Za-z0-9_.[\]]+))? : /;
/** Motif qui ne nomme pas son champ (« ≥ 0.1 attendu ») : le nom du champ reste devant. */
const SANS_SUJET = /^(?:[≥≤<>]|\d|valeur |nombre )/;
const CITE = /« ([A-Za-z][A-Za-z0-9]*) » (?=doit |requis|: )/g;
const USAGE = /(Usage « )([a-z]+)( » (?:refusé|non qualifié))/;
const COLONNE = /\b[a-z]+(?:_[a-z]+)*_mm\b/g;

/** Traduit l'action refusée et son motif séparément : un motif qui commence par une citation n'est pas reconnu derrière « refusé : ». */
function traduireRefus(message: string, langue: Langue): string {
  const m = langue === "en" ? /^(.+? refusée?) : ([\s\S]+)$/.exec(message) : null;
  const motif = m ? traduireAffichage(m[2]!, langue) : "";
  if (!m || motif === m[2]) return traduireAffichage(message, langue);
  return traduireAffichage(`${m[1]} : ¤`, langue).replace(/ ?: ¤$/, () => `: ${motif}`);
}

/** Texte à montrer : chaque nom interne connu y prend son nom lisible, dans la langue de l'interface. */
export function texteLisible(message: string, langue: Langue = LANGUE): string {
  const l = langue === "en" ? 1 : 0;
  const commande = COMMANDE.exec(message);
  if (commande) {
    const motif = message.slice(commande.index + commande[0].length);
    const champ = commande[2] && SANS_SUJET.test(motif) && nomLisible(commande[2]) ? `${commande[2]} : ` : "";
    const sansRang = message.slice(0, commande.index) + commande[1]! + champ + motif;
    const lisible = texteLisible(sansRang, langue);
    return lisible === sansRang ? traduireRefus(sansRang, langue) : lisible;
  }
  const changes: [avant: string, apres: string][] = [];
  const chemin = CHEMIN.exec(message)?.[2];
  const nom = chemin ? nomLisible(chemin, langue) : null;
  if (chemin && nom) changes.push([chemin, nom]);
  for (const [, code] of message.matchAll(CITE)) {
    const n = propre(NOMS, code!)?.[l];
    if (n) changes.push(l ? [`“${code}”`, `“${n}”`] : [`« ${code} »`, `« ${n} »`]);
  }
  const usage = USAGE.exec(message)?.[2];
  const u = usage ? propre(USAGES, usage)?.[l] : undefined;
  if (usage && u) changes.push(l ? [`“${usage}”`, `“${u}”`] : [`« ${usage} »`, `« ${u} »`]);
  for (const [code] of message.matchAll(COLONNE)) {
    const n = propre(COLONNES, code)?.[l];
    if (n) changes.push([code, n]);
  }
  if (!changes.length) return message;
  // La phrase est traduite avec ses codes (les clés du dictionnaire les attendent), puis les codes sont remplacés.
  let texte = traduireRefus(message, langue);
  for (const [avant, apres] of changes) {
    if (!/^[A-Za-z_]/.test(avant)) { texte = texte.replace(avant, () => apres); continue; }
    // Un code nu n'est remplacé que comme mot entier, à sa première place.
    texte = texte.replace(new RegExp(`(^|[^A-Za-z0-9_.])${avant.replace(/[[\].]/g, "\\$&")}(?![A-Za-z0-9_.[])`), (_, avantMot: string) => avantMot + apres);
  }
  return texte;
}
