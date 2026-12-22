import { LANGUE, traduireAffichage, type Langue } from "../../../lib/i18n";
import { phraseConnue } from "../../sandbox/planche/phrases-planche";

/**
 * Historique de l'Atelier : un lot s'enregistre sous le nom court de sa commande (« Poteau », « Déplacer 3 objets »),
 * repris tel quel par l'annulation, l'export CSV et les refus. L'historique montre ce qui a été fait : « Poteau posé »,
 * « 3 objets déplacés », dans la langue de l'interface. Un nom que ces règles ne connaissent pas reste tel quel.
 */
type Genre = "m" | "f";
/** `$1` : groupe tel quel ; `$~1` : terme de l'interface, traduit en anglais (`$^1` : en minuscules) ; `$#1` : nombre, au format de la langue. */
interface Regle { readonly re: RegExp; readonly fr: string; readonly en: string; readonly type?: RegExp }

const R = (re: RegExp, fr: string, en: string, type?: RegExp): Regle => ({ re, fr, en, ...(type ? { type } : {}) });
const e = (g: Genre) => (g === "f" ? "e" : "");

/** Objets créés : nom de la commande, genre, participe, anglais. Le reste du nom court (nom saisi, mesure) suit la phrase. */
const CREES: readonly [nom: string, genre: Genre, fait: string, en: string, faitEn: string][] = [
  ["Mur courbe", "m", "posé", "Curved wall", "placed"],
  ["Mur-rideau", "m", "posé", "Curtain wall", "placed"],
  ["Mur", "m", "posé", "Wall", "placed"],
  ["Porte", "f", "posé", "Door", "placed"],
  ["Fenêtre", "f", "posé", "Window", "placed"],
  ["Ouverture d'angle", "f", "posé", "Corner opening", "placed"],
  ["Ouverture", "f", "posé", "Opening", "placed"],
  ["Plancher", "m", "posé", "Floor", "placed"],
  ["Dalle", "f", "posé", "Slab", "placed"],
  ["Toiture", "f", "posé", "Roof", "placed"],
  ["Poteau", "m", "posé", "Column", "placed"],
  ["Garde-corps", "m", "posé", "Railing", "placed"],
  ["Escalier", "m", "posé", "Staircase", "placed"],
  ["Plafond", "m", "posé", "Ceiling", "placed"],
  ["Coque", "f", "posé", "Shell", "placed"],
  ["Rampe", "f", "posé", "Ramp", "placed"],
  ["Échelle", "f", "posé", "Ladder", "placed"],
  ["Réservation", "f", "posé", "Blockout", "placed"],
  ["Installation", "f", "posé", "Site installation", "placed"],
  ["Terrain", "m", "créé", "Terrain", "created"],
  ["Pièce de bois", "f", "posé", "Timber member", "placed"],
  ["Pièce", "f", "créé", "Room", "created"],
  ["Espace", "m", "créé", "Space", "created"],
  ["Zone", "f", "créé", "Zone", "created"],
  ["Solide", "m", "créé", "Solid", "created"],
  ["Surface libre", "f", "créé", "Freeform surface", "created"],
  ["Trame", "f", "créé", "Grid", "created"],
  ["Ossature", "f", "créé", "Timber frame", "created"],
  ["Charpente", "f", "créé", "Roof framing", "created"],
  ["Panneau CLT", "m", "posé", "CLT panel", "placed"],
  ["Assemblage bois", "m", "créé", "Timber connection", "created"],
  ["Assemblage", "m", "créé", "Assembly", "created"],
  ["Élément de structure", "m", "posé", "Structural member", "placed"],
  ["Plaque", "f", "posé", "Plate", "placed"],
  ["Soudure", "f", "posé", "Weld", "placed"],
  ["Armature", "f", "posé", "Reinforcement", "placed"],
  ["Coulage", "m", "créé", "Pour", "created"],
  ["Tôle", "f", "créé", "Sheet metal part", "created"],
  ["Segment", "m", "posé", "Segment", "placed"],
  ["Raccord", "m", "posé", "Fitting", "placed"],
  ["Vanne", "f", "posé", "Valve", "placed"],
  ["Équipement", "m", "posé", "Equipment", "placed"],
  ["Support", "m", "posé", "Support", "placed"],
  ["Spécification", "f", "enregistré", "Specification", "saved"],
  ["Graphe", "m", "enregistré", "Graph", "saved"],
  ["Règle", "f", "enregistré", "Rule", "saved"],
  ["Bloc", "m", "placé", "Block", "placed"],
  ["Composant", "m", "placé", "Component", "placed"],
  ["Ligne de construction", "f", "tracé", "Construction line", "drawn"],
  ["Ligne", "f", "tracé", "Line", "drawn"],
  ["Rectangle", "m", "tracé", "Rectangle", "drawn"],
  ["Cercle", "m", "tracé", "Circle", "drawn"],
  ["Ellipse", "f", "tracé", "Ellipse", "drawn"],
  ["Polygone", "m", "tracé", "Polygon", "drawn"],
  ["Polyligne", "f", "tracé", "Polyline", "drawn"],
  ["Courbe fermée", "f", "tracé", "Closed curve", "drawn"],
  ["Courbe", "f", "tracé", "Curve", "drawn"],
  ["Arc tangent", "m", "tracé", "Tangent arc", "drawn"],
  ["Arc", "m", "tracé", "Arc", "drawn"],
  ["Hachure", "f", "posé", "Hatch", "placed"],
  ["Cote", "f", "posé", "Dimension", "placed"],
  ["Texte", "m", "posé", "Text", "placed"],
  ["Étiquette", "f", "posé", "Tag", "placed"],
  ["Annotation", "f", "posé", "Annotation", "placed"],
];

/** Classes du modèle, pour « Toiture : pente » (un champ changé dans l'inspecteur). */
const CLASSES_F = /^(?:Porte|Fenêtre|Ouverture|Dalle|Toiture|Pièce|Pièce mécanique|Zone|Esquisse|Référence de plan|Cotation|Étiquette|Annotation de fabrication|Occurrence de bloc|Liaison|Trame|Plaque|Soudure|Armature|Ossature bois|Tôle pliée|Vanne|Coque|Rampe|Échelle|Réservation|Installation de chantier|Surface libre)$/;
const CLASSES_M = /^(?:Mur|Escalier|Espace|Poteau|Solide|Texte|Nuage de points|Garde-corps|Objet importé|Solide exact|Noyau d’ascenseur|Assemblage|Élément de structure|Assemblage structurel|Coulage|Élément bois|Panneau CLT|Assemblage bois|Segment de réseau|Raccord|Équipement de réseau|Support de réseau|Plafond|Mur-rideau|Terrain)$/;

/** Actions sur un nombre d'objets : « Déplacer 3 objets … ». */
const SUR_OBJETS: readonly [verbe: string, fait: string, en: string][] = [
  ["Coller", "collé", "pasted"], ["Joindre", "joint", "joined"], ["Déplacer", "déplacé", "moved"], ["Copier", "copié", "copied"],
  ["Tourner", "tourné", "rotated"], ["Élever", "élevé", "raised"], ["Verrouiller", "verrouillé", "locked"], ["Déverrouiller", "déverrouillé", "unlocked"],
  ["Ajouter", "ajouté", "added"], ["Retirer", "retiré", "removed"],
];
const SUITES: readonly [fr: RegExp, en: string][] = [
  [/^ de (-?[\d,]+)( m|°)$/, " by $#1$2"], [/^ vers « (.+) »$/, " to “$1”"], [/^ (?:au|du) groupe « (.+) »$/, ", group “$1”"],
];

/** Éléments nommés : « Supprimer le calque Murs », « Restaurer l'état de calques « Plan » ». */
const NOMMES: readonly [article: string, nom: string, genre: Genre, en: string][] = [
  ["le ", "niveau", "m", "Level"], ["le ", "calque", "m", "Layer"], ["le ", "groupe", "m", "Group"], ["le ", "type", "m", "Type"],
  ["le ", "référentiel", "m", "Classification system"], ["la ", "vue 3D", "f", "3D view"], ["la ", "règle", "f", "Rule"],
  ["la ", "spécification", "f", "Specification"], ["la ", "sous-zone", "f", "Sub-zone"], ["la ", "classification", "f", "Classification"],
  ["l'", "état de calques", "m", "Layer state"], ["l'", "ensemble d'affichage", "m", "Display set"], ["l'", "ensemble", "m", "Display set"],
];
const SUR_NOMME: readonly [verbe: string, fait: string, en: string][] = [
  ["Supprimer", "supprimé", "deleted"], ["Retirer", "retiré", "removed"], ["Créer", "créé", "created"], ["Renommer", "renommé", "renamed"],
  ["Enregistrer", "enregistré", "saved"], ["Restaurer", "restauré", "restored"], ["Mettre à jour", "mis à jour", "updated"], ["Partager", "partagé", "shared"],
  ["Verrouiller", "verrouillé", "locked"], ["Déverrouiller", "déverrouillé", "unlocked"],
  ["Dissoudre", "dissous", "ungrouped"],
];
const accorde = (fait: string, g: Genre) => (g === "m" ? fait : fait === "mis à jour" ? "mise à jour" : fait === "dissous" ? "dissoute" : `${fait}e`);
const majuscule = (s: string) => s[0]!.toUpperCase() + s.slice(1);

const CALQUES: readonly [verbe: string, fait: string, en: string][] = [
  ["Masquer", "masqué", "hidden"], ["Afficher", "affiché", "shown"], ["Geler", "gelé", "frozen"], ["Dégeler", "dégelé", "thawed"],
  ["Verrouiller", "verrouillé", "locked"], ["Déverrouiller", "déverrouillé", "unlocked"],
];
/** Propriétés d'un objet : « Pente de d-1 ». */
const PROPRIETES: readonly [nom: string, fait: string, en: string][] = [
  ["Niveau haut", "modifié", "Top level"], ["Haut de baie", "modifié", "Head height"], ["Extrusion", "modifiée", "Extrusion"], ["Orientation", "modifiée", "Orientation"],
  ["Épaisseur et retombée", "modifiées", "Thickness and downstand"], ["Pente", "modifiée", "Slope"], ["Section", "modifiée", "Section"],
  ["Dégradé", "modifié", "Gradient"], ["Menuiserie", "modifiée", "Joinery"], ["Profil vertical", "modifié", "Vertical profile"],
];

const REGLES: readonly Regle[] = [
  // Noms qui commencent comme un objet créé, mais disent autre chose.
  R(/^Échelle × ([\d,.]+)$/, "Mise à l'échelle × $1", "Scaled × $#1"),
  R(/^Échelle × ([\d,.]+) en x, × ([\d,.]+) en y$/, "Mise à l'échelle × $1 en x, × $2 en y", "Scaled × $#1 in x, × $#2 in y"),
  R(/^Niveau (.+)$/, "Niveau $1 modifié", "Level $1 edited", /^niveau\.modifier$/),
  R(/^Niveau (.+)$/, "Niveau $1 créé", "Level $1 created", /^niveau\.(?:creer|dupliquer)$/),
  R(/^Pièce (.+)$/, "Pièce mécanique créée : $1", "Mechanical part created: $1", /^pieceMecanique\./),
  R(/^(\d+) pièces mécaniques$/, "$1 pièces mécaniques créées", "$1 mechanical parts created"),
  R(/^Bloc « (.+) »$/, "Bloc « $1 » défini", "Block “$1” defined", /^bloc\.definir$/),
  R(/^Composant « (.+) »$/, "Composant « $1 » défini", "Component “$1” defined", /^bloc\.definir$/),
  R(/^Surface libre depuis (.+)$/, "Surface libre créée depuis $1", "Freeform surface created from $1"),
  R(/^Polygone régulier$/, "Polygone régulier tracé", "Regular polygon drawn"),
  R(/^Escalier hélicoïdal$/, "Escalier hélicoïdal posé", "Spiral staircase placed"),
  R(/^Escalier balancé$/, "Escalier balancé posé", "Winder staircase placed"),
  R(/^Escalier à (\d+) volées$/, "Escalier à $1 volées posé", "Staircase with $1 flights placed"),
  R(/^Toiture monopente ([\d,]+)°$/, "Toiture posée : un pan, $1°", "Roof placed: single slope, $#1°"),
  R(/^Toiture bipente ([\d,]+)°$/, "Toiture posée : deux pans, $1°", "Roof placed: double slope, $#1°"),
  R(/^Hachure associée à (.+)$/, "Hachure associée à $1", "Hatch associated with $1"),
  R(/^Axes de 1 murs?$/, "Axe de 1 mur tracé", "Centreline of 1 wall drawn"),
  R(/^Axes de (\d+) murs$/, "Axes de $1 murs tracés", "Centrelines of $1 walls drawn"),
  R(/^Trame (\d+) × (\d+) axes$/, "Trame créée : $1 × $2 axes", "Grid created: $1 × $2 grid lines"),
  R(/^Support (.+) sur (.+)$/, "Support posé sur $2 : $~1", "Support placed on $2: $~1"),
  R(/^Raccord (.+)$/, "Raccord posé : $~1", "Fitting placed: $~1"),
  R(/^Cote mécanique$/, "Cote mécanique modifiée", "Mechanical dimension edited"),
  R(/^Étiquette intelligente$/, "Étiquette intelligente modifiée", "Smart label edited"),
  R(/^Tranche du nuage$/, "Tranche du nuage modifiée", "Point cloud slice edited"),

  // Actions sur la sélection, sans nom d'objet.
  R(/^Décomposer$/, "Sélection décomposée", "Selection exploded"),
  R(/^Grouper$/, "Objets groupés", "Objects grouped"),
  R(/^Raccorder$/, "Coin raccordé", "Corner filleted"),
  R(/^Raccorder (\d+) coins$/, "$1 coins raccordés", "$1 corners filleted"),
  R(/^Chanfreiner$/, "Coin chanfreiné", "Corner chamfered"),
  R(/^Chanfreiner (\d+) coins$/, "$1 coins chanfreinés", "$1 corners chamfered"),
  R(/^Chanfrein de sommet ([\d,]+) m$/, "Sommet chanfreiné : $1 m", "Vertex chamfered: $#1 m"),
  R(/^Chanfrein de (\d+) sommets ([\d,]+) m$/, "$1 sommets chanfreinés : $2 m", "$1 vertices chamfered: $#2 m"),
  R(/^Tourner (-?[\d,.]+)°$/, "Sélection tournée de $1°", "Selection rotated by $#1°"),
  R(/^Aligner$/, "Sélection alignée", "Selection aligned"),
  R(/^Miroir$/, "Miroir appliqué", "Mirror applied"),
  R(/^Étirer$/, "Objet étiré", "Object stretched"),
  R(/^Étirer par fenêtre$/, "Objets étirés par fenêtre", "Objects stretched by window"),
  R(/^Prolonger$/, "Objet prolongé", "Object extended"),
  R(/^Prolonger de ([\d,]+) m$/, "Objet prolongé de $1 m", "Object extended by $#1 m"),
  R(/^Ajuster$/, "Objet ajusté", "Object trimmed"),
  R(/^Ajuster la forme$/, "Forme ajustée", "Shape trimmed"),
  R(/^Déplacer un sommet$/, "Sommet déplacé", "Vertex moved"),
  R(/^Décaler ([\d,.-]+) m$/, "Objet décalé de $1 m", "Object offset by $#1 m"),
  R(/^Décaler (.+ ; .+) m$/, "Objet décalé de $1 m", "Object offset by $#1 m"),
  R(/^Réseau sur trajectoire$/, "Copies réparties sur une trajectoire", "Copies arrayed along a path"),
  R(/^Main levée : courbe de (\d+) points$/, "Main levée tracée : courbe de $1 points", "Freehand curve drawn: $1 points"),
  R(/^Main levée : polyligne de (\d+) points$/, "Main levée tracée : polyligne de $1 points", "Freehand polyline drawn: $1 points"),
  R(/^Gommer (\d+) esquisse$/, "$1 esquisse gommée", "$1 sketch erased"),
  R(/^Gommer (\d+) esquisses$/, "$1 esquisses gommées", "$1 sketches erased"),
  R(/^Extruder 1 esquisse$/, "1 esquisse extrudée", "1 sketch extruded"),
  R(/^Extruder (\d+) esquisses$/, "$1 esquisses extrudées", "$1 sketches extruded"),
  R(/^Hauteur ([\d,]+) m$/, "Hauteur portée à $1 m", "Height set to $#1 m"),
  R(/^Épaisseur ([\d,]+) m$/, "Épaisseur portée à $1 m", "Thickness set to $#1 m"),

  // Murs, pièces, ouvertures.
  R(/^Joindre deux murs$/, "Deux murs joints", "Two walls joined"),
  R(/^Joindre (\d+) traits en profil$/, "$1 traits joints en profil", "$1 strokes joined into a profile"),
  R(/^Joindre (.+) et (.+)$/, "$1 et $2 joints", "$1 and $2 joined", /^mur\.joindre$/),
  R(/^Scinder le mur$/, "Mur scindé", "Wall split"),
  R(/^Scinder le mur en (\d+) parts$/, "Mur scindé en $1 parts", "Wall split into $1 parts"),
  R(/^Scinder la pièce$/, "Pièce scindée", "Room split"),
  R(/^Fusionner deux pièces$/, "Deux pièces fusionnées", "Two rooms merged"),
  R(/^Répartir (.+) × (\d+)$/, "Ouvertures réparties : $1 × $2", "Openings distributed: $^1 × $2"),
  R(/^Jumeler (.+) en (\d+)$/, "Ouverture $1 jumelée en $2", "Opening $1 twinned into $2"),
  R(/^Sens d'ouverture : (.+)$/, "Sens d'ouverture modifié : $1", "Opening direction changed: $~1"),
  R(/^(.+) : changer de mur hôte$/, "$1 : mur hôte changé", "$~1: host wall changed"),
  R(/^Trémie de (.+) dans (.+)$/, "Trémie de $1 percée dans $2", "Stair opening of $1 cut in $2"),
  R(/^Épaisseur du mur = composition$/, "Épaisseur du mur reprise de sa composition", "Wall thickness taken from its layers"),
  R(/^Reprendre le plancher (.+)$/, "Plancher $1 repris", "Floor $1 updated"),
  R(/^(.+) → (.+)$/, "Classe changée : $1 → $2", "Class changed: $~1 → $~2", /^o(?:bjet|uverture)\.changerClasse$/),

  // Esquisses.
  R(/^Arrondir le sommet (\d+) de (.+)$/, "Sommet $1 de $2 arrondi", "Vertex $1 of $2 rounded"),
  R(/^Arrondir les sommets de (.+)$/, "Sommets de $1 arrondis", "Vertices of $1 rounded"),
  R(/^Ajuster une spline sur (.+)$/, "Courbe ajustée sur $1", "Curve fitted to $1"),
  R(/^Convertir (\S+) en spline$/, "Esquisse $1 convertie en courbe", "Sketch $1 converted to a curve"),
  R(/^Convertir (\S+) en polyligne$/, "Esquisse $1 convertie en polyligne", "Sketch $1 converted to a polyline"),
  R(/^Remplacer (\S+) par un rectangle$/, "Esquisse $1 remplacée par un rectangle", "Sketch $1 replaced with a rectangle"),
  R(/^Remplacer (\S+) par un cercle$/, "Esquisse $1 remplacée par un cercle", "Sketch $1 replaced with a circle"),
  R(/^Remplacer (\S+) par une ligne$/, "Esquisse $1 remplacée par une ligne", "Sketch $1 replaced with a line"),
  R(/^Contrainte : (.+)$/, "Contrainte posée : $1", "Constraint added: $~1", /^contrainte\.ajouter$/),

  // Calques, types, références, propriétés.
  R(/^Couleur du calque (.+)$/, "Couleur du calque $1 modifiée", "Colour of layer $1 changed"),
  R(/^Ranger le calque (.+) sous (.+)$/, "Calque $1 rangé sous $2", "Layer $1 placed under $2"),
  R(/^Calque (.+) à la racine$/, "Calque $1 rangé à la racine", "Layer $1 moved to the top level"),
  R(/^Calque (.+) monté$/, "Calque $1 monté", "Layer $1 moved up"),
  R(/^Calque (.+) descendu$/, "Calque $1 descendu", "Layer $1 moved down"),
  R(/^Nouveau type « (.+) »$/, "Type « $1 » créé", "Type “$1” created"),
  R(/^Changer de type$/, "Type de l'objet changé", "Object type changed"),
  R(/^Remplacer le type « (.+) » partout$/, "Type « $1 » remplacé partout", "Type “$1” replaced everywhere"),
  R(/^Composition du type « (.+) »$/, "Composition du type « $1 » modifiée", "Layers of type “$1” edited"),
  R(/^Motif du catalogue pour (.+)$/, "Motif du catalogue appliqué à $1", "Catalogue pattern applied to $1"),
  R(/^Réparer la référence$/, "Référence réparée", "Reference repaired"),
  R(/^Détacher la référence$/, "Référence détachée", "Reference detached"),
  R(/^Retirer la propriété « (.+?) » du (.+)$/, "Propriété « $1 » retirée : $2", "Property “$1” removed: $~2"),
  R(/^Propriété « (.+?) » sur (\d+) objets$/, "Propriété « $1 » définie sur $2 objets", "Property “$1” set on $2 objects"),
  R(/^Propriété « (.+?) » du (.+)$/, "Propriété « $1 » définie : $2", "Property “$1” set: $~2"),
  R(/^Propriétés en tableau$/, "Propriétés modifiées en tableau", "Properties edited as a table"),
  R(/^Phase : (.+)$/, "Phase affectée : $1", "Phase assigned: $~1"),
  R(/^Classer (.+?) : (.+)$/, "Classification affectée à $1 : $2", "Classification assigned to $1: $2"),
  R(/^Numéroter 1 pièce à partir de (.+)$/, "1 pièce numérotée à partir de $1", "1 room numbered from $1"),
  R(/^Numéroter (\d+) pièces à partir de (.+)$/, "$1 pièces numérotées à partir de $2", "$1 rooms numbered from $2"),
  R(/^Numéroter (.+)$/, "Assemblage $1 numéroté", "Assembly $1 numbered", /^assemblage\.numeroter$/),
  R(/^Retirer (.+) de la zone$/, "$1 : pièce retirée de la zone", "$1: room removed from the zone"),
  R(/^Rattacher (.+) à la zone$/, "$1 : rattachement à la zone fait", "$1: attached to the zone"),
  R(/^Verrouiller (\S+)$/, "Objet $1 verrouillé", "Object $1 locked", /^objet\.verrouiller$/),
  R(/^Déverrouiller (\S+)$/, "Objet $1 déverrouillé", "Object $1 unlocked", /^objet\.verrouiller$/),
  R(/^Convertir le groupe « (.+) » en bloc$/, "Groupe « $1 » converti en bloc", "Group “$1” converted to a block"),
  R(/^Recalculer le réseau$/, "Réseau recalculé", "Array recalculated"),
  R(/^Dissocier le réseau$/, "Réseau dissocié", "Array dissociated"),
  R(/^Repère altimétrique : cote 0 = (.+)$/, "Repère altimétrique fixé : cote 0 = $1", "Elevation datum set: datum 0 = $1"),
  R(/^Retirer le repère altimétrique$/, "Repère altimétrique retiré", "Elevation datum removed"),
  R(/^Confirmer les liens du noyau d’ascenseur$/, "Liens du noyau d’ascenseur confirmés", "Lift core links confirmed"),
  R(/^Retirer le noyau d’ascenseur$/, "Noyau d’ascenseur retiré", "Lift core removed"),

  // Domaines.
  R(/^Activer l'ontologie (.+)$/, "Ontologie $1 activée", "Ontology $~1 enabled"),
  R(/^Désactiver l'ontologie (.+)$/, "Ontologie $1 désactivée", "Ontology $~1 disabled"),
  R(/^Annotation tolerance-geometrique$/, "Tolérance géométrique posée", "Geometric tolerance placed"),
  R(/^Annotation soudure$/, "Symbole de soudure posé", "Welding symbol placed"),
  R(/^Annotation etat-de-surface$/, "État de surface posé", "Surface finish placed"),
  R(/^Annotation specialiste$/, "Symbole spécialiste posé", "Specialist symbol placed"),
  R(/^(\S+) (.+ \/ .+)$/, "Liaison créée : $1 $2", "Created: $~1 $2", /^liaison\.creer$/),
  R(/^(\S+) : (\S+) (.+)$/, "Liaison pilotée : $1, $2 $3", "Driven: $~1, $^2 $#3", /^liaison\.piloter$/),
  R(/^(\S+) posé sur (\S+)$/, "$1 posé sur $2", "$1 placed on $2", /^pose\.ajouter$/),
  R(/^(\S+) même base que (\S+)$/, "$1 calé sur la base de $2", "$1 set to the base of $2", /^pose\.ajouter$/),
  R(/^(\S+) même sommet que (\S+)$/, "$1 calé sur le sommet de $2", "$1 set to the top of $2", /^pose\.ajouter$/),
  R(/^Générer la trame (.+)$/, "Éléments générés sur la trame $1", "Members generated on grid $1"),
  R(/^Générer (.+)$/, "Pièces générées pour $1", "Members generated for $1", /^ossature\.generer$/),
  R(/^Affecter au coulage (.+)$/, "Éléments affectés au coulage $1", "Members assigned to pour $1"),
  R(/^Retirer le pli (.+)$/, "Pli $1 retiré", "Bend $1 removed"),
  R(/^Subdivision (.+)$/, "Subdivision réglée : $1", "Subdivision set: $1"),
  R(/^Router (.+)$/, "Réseau tracé : $~1", "Network routed: $~1"),
  R(/^Connecter les ports coïncidents$/, "Ports coïncidents connectés", "Coincident ports connected"),
  R(/^Connecter (.+)$/, "Ports connectés : $1", "Ports connected: $1"),
  R(/^Déconnecter (.+)$/, "Port déconnecté : $1", "Port disconnected: $1"),
  R(/^Profil vertical extrudé sur (.+)$/, "Profil vertical extrudé sur $1", "Vertical profile extruded on $1"),
  R(/^Importer 1 vue 3D depuis (.+)$/, "1 vue 3D importée depuis $1", "1 3D view imported from $1"),
  R(/^Importer (\d+) vues 3D depuis (.+)$/, "$1 vues 3D importées depuis $2", "$1 3D views imported from $2"),

  // Vues et feuilles.
  R(/^Nouvelle vue : (.+)$/, "Vue créée : $1", "View created: $1"),
  R(/^Nouvelle feuille (.+)$/, "Feuille $1 créée", "Sheet $1 created"),
  R(/^Feuille gabarit (.+)$/, "Feuille créée depuis le gabarit $1", "Sheet created from template $~1"),
  R(/^Feuille (.+) : historique des indices$/, "Indices de la feuille $1 modifiés", "Revisions of sheet $1 edited"),

  ...SUR_OBJETS.map(([v, fait, en]) => R(new RegExp(`^${v} (\\d+) objets?( .+)?$`), `¤${fait}`, `¤${en}`)),
  ...SUR_NOMME.flatMap(([v, fait, en]) => NOMMES.map(([art, nom, g, nomEn]) =>
    R(new RegExp(`^${v} ${art}${nom} (.+)$`), `${majuscule(nom)} $1 ${accorde(fait, g)}`, `${nomEn} $"1 ${en}`))),
  ...CALQUES.map(([v, fait, en]) => R(new RegExp(`^${v} (.+)$`), `Calque $1 ${fait}`, `Layer $1 ${en}`, /^calque\.modifier$/)),
  ...PROPRIETES.map(([nom, fait, en]) => R(new RegExp(`^${nom} de (\\S+)$`), `${nom} de $1 ${fait}`, `${en} of $1 edited`)),
];

/** Compléments entre parenthèses qu'aucune clé du dictionnaire ne donne avec leur nom court. */
const COMPLEMENTS: Readonly<Record<string, string>> = {
  "copie": "copy", "réseau associatif": "associative array", "orientées": "oriented", "angles arrondis": "rounded corners", "intérieur": "inside", "extérieur": "outside", "extrémité a": "end a", "extrémité b": "end b",
};
const complementAnglais = (fin: string) => ` (${fin.slice(2, -1).split(", ").map((x) => (Object.hasOwn(COMPLEMENTS, x) ? COMPLEMENTS[x]! : /^pas [\d,.]+ m$/.test(x) ? nombreAnglais(x).replace("pas", "spacing") : traduireAffichage(x, "en"))).join(", ")})`;

const nombreAnglais = (s: string) => s.replace(/(\d),(\d)/g, "$1.$2");

function remplir(modele: string, m: RegExpExecArray, langue: Langue): string {
  return modele.replace(/\$([~#^"]?)(\d)/g, (_, sorte: string, n: string) => {
    const v = m[Number(n)] ?? "";
    if (langue !== "en") return v;
    if (sorte === "~") return traduireAffichage(v, "en");
    if (sorte === "^") return traduireAffichage(majuscule(v), "en").toLowerCase();
    if (sorte === "#") return nombreAnglais(v);
    if (sorte === '"') return v.replace(/^« (.+) »$/, "“$1”");
    return v;
  });
}

/** Phrase d'un nom court sans parenthèse finale, ou null si aucune règle ne le connaît. */
function phrase(nom: string, types: readonly string[], langue: Langue): string | null {
  const en = langue === "en";
  const repeter = /^Répéter × (\d+)(?: sur (\d+) niveaux)?$/.exec(nom);
  if (repeter) return (en ? `Selection repeated × ${repeter[1]}` : `Sélection répétée × ${repeter[1]}`) + (repeter[2] ? (en ? ` on ${repeter[2]} levels` : ` sur ${repeter[2]} niveaux`) : "");
  if (nom === "Changer de calque") return en ? "Object layer changed" : "Calque des objets changé";
  for (const r of REGLES) {
    if (r.type && !(types.length && types.every((t) => r.type!.test(t)))) continue;
    const m = r.re.exec(nom);
    if (!m) continue;
    if (r.fr[0] !== "¤") return remplir(en ? r.en : r.fr, m, langue);
    // « 3 objets déplacés vers « R+1 » »
    const n = Number(m[1]);
    const suite = m[2] ?? "";
    if (!en) return `${n} ${n < 2 ? "objet" : "objets"} ${r.fr.slice(1)}${n < 2 ? "" : "s"}${suite}`;
    const regle = SUITES.map(([re, s]) => [re.exec(suite), s] as const).find(([x]) => x);
    if (suite && !regle) return null;
    return `${n} ${n === 1 ? "object" : "objects"} ${r.en.slice(1)}${regle ? remplir(regle[1], regle[0]!, "en") : ""}`;
  }
  // « Toiture : pente » : un champ de l'objet a changé.
  const champ = /^([^:]+) : (.+)$/.exec(nom);
  if (champ) {
    const g: Genre | null = CLASSES_F.test(champ[1]!) ? "f" : CLASSES_M.test(champ[1]!) ? "m" : null;
    if (g) return en ? `${traduireAffichage(champ[1]!, "en")} edited: ${traduireAffichage(champ[2]!, "en")}` : `${champ[1]} modifié${e(g)} : ${champ[2]}`;
  }
  for (const [n, g, fait, nEn, faitEn] of CREES) {
    if (nom !== n && !nom.startsWith(`${n} `)) continue;
    const reste = nom.slice(n.length + 1);
    // Phrase déjà faite (« Cote modifiée », « Texte ajouté à la vue … ») ou nom que la suite rend douteux : rien n'est touché.
    if (/^(?:ajouté|modifié|supprimé|retiré|placé|déplacé|détaché|chargé|importé|associé|tiré|poussé|inversé|: )/.test(reste)) return null;
    const debut = en ? `${nEn} ${faitEn}` : `${n} ${fait}${e(g)}`;
    if (!reste) return debut;
    const sur = /^sur (.+)$/.exec(reste);
    if (sur) return en ? `${debut} on ${sur[1]!.replace(" et ", " and ")}` : `${debut} sur ${sur[1]}`;
    const a = /^à (-?[\d,]+°)$/.exec(reste);
    if (a) return en ? `${debut} at ${nombreAnglais(a[1]!)}` : `${debut} à ${a[1]}`;
    if (en && /^« .+ »$/.test(reste)) return `${debut}: “${reste.slice(2, -2)}”`;
    const mesure = /^(?:r = )?[\d,]+(?: × [\d,]+)? m²?$/.test(reste);
    return en ? `${debut}: ${mesure ? nombreAnglais(reste) : reste}` : `${debut} : ${reste}`;
  }
  return null;
}

/** Préfixes du serveur : l'action qui suit devient une phrase, le préfixe reste. */
const PREFIXE = /^(Annuler|Rétablir|Mise à jour depuis le tronc|Fusion « .+? ») : /;

/** Action d'un lot, telle que l'historique la montre. `commandes` lève un doute (« Niveau R+1 » : créé ou modifié). */
export function phraseAction(label: string, commandes: readonly unknown[] = [], langue: Langue = LANGUE): string {
  const prefixe = PREFIXE.exec(label);
  if (prefixe) {
    const suite = phraseAction(label.slice(prefixe[0].length), [], langue);
    if (prefixe[1] === "Annuler") return langue === "en" ? `Undone: ${suite}` : `Annulé : ${suite}`;
    if (prefixe[1] === "Rétablir") return langue === "en" ? `Redone: ${suite}` : `Rétabli : ${suite}`;
    const tete = prefixe[1]!.replace(/^Fusion « (.+) »$/, "Merge “$1”").replace("Mise à jour depuis le tronc", "Update from the trunk");
    return langue === "en" ? `${tete}: ${suite}` : `${prefixe[1]} : ${suite}`;
  }
  const types = [...new Set(commandes.map((c) => (c as { type?: unknown } | null)?.type).filter((t): t is string => typeof t === "string"))];
  // Pas du dessin de la Planche : ses noms d'opération ont leur propre table (« Rectangle », « Grouper »).
  const planche = types.length > 0 && types.every((t) => t === "planche.operation") ? phraseConnue(label, langue) : null;
  if (planche) return planche;
  const traduit = traduireAffichage(label, langue);
  const fin = / \([^()]*\)$/.exec(label);
  const nom = fin ? label.slice(0, fin.index) : label;
  const p = phrase(nom, types, langue);
  if (p === null) return (types.length ? null : phraseConnue(label, langue)) ?? traduit;
  if (!fin) return p;
  // Le complément entre parenthèses suit la traduction du nom court, qui le connaît déjà.
  const finTraduite = langue === "en" ? / \([^()]*\)$/.exec(traduit)?.[0] : undefined;
  if (langue !== "en") return p + fin[0];
  const connu = fin[0].slice(2, -1).split(", ").some((x) => Object.hasOwn(COMPLEMENTS, x));
  return p + (!connu && finTraduite && finTraduite !== fin[0] ? finTraduite : complementAnglais(fin[0]));
}

export interface LigneJournal {
  readonly id: string;
  readonly kind: string;
  readonly label: string;
  readonly inverseOf: string | null;
  /** Types des commandes du lot. */
  readonly types?: readonly string[] | undefined;
}

/** Ligne du journal : l'écran dit déjà « Annulé » ou « Rétabli », la phrase est celle de l'action d'origine. */
export function phraseJournal(ligne: LigneJournal, journal: readonly LigneJournal[] = [], langue: Langue = LANGUE): string {
  let origine: LigneJournal | undefined = ligne;
  for (let i = 0; i < 20 && origine?.inverseOf; i++) origine = journal.find((j) => j.id === origine!.inverseOf);
  const label = ligne.kind === "commande" ? ligne.label : ligne.label.replace(/^(?:(?:Annuler|Rétablir) : )+/, "");
  return phraseAction(label, (origine?.types ?? []).map((type) => ({ type })), langue);
}
