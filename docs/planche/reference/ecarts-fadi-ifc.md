# Écarts déclarés — IFC structuré (cas 4, lot C4, étape 6)

Maquette : `analyses/catalogue-extensions/cas-4/maquettes/c4-etape-6-ifc.png`. Catalogue : D10-S-001, D10-F14-012,
N-D10-1, D10-R-002, D10-R-006, N-D10-2, D10-F14-124.

## Export
- Écrit pour Fadi, sans bibliothèque (`packages/sandbox-planche-model/src/ifc-structure.ts`) : schémas IFC2X3, IFC4 et
  IFC4X3_ADD2. Fichiers contrôlés localement avec IfcOpenShell 0.9 (`ifcopenshell.validate`, règles EXPRESS comprises) :
  0 erreur dans les trois schémas, pour les classes écrites, puis pour les pièces d'escalier et de rampe
  déclarées à la main (24 fichiers, 22 décembre 2026). Ce contrôle ne tourne pas en CI ; en CI et dans la
  Planche, le fichier émis est relu par Fadi et comparé avant chaque téléchargement (étages, objets, triangles,
  GlobalId, géoréférencement).
- Classes : un IfcBuildingStorey par niveau ; IfcWall pour un mur posé par l'outil Mur ; la classe et le GlobalId d'un
  objet importé d'un IFC structuré, si elle fait partie des 16 classes connues (IfcWall, IfcSlab, IfcBeam, IfcColumn,
  IfcDoor, IfcWindow, IfcRoof, IfcStair, IfcStairFlight, IfcRailing, IfcCovering, IfcPlate, IfcMember, IfcFooting,
  IfcFurnishingElement, IfcBuildingElementProxy), sinon IfcBuildingElementProxy (signalé par le contrôle) ; IfcBuildingElementProxy pour tout
  autre objet. Aucun type prédéfini, jeu de propriétés ni quantité n'est inventé (`NOTDEFINED`). Le nom de type d'un objet importé (ObjectType) est gardé et
  réécrit, avec USERDEFINED seulement si le fichier le portait ; il reste chez l'hôte d'une session partagée. Passé au
  pinceau sur un autre objet, il devient un type saisi, qui part avec le dessin partagé. Une copie d'un objet
  importé reçoit un nouveau GlobalId.
- Pièces d'escalier et de rampe déclarées à la main (IP-4c, 22 décembre 2026) : IfcStairFlight, IfcSlab de type `LANDING`
  (palier), IfcRamp (rampe entière) et IfcRampFlight (une partie d'une rampe). L'objet reste un volume : ni IfcStair ni
  agrégation ne sont créés, contremarches et giron restent vides. Le nom de type va dans `ObjectType` ; un palier garde
  `LANDING`, et en IFC2X3 le type prédéfini d'une volée n'existe pas. Rien n'est proposé d'après le nom de l'objet. Une
  IfcRamp ou une IfcRampFlight importée garde maintenant sa classe au lieu d'être ramenée à IfcBuildingElementProxy.
- Garde-corps et rampes posés par leur outil (FAA-279, 25 décembre 2026) : IfcRailing `GUARDRAIL` et IfcRamp, sans rien
  choisir. Le type prédéfini d'une rampe vient de sa forme en plan (un ou deux tronçons droits, un quart tournant, deux
  quarts tournants du même côté) ; toute autre forme, ou une rampe retouchée, reste `NOTDEFINED`. Une classe choisie à la
  main l'emporte. Une rampe est écrite d'un seul tenant, sans IfcRampFlight.
- Appareils et câbles électriques (FAB-466, 25 décembre 2026) : IfcOutlet, IfcSwitchingDevice, IfcLightFixture, tableau
  (IfcElectricDistributionBoard, IfcDistributionBoard en IFC4X3), IfcJunctionBox et IfcCableSegment ; en IFC2X3, classe
  générale et type (IfcFlowTerminal et IfcOutletType…). Un appareil a sa place et ses valeurs saisies (`Fadi_Electricite`),
  un câble son axe et sa longueur ; **aucun volume**, car ni profondeur ni section ne sont connues. Les circuits les
  regroupent. Un appareil dont le mur a disparu et ses câbles ne sont pas écrits : ils sont comptés. Les ports entre
  appareils et câbles ne sont pas écrits, et l'import IFC de la Planche ne reprend pas ces objets.
- Géométrie en coordonnées du projet, placement absolu : maillage triangulé (IfcTriangulatedFaceSet en IFC4 et IFC4X3,
  faces à IfcPolyLoop dans un IfcShellBasedSurfaceModel en IFC2X3, qui n'a pas de maillage indexé).
- Locaux : un IfcSpace par local (numéro, nom, usage), rattaché à l'étage mesuré, **sans géométrie**.
- Géoréférencement depuis le point de base (E, N, système, nord du quadrillage) et le niveau de référence de la Planche
  (H) : IfcMapConversion et IfcProjectedCRS en IFC4 et IFC4X3 ; en IFC2X3, jeux de propriétés ePset_MapConversion et
  ePset_ProjectedCRS posés sur le site (usage du guide buildingSMART). Sans point de
  base ou sans niveau de référence : export non géoréférencé, signalé.
- Sans point de base (IFC-GEO), la position du site rattaché est projetée dans le système de sa parcelle, avec le facteur
  d'échelle de la projection ; la convergence est retirée une fois du nord vrai saisi. Un nord de 0° sans statut ni
  déclaration du site est « Non évalué » : rien n'est écrit.
- Système vertical : une seule valeur, saisie au ±0,00 et reprise par le point de base, écrite dans IfcProjectedCRS
  (VerticalDatum). Absente, ou deux valeurs en désaccord dans un projet ancien : export non géoréférencé, signalé.
- Statuts de l'altitude et du nord (déclaré, estimé, non précisé) écrits dans le Pset `Fadi_Georeferencement` de l'IfcSite
  et relus ; une valeur estimée ou sans statut n'est jamais présentée comme déclarée.
- Le ±0,00 (valeur, système vertical, statut) et le système du point de base changent en un seul pas d'historique :
  Annuler et Rétablir rendent les deux ensemble. Une altitude sans système déclaré s'affiche « système non évalué » ;
  aucun référentiel (NGF compris) n'est supposé.
- En session partagée, le ±0,00 de l'hôte (altitude, système vertical, statut) est transmis à l'ouverture, puis figé pour
  tous (`sandbox_sessions_dessin.zero`, migration 0131). Une session plus ancienne rend « non transmis », jamais 0. Un
  import IFC ou une fiche de calage n'y change pas le système vertical : la valeur du fichier est écartée et le message le dit.
- Le point de base et l'Emplacement font partie du dessin : les invités les reçoivent, et l'hôte en est prévenu avant
  d'ouvrir. La position d'un site rattaché n'est pas transmise : sans point de base, l'export de l'invité n'est pas
  géoréférencé et le contrôle avant émission le dit.
- Une cote d'altitude posée à la main lit l'altitude de l'Emplacement, enregistrée sans système vertical : elle dit
  toujours « système non évalué », même quand le ±0,00 du projet a un système déclaré.
- IFC2X3 exige un historique (IfcOwnerHistory) : application « Fadi Planche », personne « Non renseigné ».
- `.ifczip` : archive ZIP **stockée** (sans compression : aucune dépendance ajoutée). Fichier reproductible : même
  modèle et même date, mêmes octets.
  Écart accepté par le maître d'ouvrage le 27 novembre 2026 (22 h 41) avec une suite prévue : ajouter plus tard une
  bibliothèque de compression (deflate) pour compresser le `.ifczip` à l'export et remplacer le lecteur maison
  `inflate.ts` ; ce sera une PR distincte, la dépendance et sa licence étant soumises à son accord.
- Contrôle avant émission : constats seulement (géoréférencement, objets sans niveau, niveaux vides, objets non étanches,
  classes ramenées) ; seul un modèle vide bloque l'export. Rien n'est corrigé.

## Import
- Lecture STEP écrite pour Fadi (`ifc-step.ts`) ; `.ifczip` lu (entrées stockées ou compressées, `inflate.ts`).
- Étages en niveaux (nom, altitude ; hauteur = écart avec l'étage suivant, 3 m pour le dernier, à corriger dans le
  panneau Niveaux) ; objets rattachés à leur étage (IfcRelContainedInSpatialStructure, puis décomposition).
- Géométries lues : IfcTriangulatedFaceSet, IfcPolygonalFaceSet, faces à IfcPolyLoop (IfcFacetedBrep, modèles de
  surfaces), IfcExtrudedAreaSolid d'un profil rectangle ou polyligne, IfcMappedItem. Le premier opérande d'un
  IfcBooleanResult est pris tel quel : **les découpes (ouvertures, booléens) ne sont pas calculées**. Les autres
  géométries (CSG, B-rep courbes, profils courbes…) ne sont pas lues : comptées par classe, jamais ignorées en silence.
  Les faces polygonales sont triangulées en éventail (correct pour une face convexe).
- Les ouvertures (IfcOpeningElement) ne sont pas posées comme objets.
- Unité de longueur : celle du projet (mètre et ses préfixes, pied, pouce ou toute unité convertie). Un fichier qui n'en
  donne pas, ou en donne une illisible, n'est jamais lu en mètres d'office : l'écran le dit et demande l'unité, dans
  l'import général, l'import structuré et les références. Rien n'est importé avant le choix ; le rapport d'échange garde
  l'unité choisie. Les locaux d'un tel fichier restent refusés, avec leur motif.
- Les locaux (IfcSpace) deviennent des locaux de la Planche, avec leur contour au sol et leur provenance. Le fichier dit
  avant l'import combien seront créés, et pourquoi un local est refusé ; des sommets confondus à la précision du fichier
  sont réunis. Un local suit son sol déplacé ou tourné ; si la forme change, sa surface est « non évaluée ».
  À l'export, un local importé garde son contour et son `Name` d'origine ; son numéro courant s'écrit dans
  `Pset_SpaceCommon.Reference`, là où l'import le lit.
- Un local importé n'a pas de face dessinée. « Rechercher les locaux » et l'envoi vers Studio le comptent comme les
  autres. Sols et plinthes, revêtements, zones thermiques, visite, plan de vol, présentation, appareils électriques et
  étages éclatés lisent son contour au sol.
- Trame (IfcGrid) : chaque axe devient un guide en ligne et un texte avec son étiquette, posé au début de l'axe.
- Étage d'un objet : contenance et agrégation comptent ensemble, dans n'importe quel ordre du fichier. Si elles mènent à
  des étages différents, l'objet arrive sans étage et l'écran le nomme avec les étages possibles.
- Objets écartés : un numéro défini plusieurs fois ne garde aucune de ses définitions ; ces objets, et ceux sans forme
  dans l'import général, sont listés à l'écran et au rapport.
- Géoréférencement incomplet : sans Est, sans Nord, ou quand le repère du contexte manque, est illisible ou n'est pas
  l'origine du projet, rien n'est posé et l'écran dit « non évalué » avec la raison. Aucune valeur absente ne vaut 0.
- Export général : `IfcSite` part sans latitude, longitude ni altitude. L'écran et le rapport disent si la position n'est
  pas saisie, ou si elle l'est et n'est pas écrite. L'export structuré dit après coup pourquoi il n'est pas géoréférencé.
- Géoréférencement lu (IfcMapConversion ou ePset d'IFC2X3) : posé en point de base sur demande, jamais à la place d'un
  point de base existant ; H n'est pas reporté (le niveau de référence reste celui de la Planche).
- Le fichier reçu est archivé tel quel en base (`sandbox_references_fichiers`, format `ifc` ou `ifczip`) avant la pose.
- La référence verrouillée de l'étape 3 reste le moyen de poser un IFC sans le modifier.
- Escalier décomposé (IfcStair sans corps, agrégeant volées, paliers et supports) : ses pièces sont posées, et chacune garde
  le lien lu. À l'export, l'IfcStair et son agrégation reviennent avec leurs GlobalId si toutes les pièces sont là, de même
  forme, au même étage et déplacées d'un même mouvement. Sinon ils ne sont pas écrits : la pièce et le motif sont dits au
  contrôle avant export. Les valeurs de foulée ne sont gardées que si le fichier les porte et que la volée n'a pas changé.
- Nos escaliers décomposés : contremarches et marches déclarées, contrôlées sur le corps ; hauteur de marche et giron sur la
  foulée mesurés, écrits seulement s'ils sont les mêmes sur toute la volée (à un micromètre), sinon vides avec leur motif.
- Matières peintes : le recto part en couleur (IfcStyledItem, IfcSurfaceStyle) avec le nom, la couleur et la transparence
  enregistrés ; la matière d'une face prime sur celle de son objet. Une face sans matière part sans style. Un objet de
  plusieurs matières a un corps par matière. Un verso d'une autre matière n'est pas écrit : ses faces sont comptées à la
  relecture. La texture ne part pas, et un IFC reçu ne donne pas encore ses couleurs à la Planche.
- Garde-corps et rampes : la relecture dit combien partent sans volume du métré.

## Raccourcis
En deux temps après Ctrl+Maj+Espace : U (IFC structuré), Maj+U (exporter), Maj+K (contrôler), O (import IFC structuré),
Maj+O (importer).
