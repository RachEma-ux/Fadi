# GDE-L13b · Lots L06 à L11 sur P.118 : écrits, joués sur base locale

Suite de GDE-L13a (jalon J6). Base : `claude/project-thread-jhk8tw-gde-l13-r4` (`00e691d58`, L13a et ses
correctifs). Les emplacements « à compléter » de la recette `apps/web/e2e/gde-p118.mjs` sont remplacés par des
contrôles écrits pour le jeu P.118 (joués sur base locale par l'intégration) : calques réels des fiches qualifiées, sans le raster quand le lot porte sur la
géométrie. Le bloc `aCompleter` sort du manifeste `donnees/gde-p118.json`.

## Nouvel état « partiel »

Un lot dont une partie ne peut pas être prouvée sur ce jeu nomme cette partie dans `preuves.nonEvalue`. Il est alors
`partiel` : le rapport l'écrit « non évalué : … » et il n'est jamais compté vérifié. Seul `echec` fait échouer la recette.

## Contrôles écrits, joués sur base locale (22.12.2026)

**État : joués par l'intégration, sur base jetable locale** (PostGIS 16 avec GEOS 3.12, rôle `fadi_app`, build de
production, Chromium) ; seule la CI fait foi. Résultat : 9 lots vérifiés (zone, L01 à L05, L10a, L11 export GLB,
EN 390), 6 partiels, 0 échec. Chaque lot partiel nomme ce qui n'est pas évalué :

| Lot | Joué | Non évalué |
|---|---|---|
| L06 axonométrie | partiel | brouillon analytique créé depuis l'interface ; navigateur sans WebGL2 dès l'ouverture |
| L07 éclaté | partiel | borne haute de l'espacement ; réglage de l'interface ; translations horizontales |
| L08 annotations | partiel | statuts estimé, mesuré, calculé (aucun indicateur de repère déclaré dans le jeu) |
| L09 catalogue | partiel | aucune famille disponible sur la sélection L02 |
| L10b timeline (lecteur) | partiel | lecteur sur une timeline P.118 enregistrée ; animation ; chapitres au clavier dans l'interface |
| L11 GLB (aller-retour 3D) | partiel | droit d'export négatif ; réglage d'éclatement avant export ; translations des nœuds |

Correctifs de l'intégration (relecture de L13b-r1) :
- **L08** : la preuve illustrative et l'ancre du repère viennent du serveur (`POST /geodata/api/diagrammes/reperes`, comme
  le panneau Annotations), jamais d'une source écrite par la recette.
- **L06** : la sélection n'était jamais montrée en Plan. C'était l'écran : au retour en Plan, la lecture 3D reçue du
  serveur n'était plus retenue et la sélection était effacée. `DiagrammeEtude` garde désormais la lecture de la même
  révision en Plan, et une lecture en cours ne retire plus la sélection (un refus, une panne ou une scène sans l'objet
  la retirent). La recette contrôle la sélection en Plan après l'aller-retour.
- Le lot L11 de L13b est nommé « L11 GLB (aller-retour 3D) » ; le lot « L11 export GLB » de l'intégration (découpage,
  deux remises identiques, refus du diagramme L03) est gardé à côté.

L06, L07 et L11 visent une **révision analytique** créée par l'API : `definition` adossée au découpage L02 (gabarit
`superposition`, calques vectoriels du jeu, sources analytiques, résultat épinglé). Sans elle, le serveur ne sert ni
lecture 3D ni GLB.

| Lot | Contrôle écrit (à jouer) | Non évalué (nommé dans le rapport) |
|---|---|---|
| L06 | Lecture 3D de l'API sur la révision analytique, préparée comme le client : identité de picking unique et identique à la relecture. Interface : la révision analytique est rouverte (Révisions, Rouvrir), Axonométrie, « Sélectionner au centre » au clavier, l'objet choisi correspond à un seul objet de la lecture 3D ; retour au Plan, plan SVG identique, sélection relue (non écrite en dur) ; perte du contexte WebGL2, avis et plan inchangé. Aucun découpage, catalogue ni export pendant l'aperçu ; l'écouteur de requêtes est retiré même en cas d'échec | Brouillon analytique créé depuis l'interface (elle n'applique pas le découpage L02) ; navigateur sans WebGL2 dès l'ouverture |
| L07 | `decalagesEclates` 0, espacement, négatif refusé ; export GLB du serveur à 0, 100 m puis 0 : même fichier au retour, tampon binaire identique, décalage vertical des calques égal à rang × espacement | Borne haute de l'espacement ; réglage d'éclatement de l'interface non manipulé ; translations horizontales des nœuds non comparées |
| L08 | Repère illustratif enregistré et relu à l'identique ; un repère « mesuré » sans indicateur déclaré est refusé en 404 | Statuts estimé, mesuré, calculé : aucune version du jeu ne déclare d'indicateur de repère |
| L09 | Catalogue lu sur la sélection P.118 du découpage L02 ; si aucune famille n'est disponible, le lot est « non évalué » ; sinon chaque famille activée est adossée à des sources du jeu, qualifiées, avec attribution et licence | Règle « indisponible sans producteur » et nombre de familles (36) : relus de l'archive, vrais par construction |
| L10b | Modèle pur du lecteur sur une timeline déclarée par la recette : pas déterministe, borne, mouvement réduit, pas nul, accès aux chapitres. Interface : aucun lecteur de récit pour P.118 | Lecteur sur une timeline P.118 enregistrée ; animation jouée, éclatement et absence de calcul pendant l'animation ; chapitres au clavier dans l'interface (seule `chapitreVoisin` est contrôlée) |
| L11 | Export GLB relu de la révision analytique : glTF 2.0, nœud racine contrôlé sur `diagrammeId` et `revision` seulement (message fixe), un nœud par calque vectoriel avec version et empreinte, identifiants égaux à la lecture 3D ; raster visible refusé avec son motif | Droit d'export négatif ; réglage d'éclatement avant export ; translations des nœuds |

Capture ajoutée : `gde-p118-fr1280-axonometrie.png` (dessin masqué comme les autres). Le rapport ne contient ni
coordonnée ni cadrage : la position du repère L08 n'y est pas écrite, et aucune assertion ne recopie `extras` (repère
local) dans un message d'écart.

## Contrôles

- Hors navigateur : `node --check`, présence des fonctions chargées (`preparerAxonometrie`, `decalagesEclates`, `entreesCanoniquesDiagramme`, `lireConteneurGlb`,
  `avancerTimeline`, `chapitreVoisin`, `progressionDuChapitre`), routes (`axonometrie`, exports `glb`,
  `catalogue-thematique`, `annotations` à l'enregistrement). E2E_HORS inchangé (gde-p118 y était).
- Non jouée par l'auteur ; jouée par l'intégration sur base locale (voir plus haut). Un écart d'interface ou d'API se lit
  comme `echec` du lot concerné, avec son message.
- Mesures de performance L13 : toujours `null`, « non mesurées (L13) ».
