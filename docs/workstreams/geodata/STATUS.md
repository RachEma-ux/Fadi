# GeoData — Statut

Mis à jour : 2027-01-02 (UTC).
Groupe C (22.12, heure suisse 20:25) : zones OpenStreetMap lues par la Planche et adresse sur la carte, sur main `d9a40c72` ; CI de la PR du groupe C seule preuve, DB-3 en CI.
État relevé après la fusion de la PR #301.
Le relevé SRC-7 complète l’état GeoData V1 après la fusion de la PR #301.

## Recettes qui fournissent leur page : aucune application derrière (02.01.2027)

- **Implémenté, non fusionné** : dix-neuf recettes lancent leur serveur Vite avec `appType: "custom"`, comme `gde-reperes-3d`. Une demande qui
  échappe à l'interception reçoit un refus au lieu de la page de Fadi, qui faisait refaire les modules de Vite en pleine recette.

## Calcul abandonné : rien n'est plus envoyé après le départ (02.01.2027)

- **Implémenté, non fusionné** : quand le navigateur s'en va entre deux requêtes d'un calcul borné, l'annulation en base restait sans effet et le
  calcul continuait, au plus jusqu'à son délai de 10 s, compte occupé. La requête suivante n'est plus envoyée (`calcul-borne.ts`).
- **Vérifié** : essai `calcul-borne` et scénario sur PostgreSQL (`geodata-producteurs-bati`), rouges avant le correctif ; le scénario est à jouer
  sous DB-3 par la CI. Rien n'était enregistré à tort.

## Collections, emprises et saisies gardées (1.01.2027)

En PR, non fusionné. Collection : dossier avec l'image de chaque carte, précision de position, lecture au téléphone.
Jeux et collections : partage nommé ; emprise d'une version publiée déclarée. Panneaux : la saisie se retrouve au retour.
**Vérifié localement** : types, constructions, essais des écrans et du modèle, recettes `emprise-couverte`,
`partager-jeu-collection`, `partager-carte`, `geodata-collection-telephone` et `saisies-gardees-ecrans`.
**Non joué** : essais sur base attestée (DB-3), à la CI.

## Groupe 6 · Colorgram et lectures OpenStreetMap (26.12.2026)

Intégration locale sur la tête de #965. E34 ajoute la végétation et l’eau à la carte et à la légende.
La migration 0188 élargit les deux contraintes de couche. E76 et E34 utilisent une seule garde par bloc.
Une reconnexion peut avancer un essai, sans dépasser quatre lectures. Un autre bloc a son propre compteur.
La lecture explicite du bloc privé exige toujours un geste. Les tests ciblés et les six cas du banc Chromium
avec transport simulé passent. La recette complète avec base jetable reste à vérifier en CI.

## État

**Vérifié et fusionné dans `main`** : GeoData V1 (ADR-GEODATA-02, Issue #299), PR #301 fusionnée le 25 octobre 2026 (`1d92920`), CI entièrement verte sur `1d7798e`. **Non accepté** en production : la mise en production reste la Release du maître d'ouvrage.

## Faits vérifiés

- **Garde-fous de la base et des limites, E35 (25 décembre 2026)** — le contenu d'une version publiée ou retirée ne
  s'efface plus par une commande directe (migration 0189) ; projet, compte, version privée et préparation se suppriment
  comme avant. Un contour de 10 000 points passe par toutes les routes. L'emprise publiée se relit. Un diagramme refusé
  nomme le champ fautif. **Vérifié** sur base PostGIS jetable. **Non joué ici** : DB-3 (CI).
- **Premiers champs réels, E57 (25 décembre 2026)** — trois champs se posent sur la carte avec leur unité, leur période,
  leur niveau et une légende commune à Studio 05 ; toucher lit la valeur, hors couverture : « non évalué ». Une estimation
  datée s'anime mois par mois, sans image calculée entre deux mois ; le vent, une seule moyenne, ne s'anime pas. Recettes
  `geodata` (un seul contrôle rouge le 1er janvier 2027, le libellé attendu du bilan, corrigé depuis ; les autres verts) et
  `studio05-environnement` vertes en local ; suite `geodata-champs` verte sur base jetable. Un champ se charge seulement
  quand la version citée de sa source est publiée : sur la base d'essai, deux se posent et la pluie annuelle est refusée
  avec son motif. **Non joué ici** : DB-3 (CI).

- **E70 et GWS-510 (26 décembre 2026), en PR, non fusionnés** : relief publié et catalogue vérifié (E70, GWS-308 : recette des huit
  territoires, hors CI, terrain haute résolution et repli mondial encore à jouer sur une base peuplée), connecteurs
  essayés sur demande (GWS-510), dans la troisième PR groupée #964. Vérifié en local : typecheck web et API à 0,
  `npm run test:scripts` vert ; `geodata-terrain-services.test.ts` et `geodata-terrain-fond-mondial.test.ts` demandent la
  base de test et ne tournent qu'en CI. CI de #964 : fait foi.
- **Vue 3D du diagramme : lignes, points de fuite, caméra du fichier, GEO-099, GEO-100, GEO-110 (25 décembre 2026)** — voies et
  cours d'eau dessinés en 3D, d'une largeur constante à l'écran qui ne dit rien de leur largeur réelle ; vues à un et deux
  points de fuite, œil toujours devant le diagramme, à une hauteur saisie et jamais proposée comme réelle ; la vue
  s'enregistre avec le diagramme et se rouvre à l'identique ; le fichier GLB porte sa caméra. **Limite** : glTF ne décrit pas
  un cadrage décalé, l'image du fichier est donc élargie, jamais coupée. **Vérifié localement** : modèle, serveur, écran,
  recettes `gde-points-de-fuite`, `gde-axonometrie`, `gde-glb` et `geodata-source-diagramme-3d`. **Non joué ici** : DB-3 (CI).

- **Ligne d'horizon depuis un point, GEO-082 (25 décembre 2026)** — par direction, l'obstacle qui monte le plus haut, un
  volume haut derrière un bas compris ; export CSV avec provenance et référence verticale. Une hauteur absente rend la ligne
  « non évaluée », à l'écran comme dans le fichier. **Vérifié localement** : cas calculé à la main, recette `geodata-terrain`.

- **Contexte du site, PLA-480 à 487, 491, 502, 506 (25 décembre 2026)** — neuf fiches du catalogue thématique : voirie,
  hiérarchie routière et usages des bâtiments (mailles OpenStreetMap déjà lues par l'espace, sinon couche publiée qui couvre la
  zone) ; équipements, hydrographie, activités et contraintes (sources rattachées au registre) ; isochrones et accessibilité,
  calculées seulement à la demande sur un réseau publié, sans valeur proposée. Zéro n'est écrit que si une source déclare couvrir
  toute la zone. Les contraintes ne sont pas réglementaires. **Vérifié localement** : recette `geodata-contexte-site`.
  **Non fait** : lecture OpenStreetMap de l'eau et de la végétation (lot voisin).
- **E58, registre des sources (25 décembre 2026)** : 48 références sans page de licence reprises (19 licences lues, 18 pages sans
  condition publiée, 11 pages illisibles), millésime cité pour 35 références, « non évalué » ou « non affiché » ailleurs.
  Aucune autorisation d'exploitation, aucun verdict V01 changé. [Détail](source-universelle/E58/QUALIFICATION.md).
- **Soleil et irradiation du site, STU-071 et PLA-113 (25 décembre 2026)** — la fiche « ensoleillement » du catalogue
  thématique lit l'irradiation mensuelle de NASA POWER (maille de 1°, moyenne 2001–2020, CC BY 4.0) et calcule, en un point
  intérieur à la zone, les heures de soleil et l'irradiation directe perdue derrière le relief publié. La position du soleil est celle de
  `core-geometry/soleil.ts`, seul calcul employé. Un relief absent, troué ou lu sur moins de 1 km donne « non évalué » ; le
  diffus caché, les bâtiments et la végétation ne sont pas comptés, et la fiche le dit. **Vérifié localement** : recette
  `geodata-soleil-site`. **Non joué ici** : DB-3 (CI).

- **Relief relié à une donnée : 3D et Profil de Source, SRC-166, 168, 169, 173, 175, C05-222, PLA-110 (25 décembre 2026)** — le
  responsable de publication relie une couche publiée à un relief publié, avec un motif (migration 0184) ; rien n'est déduit.
  Le lien est réévalué à chaque lecture et se ferme seul, avec sa raison. Il ouvre la 3D et le Profil de l'onglet Source sur
  la zone commune. `POST /terrain/surface` rend un reçu de cellules natives (40 000 points au plus, une cellule sans valeur
  reste absente). Couleur, hauteurs, caméra et thèmes ne relisent ni ne remaillent rien (compteur). `POST /terrain/contexte`
  relit les relevés archivés et nomme chaque objet non posé ; un volume sans cote ne s'élève pas. Sans WebGL2, un repli écrit
  garde la description du relief. **Vérifié sur relief synthétique** : aucun témoin réel n'est admis (E3 ouvert).
  **Non joué ici** : DB-3 (CI).
- **Occupation du sol à 10 m autour d'une zone (25 décembre 2026)** — la fiche E17 lit les tuiles d'origine ESA WorldCover
  2021 par fenêtre, à travers `terrain-distant` (liste fermée, budget, cache existants), avec licence, millésime, tuiles,
  empreinte et nombre de cellules. L'édition publiée garde les droits et la légende. Source muette : « non évalué », sans
  repli. **Vérifié localement** : vraie source et base jetable, voir HANDOFF. **Non joué ici** : DB-3 et recettes (CI).

- **Droit « calcul » sur la valeur d'une grille, GWS-439 (25 décembre 2026)** — la valeur au point d'une couche raster n'est
  lue que si les droits de sa version autorisent le calcul (option A de TER-D15). La couche reste affichée, et sa valeur est
  « non évaluée » avec ce motif, jamais confondue avec une cellule vide. Toutes les fiches de grilles livrées déclarent ce
  droit. La date de revue des droits des prix (X-143) était déjà contrôlée partout par `SOURCE_PRIX_SERVIE`. **Non joué
  ici** : DB-3 (CI).

- **Fond mondial : export, comparaison, courbes, lecture sans copie (GWS-448, 421, 450, 449, 517 ; 25 décembre 2026)** — une
  zone du fond mondial s'exporte quand sa fiche le permet, avec l'attribution et la version dans le fichier. Deux jeux du
  même produit, dont deux versions mondiales, se comparent sur une même grille. Les courbes traversent les dalles d'une seule
  ligne, et la légende dit où elles s'interrompent. Un plan distant sans copie n'est exécuté que si le service l'applique. Le travailleur le relit à
  chaque passage et signale une fiche qui n'est plus lue ainsi.
  **Vérifié localement** : voir HANDOFF. **Non joué ici** : DB-3 (CI). **Reste** : en préproduction, la variable de lecture
  sans copie attend l'installation du nouveau script `fadi-preprod`.

- **Exporter ce terrain, GWS-409 (25 décembre 2026)** — le relief affiché s'exporte en GeoTIFF ou en courbes de niveau
  (GeoJSON, DXF), sur la vue ou sur le rectangle de la zone d'étude, ramené à l'emprise du relief. Trop grande, l'emprise
  rend le bouton inactif et le motif donne la limite de ce relief. Chacun retrouve ses exports des 48 dernières heures,
  avec leur rectangle, leur taille et leur échéance ; un échec dit quoi changer, jamais un message technique. Les droits
  sont relus à la demande, à la préparation et au téléchargement. Une référence verticale inconnue s'écrit « non
  précisée ». Le fond mondial lu à la demande suit la
  même règle depuis GWS-448. **Vérifié localement** : voir HANDOFF. **Non joué ici** :
  DB-3 (CI).
- **Matrice V01, vingt-cinq lignes essayées (25 décembre 2026)** — un essai par ligne sur le critère écrit. Douze lignes
  passent « recettée », treize restent partielles avec ce qui manque ([note](V01-CLOTURE.md)). **Vérifié localement** :
  essais des modèles et de l'export 3D, recette `geodata-archimap` sur serveur et base réels. **Non joué ici** : DB-3 (CI).
  Quatre d'entre elles (D03, D04, V02, X06) le doivent à une fonction arrivée le même jour ; la parité avec ArchiMap reste non évaluée.

- **Matrice V01, vingt-cinq lignes essayées (25 décembre 2026)** — un essai par ligne sur le critère écrit. Huit lignes
  passent « recettée », dix-sept restent partielles avec ce qui manque ([note](V01-CLOTURE.md)). **Vérifié localement** :
  essais des modèles et de l'export 3D, recette `geodata-archimap` sur serveur et base réels. **Non joué ici** : DB-3 (CI).
  Aucune fonction n'est ajoutée ; la parité avec ArchiMap reste non évaluée.

- **Jeu de contexte borné par une zone, GEO-479 (25 décembre 2026)** — un jeu mis à disposition peut être borné par une zone
  du compte. Son rectangle est mesuré au serveur ; une zone plus grande que le gabarit est refusée avec sa mesure, jamais
  réduite. Le contour est copié dans le jeu : une zone modifiée ensuite est signalée et ne change le jeu que par le geste
  « Reprendre le contour de la zone ». Studio 05 lit seulement que le jeu est borné par une zone, ni son nom ni son
  contour. **Vérifié localement** : voir HANDOFF. **Non joué ici** : DB-3 (CI). **Limite** : une étude Studio 05 qui porte
  cette mention n'est pas relue par une version antérieure du code.

- **Comparaison MNT et MNS, GEO-245 (25 décembre 2026)** — la hauteur au-dessus du sol est l'écart entre deux versions
  publiées, calculé à la lecture. Deux références verticales différentes ou non déclarées ne donnent aucune hauteur : rien
  n'est converti. Une altitude absente rend la hauteur « non évaluée » ; un MNS sous le MNT est gardé, compté et montré à
  part ; une vue trop grande demande de zoomer, jamais un pas plus grossier. Une hauteur n'est jamais appelée bâtiment.
  « Contours » s'appelle « Courbes de niveau ». **Vérifié localement** : modèle, écran, service sur un relief synthétique,
  recette `geodata-terrain`. **Non joué ici** : DB-3 (CI).

- **Fabrication depuis GeoData, G21-a et G21-b (25 décembre 2026)** — la Planche imprime en 3D le relief d'un site
  (épaisseur de socle saisie, sans valeur par défaut ; un relief à lacunes est refusé avec leur nombre) et prépare la
  découpe laser des contours d'une couche, en SVG et DXF avec attribution. Les droits d'export et de téléchargement sont
  relus au serveur. **Vérifié localement** : essais du modèle, de la Planche et des contrats. **Non joué ici** : DB-3 (CI).

- **Zone par forme, place d'un site et relief en strates, E65 (25 décembre 2026)** — une zone d'étude saisie en cercle ou en
  rectangle garde son rayon ou ses côtés (`geodata_zones.forme`, migrations 0193 et 0195) ; le contour se voit sur la carte avant la
  création. Un contour changé sans sa forme efface la forme, y compris depuis une version antérieure du code. Chaque site du
  compte dit sa place par rapport aux zones du compte : dedans, en partie hors avec sa part, hors avec la distance ; c'est
  une information, un site hors zone reste utilisable. La Planche découpe le relief d'un document K1 en strates : épaisseur
  de matière et trait laser saisis, sans valeur proposée ; traits décalés d'un demi-trait hors de la pièce, place de la
  strate suivante gravée. Contours et strates s'exportent en SVG, DXF et 3DM (rhino3dm 9.2.0, licence MIT dans
  `apps/web/public/licences/`, chargée seulement à l'export). **Vérifié localement** : modèles, raccord, recettes
  `geodata-zone-forme`, `planche-decoupe-laser` et `planche-impression-relief`. **Non joué ici** : DB-3 (CI).
  **Limites** : SKP reste absent, format fermé ; seules les pièces entièrement étroites sont comptées ; une pièce étroite
  est dite, jamais refusée ni retirée. À la repose, le trait est refusé s'il modifie le nombre de pièces ou de trous.
  Les exécutions ci-dessus datent du lot source. Les témoins de bord et la recette complète restent à jouer sur la nouvelle tête.

- **« Publication des versions », rôles, sources, qualité déclarée et registre d'essai (25 décembre 2026)** — un seul écran
  publie et retire couches et reliefs, en sections pliées : contrôles manquants d'une couche, emprise déclarée, avis quand
  elle ne touche pas la couche, puis effet, motif écrit et confirmation ; la version est relue avant d'être publiée
  (`409 version_modifiee` : la confirmation se ferme et les contrôles sont relus) et le rôle est relu dans la transaction de chaque geste. Deux autres écrans donnent les rôles et
  activent les sources d'acquisition ; perdre le dernier administrateur demande une confirmation. Le contour déclaré n'est servi à personne,
  sa phrase l'est à tous. La fiche de donnée montre la précision que la source déclare, sinon « Non évalué » avec sa raison ;
  aucune qualité n'est calculée. Les essais de prix utilisent un registre d'essai sans échéance ; un contrôle avertit
  21 jours avant l'échéance réelle, sans bloquer (`scripts/geodata/echeances-revue.mjs`). Colorgram et volet ne sont
  jamais ouverts ensemble. **Vérifié localement** : essais GeoData de l'API et du web, recettes `geodata`,
  `geodata-versions` et `geodata-source-qualification` sur base jetable. **Non joué ici** : suites DB-3 (CI).

- **Crédit du relief dans les exports, éléments non proposés à Studio 05 (25 décembre 2026)** — le crédit du terrain du
  site suit le relief éclaté ou regroupé et s'écrit dans l'IFC (`Fadi_CreditsRelief`, sur le site et sur
  l'objet qui le montre : un réimport le retrouve), le DXF, l'OBJ, le plan SVG et la visionneuse hors ligne. Le STL le met
  dans son en-tête s'il tient en 80 octets, sinon l'écran le montre et le rapport joint le contient. En session partagée,
  la mise en garde « vient du site » part toujours, le crédit avec l'emplacement seulement ;
  sinon l'invité et ses exports portent « Crédit du relief : à demander à l'hôte de la session. »,
  dans la langue de l'interface. Un relief copié, groupé ou éclaté par l'invité retrouve les crédits de l'hôte à son retour ;
  un import IFC dit combien de crédits au-delà de vingt par objet il ne reprend pas. Une
  Planche chargée avant ce lot garde le crédit court qu'elle avait enregistré. « Scénarios de site » compte, par motif, les
  éléments de la source qui ne sont pas des segments pris en charge. Recette `studio05-scenarios` jouée en navigateur ;
  DB-3 laissée à la CI.

- **« Que sait-on d'ici ? », relief absent et environnement du lieu (22 décembre 2026)** — le volet s'ouvre en sections
  pliées ; un relief absent dit pourquoi : hors de l'emprise, sans donnée, ou interdit de calcul (droits de la version) ;
  l'environnement et la population d'un point se lisent sans allumer de grille, et une grille publiée n'est décompressée
  qu'une fois (12 au plus en mémoire, partagées avec les tuiles) ; une lecture qui échoue ne retire que sa rubrique, avec
  cette raison. L'échec d'un plan d'acquisition donne une raison
  choisie dans une liste fermée (quota, durée, fournisseur, stockage, base, réponse invalide) ; un doute reste « non
  précisé ». Un seul calcul du soleil, celui de `core-geometry`. **Vérifié localement** : tests unitaires touchés, tsc API
  et web, recettes du navigateur sur base jetable. **Non joué ici** : suites DB-3 (CI).

- **GDE-L06, vue 3D préparée depuis l'écran (22 décembre 2026)** — chaque préparation enregistre une carte neuve ; la
  carte d'un diagramme publié refuse toute modification (`409 carte_figee` : contenu, nom, archivage), quel que soit
  l'écran. Réponse perdue : « Résultat inconnu », liste relue, puis même demande renvoyée avec la même clé
  (`Idempotency-Key`, sans migration) ; ni doublon, ni conflit avec soi ; ouvrir un
  autre diagramme ou un nouveau brouillon oublie la demande perdue, qui ne sert jamais à un autre diagramme. **Vérifié localement** : `gde-p118` sur base
  jetable, essais « L06 publication figée » et « L06 réponse perdue » rouges sur eaaae595 et verts ensuite ; scénarios
  des diagrammes sur PostgreSQL ; recettes des diagrammes. **Non joué ici** : suites DB-3 (CI). Limite : si le nom change
  entre deux essais, la carte du premier essai reste dans la liste des cartes.

- **Unités du site de projet (22 décembre 2026)** — une parcelle sans unité, ou en pieds, n'est plus lue en mètres
  (série de Codex E, #825) ; refus nommé à l'import, « non évaluée » à la lecture de l'historique. **Vérifié
  localement** : tsc web et API 0 ; recettes `sites-projet-unites`, `sites-projet`. **Non joué ici** : suites DB-3 (CI) ;
  nombre de sites historiques concernés en préproduction, « non évalué ».

- **Couverture d'une analyse (22 décembre 2026)** — méthode `geodata-analyse-superficie` version 2, en une passe : le vide
  sur sa propre géométrie, la superposition par la somme des unités moins leur union (`superficie-zone.ts`) ; un pavage
  exact donne 0 et 0. Dix secondes au plus pour l'ensemble, un calcul à la fois par compte et trois en tout, arrêté au départ du navigateur
  (`calcul-borne.ts`) ; au-delà, « non évaluée » avec son motif. Un résultat de version 1 reste tel quel, dit « Méthode 1 »
  et à recalculer. **Vérifié localement** : 19 cas identiques au calcul exact précédent (écart relatif au plus 5e-6, sur
  100 km), recette `geodata-couverture-analyse`. **Non joué ici** : suites DB-3 (CI).

- **Mentions des licences du relief (22 décembre 2026)** — textes 6(b) et 6(c) de Copernicus DEM GLO-90 et GLO-30, crédit
  CC BY 4.0 de GEDTM30 avec « données modifiées » : fiches `docs/geodata/sources/licences/`, appliquées à la lecture
  (`mentions-licence.ts`), versions publiées inchangées ; carte, exports, terrain, Studio 05 et 06, images, feuilles, GLB
  et présentation de la Planche. **Limites** : un relief déjà posé dans une Planche garde son crédit enregistré ; terrain
  éclaté sans crédit ; IFC et DXF de la Planche non couverts.

- **Orientation du terrain, GEO-242 (25 décembre 2026)** : branche `claude/project-thread-mubwy4-orientation`, posée sur `-ecrans`. Le volet
  Terrain a une couche de plus : direction de la descente en huit secteurs nommés, depuis le nord géographique, calculée
  sur la grille d'altitude à la lecture (une version déjà publiée l'a sans nouveau traitement, fond mondial compris). Une
  pente nulle n'a pas d'orientation ; le seuil de pente se saisit, il est vide au départ et l'écran le dit. Au point, le
  secteur, l'azimut et la pente accompagnent l'altitude ; près d'un bord ou d'un trou, l'orientation est « non évaluée ».
  **Vérifié localement** : calcul contre des plans connus, service réel sur base jetable. DB-3 en CI seulement.

- **Écrans GeoData (25 décembre 2026)** : branche `claude/project-thread-mubwy4-ecrans`, posée sur `-defauts`. L'altitude
  d'un emplacement peut porter sa source et son statut (déclarée ou estimée), deux informations facultatives : un
  emplacement ancien reste « non précisé », une altitude effacée les emporte, un nord
  laissé vide est « non précisé » (migration 0157). Rechercher des coordonnées
  cadre la carte au zoom 17 ; les repères de pli sont des icônes ; une couche visible en contours seuls le dit.
  Limite : la Planche qui ouvre un emplacement n'en reçoit pas encore la source ni le statut. DB-3 en CI seulement.

- **Défauts des diagrammes et des listes (25 décembre 2026)** : branche `claude/project-thread-mubwy4-defauts`, posée sur
  `-garde` (96eae096a). Un diagramme d'une autre zone que celle de l'étude est refusé au gel et à la relecture ; au-delà
  de 500 zones, la réponse et les écrans le disent ; un objet à segment de plus de 10° hors de la fenêtre de découpage
  est compté et annoncé ; un artefact vide est refusé comme preuve incohérente. Suites DB-3 en CI seulement.

- **Garde des sources (22 décembre 2026)** : branche `claude/project-thread-mubwy4-garde`, posée sur la suite GeoData. Une
  coordonnée vide est refusée en 400 ; la revue des droits d'une source de prix (`SOURCE_PRIX_SERVIE`, `acces.ts`) vaut
  pour la carte, le catalogue, les agrégats, les cellules, la comparaison et les exports. Échéance actuelle du registre :
  31 janvier 2027 ; elle ne se repousse qu'après relecture des conditions publiées. Suites DB-3 en CI seulement.
- **Reprise du stock G14, V03, G22, K1-R, V02 (22 décembre 2026)** — visibilité au point ; Atelier ouvert sans le modèle
  de la Planche (contrôle au build) ; rapport territorial privé ; site et relief raccordés à la Planche et à l'Atelier ;
  site d'une étude Studio (migration 0140, table `studio_etudes_sites`). **Vérifié localement** : tsc web et API 0 ; tests
  web GeoData, i18n et liens Studio ; tests API de position, contrats et droits Studio 215/215 ; recettes
  `geodata-terrain`, `geodata-g22-rapport`, `k1-raccord`, `planche-terrain`, `studio05-terrain`, `a10-terrain-scenes`,
  `v02-chaine-site`. **Non joué ici** : suites DB-3 (CI).

- **Recette native du Colorgram en CI (25 décembre 2026)** — GWS-552 : la tranche `geodata` joue les essais du modèle, de la
  portée et des réponses, puis la carte réelle sur un Vite que la recette lance elle-même. X-132 : elle compte les tuiles
  du fond image et échoue si aucune n'est servie. **Vérifié localement** : 31 essais, recette verte (4 tuiles), et rouge
  quand l'adresse des tuiles est fausse. **Non joué** : `prototype.playwright.mjs`, dont la maquette HTML d'origine n'est
  pas dans le dépôt.

- **Travailleur des acquisitions et fiches de connecteur (25 décembre 2026)** — GWS-516 : commande serveur
  `terrain acquisitions` (`--continu`, `--arreter`, `--etat`), relance au déploiement, place rendue à l'arrêt.
  PLA-094 : transport et préparation des fiches de connecteur raccordés au travailleur. **Vérifié localement** : essais des
  scripts de préproduction 315 et 99 ; essais sans base des acquisitions 40 ; chaîne complète (activation, plan,
  exécution, version en préparation, reprise) sur une base jetable avec une donnée synthétique. **Non joué ici** : suite
  DB-3 (CI) et lancement sur le serveur. Aucune fiche livrée ne porte encore de connecteur.

- **T12, retouches du visa et C3 (22 décembre 2026)** — nombres au format de la langue (« 1 000 » / « 1,000 »,
  `traduire.ts`), aucun identifiant brut à l'écran, Retenus empilés, sections pliées. **Vérifié localement** : tsc web et
  modèle 0, vitest web 2 817 ; recettes `planche-contexte-jeu`, 12 recettes Planche C3 / contexte, `studio06-cadrer`,
  `studio-quantites`, `geodata-source-retenues` vertes (essai sur base locale). **Non joué ici** : suites DB-3 (CI).

- **T12-2, jeux de contexte et gabarits côté serveur (22 décembre 2026)** — migration 0127 (`geodata_gabarits_contexte`,
  `geodata_jeux_contexte`, `geodata_jeux_contexte_couches`, contraintes nommées, identifiants UUIDv7, jeu supprimé avec son espace ; à la suppression d'un site privé, un déclencheur efface en base le centre des jeux d'origine « site », qui restent avec leurs couches) ; routes
  `GET /couches/:id/objets-emprise/compte` (compte arrêté à la limite plus un, filtre par propriété exposée, couche
  OpenStreetMap comptée depuis le cache sans fournisseur, maille non lue « non évaluée »), `/contexte/gabarits`
  (écriture réservée à la capacité `gerer-gabarits-contexte`) et `/contexte/jeux` (409 sur révision ; chaque couche
  contrôlée par la même lecture que `objets-emprise`, refus = même 404 ; site privé noté, centre rendu au seul
  propriétaire). Choix provisoires : [T12-DECISION-CHOIX](T12-DECISION-CHOIX.md). **Vérifié localement** : tsc API 0,
  tests sans base 9/9 (`jeux-contexte.test.ts`). **Non joué ici** : contraintes, cascades et 409 en base jetable (DB-3, CI).

- **GEO-OSM, voirie et bâti OpenStreetMap lus à l'emprise (22 décembre 2026)** — mailles fixes de 0,01°, bloc anonymisé
  de 3 × 3 mailles, cache en base (migration 0126 : `geodata_osm_mailles`, `geodata_osm_requetes`), route
  `GET /osm/:couche/mailles`, couches servies à `objets-emprise` (409 nommant chaque maille non évaluée). Fournisseur réglé
  par l'environnement, sans valeur par défaut ; réglage du serveur après fusion et accord du coordinateur.
  [GEO-OSM](GEO-OSM.md). **Vérifié localement** : tsc modèle / API / web 0, tests modèle 603, API sans base 1 619,
  web 2 726. **Non joué ici** : suites DB-3 (CI seulement).

- **F09.9, lecture des objets exacts d'une emprise (21 décembre 2026)** — route en lecture seule
  `GET /couches/:id/objets-emprise?version=&bbox=` : géométrie exacte (GeoJSON, sept décimales, ni découpe ni
  simplification), source, licence et attribution de la version. Couche consultable, version publiée attendue, droits
  consultation **et** export, et capacité `prix-exporter` si la source est une source de prix ; un refus rend le
  même 404 que l'absence ; emprise bornée à 0,02° ; au-delà de 5 000
  objets, 413 sans objet. Aucune écriture, aucune migration, aucun contexte de projet. Écart déclaré à la règle
  « aucun code GeoData modifié » (visa du plan F09.9). **Vérifié localement** : validation sans base 3/3, tsc api.
  **Tranche bâti (22 décembre 2026)** : la route rend aussi les propriétés **exposées** par la couche (valeurs
  scalaires telles quelles), dont `height` et `building:levels` d'une couche bâtie OSM ; témoin pur 2/2 et témoin
  base jetable ajouté au scénario « F09.9 ».
  **Non joué ici** : scénario base jetable de la suite des diagrammes (DB-3). [Écarts](../../planche/reference/ecarts-fadi-contexte-emplacement.md)

- **GL-OSM P.118 (lot, R et R2), livré ici (21 décembre 2026)** — connecteur de voirie OpenStreetMap autour de
  P.118 (la couche se génère depuis l'archive de référence, elle n'est pas versionnée). Le manifeste normalisé `/2`
  attesté par le GeoJSON fournit la mention exacte du CRS de la parcelle et, lorsqu'elles y figurent, les métadonnées
  Overture ; il détermine les pièces attendues à la publication. Le contrôle est commun à la CLI et à l'API : un
  inventaire incomplet ou divergent laisse la version en préparation avec un motif de refus. Le bâti n'est jamais
  couvert par ce lot : absent de la source sur l'emprise à la base du 21 décembre, ou déclaré présent hors périmètre
  si une base ultérieure en contient, sans bloquer la voirie. **Vérifié sur base jetable (fil d'origine)** : refus
  d'écrasement, refus de publication par la CLI et l'API pour une pièce retirée ou des octets divergents, puis
  publication après réarchivage des octets attestés. **Vérifié en relecture** : tests du connecteur 25/25, archives
  29/29. [Guide](OSM-P118-CONTEXTE.md), mandats [R](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7898853551)
  et [R2](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7900312236).

- **V01, validation de la parité ArchiMap (20 décembre 2026)** — **Implémenté (contrôle documentaire)** sur
  `main@cc22d74c` : [matrice de clôture](V01-MATRICE-CLOTURE.tsv) des 140 exigences G01 et [note](V01-CLOTURE.md).
  5 lignes recettées par un test vert (A02, A11, C02, T02, T05), 135 en blocage qualifié sur une liste fermée de
  motifs ; aucun taux de parité ; parité ArchiMap **non évaluée** (INT-10). Garde `v01-matrice.test.mjs` raccordée à
  `test:scripts`. **Vérifié localement** : typecheck, Vitest geodata-model 482/482, web GeoData 318/318.
  **Non vérifié localement** : 14 fichiers API sur base (refusés hors cible), recettes Chromium. **V01 reste ouvert.**

- **Design Source V4.2, SRC-4e (20 décembre 2026)** — **Blocage qualifié, documentation seule** : [fiche](source-v4/SRC-4E-BLOCAGE.md) du contrat surfacique du mode 3D de Source. Aucun changement de produit.
- **Design Source V4.2, SRC-6b (20 décembre 2026)** — **Documenté** : cahier d'essais relu sur `main` à `465f026c`
  (base courante, préconditions et attendu par scénario, mappage du point HCP corrigé après SRC-6c : `.` livré en
  `indisponible` au niveau communal, `NOT VALID` sans réécriture des éditions déjà publiées).
  **Vérifié localement** : huit SHA-256 du dossier SRC-6a et comptages du CSV HCP rejoués et concordants ; garde
  `scripts/validation/src-6b-essais.test.mjs` (5 tests) et `npm run test:scripts` verts. **Non joué** : les quatre
  scénarios, faute de banc autorisé et de porte Q. [Cahier](source-v4/ESSAIS.md)

- **G25, contrat GeoData → Studio (20 décembre 2026)** — **Corrigé** : `geodata.reference-site/2` désignait deux
  contrats. La référence d'étude Studio 05 (persistée) le garde ; l'enveloppe G25, ni produite ni stockée, passe à
  `geodata.enveloppe-site/1`. Garde `formats-contrats.test.ts` (un module par format). **Vérifié localement** : vitest
  geodata-model 485/485, web contrats-projet et analyse-sites 64/64, tsc geodata-model, api, web. **Non vérifié** :
  suite DB-3 `analyse-sites-etudes.test.ts`. K1 à aligner à l'intégration. [Fiche](G25-CONTRAT-SITE.md)
- **SRC-7-R2 (20 décembre 2026).** Vérifié sur `3afd8128`. FR et EN passent sur la cible SRC-4c intégrée et sur le socle sans SHA déclaré. Le socle avec ce SHA échoue dans les deux profils. L’enfant `aria-hidden` fait échouer le contrôle de la description accessible en EN. Portes R, N et Q en attente. [Contre-épreuves SRC-7-R2](source-v4/RECETTE.md#src-7-r2--description-accessible-et-cible-native-déclarée)

- **SRC-7-R (20 décembre 2026).** Le contrôle intact passe 2/2 sur `3f07d4fa`. Quatre défauts injectés rendent la recette rouge pour l’identité du canevas, l’état WebGL, le motif ARIA et le corps HTTP tardif. Rejeu compatible SRC-4c natif sur `bfc6179d`, FR et EN 2/2. Portes R, N et Q en attente. [Contre-épreuves SRC-7-R](source-v4/RECETTE.md#src-7-r--contre-épreuves-des-quatre-défauts-signalés)

- **Design Source V4.2, SRC-7 (20 décembre 2026).** La recette de bout en bout, son étape CI et la matrice des 29 critères sont livrées pour revue sur `claude/project-thread-38ykf3-src-7`. Base `cc22d74c`, cycle local sur `91f9b22d`. Build, typecheck et recette FR/EN 2/2 verts sur le banc synthétique. Suite racine rouge (20 échecs exécutés, 48 suites DB-3 hors cible). Les portes R, N et Q restent en attente. SRC-4c absent de la base est couvert par un témoin comparatif R4 distinct. [Recette et résultats](source-v4/RECETTE.md) · [Coordination](https://github.com/RachEma-ux/Fadi/issues/847)

- **Design Source V4.2, SRC-5b (20 décembre 2026)** — **Implémenté** : routes des retenues montées, bloc 3 et bloc 4
  raccordés au panneau Source, mode Carte sur la composition de rendu, Tableau natif, raccord SU-5 par la fiche.
  **Vérifié localement** : typecheck web et API, tests web GeoData 253/253, recettes `geodata-source-retenues`
  (retenir, relire, Tableau, Carte, déplacement sans écriture, retrait, anglais), `geodata-source-axes`,
  `geodata-source-qualification` (4 cas, 0 erreur) et `geodata-source-contexte` (4 cas) vertes sur base neuve.
  **Non vérifié localement** : suite DB-3 `geodata-source-retenues.test.ts` (refusée hors cible attestée, jouée en CI) ;
  préproduction.

- **Design Source V4.2, PR-S5 (20 décembre 2026)** — **Implémenté (socle)** : SRC-4a (bloc et stockage des retenues,
  migration 0064), SRC-4b (composants Carte et Tableau), cadrage de SRC-5 (raccord SU-5) ; motifs à 390 px et
  traductions des blocs (contre-revue).
  **Vérifié localement** : typecheck racine après report de main `b4e2e1dc` ; `db:migrate` applique 0064 sur une base
  déjà migrée jusqu'à 0063 ; `migrations.test.ts` 13/13. **Non vérifié** : suites DB-3 (CI attestée), raccord des
  fiches et montage Source complet (à venir), préproduction. PR-S4 (#826, SRC-3a/3b, migrations 0062/0063) fusionnée.

- **Design Source V4.2, PR-S3 (19 décembre 2026)** — **Implémenté** : bloc 2 « Qualification » (fiches donnée et
  fournisseur, pistes comparées, droits par usage), 37 traductions. **Vérifié localement** : vitest GeoData et i18n
  30 fichiers / 198 tests, recettes `geodata-source-qualification` (116 contrôles par passe, 0 erreur),
  `geodata-source-axes` et `geodata.mjs` (380 contrôles). Audit SRC-0a : [`source-v4/AUDIT.md`](source-v4/AUDIT.md).
  **Non vérifié** : suites DB-3 (CI attestée), préproduction.

- **Source #687, PR #790 (9 décembre 2026)** — **Implémenté** : navigation, guide contextuel, globe sur le moteur
  existant, regroupements documentaires, liens vers le registre et les versions, catalogue fournisseurs et réglages
  isolés. Import local de 13 entrées, 109 références, 15 référentiels et 141 correspondances de disponibilité.
  **Vérifié localement** : écritures concurrentes HTTP 200/409, persistance, suspension, sélection vide, refus HTTP
  403 et isolation d’espace sur PostGIS jetable. Chromium a vérifié les quatre états d’aide, Échap, le retour du
  focus et l’accès aux fournisseurs sur téléphone 390 px sans WebGL. Tests ciblés réussis : Web GeoData 150,
  modèle GeoData 445, API fournisseurs, SU-5 et garde SQL 22. La [comparaison à la maquette](../../geodata/RECETTE-SOURCE-790.md) est consignée. **Bloqué** en préproduction : HTTP 401 sur `/version`, aucun SHA
  ni jeu réel vérifié, L8-A et L8-B ouverts. Aucun rattachement fournisseur → jeu qualifié n’est livré par le catalogue
  documentaire. La projection métier à 15 domaines reste soumise à la matrice approuvée.

- Lots G00+G01, G05+G07 et G09 (Dot, #692, 6 décembre 2026), branche `claude/project-thread-38ykf3-geodata` :
  **implémenté et vérifié** en local, non accepté, non fusionné. Typecheck vert, 72 fichiers de tests GeoData
  (595 tests) verts, recettes `geodata.mjs` et `geodata-terrain.mjs` vertes sous Chromium. Notes : `G00-AUDIT-PERIMETRE.md`,
  `G01-PREUVES-ET-PORTES.md`, `G05-G07-COUCHES-SELECTION.md`.
- Améliorations équipe A, suite après P14 (grilles I3 / I6 dans la lecture de site) : **implémenté et vérifié** en
  local, non accepté, **non fusionné** (consigne du maître d'ouvrage du 27 novembre 2026 à 17 h 29 : aucune fusion avant
  le déploiement complet). Modèle pur testé (`site.test.ts`, `reference-site.test.ts`), recette `geodata.mjs` conforme
  (contrôles « site · grille »), capture `captures/site-grille/`.
- Améliorations équipe A, jalon F P11-P14 site (branche `claude/project-thread-q30312`) : **implémenté et vérifié**, non
  accepté. Sélection extraite, routes `versions/etats` et `proximite`, lecture de site et référence (modèle pur testé),
  volet « Que sait-on d'ici ? » (contrôles « P13 », « P14 » de `geodata.mjs`), captures `captures/p13/`. Feuille de
  route de l'équipe A entièrement livrée.
- Améliorations équipe A, jalon E P8-P10 légende (PR #494, fusionnée) : **implémenté et vérifié**, non
  accepté. Version et couverture dans l'API, légende lue (modèle pur testé), hachures de la valeur absente (contrôles
  « P8 » à « P10 » de `geodata.mjs`), captures `captures/p9/`.
- Améliorations équipe A, jalon D P6-P7 clavier (PR #491, fusionnée) : **implémenté et vérifié**, non
  accepté. Outils extraits (tests purs), saisie de coordonnées et voie clavier (contrôles « P7 » de `geodata.mjs`),
  captures `captures/p7/`.
- Colonne d'outils à plat (28 novembre 2026, choix du maître d'ouvrage sur maquette v2) : groupes « Mesurer » et
  « Affichage » de P5 retirés (D3 et D4 annulées), chaque outil retrouve son bouton ; globe « Plan / satellite » retiré de
  la mini-barre, Plan et Satellite choisis dans « Fond de carte » (Alt+S inchangé). **Implémenté**, recette `geodata.mjs` adaptée.
- Améliorations équipe A, jalon C P3-P5 commandes (PR #487, fusionnée) : **implémenté et vérifié**, non
  accepté. Table unique des raccourcis et panneaux extraits (tests purs), groupes nommés et aide « ? » (contrôles « P5 » de
  `geodata.mjs`), captures `captures/p5/` ; décisions D3 à D5 prises selon la recommandation.
- Améliorations équipe A, P2 carte robuste (PR #482) : **implémenté et vérifié**, non accepté.
  État du moteur pur et testé, avis par couche non bloquant, recette `geodata.mjs` conforme en local (contrôles « P2 »),
  captures bureau et Pixel 7 avec tuiles refusées (`captures/p2/`).
- Améliorations équipe A, P1 carte d'arrivée (PR #472, **fusionnée** le 27 novembre 2026, `7fbab00`) : implémenté et vérifié,
  non accepté. Tests web verts, recette `geodata.mjs` conforme en local (contrôles « ARRIVÉE »), captures bureau et
  Pixel 7 sur le découpage réel du Maroc (`captures/p1/`) ; compte rendu `AMELIORATIONS-EQUIPE-A.md`.
- Terrain TER-09 (fond mondial à la demande, Issue #381) : **fusionné** (PR #391, `dce8066`, 4 novembre 2026, CI verte sur
  `9a1c8d2`), non déployé ; porte G3 (appareil Android réel) non passée. Fiches distantes GEDTM30 mondial (MNT) et GLO-30 mondial (MNS, dalles), service
  `terrain-distant` (liste fermée, budget, cache LRU dans le volume), mêmes services et métadonnées pour toute zone, levés
  locaux prioritaires, « indisponible » sinon. Preuves locales : paquet 266, API sans base 21, DB-3 fond mondial 4/4 et
  terrain 18/18 + 8/8, web 1 369, recettes `geodata-terrain.mjs` 39/0 et `geodata.mjs` 265/0, `run.sh` 248/0,
  `run-auto.sh` 85/0 ; imports réels en quarantaine (mêmes motifs que les extraits) ; mesures point p95 ≤ 19 ms, vue ≤ 34 ms
  en cache, vue à froid 0,3 à 3,5 s (`terrain/TER-09.md`). Décisions TER-D22 à TER-D28 **acceptées** par le maître d'ouvrage le 4 novembre 2026
  (recommandations retenues).
- Terrain TER-05 (interface, Issue #381, branche `feat/381-ter-05-interface`) : **implémenté et vérifié**, non accepté.
  Panneau Terrain (Alt+H) : MNT / MNS, jeux publiés et couvertures, altitude / pente / ombrage avec opacité, légende
  verrouillée ou adaptée (portée dite : vue ou zone d'étude), courbes jamais sous le seuil TER-D17, Altitude au point (Alt+O,
  arrondie à la précision de la source), Profil du terrain (Alt+U : raccords, lacunes, interpolation), « Sources et
  précision », étiquette des jeux partout. Tests web 66/66, recette navigateur `geodata-terrain.mjs` 32/0 (après revue Codex) (services du
  terrain interceptés, jeu synthétique « test seulement »), recette `geodata.mjs` 265/0 en local, DB-3 services 8/8 en
  local (`terrain/TER-05.md`).
  Q-TER-05-1 (rattachement au projet) soumise.
- Préproduction terrain (TER-D7 révisée, PR #386, branche `fix/terrain-preprod-garde-commande`) : **implémenté et
  vérifié**, non accepté, non déployé. Garde `fadi-preprod` sur `--profile recette --profile terrain` avec règles propres à
  `terrain-import` ; sous-commande `fadi-preprod terrain` (rôles, arguments fermés, `< /dev/null`) ; quota par défaut 30 Go ;
  liste fermée des 4 fiches testée (`apps/api/src/lib/geodata/terrain/fiches.test.ts`, 4 tests). Preuves au commit
  `7c9f78a` : `deploy/preprod/tests/run.sh` 152/0 (16 mutations `terrain-import`), `run-auto.sh` 85/0, typecheck et build
  verts, CI de la PR (validate, e2e, image) verte. Complément (demande VPS) : liste fermée des services et règles
  `terrain-worker` (PR #387) avec `fadi-preprod terrain worker …` ; après fusion de `main` (#387) : `run.sh` 181/0,
  quota du travailleur aligné sur 30 Go, `--decider` exposé ; `--controler` exposé depuis l'emplacement fermé
  `/opt/fadi-preprod/controles/<nom>.csv` (TER-D20, entrée standard) : `run.sh` 193/0 ; après fusion de `main` (TER-04, #389) :
  `worker --publier | --exports | --continu <s> | --arreter` (TER-D21, conteneur détaché unique, restart "no"), quota 30 Go
  conservé, `GEODATA_TERRAIN_ENABLED` repris : `run.sh` 212/0. En attente : réinstallation du script par le maître d'ouvrage.
- Terrain TER-04 (services, tuiles, droits, publication, export ; Issue #381, branche `feat/381-ter-04-services`) :
  **implémenté et vérifié**, non accepté. Routes `/geodata/api/terrain` (jeux, point, profil, statistiques, tuiles, courbes
  MVT, exports, publication / retour arrière), droits par usage, drapeau `GEODATA_TERRAIN_ENABLED`. Tests : 253 du paquet,
  DB-3 8/8 (services) et 18/18 (terrain) en local, remarques Codex corrigées, travailleur 9/9. Performances locales sur Lucerne (essai) : point
  p95 ≈ 30 ms, profil 1 152 points 0,57 s, vue 5 × 3 tuiles ≤ 1,2 s (`terrain/TER-04.md`). TER-D19 (retour arrière) soumise.
- Terrain TER-03 (traitement et porte qualité, Issue #381, branche `feat/381-ter-03-traitement-qualite`) : **implémenté et
  vérifié**, non accepté. Calculs purs (pente, ombrage, courbes, profils, priorité TER-D16, statistiques de contrôle), travailleur
  GDAL (COG vérifié cellule à cellule, dérivés à géoréférence recopiée), couverture WGS 84, courbes, rapports qualité,
  décision de revue ; image `terrain-worker` (GDAL 3.6.2 épinglé). Tests : 246 du paquet, 9 sans base, DB-3 18/18 local,
  préproduction 107/0. Essais réels locaux : Lucerne 71 s, GEDTM30 1,6 s, GLO-30 ≈ 90 s (`terrain/TER-03.md`).
- Terrain TER-02 (catalogue et import contrôlé, Issue #381, branche `feat/381-ter-02-catalogue-import`) : **implémenté et
  vérifié**, non accepté. Toutes les décisions TER-Dx décidées (recommandations retenues le 2 novembre 2026). Modèle pur
  (229 tests du paquet), tests sans base (7), suite DB-3 `geodata-terrain.test.ts` (13, exécutée aussi sur PostGIS 16
  local ; correctifs de la revue Codex : identité de version, imports simultanés, reprise), garde et tests de préproduction (107/0). Données réelles importées localement : Lucerne MNT et MNS, GEDTM30
  (extrait Benslimane), GLO-30 — **toutes en quarantaine** (référence verticale non déclarée ; NoData inconnu pour GLO-30),
  questions Q-TER-02-1 à 3 (`terrain/TER-02.md`, `terrain/DECISIONS.md`).
- Terrain haute résolution (plan v1.0, Issue #381, branche `docs/381-terrain-haute-resolution`) : **implémenté
  (document)**, non accepté. Plan déposé tel quel (`terrain/PLAN.md`, SHA-256 `01423199…c569` identique à celui déclaré),
  audit TER-00 au commit `79f7a38` (`terrain/TER-00-AUDIT.md`), décisions TER-D1 à TER-D15 soumises
  (`terrain/DECISIONS.md`), cahier d'acquisition à compléter (`terrain/TER-01-CAHIER-ACQUISITION.md`). Licence Lucerne
  vérifiée (Open-By, usage commercial permis, attribution obligatoire) ; aucun fichier téléchargé, aucun code.
  TER-D4 décidé par le maître d'ouvrage (2 novembre 2026) : GEDTM30 v1.2 (CC BY 4.0 vérifiée) + MNS Copernicus GLO-30
  (EGM2008 déclaré) ; référence verticale de GEDTM30 non déclarée ; comparaison sur ≈ 1 km² à Benslimane : centres
  220,1 / 219,7 m, écart quadratique entre modèles 3,78 m (`terrain/MODELES-REGIONAUX.md`, constat, pas une précision).
  TER-D16 décidé (2 novembre 2026) : catalogue d'altitudes multi-résolution (mondial / LiDAR officiel 0,25–2 m / levé
  local 1–5 cm), MNS et MNT séparés, règle de priorité consignée dans `terrain/DECISIONS.md`. Courbes de niveau (demande du 2 novembre 2026) intégrées
  au plan (`TER-00-AUDIT.md` § 4 bis), décisions TER-D17 (équidistance) et TER-D18 (DXF) soumises.
- Prix immobiliers (GEO-PRIX, D-GD-56 à D-GD-59, PR #374, branche `claude/prix-immobiliers-geodata`) : **vérifié**
  (CI entièrement verte sur `1cacb2b`, 31 octobre 2026 : `validate` avec la suite DB-3 `geodata-prix.test.ts` sur base
  jetable attestée, e2e des six tranches dont `complements` qui joue la recette GeoData) ; **non accepté**, non fusionné
  (fusion = maître d'ouvrage). Contenu : Concept Prix et Plan v1.1 (paires MD/DOCX, v1.0 archivée) ; dossiers de sources
  `PRIX-SOURCES.md` (FeenWay baromètre actif CC BY 4.0 ; DGI, DGI–ANCFCC, Mubawab, Avito, API FeenWay, notaires/Yakeey
  bloqués) ; inventaire `PRIX-INVENTAIRE.md` ; logique pure `geodata-model/src/prix/` (207 tests, jeu doré calculé à la
  main) ; tables `geodata_prix_*`, registre des 9 sources chargé au démarrage, annexe `prixPublies`, chaîne des
  observations et des valeurs officielles, API `/geodata/api/prix/…`, panneau du catalogue et section de la fiche.
  Preuves : recette e2e GeoData locale sur base neuve (31 octobre 2026) **260 ✓ / 0 ✗** « tout est conforme » (import
  réel FeenWay : 66 lignes, 16 rattachées à 6141010, 50 quartiers non rattachés ; fiche 14 000 MAD/m² et 16 802
  annonces à la vente, 8 500 MAD/mois et 25 431 annonces à la location ; export attribué « Source : FeenWay » ;
  téléphone 390 px ; anglais sans résidu) ; scénarios DB PRX01, registre, FeenWay, observations (PRX02–PRX13),
  référence officielle (PRX08, PRX09), restauration (PRX14) passés en local et en CI ; revue indépendante (aucun
  bloquant, 6 majeurs et 10 mineurs, tous corrigés). Deux extractions indépendantes du baromètre concordent (64 lignes).
  Les deux lignes « ville » des appartements viennent des indicateurs clés de la même page (deux lectures concordantes).
- Niveaux infra-communaux (D-GD-42, **implémenté**, branche `claude/maroc-infra-communal-levels-5abxes`, après #356) :
  découpage en base (`geodata_niveaux_administratifs`, `geodata_entites_administratives`, journal des imports), lu dans
  le fichier HCP RGPH 2024 livré tel quel (`decoupage_hcp.py` : 1 639 entités, 0 sans parent, sommes de population
  conformes) ; import **unique** sur le serveur (`geodata-reference.js --decoupage`), jamais au démarrage ; contours par
  union de bas en haut (0 chevauchement, frontières identiques à tous les niveaux) ; couche des préfectures
  d'arrondissements ; clics, catalogue, barre, fiche lus en base. Vérifié le 28 octobre 2026 sur une base PostGIS locale :
  import puis relance « déjà importé », 5 niveaux à Casablanca, 4 à Tanger, Fès, Marrakech, 3 ailleurs ; typecheck,
  tests des paquets et du web (`npm test` : 17 fichiers BD seuls refusés sans cible attestée, attendu), `npm run build`, recette
  e2e GeoData locale 131 ✓ / 0 ✗ (import du découpage synthétique et relance « déjà importé » compris). Suite API DB-3 : CI
  de la PR. Voir `DECOUPAGE-INFRA-COMMUNAL.md`.
Relevés le 25 octobre 2026 sur une base PostGIS 16 jetable locale.

- Base : `main@0ff0638` ; branche `ccr-e71fe633-hjxnjf`.
- `npm run typecheck` : succès ; tests des paquets et du web : succès (dont `@parcours/geodata-model` 18 tests, module web GeoData 11 tests) ; `npm run test:db-guard` : succès ; `check-api-tests-db3` : seule la liste DB-3 (avec `geodata.test.ts`) est refusée sans attestation ; `npm run build` : succès, découpage conforme (famille `maplibre` hors du bundle initial).
- Suite API GeoData sur PostGIS réel (garde DB-3 contournée localement, non commité) : 21 tests sur 21 (GEO 01, 03, 05–10, 13, rôles, immuabilité, recherche, GeoPackage, audit GEO 04).
- `init.sql` rejoué deux fois sans erreur.
- Recette navigateur `apps/web/e2e/geodata.mjs` contre l'API qui sert le build : **tout conforme** (GEO 01, 02, 05, 06, 07, 08, 09, 11, 12, 13, axe-core sans violation critique ou sérieuse, interface anglaise sans résidu).
- Données réelles : geoBoundaries MAR ADM1 (12 régions, SHA-256 `6c4e3e25…129f`) et ADM2 (75 unités, `5b3f09cb…1714`) importées et publiées par la chaîne administrative sur la base locale ; empreintes conformes aux objets LFS publiés.

- CI GitHub sur `1d7798e` (run 40187001869) : `validate` (dont `geodata.test.ts` sur base PostGIS attestée DB-3), les cinq tranches e2e (dont `apps/web/e2e/geodata.mjs` dans `complements`), `image`, architecture, continuité : succès.
- Revue Codex : quatre constats P2 (valeurs > 5 000 objets, hauteur de la légende PNG, export lié à la révision affichée, orientation restituée) corrigés dans `63bcce2`, fils résolus.

- Outils d'exploitation compilés dans l'image (`dist/geodata-role.js`, `dist/geodata-reference.js`, fiches `dist/geodata-sources/`) et reprise de publication d'une version préparée : vérifiés sur une base neuve depuis un autre répertoire (téléchargement réel, empreintes conformes, ADM1 12 et ADM2 75 publiées) ; contrôle ajouté au job CI `image`.
- Aucune Release GitHub ; `fadi-prod-auto` absent du dépôt (phase B non réalisée) : voir `RELEASE-V1.md`.

- Préproduction (25 octobre 2026, compte du maître d'ouvrage) : rôles attribués, geoBoundaries ADM1 (12) et ADM2 (75)
  importés et publiés par les outils de l'image ; carte, fiche, recherche « Casablanca », enregistrement et export PNG
  constatés par le maître d'ouvrage sur téléphone.
- Style « une couleur par entité » (D-GD-11, demande du maître d'ouvrage du 25 octobre 2026) : paquet pur (palette, attribution
  déterministe, 3 tests), route `GET /geodata/api/couches/:id/categories`, choix « Coloration » du panneau Couches, légende
  et export PNG ; vérifié localement sur geoBoundaries (ADM1 : 12 couleurs distinctes ; ADM2 : voisins toujours distincts,
  palette entière employée) ; recette `geodata.mjs` conforme (36 vérifications).

- Sources ouvertes (D-GD-12, demande du maître d'ouvrage du 25 octobre 2026) : 29 couches livrées avec leur fiche
  (`docs/geodata/sources/`, données dans `donnees/`, 15332 objets) — OpenStreetMap, extraits PBF du 23 octobre 2026 lus
  par `scripts/geodata/extraire_sources.py`, et OurAirports : barrages 606, ports 4, marinas 5, gares 157, centrales-electriques 118, postes-electriques 619, eoliennes 956, musees 148, attractions-touristiques 870, campings 754, hotels 2978, information-touristique 245, plages 378, sites-patrimoniaux 1818, agences-de-voyages 232, etablissements-sante 763, administrations 1575, villes 338, silos-agricoles 96, puits 483, reservoirs-eau 409, stations-pompage 10, pepinieres 38, fournitures-agricoles 15, apiculture 6, vignobles 123, serres-horticoles 565, canaux 956, aerodromes 67. Empreintes et validation contrôlées par
  `apps/api/src/db/geodata-sources.test.ts` ; `--fiche toutes` les importe et publie en une commande (vérifié sur la base
  locale). Écartées : couches raster (hors V1), sources aux droits non établis.

- Couches raster (D-GD-13) : capacité livrée (grille figée, tuiles PNG serveur, légende, valeur au point) et 17 couches
  préparées depuis leurs sources d'origine par `scripts/geodata/preparer_rasters.py` (grille 0,01°, masque geoBoundaries) :
  Copernicus DEM (altitude, pente calculée), ESA WorldCover 2021, SoilGrids 2.0 (10 propriétés), CHIRPS 2024, Global Wind
  Atlas, Global Solar Atlas (PVOUT), WorldPop 2020 ; vérifiées sur la base locale (import, tuiles, valeur au point).
- Couches complémentaires : communes OSM (1 498, niveau 8) et sites minéraux USGS MRDS (110).
- Catalogue par catégories et disposition Kharita (D-GD-14) : modèle pur `catalogue.ts` (5 tests), tables
  `geodata_categories` / `geodata_categories_sources` / `geodata_reglages`, routes `/geodata/api/categories*` (suite DB-3,
  CI seulement), panneau « Données » du menu ☰ (créer, renommer, ordonner, supprimer ; ranger, déplacer, retirer une
  couche), barre d'outils verticale flottante (à droite par défaut, déplaçable, bornée), bouton « Données » ; recette
  `geodata.mjs` conforme en local (63 vérifications, dont téléphone 390 px, axe-core et interface anglaise). Suites API DB-3 non exécutées localement (base
  attestée de la CI seulement).
- Population RGPH 2024 du HCP (D-GD-17, lot A) : `scripts/geodata/preparer_hcp.py` (fichier Excel HCP SHA-256
  7e9d3d40…, contours d'empreinte vérifiée), tables `correspondances/hcp-rgph2024-*.csv` (+ table manuelle justifiée),
  3 fiches CC BY 4.0 : 12/12 régions et 75/75 provinces (sommes = 36 828 330, total national), 1 487/1 498 contours
  communaux (97,6 % de la population ; 16 communes HCP sans contour OSM, 11 contours sans valeur) ; import et carte
  thématique vérifiés en local.
- Lot A2 (D-GD-17 point 5) : `scripts/geodata/indicateurs_hcp.py` (fichier « Indicateurs démographiques et
  socio-économiques » du HCP : 648 indicateurs, 2 016 unités) ; tableau CSV par fiche (`version.tableau`, empreinte
  contrôlée par `geodata-sources.test.ts` : colonnes = indicateurs déclarés, codes connus de la couche, cellules
  numériques ou signes déclarés) ; colonnes `theme`, `famille`, `modalite`, `milieu`, `sexe`, `ordre`, `nb_absentes`,
  `nb_total` sur `geodata_indicateurs`, motif « sans-objet » ; `dimensions.ts` (5 tests) ; arrondissements : 41/41
  rattachés (OSM niveau 10, inclusion dans la commune mère ; normalisation « de La… » corrigée, mêmes liens communaux).
  En local : import et publication des 4 fiches (communes : 1 498 objets × 651 indicateurs en 45 s), Casablanca
  3 215 935 habitants, signes stockés comme motifs ; sélecteur famille / modalité / milieu / sexe, légende, table
  (24 indicateurs principaux) et fiche par thème vérifiés dans le navigateur.
- Priorité HCP (D-GD-18) : `hcp-rgph2024-villes` — 258/338 villes rattachées à une commune urbaine ou à un centre
  urbain du HCP (table `correspondances/hcp-rgph2024-villes.csv`, contrôle relu des 31 noms approchés ou inclus) ;
  population OSM retirée pour ces villes (test), gardée pour 8 villes sans unité HCP ; extraits OSM des communes, villes
  et arrondissements régénérés à l'identique (mêmes empreintes) sans fiche importable ; recherche HCP d'abord. En local :
  import et publication, Casablanca 3 215 935, Ouezzane 57 737 (HCP) au lieu de 58 684 (OSM).
- Import automatique au déploiement (D-GD-23) : `lib/geodata/import-auto.ts` (4 tests), `lib/geodata/empreinte-fiche.ts`
  (empreinte attendue = empreinte réelle pour chaque fiche, test), retraits déclarés (test), `GET /version/donnees`
  (test). En local sur l'API construite : 1er démarrage 14 s (2 versions préparées et publiées, 2 retraits, 53 fiches
  déjà en base), 2e démarrage < 1 s (rien refait). CI : installation de Chromium bornée (3 × 10 min).
- Rubrique « Indicateurs » (D-GD-31, étape 1) : `geodata-model/src/indicateur-actif.ts` (clé d'indicateur commune aux
  couches, `indicateurPourCle`, `unionIndicateurs` ; 3 tests), `panneaux/consultation.tsx` (rubrique du catalogue après
  « Géologie », arbre et dimensions ; option Afficher / Masquer sur les cartes de couche), `PageGeoData.tsx` (indicateur
  actif, application à toutes les couches qui le portent, couches chargées ensuite). Recette `geodata.mjs` adaptée.
- Sélection par nombre de clics (D-GD-34) : `geodata-model/src/selection-clics.ts` (3 tests), moteur MapLibre (série de
  clics, double-clic sans zoom, couche `gd-entite`), page (niveaux chargés ou découpage en base, parents par `ancetres`),
  route `GET /territoires/:pays/point` (test API), `versionId` / `coucheId` dans l'unité servie ; recette `geodata.mjs`
  : carte vierge (1, 2, 3 clics, clic hors entité) et couches chargées (provinces + régions).
  Correctifs du 28 octobre 2026 : fiche différée sur téléphone (#358) ; fenêtre de la série portée à **600 ms** et
  horodatage de l'événement d'entrée (`originalEvent.timeStamp`) plutôt que du traitement — mesure en émulation tactile :
  350 à 450 ms entre deux tapes humaines, remise du clic retardée par le rendu ; vérifié Pixel 7, cadence 280–460 ms,
  carte vierge et couches HCP chargées : 1 → commune, 2 → province, 3 → région.
- Recherche en mini-barre (D-GD-35) : `panneaux/BarreRecherche.tsx` (placement pur, 3 tests), `onPlacement` de la barre
  d'outils, Alt+R ; recette `geodata.mjs` 144 contrôles (15 nouveaux : place, style, ouverture / fermeture, texte gardé,
  clic sur la carte, outil de mesure actif, suivi du déplacement, sources non chevauchées) ; vérifié Pixel 7, 360 × 560
  et 1440 × 900, « Dir El Ksiba », code HCP 15710321, coordonnées.
- Collections, menu « Cartes » et mini-barre (D-GD-36) : tables `geodata_collections` (+ description, propriétaire,
  modification) et `geodata_collection_cartes` (rang), reprise idempotente de `collection_id` (vérifiée en base locale) ;
  routes `GET/POST/PUT/DELETE /collections` ; `panneaux/collection.tsx`, `geodata-model/src/collections.ts` (4 tests) ;
  recette `geodata.mjs` 168 contrôles (24 nouveaux) ; scénario API rejoué en HTTP sur l'API locale (19/19) — les tests API
  sur base (`geodata.test.ts`, étendus) tournent en CI seulement (cible de test signée).
- Fiche : tableaux croisés Milieu × Sexe (D-GD-39) : `geodata-model/src/tableau-croise.ts` (6 tests), palette partagée
  `--gd-cat-*` (tableaux, légendes des graphiques, impression), contrôle de cohérence ; vérifié sur 4 entités réelles
  (commune urbaine d'Assilah, commune rurale de Boutferda, préfecture de Tanger-Assilah, région de Tanger-Tétouan-Al
  Hoceima), bureau et Pixel 7, sans défilement horizontal ; captures avant / après dans `captures/d-gd-39/` ; recette
  `geodata.mjs` 199 contrôles (3 nouveaux, jeu synthétique des régions ventilé Milieu × Sexe).
- Lecture de l'emprise (D-GD-40, PR #367 fusionnée, `603504f`, CI verte) : `geodata-model/src/emprise.ts` (synthèse d'une
  couche dans la vue, grille de regroupement alignée sur les tuiles, 8 tests) et `adresse-vue.ts` (fragment d'adresse,
  4 tests) ; composition `regrouper` ; route `GET /couches/:id/vue?bbox=` et tuiles `?regrouper=1` (`consultation.ts`) ;
  `panneaux/SyntheseVue.tsx`, trois boutons de la barre d'outils (Alt+V, Alt+G, Alt+K ; icônes et touches distinctes,
  test `barre-outils.test.ts`), case « Regrouper les points », zoom affiché, état écrit dans l'adresse et relu à
  l'ouverture. Requête de regroupement vérifiée sur PostGIS 16 local (3 points d'une cellule → une grappe « 3 », point
  isolé gardant son nom, polygone inchangé). Recette `geodata.mjs` sur PostGIS 16 local : 206 contrôles, tout conforme (14 nouveaux : zoom affiché, synthèse lue en base et relue au déplacement, statistiques de l'indicateur avec absence non comptée, adresse écrite, copiée et rouverte, raccourcis). Test API sur base
  (`geodata.test.ts`, nouveau cas « lecture de l'emprise ») : en CI seulement (cible de test signée DB-3).
- Coloration selon l'indicateur et légende (D-GD-55, demande du 1ᵉʳ novembre 2026) : `colorationIndicateur`
  (`composition-ops.ts`, 2 tests), légende `LegendeIndicateur`, case « Colorer selon l'indicateur », indicateur principal
  activé par la pastille de thème. Recette `geodata.mjs` : 237 contrôles, tout conforme (5 nouveaux) ; captures bureau
  et téléphone de la pastille « Immobilier et foncier » à Tanger (prix écrits, 5 classes, légende).
- Prix des quartiers provisoires FeenWay et sources futures (D-GD-54, décision du maître d'ouvrage du 31 octobre 2026) :
  qualification « provisoire » (`qualification.ts`, 4 tests ; colonnes de `geodata_versions`), garde
  `GEODATA_SOURCES_PROVISOIRES` (import, archive, publication, consultation), catégorie « Immobilier et foncier »,
  badge. Vérifié sur PostGIS 16 local : import refusé sans réglage, accepté avec (1 368 quartiers publiés) ; scénario
  HTTP 8/8 avec réglage (catalogue, qualification, valeur fw-25 = 13 566 DH/m², fiche, tuile, catégorie) et 5/5 sans
  réglage (absente du catalogue ; couche, fiche, tuile, table : 404) ; captures de la carte, des couches et de la fiche ;
  tests des fiches (provisoire : droits de diffusion refusés, schéma commun, empreintes) et de l'archive. Non couvert par
  la recette `geodata.mjs` (jeu synthétique).
- Barre du bas (D-GD-52) : `BarreBas.tsx`, Alt+X / Alt+C / Alt+E (icônes et touches distinctes contrôlées par test) ;
  recette au téléphone (390 × 844). Pistes P3-2, P3-3, P2-4 évaluées (D-GD-53). Recette `geodata.mjs` sur PostGIS 16 local : 232 contrôles, tout conforme (lots D-GD-47 à D-GD-53).
- Synthèse d'une entité (D-GD-50) : `SyntheseEntite` (`FicheTerritoriale.tsx`), calcul par `syntheseCouche` (déjà testé) ;
  le jeu synthétique de la recette n'a pas d'indicateur sur ses subdivisions : affichage non contrôlé par la recette, ni
  vérifié sur données réelles en local (fichiers HCP absents de la base locale).
- Fiabilité déclarée (D-GD-51) : `FiabiliteDeclaree` (`FicheTerritoriale.tsx`) ; recette : « Non évalué » sans indice
  déclaré. Recette `geodata.mjs` sur PostGIS 16 local : 232 contrôles, tout conforme (lots D-GD-47 à D-GD-53).
- Pastilles de thème (D-GD-48) : `PastillesThemes.tsx`, `basculerTheme` / `etatTheme` (`composition-ops.ts`, 2 tests),
  Alt+T. Recette `geodata.mjs` sur PostGIS 16 local : 232 contrôles, tout conforme (lots D-GD-47 à D-GD-53).
- À proximité (D-GD-49) : route `/couches/:id/objets/:code/proximite` (`consultation.ts`), section de la fiche ; scénario
  HTTP sur l'API locale 6/6 ; test API sur base étendu (CI). Recette `geodata.mjs` sur PostGIS 16 local : 232 contrôles, tout conforme (lots D-GD-47 à D-GD-53).
- État par couche (D-GD-47) : `surEtatsCouches` du moteur (relevé au repos et au chargement d'une source, objets
  distincts par code, grappes comptées par leurs points), panneau Couches, attribut de recette `data-gd-etats-couches`.
  Recette `geodata.mjs` sur PostGIS 16 local : 232 contrôles, tout conforme (lots D-GD-47 à D-GD-53).
- Plan / Satellite (D-GD-46) : `fondBascule` / `estFondImagerie` (`fournisseurs.ts`, 3 tests), globe de la mini-barre et
  Alt+S ; désactivé et motivé sans clé MapTiler. Recette `geodata.mjs` sur PostGIS 16 local : 219 contrôles, tout
  conforme (2 nouveaux) ; bascule vérifiée dans le navigateur avec une clé factice (satellite → plan → satellite).
- Zone d'étude qui filtre (D-GD-41, PR #369 fusionnée, `976cd17`, CI verte) : route `/couches/:id/vue?zone=` (zone de
  l'espace, active ; sinon 404) et `/couches/:id/table?zone=` ; filtre de codes combiné sur la carte, table et synthèse ;
  puce « Zone d'étude : nom × », bouton « Filtrer par cette zone » des Études, Alt+Z, `z=` dans l'adresse
  (`adresse-vue.ts`, 1 test) ; tableau de bord non filtré, avis affiché. Scénario API rejoué en HTTP sur l'API locale :
  7/7 ; recette `geodata.mjs` sur PostGIS 16 local : 215 contrôles conformes (6 nouveaux) ; test API sur base
  (`geodata.test.ts`, cas étendu) en CI seulement.
- Services publics du MTNRA (D-GD-43, branche `ccr-202174a8-jkf2k9`) : `scripts/geodata/preparer_geoportail.py`
  (empreinte de la source contrôlée), fiches régionales et leurs GeoJSON (fusionnées depuis avec OSM, voir D-GD-45) ; 17 473 points
  (16 753 par contour, 657 par province du RGPH, 63 par province de la source), 22 lignes sans point et 4 lignes strictement identiques à une autre écartées, 16 paires « même nom, même point » marquées `doublon_probable`. Test
  `geodata-sources.test.ts` (validation de chaque fiche + cas MTNRA). Import réel sur PostGIS 16 local
  (`geodata-reference.ts --livraison`) : Casablanca-Settat 4 670 objets, Souss-Massa 1 017, publiés.
  Suite (suggestions du maître d'ouvrage) : `province_hcp` / `concordance` sur chaque point (17 356 / 4 / 113) ;
  douars à 22 compléments (`douars_hcp.py`, deux feuilles jointes, utilisable seul), colonne
  `geodata_douars.complements`, API `/couches/:id/objets/:code` (`douars[].complements`), trois tableaux dans la fiche
  (libellés traduits dans `en.json`) ; originaux `.xlsx` archivés (`archive-fichiers.ts`, type ajouté). Import réel sur
  PostGIS 16 local : 33 189 douars, tous avec compléments, secret statistique gardé vide. Suite complète : 1 111 tests
  API et 1 326 tests web réussis ; les 17 fichiers sur base attestée (DB-3) ne tournent qu'en CI ; recette
  `geodata.mjs` non rejouée localement.
- Services publics fusionnés (D-GD-45) : `preparer_services_publics.py` (renommé depuis `preparer_geoportail.py`) fusionne
  le MTNRA et les 3 extraits OSM (passés en `osm-extraits.json`) : 171 objets OSM fusionnés, 30 marqués
  `doublon_probable`, 2 324 ajoutés (93 par contour le plus proche) → 19 797 objets, 13 couches. Paires relues à la
  main ; test « chaque objet OSM exactement une fois ». Vérifié sur PostGIS 16 local (`--fiche toutes --livraison` après
  import des anciennes couches OSM) : 13 couches publiées (19 797 objets), 3 couches OSM « retirée ».
- Alignement des contours (D-GD-44, même branche) : contrôle indépendant des fichiers livrés (0 sommet hors des
  communes, parent = union exacte, construction reproductible à l'octet) ; `construire_niveaux.py` marque les
  contours partiels (13 provinces, 8 régions) et écrit la mention de provenance ; alerte de version antérieure pour
  une couche de limites (`consultation.tsx`) ; test « contours des niveaux » ; captures avant / après
  (`captures/d-gd-44/`, `scripts/geodata/rendre_contours.py`). Préproduction non consultée (aucun accès).
- Garde « interface ≠ base de données » (D-GD-29, rappel du maître d'ouvrage du 30 octobre 2026) :
  `independance.test.ts` échoue si la page GeoData ou `geodata-model` importe un fichier de données, écrit une géométrie,
  une série de 12 nombres ou plus, ou un nom de lieu du référentiel (vérifié : un fichier piège est refusé). Le lot D-GD-40
  ne contient que des constantes techniques (bornes Web Mercator, grille des tuiles, icônes) ; toutes ses données sont
  lues en base par l'API.
- Fil de navigation administrative dans la mini-barre (D-GD-38) : ≡ entre Enregistrer et Fond, `BarreTerritoriale`
  réutilisée telle quelle dans un panneau flottant, un seul panneau à la fois (`panneauMini`) ; recette `geodata.mjs`
  194 contrôles (8 nouveaux), vérifié bureau 1885 × 893 et Pixel 7 sur données HCP réelles.
- Onglets et tableau de bord RGPH 2024 (D-GD-37) : barre blanche → barre d'onglets (5 adresses), pastille « Carte non
  enregistrée » ; fiche `hcp-rgph2024-royaume` (ligne nationale, 670 indicateurs dont 22 totaux CEE calculés, 52
  concepts, 18 blocs) importée en base locale ; tables `geodata_concepts`, `geodata_tableaux_bord` ; routes
  `/tableau-de-bord`, `/tableau-de-bord/concepts` ; `panneaux/TableauDeBord.tsx` (SVG interne), `tableau-de-bord.ts`
  (9 tests) ; valeurs de contrôle vérifiées (test des sources + navigateur, bureau 1885 × 893 et Pixel 7) ; recette
  `geodata.mjs` 186 contrôles (17 nouveaux, dont l'interface anglaise des onglets) ; tests API sur base en CI seulement.
- Régions et provinces construites par union des communes (D-GD-33) : `scripts/geodata/construire_niveaux.py` (mapshaper,
  topologie partagée simplifiée une seule fois, rapport `CONTOURS-NIVEAUX.md`), fiches et GeoJSON des trois niveaux
  régénérés, tuiles et contour de territoire sans simplification propre (`consultation.ts`, `territoires.ts`). Contrôles :
  12 / 75 / 1 487, 0 chevauchement, frontières partagées à 0 m ; 16 communes HCP sans contour listées. Vérifié en local
  (import des trois versions, captures avant / après autour de Tétouan), recette `geodata.mjs` 121 contrôles.
- Indicateur = valeur affichée, jamais une coloration (D-GD-32) : liste « Coloration » réduite aux deux modes de style,
  classification du lot D retirée de l'interface (`sansColorationThematique` à l'ouverture d'une carte, test), couche de
  rendu `-valeurs` distincte des libellés (`carte/moteur-maplibre.ts`), case « Afficher l'indicateur — [nom] » dérivée
  (cochée par défaut, masquage mémorisé par couche). Recette `geodata.mjs` : combinaisons nom / valeur, retrait puis
  rechargement, coloration sans indicateur.
- Une seule source par niveau (D-GD-30) : 4 fiches HCP sous `limites-administratives` (titres « Limites administratives —
  … (RGPH 2024) »), fiches geoBoundaries déplacées dans `sources/references/` (rôle `reference` à l'archive), retraits
  déclarés de `geoboundaries-mar-adm1` / `adm2` au profit des couches HCP (test), métadonnées de source suivies par la
  fiche (`assurerSource`, ON CONFLICT ; test base). Communes : 1 498 contours OSM, 1 487 rattachés, 11 contours OSM sans
  nom (aucun nom OSM non plus), 16 unités HCP sans contour (table de correspondance seulement).
- Interface ≠ base, fichiers archivés (D-GD-29) : `lib/geodata/archive-fichiers.ts` (inventaire et archive ; 4 tests sur
  le dossier réel), table `geodata_fichiers`, `--archiver` dans `geodata-reference.ts`, lancé à chaque démarrage
  (`import-auto.ts`, 5 tests), test base (ajout, inchangé, modifié, retiré). En local sur la base de développement :
  121 fichiers (53 fiches, 57 données, 6 correspondances, 4 extraits, 1 déclaration), 52 Mo bruts → 35 Mo en base,
  2,2 s ; second passage 0,4 s, rien réécrit ; deux fichiers plus livrés marqués retirés. Mode livraison (`--livraison`,
  sans compte) sur une base neuve (0 compte) : 53 versions publiées, 121 fichiers, découpage MA 12 / 75 / 1 487 / 41 en
  61 s ; second passage 1 s (53 « déjà présente »). CI : `GEODATA_IMPORT_AUTO=non` sur les recettes et le job `image`.
  Revue adversariale après fusion (#349) : chargement du découpage en transaction propre, déclaration d'une fiche
  répercutée sans nouvelle donnée (parents recalculés si la règle change ; test base), import arrêté avec l'API
  (SIGTERM ; test), barre : « (…) » tant que la base n'a pas répondu (jamais « (0) »), sélecteur de pays nommé par un
  span traduisible, « Retour » toujours suivi d'effet (repli par les couches), chemin appliqué aux seules couches des
  versions du découpage courant (`versions` dans `/territoires`).
- Navigation territoriale (lot H, D-GD-28) : `geodata-model/src/territoires.ts` (déclaration, règles de parent ; 3
  tests), tables `geodata_pays` / `geodata_territoires`, `lib/geodata/territoires.ts` (chargement idempotent, parents
  `codes-hcp` ou `inclusion`), routes `routes/geodata/territoires.ts`, `panneaux/BarreTerritoriale.tsx` (remplace le fil
  du lot B), contour sur la carte. En local sur la base de développement : MA chargé par la chaîne d'import — 12
  régions, 75/75 provinces et préfectures avec parent, 1 487/1 487 communes (11 contours sans code HCP écartés), 41/41
  arrondissements ; second passage « déjà chargée(s) » ; la règle `inclusion` donne les mêmes parents que les codes HCP
  (75/75). Navigateur sans aucune couche posée : Fès-Meknès → 9 provinces, El Hajeb → 16 communes, contour tracé.
  Recette `geodata.mjs` en local : 113 contrôles conformes dont 6 du lot H (pays de test ZZ en base).
- Mini-carte et impression (lot G, D-GD-27) : contrat `MoteurCarte.afficherMiniCarte` / `canevasMiniCarte`, seconde carte
  MapLibre dans `moteur-maplibre.ts`, encart dans `composerPng`, `ouvrirFenetreImpression` (`export-png.ts`), boutons
  et raccourcis (Alt+M, Alt+I) dans `BarreOutilsCarte.tsx` et `PageGeoData.tsx`. Recette `geodata.mjs` en local : 106
  contrôles conformes dont 8 du lot G (mini-carte : Alt+M, bouton, placement à droite du panneau, clic ; impression :
  refus d'une carte non enregistrée, Alt+I sur une carte enregistrée → fenêtre avec l'image autorisée, 1 312 px).
- Arbre d'indicateurs (lot F, D-GD-26) : `dimensions.ts` (`arbreIndicateurs`, `normaliserRecherche` ; `arbre.test.ts`, 3
  tests), `panneaux/consultation.tsx` (`ArbreIndicateurs`). Vérifié sur la fiche réelle des communes du HCP : 844
  indicateurs → 9 thèmes, 59 familles ; « chomage » → Taux de chômage, « age logement » → 3 familles « Âge du
  logement ». Recette `geodata.mjs` en local : 99 contrôles conformes dont 4 de l'arbre.
- Palettes et classes (lot D, D-GD-25) : `classification.ts` (palettes, `couleursPalette`, `rupturesNaturelles` de
  Fisher-Jenks, méthode `seuils-naturels`), composition (`palette`, `inverser`), `composition-ops.ts` (`reclasser`,
  `recolorerClasse`), légende (`Seuils` : méthode, classes, palette, inversion ; pastille = sélecteur de couleur). Tests :
  `palettes.test.ts` (6, dont l'optimum de Jenks et l'absence jamais classée), opérations de composition. Recette
  `geodata.mjs` en local : 95 contrôles conformes dont 5 du lot D ; capture : carte et légende concordantes (palette
  « Verts » inversée, classe recolorée, valeur absente hachurée).
- Libellés sur la carte (lot C, D-GD-24) : `geodata-model/src/etiquettes.ts` (valeur abrégée, plages des glyphes ;
  4 tests), `composition-ops.ts` (bascule par couche et bouton ; test), route `/etiquettes` (test d'intégration : point
  dans la seule tuile qui le contient, nom sans caractère non traçable, accès refusé à un tiers ; requête vérifiée en
  local sur PostGIS), glyphes Noto Sans hébergés (test : plages exactes, empreintes de la notice, licence OFL). Recette
  `geodata.mjs` en local : 90 contrôles conformes dont 10 sur les libellés (Alt+L, bouton, case, glyphes servis par
  Fadi, aucune police tierce, points d'étiquette lus à la demande) ; capture : nom et valeur abrégée, « 0 » pour zéro, nom
  seul pour la valeur absente.
- Fiche territoriale (lot E, D-GD-22) : `panneaux/FicheTerritoriale.tsx` (thèmes, tableaux de ventilation via
  `tableauVentilation`, arrondissements, douars, impression Alt+P), table `geodata_douars` et annexe
  `donnees/hcp-rgph2024-douars.tsv` (33 189 douars, 1 279 communes rurales ; `scripts/geodata/douars_hcp.py`), test de
  l'annexe dans `geodata-sources.test.ts` ; vérifié en local sur les données réelles : Casablanca (16 arrondissements,
  51 tableaux), commune de Tamorot (28 douars, noms en arabe), impression en PDF ; recette `geodata.mjs` conforme.
- Arabe là où il est nécessaire (D-GD-21) : appliqué aux noms des douars (fiche territoriale).
- Indicateurs communaux complémentaires (D-GD-20) : `scripts/geodata/sources_hcp_communales.py` (logement urbain
  55, transport domicile – travail 117, CEE 22 indicateurs ; codes CEE recomposés et contrôlés, 1 625 unités) ;
  844 indicateurs par niveau ; `geodata-sources.test.ts` conforme (57) ; import local : Tanger 485 227 logements
  urbains, 25,6 % des actifs à pied, arrondissement de Bni Makada 18 602 établissements, CEE de la commune de Tanger
  « non publiée ».
- Navigation par niveaux (lot B, D-GD-19) : `niveaux.ts` (7 tests : parenté par codes HCP, filtres d'un chemin,
  intersection, chemin coupé), `panneaux/FilNiveaux.tsx`, bouton « Voir ses … » de la fiche, raccourcis Alt+↑ / Alt+↓
  sur toute la page ; jeu synthétique `synthetique-regions` / `synthetique-provinces` ; recette `geodata.mjs` conforme
  en local (7 vérifications de plus) ; vérifié sur les données HCP réelles en local : Tanger-Tétouan-Al Hoceïma →
  Préfecture de Tanger-Assilah → ses communes, Retour, Maroc.
- Limites administratives (D-GD-16) : `limites.ts` (3 tests), contours colorés et hiérarchisés, vérifiés visuellement
  en local sur ADM1, ADM2 et communes OSM (opacité 0 %, une couleur par entité).
- Fournisseurs de fonds (D-GD-15) : modèle pur `fournisseurs.ts` (5 tests), section Paramètres `FournisseursCarte.tsx`,
  fonds lus par GeoData (`fonds-navigateur.ts`), refus d'export motivé (suite DB-3) ; recette `geodata.mjs` conforme en
  local (73 vérifications, tuiles du fournisseur interceptées, aucune requête réelle) ; `interface-anglais.mjs` conforme.

## Points ouverts

Recette sur appareils physiques et validation d'usage ; Release de production ; qualification des droits HCP ; extensions V1.1.

## Liens de suivi

- Issue de réalisation : https://github.com/RachEma-ux/Fadi/issues/299 ; cadrage : #243 (PR #245 fusionnée).
- PR : https://github.com/RachEma-ux/Fadi/pull/301 (fusionnée).

## Préconditions de clôture

Release de production et recette d'usage par le maître d'ouvrage.

## SU-2 — Qualification documentaire des sources candidates (5 décembre 2026)

Branche `claude/geodata-su2-qualification` (programme Source universelle, `source-universelle/PROGRAMME.md`). Registre
`docs/geodata/sources/registre/registre-universel-v2.json` (révision parente `01ff54f1…6a624`, repris de #688) :
35 candidats revus sur pages officielles, **22 passent de C à D** (12 mondiaux, 10 marocains sur des jeux ODbL de
data.gov.ma), **13 restent C** avec les manques dans `limites` ; 34 fiches D ont leur page de licence lue. Niveaux :
D 64 → 86, C 35 → 13 (R 6, V 3, X 1 inchangés ; 109 entrées, 737 liens). Droits par usage : 0 → 42 entrées avec au moins
un usage autorisé (33 avec les huit), 5 avec au moins un refus explicite (GEM, EM-DAT, WDPA, Global Fishing Watch,
Mubawab) ; `autorisation_exploitation` reste `false`, connecteurs non testés, couverture effective inconnue. Contrôle :
`node scripts/geodata/verifier-registre.mjs` conforme, `node --test scripts/geodata/verifier-registre.test.mjs` 7/7.
Détail : `source-universelle/SU-2/QUALIFICATION.md`.

## Colorgram natif — CG-A, CG-B, CG-D (5 décembre 2026)

- Issue #692 ; PR #704 (branche `claude/project-thread-lhoeos`, base `main@b446dbe8`), non fusionnée, non déployée.
- CG-A : noyau `packages/geodata-model/src/colorgram/` de Codex 1, revu par Claude (repris de #705 `68ab1d5d` : 8
  défauts corrigés, dont Origine restaurée par ID puis par rôle). CG-B : panneau `panneaux/colorgram/` de Codex 2, roue
  dans la barre, raccourci **Alt+W** (Alt+B réservé à Site de projet, #707), ambiances affichées en français. CG-D :
  recette `tests/recette-colorgram-cgd/` de Dot (29 tests `node:test`, hors CI pour l'instant).
- Preuves locales : `npm run typecheck` vert ; `geodata-model` 342 tests verts ; web GeoData 112 tests verts ; recette
  CG-D 29/29 ; `npm run build` vert. CI : sur la PR.
- Non livré : CG-C (stockage brouillon / carte / palettes privées), CG-E (rendu 2D/3D, Studio).

## Colorgram CG-C — persistance, base, API (5 décembre 2026)

- Issue #692 ; branche `claude/colorgram-cg-c` rebasée sur la tête de #704 (`fdac6c7b`, arbitrage de Roch du 5 décembre 2026 : #705 fermée) ; aucune PR. Suivi :
  `colorgram/CG-C/`.
- **Implémenté** : migration additive `0028_geodata_colorgram.sql` (brouillons par compte × carte, palettes privées,
  favoris, catalogue ambiances / palettes de démonstration, colonne `geodata_cartes.colorgram`, rôle de fichier
  `colorgram`) ; routes `/geodata/api/colorgram/*` ; champ `colorgram` de `POST/PUT /cartes` et de la duplication ;
  chargement du catalogue par `geodata-reference --archiver` ; fichiers du catalogue remplis (23 ambiances, 120 palettes de
  démonstration extraites de `Fadi-GeoData-Colorgram.html`, sourcées par entrée) ; client `apiColorgram`.
- **Vérifié localement** : voir `colorgram/CG-C/HISTORIQUE.md` et le rapport de lot (typecheck, tests, build, gardes).
  Suite API sur base `geodata-colorgram.test.ts` **non exécutée** (garde DB-3, PostGIS absent) : inscrite dans
  `scripts/check-api-tests-db3.mjs`, à prouver en CI.

  Elle reprend intégralement #705 (fermée, `68ab1d5d`) et le diff CG-D révisé ; rien de #705 n'est perdu.
- CG-A : noyau `packages/geodata-model/src/colorgram/` livré par **Codex 1** (commit `11d33581`), revu et corrigé par
  Claude dans #705 (8 défauts : ambiance et verrou non validés à l'exécution, métadonnées non réhydratables, Origine
  par position, nuances et hasard non finis, sortie non revalidée, textes non bornés). Suivi : `colorgram/CG-A/`.
  Test ajouté dans #704 : Origine avec verrou après suppression (cas relevé par CG-D), rouge sur l'ancien noyau.
- CG-B : panneau `panneaux/colorgram/` de **Codex 2**, roue dans la barre, raccourci **Alt+W** (Alt+B réservé à Site de
  projet, #707), ambiances affichées en français (`en.json`), pastille rétablie après un refus de l'hôte.
- CG-D : recette révisée de **Dot** (issuecomment-7442375224, SHA-256 `26ffaf3a…da08`), en remplacement de la première :
  `apps/web/e2e/colorgram/` (modèle, fixtures, oracles, Chromium T1–T17 + mobile + course R/B/R 2D/3D simulée) et
  `colorgram/CG-D/` (audit, matrice). Hors CI pour l'instant ; commandes dans `colorgram/CG-D/matrice.md`.
- Preuves locales (5.12) : `npm run typecheck` vert ; `geodata-model` 342 tests verts (45 Colorgram) ; web GeoData 112
  tests verts ; CG-D 49/49 (30 `node --test` + 19 Chromium sur la maquette d'empreinte `c4bd207a…fa2`) ; `npm run
  build` vert. CI : sur la PR.
- Non livré : CG-C (stockage brouillon / carte / palettes privées), CG-E (rendu 2D/3D, Studio), branchement de CG-D
  dans la CI.

## SU-3 — Site de projet et import KML / KMZ confidentiel (5 décembre 2026)

État : **Implémenté**, non fusionné (branche `claude/geodata-su3-site-projet`). Dossier :
`source-universelle/SU-3/` (MISSION, PLAN, HISTORIQUE).

- Modèle pur : `packages/geodata-model/src/site-prive.ts`, `kml-site.ts` ; `site-prive.test.ts` (10 tests, fixtures
  synthétiques) conforme ; suite du paquet 307/307.
- API : migration `0023_geodata_sites.sql`, `routes/geodata/sites.ts` (garde `gardeSitesPrives`),
  `lib/geodata/confidentialite.ts`, refus dans `terrain/distant.ts` ; test de garde dans `distant.test.ts` conforme
  (11/11) ; suite `routes/geodata-sites.test.ts` **non exécutée** en local (garde DB-3 fermée, PostGIS absent).
- Web : `panneaux/SitePrive.tsx`, `site-prive-ops.ts` (+ test), mini-barre, Alt+B, calque du site masqué à l'export ;
  tests du module GeoData conformes.
- Vérifications locales : `npm run typecheck` et `npm run build` conformes ; tests web 1 969 réussis (cliquet Design
  corrigé), API 1 259 réussis hors base. Recette e2e `geodata.mjs` non lancée (aucune base PostGIS locale).

## SU-1 — Registre universel en base (programme « Source universelle », #687)

État : **Implémenté** sur `claude/geodata-su1-registre-en-base` (reprise corrigée de la PR #688) ; non fusionné, non
accepté. Preuves : `source-universelle/SU-1/HISTORIQUE.md` (tests et recette locale sur PostgreSQL sans PostGIS).
Registre `fadi-geodata/source-registry-seed/2` validé dans `geodata-model` (`src/registre/`), modalités `permanent` /
`distant` / `hybride` (+ `a-la-demande`, portée `commune` / `privee`), porte d'acquisition sur `USAGES` ; tables
`geodata_registre_*` (migrations 0023 / 0024) chargées par `geodata-reference --archiver` / `--registre-sources`,
idempotent par empreinte ; `GET /registre-sources` (filtres serveur) et `/registre-sources/:id/diagnostic` (aucune
exécution) ; onglet Source lu en base. Aucune source activée (CHECK en base). Recette `geodata.mjs` étendue : à faire
tourner en CI (PostGIS absent du poste de l'agent).

## SU-5 — Acquisition contrôlée et stockage sélectif (programme « Source universelle », #687)

État : **Fusionné** (#722, 6 décembre 2026, CI verte) ; non accepté. Preuves : `source-universelle/SU-5/HISTORIQUE.md` (tests et recette locale sur PostgreSQL 16 sans PostGIS).
Modèle pur `geodata-model/src/registre/plan-acquisition.ts` (machine d'états, demande stricte sans adresse ni géométrie,
porte de SU-1 avec usage commercial toujours exigé, adaptateurs, stockage sélectif, activation, éviction du cache hybride) ;
migration 0027 (`geodata_acquisitions_activations`, `_plans`, `_executions`, `_provenance`) ; activation par le responsable
de publication sur fiche approuvée (droits relus, jamais saisis ; registre inchangé) ; plans créés et lancés par le
gestionnaire de données, autorisés par le responsable de publication, porte réévaluée à chaque action ; travailleur
`geodata-terrain --acquisitions` (file `SKIP LOCKED` + bail, reprise idempotente) avec les adaptateurs terrain existants et
la chaîne d'import ; durée de vie du cache distant (`GEODATA_TERRAIN_DISTANT_TTL_S`). Suite DB-3
`routes/geodata-acquisitions.test.ts` : à faire tourner en CI.

## SU-4 — Matrice de disponibilité (programme « Source universelle », #687)

État : **Implémenté** sur `claude/geodata-su4-disponibilite` (partie de SU-1, PR #706 non fusionnée) ; non fusionné, non
accepté. Preuves : `source-universelle/SU-4/HISTORIQUE.md`. Matrice pure dans `geodata-model`
(`src/registre/matrice-disponibilite.ts` : publié > couverture vérifiée > déclaré non vérifié > candidat > inconnu,
comptes par famille et domaine, aucune déduction de couverture depuis le territoire déclaré, licence non commerciale =
non exploitable commercialement) ; rattachements fiche → sous-famille et lecture des territoires déclarés en données
(`registre/disponibilite-correspondances.json`, tables `geodata_disponibilite_*`, migration 0026) ;
`GET /disponibilite?pays=…&code=…` ; vue « Disponibilité » de l'onglet Source avec emprises sur la carte. Recette
`geodata.mjs` et requête PostGIS réelle : à constater en CI.

## SU-6 — Champs environnementaux, niveau E0–E3, récit analytique (programme « Source universelle », #687)

État : **SU-6a fusionné** (#723, 6 décembre 2026) ; non accepté. Preuves :
`source-universelle/SU-6/HISTORIQUE.md`. Contrats purs `geodata-model/src/champs-recit.ts` (niveau déduit de la preuve,
couches de champs scalaires / vectoriels versionnées, échantillonnage sans extrapolation ni zéro, évaluation d'un récit
contre les révisions disponibles) ; 9 tests. SU-6b (base, API) et SU-6c (rendu) restent à faire.

SU-6b **implémenté** sur `claude/geodata-su6b-champs` ; non fusionné, non accepté. Migration 0033 (`geodata_champs`,
`geodata_recits`, rôle de fichier `champ`) ; chargement par l'import depuis `champs/*.json` (livré vide à cette date ; trois
champs réels depuis E57), couche refusée si une version citée n'est pas publiée, publique,
qualifiée, non synthétique, aux droits consultation / calcul / commercial autorisés ; révision immuable ; routes
`GET /champs`, `/champs/:id`, `/champs/:id/echantillon`, `/recits`, `/recits/:id` (E0 : aucune valeur servie). Tests :
7 purs (`lib/geodata/champs.test.ts`), suite DB-3 `routes/geodata-champs.test.ts` verte en CI ; **fusionné** (#732).

SU-6c **implémenté** sur `claude/geodata-su6c-client` ; non accepté. Volet « Champs et récits » (Alt+F) : couches
qualifiées avec niveau affiché, couche sur la carte seulement en repère géographique (emprise seule en E0), animation
E2 / E3, lecture au point « non évaluée » jamais zéro, lecteur de récit. Tests : `champs-ops.test.ts` (9), raccourcis,
règle d'or ; recette `geodata.mjs` (Alt+F, état vide, anglais). **Fusionné** (#743).

## SU-7 — Recette transversale P.118 (programme « Source universelle », #687)

État : **SU-7a implémenté** sur `claude/geodata-su7-recette-p118` ; non accepté. Recette `apps/web/e2e/recette-p118.mjs`
(site privé lu dans le navigateur, garde, Source, Champs et récits, Colorgram ; rapport sans coordonnée), étape CI sur KML
synthétique. SU-7b (passage réel P.118) attend le fichier du site du maître d'ouvrage. Preuves :
`source-universelle/SU-7/HISTORIQUE.md`.

## Colorgram CG-E — rendu du style appliqué (6 décembre 2026)

État : **CG-E1 fusionné** (carte 2D, #726) ; **CG-E2 implémenté** sur `claude/colorgram-cg-e2` (contrat des
adaptateurs 2D / 3D sur le même résolveur, présentation Studio figée) ; non accepté. Preuves :
`colorgram/CG-E/HISTORIQUE.md`, tests `colorgram/rendu.test.ts` et `colorgram/adaptateur.test.ts` (7). Non branché :
aucune scène 3D GeoData ni carte Studio « Analyse du Site de Projet » dans le dépôt (déclaré, rien d'inventé).

### Reprise du 9 décembre — PR #790

Sur `05130ff6`, le job validate a réussi. La recette GeoData a obtenu 6/6 objets sur la vue finale mais a rejeté deux réponses intermédiaires. Le témoin Chromium P3-4 vérifie maintenant que la mutation du zoom est horodatée avant la lecture différée du test. Le quota GitHub Actions a également bloqué le dépôt des artefacts. La sonde de préproduction /version retourne HTTP 401.

La recette de zoom corrigée, le parcours GeoData, le terrain et SU-7 ont réussi dans le job 148555021922 sur `7bc1c8f27`. Le 9 décembre à 18 h 57 UTC, GitHub a de nouveau refusé l’envoi d’artefact pour dépassement du quota. Une erreur de lecture de la fiche ciblée dans Sources affiche désormais une alerte et permet une nouvelle lecture en conservant la sélection.

Le passage Source → Cartes restaure la caméra du moteur et la composition dans le même effet de disposition. La recette relève les zooms avant et après et vérifie le triple clic depuis une province connue, après la réponse territoriale.

### Assemblage des lots Source de la PR #790 — 9 décembre 2026

Neuf branches de lot partent de `d532fe7d6`. L0 documente les contrats et les écrans. L1 et L7 conservent le contexte de navigation et le focus pendant la lecture d’une fiche ou du guide. L2 traite la sélection territoriale et les commandes accessibles du globe. L3 importe la matrice validée par le maître d’ouvrage, propose ses 15 domaines et conserve les 267 identifiants natifs et les 333 rattachements. L4 lit les familles et les versions consultables depuis le catalogue. L5 distingue les références documentaires des jeux qualifiés et L6 isole les plans soumis aux préférences de l’espace. L8 complète le contrôle navigateur des deux motifs fournisseur avec données de test. Les conditions et preuves de recette figurent dans le [rapport Source](../../geodata/RECETTE-SOURCE-790.md).

## Design Source · Point SRC-6ab (7 décembre 2026, UTC)

- **SRC-6a · Vérifications documentaires locales.** Le dossier atteste huit empreintes et deux grilles livrées à 0,01°. La revue croisée relève 1 741 marqueurs HCP d'indisponibilité dans le CSV. Le mappage livré les range avec le vide sous `non-publiee`. La correction éventuelle de ce mappage relève d'un lot distinct sur décision du coordinateur. [Dossier de qualification](../../geodata/sources/references/src-6a-qualification.json) · [Revue croisée](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7475695481)
- **Porte Q · Bloqué.** La lecture des clauses GLO-90, PR-S1 et les preuves sur un banc autorisé restent attendues. Le visa M concerne la maquette de lecture. [Visa M](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7474088777)
- **SRC-6b · Cahier préparé.** Les quatre scénarios restent non joués. PR-S5, les fonctions SRC-4 requises et le banc autorisé conditionnent la reprise. P.118 réel exige l'original privé autorisé. [Cahier d'essais](source-v4/ESSAIS.md) · [Arbitrage de continuité](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7475881177)

## Synthèse d'une zone : critères, opportunités et demande (E21 ; PLA-504, PLA-507, PLA-508)

État : **implémenté en local** ; non accepté. Trois fiches du catalogue thématique ouvrent un même écran, « Synthèse de la
zone ». Critères, poids, bornes, seuils et hypothèses sont saisis par la personne ; Fadi n'en propose aucun.

- Calcul pur : `packages/geodata-model/src/multicritere.ts`. Un critère non évalué rend le total « partiel » (points acquis,
  part des poids évaluée, total possible) ; des poids dont la somme n'est pas 100 % ne donnent aucun total ; une contrainte non
  respectée l'emporte ; la stabilité se calcule sur les critères évalués ; besoin et demande solvable restent séparés.
- Versions figées et privées : migration 0182 `geodata_syntheses`, routes `GET` et `POST /syntheses`. Une valeur du catalogue
  n'est jamais enregistrée : sa source est relue, et le critère revient « à relire » si elle change ou disparaît.
- Fiches : `apps/api/src/lib/geodata/producteurs/synthese.ts`, toujours après les autres producteurs. Elles s'ouvrent quand la
  table archivée des 36 familles dit ces familles raccordées.
- Hors du lot : comparer plusieurs zones ; calendrier d'absorption ; relevé de demande observée (aucune source qualifiée).
- Tests : `multicritere.test.ts`, `producteurs/synthese.test.ts`, suite DB-3 `routes/geodata-syntheses.test.ts` (CI), recette
  `geodata-synthese.mjs` (hors préproduction).

## Cadrage de la Carte · F9-010 et X-263 (25 décembre 2026, Zurich)

- X-263 : un geste de la personne sur la carte (déplacer, zoomer, tourner) avant l'arrivée du site actif garde sa vue ;
  le cadrage initial sur le site y renonce (`empriseCadrageInitial`, champ `deplaceeParPersonne` ; le moteur MapLibre
  signale `parPersonne` d'après `originalEvent` de `moveend`).
- F9-010 : le premier ajout d'une couche ne recadre sur son étendue que si aucun site de projet n'est actif, aucune
  adresse de vue ne fixe la caméra et la personne n'a pas déplacé la carte (`empriseAjoutCouche`).
- Preuves : `apps/web/src/modules/geodata/site-prive-ops.test.ts` (cas purs et branchement de la page) ; recette
  `apps/web/e2e/geodata-cadrage-carte.mjs` (WebGL réel, API simulée) : rouge sans le correctif (vue de la personne
  reprise par le site ; couche qui quitte le site), verte avec ; inscrite à la tranche `geodata` de la CI.
  `geodata-source-contexte.mjs` reste verte. Aucun changement visuel, aucune migration.

## Synthèse de la vue · C02-184 (25 décembre 2026, Zurich)

- Correctif 1 du signalement `analyses/suivi/signalement-geodata-vue-chargement.txt` (course de jeton au chargement de la
  vue, Alt+V) : une couche n'est relue que si sa clé de lecture change (emprise arrondie, version, génération des
  données) ; un mouvement tardif qui rend la même emprise ne repasse plus les couches en « chargement ». Une réponse
  n'est retenue que si la couche attend encore cette clé (plus de jeton global qui jetait la dernière réponse utile).
- Preuves : `apps/web/src/modules/geodata/synthese-vue-ops.test.ts` (4 cas purs) ; recette `apps/web/e2e/geodata.mjs`
  (état par couche P3-4). Aucun changement visuel, aucune migration.

## Styles et vues de la carte · GEO-048, GEO-050, GEO-051, GEO-055, GEO-128 (25 décembre 2026, Zurich)

- Trait, épaisseur et hachures d'une couche, réglés à part du remplissage (`dessin` dans la composition) ; un indicateur
  actif garde les hachures pour les valeurs absentes.
- Styles gardés par compte (migration 0192, `geodata_styles`) : privés à la création, partagés seulement par leur auteur
  après lecture de ce qui part, sans jamais l'indiquer ; lien `?style=<identifiant>`. Fadi ne fournit aucun style.
- Altitude en bandes : limites et couleurs choisies par la personne, dites « choix d'affichage » ; image de l'altitude
  téléchargée après contrôle du droit d'export de la version affichée.
- Vue enregistrée : inclinaison (60 degrés au plus), globe, et miniature lue par le propriétaire seul.
- Preuves : `packages/geodata-model/src/styles-vues.test.ts`, `archimap.test.ts` ; `apps/api/src/routes/geodata-styles.test.ts`
  (DB-3) ; recette `apps/web/e2e/geodata-styles-vues.mjs` (deux comptes, FR 1 280 et EN 390 px), tranche `geodata-b`.

## Allers-retours par format · E71, PLA-126 (26 décembre 2026, Zurich)

- Chaque fichier remis par GeoData est relu par un autre lecteur que son écrivain, puis comparé à PostGIS ; tableau des
  écarts, des pertes et des refus de droits : `docs/geodata/allers-retours.md`.
- Corrigé : les DXF du diagramme et des courbes déclarent le mètre ; un fichier SKP dit pourquoi il est refusé.
- Preuves : `apps/api/src/routes/geodata-allers-retours.test.ts` (DB-3, GDAL) et `geodata-prix.test.ts`.
- Reste (X02) : aucun DXF de la carte entière.
## Export de carte · E64 (26 décembre 2026)

- GEO-105 concerne l'image PNG à la taille demandée. GEO-107 et GEO-108 ajoutent les feuilles SVG et PDF à l'échelle,
  avec les attributions et l'écart mesuré sur le fichier.
- La recette `geodata-export-carte.mjs` contrôle les dimensions des fichiers et les distances contre PostGIS sur base
  jetable. Le lot n'ajoute aucune migration.
