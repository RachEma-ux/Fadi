/**
 * Phrases d'action de la Planche : ce que « Annulé », « Rétabli », l'infobulle d'Annuler, l'historique d'un objet et la
 * chronologie montrent d'une opération (« Toiture modifiée », « Rectangle tracé »). Même style que le journal de
 * l'Atelier (`atelier/bus/phrase-action.ts`). L'historique enregistré, la session partagée et les fichiers gardent le
 * nom d'opération français (`operations-langue.ts`). Table seule, sans le catalogue de la Planche : le journal de
 * l'Atelier et le bandeau des conflits la lisent aussi.
 */
/** Une ligne par nom : nom enregistré | phrase française | phrase anglaise. */
const TABLE = `
Créer un groupe | Groupe créé | Group created
Remplacer des composants | Composants remplacés | Components replaced
Effacer | Sélection effacée | Selection erased
Masquer | Sélection masquée | Selection hidden
Réafficher | Objets réaffichés | Objects unhidden
Verrouiller | Sélection verrouillée | Selection locked
Déverrouiller | Sélection déverrouillée | Selection unlocked
Fermer le volume | Volume fermé | Volume closed
Ouvrir le volume | Volume ouvert | Volume opened
Détacher le lien | Lien détaché | Link detached
Éclater | Sélection éclatée | Selection exploded
Rendre unique | Composant rendu unique | Component made unique
Créer un composant… | Composant créé | Component created
Nouveau groupe vide | Groupe vide créé | Empty group created
Déplacer vers un groupe… | Sélection déplacée vers un groupe | Selection moved to a group
Intersection des faces | Faces recoupées | Faces intersected
Inverser les faces | Faces inversées | Faces reversed
Orienter les faces | Faces orientées | Faces oriented
Adoucir | Arêtes adoucies | Edges softened
Durcir | Arêtes durcies | Edges hardened
Adoucir / lisser les arêtes | Arêtes adoucies ou lissées | Edges softened or smoothed
Diviser en segments | Courbe divisée en segments | Curve divided into segments
Coque extérieure | Coque extérieure créée | Outer shell created
Collé à 1 m sur l'axe rouge ; Déplacer pour poser la copie. | Sélection collée | Selection pasted
Ajouter une scène | Scène ajoutée | Scene added
Mettre à jour la scène active | Scène active mise à jour | Active scene updated
Supprimer la scène | Scène supprimée | Scene deleted
Créer en lot | Scènes créées en lot | Scenes created in batch
Renommer en lot | Scènes renommées en lot | Scenes renamed in batch
Propager vers… | Réglages propagés aux scènes | Settings propagated to scenes
Renommer | Élément renommé | Item renamed
Renommer le dossier | Dossier renommé | Folder renamed
Dupliquer | Élément dupliqué | Item duplicated
Nouveau dossier | Dossier créé | Folder created
Supprimer le dossier | Dossier supprimé | Folder deleted
Déplacer dans la liste des scènes | Élément déplacé dans la liste des scènes | Item moved in the scene list
Monter | Élément monté dans la liste | Item moved up in the list
Descendre | Élément descendu dans la liste | Item moved down in the list
Réglages enregistrés dans la Planche (un pas). | Réglages enregistrés dans la Planche | Settings saved in the Planche
Style des cotes | Style des cotes modifié | Dimension style changed
Appliquer la position | Position appliquée | Position applied
Nom | Nom modifié | Name changed
Classer l'objet | Objet classé | Object classified
Ajouter une propriété IFC | Propriété IFC ajoutée | IFC property added
Retirer une propriété IFC | Propriété IFC retirée | IFC property removed
Classer (code de classification) | Code de classification ajouté | Classification code added
Retirer un code de classification | Code de classification retiré | Classification code removed
Modifier les détails du composant | Détails du composant modifiés | Component details edited
Matériau | Matériau modifié | Material changed
Balise | Balise modifiée | Tag changed
Niveau | Niveau modifié | Level changed
Remplacer le type de mur | Type de mur remplacé | Wall type replaced
Couches du mur | Couches du mur modifiées | Wall layers edited
Modifier une baie | Baie modifiée | Opening edited
Retirer une baie | Baie retirée | Opening removed
Modifier le panneau | Panneau modifié | Panel edited
Matière du panneau | Matière du panneau modifiée | Panel material changed
Retirer une trémie | Trémie retirée | Floor opening removed
Modifier une dalle | Dalle modifiée | Slab edited
Segments de la courbe | Segments de la courbe modifiés | Curve segments changed
Percer la trémie de l'escalier | Trémie de l'escalier percée | Stair opening cut
Modifier un escalier | Escalier modifié | Stair edited
Modifier une toiture | Toiture modifiée | Roof edited
Nommer la file | File nommée | Grid line named
Style de texte | Style de texte modifié | Text style changed
Cote | Cote posée | Dimension placed
Modifier la cote | Cote modifiée | Dimension edited
Cotes en chaîne | Cotes en chaîne posées | Chain dimensions placed
Cote angulaire | Cote angulaire posée | Angular dimension placed
Valeur (pilotante) | Valeur de la cote modifiée | Dimension value changed
Longueur | Longueur modifiée | Length changed
Sommets | Sommet déplacé | Vertex moved
Accrochage | Accrochage de l'objet modifié | Object snapping changed
Appliquer le brouillon | Brouillon appliqué | Draft applied
Renuméroter les repères | Repères renumérotés | Marks renumbered
Poser les étiquettes des pièces | Étiquettes des pièces posées | Member labels placed
Effacer les étiquettes des pièces | Étiquettes des pièces effacées | Member labels erased
Choisir l'ensemble d'exigences | Ensemble d'exigences choisi | Requirement set chosen
Retirer l'ensemble d'exigences | Ensemble d'exigences retiré | Requirement set removed
Tolérances du contrôle | Tolérances du contrôle modifiées | Check tolerances changed
Souder cet écart | Écart soudé | Gap welded
Corriger le défaut | Défaut corrigé | Defect fixed
Réparer le solide | Solide réparé | Solid repaired
Préparer un fond DAO | Fond DAO préparé | CAD underlay prepared
Fusionner les volumes | Volumes fusionnés | Volumes merged
Nettoyer la Planche | Planche nettoyée | Planche cleaned up
Terrain du site | Terrain du site posé | Site terrain placed
Grille de cotes d'altitude | Grille de cotes d'altitude posée | Spot elevation grid placed
Cote d'altitude du terrain | Cote d'altitude du terrain posée | Terrain level placed
Emplacement de la Planche | Emplacement de la Planche modifié | Planche location changed
Créer les scènes de l'étude solaire | Scènes de l'étude solaire créées | Sun study scenes created
Poser le diagramme solaire dans le modèle | Diagramme solaire posé dans le modèle | Sun path diagram placed in the model
Capturer l'ombre sur la face | Ombre capturée sur la face | Shadow captured on the face
Capturer la série d'ombres de la journée | Série d'ombres de la journée capturée | Day's shadow series captured
Point de base du projet | Point de base du projet modifié | Project base point changed
Charger un fichier de règles sourcé | Fichier de règles chargé | Rules file loaded
Retirer le fichier de règles | Fichier de règles retiré | Rules file removed
Changer de variante | Variante changée | Variant switched
Nouvelle variante | Variante créée | Variant created
Supprimer la variante | Variante supprimée | Variant deleted
Renommer la variante | Variante renommée | Variant renamed
Retenir la variante dans la base | Variante retenue dans la base | Variant kept in the base
Recopier dans la variante | Sélection recopiée dans la variante | Selection copied into the variant
Ajouter un niveau | Niveau ajouté | Level added
Niveaux d'étage | Niveaux d'étage modifiés | Storey levels edited
Supprimer | Élément supprimé | Item deleted
±0,00 du projet | ±0,00 du projet modifié | Project ±0.00 changed
Créer les locaux sélectionnés | Locaux créés | Rooms created
Créer un local sur la face de sol choisie | Local créé | Room created
Locaux | Locaux modifiés | Rooms edited
Faux plafond | Faux plafond modifié | False ceiling changed
Poser la page scannée en fond | Page scannée posée en fond | Scanned page placed as a background
Importer une orthophoto (image et fichier de calage) | Orthophoto importée | Orthophoto imported
Importer un fond | Fond importé | Backdrop imported
Appliquer la fiche reçue | Fiche reçue appliquée | Received sheet applied
Insérer à sa position | Import inséré à sa position | Import inserted at its location
Extraire en Planche liée | Sélection extraite en Planche liée | Selection extracted to a linked Planche
Insérer la page en arêtes | Page insérée en arêtes | Page inserted as edges
Fiche de réserve | Fiche de réserve modifiée | Snag record edited
Réserve | Réserve posée | Snag placed
Table des échelles | Table des échelles modifiée | Scale table edited
Table des calques | Table des calques modifiée | Layer table edited
Table de plumes | Table de plumes modifiée | Pen table edited
Retirer la menuiserie | Menuiserie retirée | Window or door removed
Retirer le sol ou la plinthe | Sol ou plinthe retiré | Floor or skirting removed
Murs depuis les arêtes choisies | Murs posés sur les arêtes choisies | Walls placed on the chosen edges
Coupe | Hauteur de coupe du niveau modifiée | Level cut height changed
Altitude variable (arase relevée) | Arase relevée appliquée | Surveyed wall head applied
Raccord au niveau neuf | Raccord au niveau neuf modifié | Connection to the new level changed
Répéter l'étage | Étage répété | Storey repeated
Sol fini | Sol fini modifié | Floor finish changed
Rétablir les exceptions de l'étage | Exceptions de l'étage rétablies | Storey's exceptions restored
Détacher l'étage de sa source | Étage détaché de sa source | Storey detached from its source
Rattacher la sélection au niveau choisi | Sélection rattachée au niveau choisi | Selection attached to the chosen level
Numéroter en série | Éléments numérotés en série | Items numbered in series
Affichage et saisie | Affichage et saisie modifiés | Display and input changed
Paramètres du projet | Paramètres du projet modifiés | Project parameters changed
Guide en réseau | Guides posés en réseau | Guides arrayed
Répartir entre deux bornes | Objets répartis entre deux bornes | Objects distributed between two bounds
Remettre à l'échelle cet import | Import remis à l'échelle | Import rescaled
Modifier la balise | Balise modifiée | Tag edited
Classer la sélection | Sélection classée | Selection classified
Verrouiller la balise courante | Balise courante verrouillée | Current tag locked
Créer les balises de phase | Balises de phase créées | Phase tags created
Vue d'état suivante | Vue d'état changée | Phase view changed
Modifier la scène | Scène modifiée | Scene edited
Créer les scènes types | Scènes types créées | Standard scenes created
Poser ou remplacer la grille de niveaux | Grille de niveaux posée | Level grid placed
Avancer le plan de coupe d'un pas | Plan de coupe avancé d'un pas | Section plane moved forward one step
Reculer le plan de coupe d'un pas | Plan de coupe reculé d'un pas | Section plane moved back one step
Créer les faces de coupe | Faces de coupe créées | Section faces created
Actualiser les faces de coupe | Faces de coupe actualisées | Section faces updated
Créer la scène face à la coupe | Scène créée face à la coupe | Scene created facing the section
Ouvrir un fichier SVG | Fichier SVG inséré | SVG file inserted
Coller un tracé | Tracé collé | Drawing pasted
Statut et indice de révision | Statut et indice de révision modifiés | Status and revision index changed
Fiche du projet | Fiche du projet modifiée | Project card edited
Changer les opérations du volume | Opérations du volume modifiées | Volume operations edited
Implanter une étude d’escalier native | Étude d’escalier implantée | Stair study placed
Implanter un escalier natif | Escalier implanté | Stair placed
Implanter un escalier droit natif | Escalier droit implanté | Straight stair placed
Redessiner le composant | Composant redessiné | Component redrawn
Options communes | Options communes modifiées | Shared options changed
Options et attributs du composant | Options et attributs du composant modifiés | Component options and attributes changed
Options | Options du composant modifiées | Component options changed
Ajuster à la face | Objet ajusté à la face | Object fitted to the face
Déclarer en panneau | Objet déclaré en panneau | Object declared as a panel
Appliquer la section choisie à la pièce | Section de la pièce modifiée | Member section changed
Rotation axiale de la pièce | Pièce tournée sur son axe | Member rotated about its axis
Finaliser le volume | Volume finalisé | Volume finalized
Jeu jusqu’au voisin | Jeu jusqu’au voisin réglé | Clearance to neighbour set
Réinitialiser l'échelle | Échelle réinitialisée | Scale reset
Réinitialiser l'inclinaison | Inclinaison réinitialisée | Skew reset
Import IFC structuré | IFC structuré importé | Structured IFC imported
Poser la photo redressée | Photo redressée posée | Rectified photo placed
Accepter le plan de vol | Plan de vol accepté | Flight plan accepted
Son du plan | Son du plan modifié | Shot sound changed
Trame de luminaires | Trame de luminaires posée | Luminaire grid placed
Patron de collage | Patron de collage créé | Glue pattern created
Mettre à plat | Pièce mise à plat | Part laid flat
Classe de découpe | Classe de découpe modifiée | Cut class changed
Déplier | Volume déplié | Volume unfolded
Élévation développée | Élévation développée créée | Developed elevation created
Scinder le mur | Mur scindé | Wall split
Joindre les murs | Murs joints | Walls joined
Mur depuis le plan scanné | Mur posé depuis le plan scanné | Wall placed from the scanned plan
Appliquer le schéma paramétrique | Schéma paramétrique appliqué | Parametric schematic applied
Congé et chanfrein | Congé ou chanfrein appliqué | Fillet or chamfer applied
Volume vers bâtiment | Volume converti en bâtiment | Volume converted to a building
Modifier le calepinage | Calepinage modifié | Layout edited
Calepiner un revêtement | Revêtement calepiné | Covering laid out
Caler la texture | Texture calée | Texture positioned
Fil du bois | Fil du bois appliqué | Wood grain applied
Pipette | Calage de texture repris | Texture position picked up
Réduire la texture | Texture réduite | Texture reduced
Revenir à l'original de la texture | Texture d'origine reprise | Original texture restored
Décliner un coloris | Coloris décliné | Colourway derived
Paramètres de matière | Paramètres de matière modifiés | Material parameters changed
Matière paramétrique | Matière paramétrique créée | Parametric material created
Réduire le maillage | Maillage réduit | Mesh reduced
Poser comme face | Face posée depuis le nuage | Face placed from the cloud
Origine du composant | Origine du composant modifiée | Component origin changed
Appliquer une proposition | Proposition appliquée | Proposal applied
Insérer la proposition Blender | Proposition Blender insérée | Blender proposal inserted
Ajouter une matière de la bibliothèque | Matière de la bibliothèque ajoutée | Library material added
Retirer la texture | Texture retirée | Texture removed
Créer une matière depuis un nuancier | Matière créée depuis un nuancier | Material created from a colour chart
Associer une référence de nuancier | Référence de nuancier associée | Colour chart reference associated
Retirer une référence de nuancier | Référence de nuancier retirée | Colour chart reference removed
Remplacer par la teinte du nuancier | Teinte du nuancier appliquée | Chart colour applied
Importer une palette | Palette importée | Palette imported
Modifier une matière | Matière modifiée | Material edited
Supprimer une matière | Matière supprimée | Material deleted
Remplacer une matière | Matière remplacée | Material replaced
Nouvelle matière | Matière créée | Material created
Visible | Visibilité de la balise modifiée | Tag visibility changed
Nouvelle balise | Balise créée | Tag created
Ambiance de la présentation | Ambiance de la présentation modifiée | Presentation atmosphere changed
Avis de visa | Avis de visa enregistré | Review feedback recorded
Suivi de la remarque | Suivi de la remarque modifié | Comment tracking changed
Poser les quatre façades | Quatre façades posées | Four elevations placed
Modifier le métré classé | Métré classé modifié | Classified quantities edited
Varier par une loi | Objets variés par une loi | Objects varied by a rule
Disperser | Objets dispersés | Objects scattered
Varier au hasard | Objets variés au hasard | Objects randomized
Supprimer tous les guides | Guides supprimés | Guides deleted
Inverser | Coupe inversée | Cut reversed
Inverser la coupe | Coupe inversée | Cut reversed
Coupe active | Coupe activée ou désactivée | Cut switched on or off
Coupe inactive | Coupe désactivée | Cut switched off
Effacer le plan | Plan de coupe effacé | Section plane erased
Plan de coupe | Plan de coupe posé | Section plane placed
Poser les façades du caisson | Façades du caisson posées | Cabinet fronts placed
Convertir en tiroir | Façade convertie en tiroir | Front converted to a drawer
Poser le linéaire | Linéaire posé | Run placed
Appareil électrique | Appareil électrique posé | Electrical device placed
Allonger une pièce | Pièce allongée | Member extended
Aligner une face | Face alignée | Face aligned
Baie | Baie posée | Opening placed
Baliser | Balise appliquée | Tag applied
Modifier le caisson | Caisson modifié | Cabinet edited
Boîte en caisson | Boîte convertie en caisson | Box converted to a cabinet
Caisson | Caisson posé | Cabinet placed
Point de calage | Point de calage posé | Registration point placed
Poser la charpente | Charpente posée | Roof framing placed
Copier le long d'un chemin | Copies posées le long d'un chemin | Copies placed along a path
Trémie | Trémie percée | Floor opening cut
Dalle | Dalle posée | Slab placed
Décalage | Contour décalé | Outline offset
Déformer | Objet déformé | Object deformed
Rotation | Sélection tournée | Selection rotated
Rotation et copie | Copie tournée | Rotated copy placed
Tamponner | Copie tamponnée | Copy stamped
Copier | Sélection copiée | Selection copied
Déplacer | Sélection déplacée | Selection moved
Déplacer un point | Point déplacé | Point moved
Échelle | Sélection mise à l'échelle | Selection scaled
Épaissir | Face épaissie | Face thickened
Escalier | Escalier posé | Stair placed
Étirer | Objet étiré | Object stretched
Modifier le chemin du garde-corps | Chemin du garde-corps modifié | Guardrail path edited
Garde-corps | Garde-corps posé | Guardrail placed
Interagir | Composant actionné | Component operated
Main levée | Main levée tracée | Freehand line drawn
Menuiserie | Menuiserie posée | Joinery placed
Point de guide | Point de guide posé | Guide point placed
Ligne de guide | Ligne de guide posée | Guide line placed
Redimensionner la Planche | Planche redimensionnée | Planche resized
Mur | Mur posé | Wall placed
Panneau | Panneau posé | Panel placed
Panneaux solaires | Panneaux solaires posés | Solar panels placed
Peindre | Matière appliquée | Material applied
Percer le panneau | Panneau percé | Board drilled
Assembler deux pièces | Deux pièces assemblées | Two parts joined
Modifier l'assemblage | Assemblage modifié | Joint edited
Retirer l'assemblage | Assemblage retiré | Joint removed
Pinceau de propriétés | Propriétés reproduites | Properties copied across
Plier | Pièce pliée | Part bent
Caler par deux points | Objet calé par deux points | Object aligned by two points
Miroir lisible | Miroir lisible appliqué | Readable mirror applied
Ajuster à la baie | Objet ajusté à la baie | Object fitted to the opening
Pousser/Tirer | Face poussée ou tirée | Face pushed or pulled
Profilé | Profilé posé | Profile placed
Profilés depuis arêtes | Profilés posés sur les arêtes | Profiles placed on edges
Projeter sur une face | Tracé projeté sur une face | Drawing projected onto a face
Modifier le chemin de la rampe | Chemin de la rampe modifié | Ramp path edited
Rampe | Rampe posée | Ramp placed
Rendre coplanaire | Faces rendues coplanaires | Faces made coplanar
Retourner | Sélection retournée | Selection flipped
Retourner et copier | Copie retournée | Flipped copy placed
Sol et plinthes | Sol et plinthes posés | Floor and skirting placed
Révolution | Révolution créée | Revolution created
Loft | Loft créé | Loft created
Effilement | Effilement créé | Taper created
Suivez-moi | Profil extrudé le long d'un chemin | Profile extruded along a path
Texte 3D | Texte 3D posé | 3D text placed
Texte | Texte posé | Text placed
Modifier le chemin du câble | Chemin du câble modifié | Cable path edited
Câble électrique | Câble électrique tracé | Electrical cable drawn
Diviser | Arête divisée | Edge divided
Ligne | Ligne tracée | Line drawn
Rectangle | Rectangle tracé | Rectangle drawn
Rectangle pivoté | Rectangle pivoté tracé | Rotated rectangle drawn
Cercle | Cercle tracé | Circle drawn
Polygone | Polygone tracé | Polygon drawn
Arc | Arc tracé | Arc drawn
Arc 2 points | Arc tracé par 2 points | 2-point arc drawn
Arc 3 points | Arc tracé par 3 points | 3-point arc drawn
Secteur | Secteur tracé | Pie drawn
Courbe de Bézier | Courbe de Bézier tracée | Bézier curve drawn
Courbe par points | Courbe par points tracée | Curve through points drawn
Modifier la courbe | Courbe modifiée | Curve edited
Toiture | Toiture posée | Roof placed
Onglet | Onglet coupé | Mitre cut
Coupe par profil | Coupe par profil faite | Profile cut made
Axes | Axes déplacés | Axes moved
Union | Solides réunis | Solids united
Soustraction | Solide soustrait | Solid subtracted
Intersection | Solides recoupés | Solids intersected
Scinder | Solides scindés | Solids split
Ajuster | Solide ajusté | Solid trimmed
Enveloppe extérieure | Enveloppe extérieure créée | Outer shell created
Grouper | Groupe créé | Group created
Aligner les axes | Axes alignés | Axes aligned
Découpe | Solide découpé | Solid trimmed
Scission | Solides scindés | Solids split
Lucarne | Lucarne posée | Dormer placed
`;

/** Apostrophes et espaces insécables : le catalogue et le modèle n'emploient pas toujours les mêmes. */
const cle = (s: string) => s.replace(/’/g, "'").replace(/[\u00a0\u202f]/g, " ").trim();
const PHRASES = new Map<string, readonly [fr: string, en: string]>(
  TABLE.trim().split("\n").map((l) => {
    const [nom, fr, en] = l.split(" | ") as [string, string, string];
    return [cle(nom), [fr, en]] as const;
  }),
);

type Gabarit = readonly [re: RegExp, fr: (m: RegExpExecArray) => string, en: (m: RegExpExecArray) => string];
const GABARITS: readonly Gabarit[] = [
  [/^Rappeler la scène « (.+) »$/, (m) => `Scène « ${m[1]} » rappelée`, (m) => `Scene “${m[1]}” recalled`],
  [/^Rétablir « (.+) »$/, (m) => `« ${m[1]} » rétabli à un état antérieur`, (m) => `“${m[1]}” restored to an earlier state`],
  [/^Importer (\S+)$/, (m) => `Fichier ${m[1]} importé`, (m) => `${m[1]} file imported`],
  [/^Import (\S+)$/, (m) => `Fichier ${m[1]} importé`, (m) => `${m[1]} file imported`],
];

/** Phrase de l'action, ou null si le nom n'est pas une opération connue de la Planche. */
export function phraseConnue(nom: string, langue: "fr" | "en"): string | null {
  const l = langue === "en" ? 1 : 0;
  const n = cle(nom);
  const directe = PHRASES.get(n);
  if (directe) return directe[l];
  for (const [re, fr, en] of GABARITS) {
    const m = re.exec(n);
    if (m) return l ? en(m) : fr(m);
  }
  // Chronologie, session partagée : « Annulé : Rectangle. », « Annuler : Rectangle », « Léa : Rectangle ».
  const prefixe = /^(Annulé|Rétabli) : (.+)\.$/.exec(n) ?? /^([^:]{1,120}) : (.+)$/.exec(n);
  const suite = prefixe ? phraseConnue(prefixe[2]!, langue) : null;
  if (!prefixe || suite === null) return null;
  const tete = /^Annul(?:er|é)$/.test(prefixe[1]!) ? ["Annulé", "Undone"][l]! : /^Rétablir?$/.test(prefixe[1]!) ? ["Rétabli", "Redone"][l]! : prefixe[1]!;
  return l ? `${tete}: ${suite}` : `${tete} : ${suite}`;
}
