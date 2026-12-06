# CE-00 · caractérisation de l’existant (Mission #682, lot 00)

- Base : `185fcbd8f464d3888b594a711d4ffdcaf51511da`. L’[inventaire](ANCRES.md)
  garde les 31 identifiants de l’audit V2. La [matrice de comportement](MATRICE-C01-C31.md)
  qualifie les mêmes 31, distingue la présence, le résultat sur doubles et
  les résultats réellement mesurés. Aucune modification du code produit.
- Les bancs vérifient les blobs d’entrée dont ils mesurent les fonctions.
  Pour les tests Vitest, le résultat qualifie la copie locale assemblée.
  Les cinq ancres qui différaient ou en étaient absentes (C24, C25, C28,
  C30, C31) ont été lues dans les blobs GitHub exacts, sans en déduire un
  rejeu. L’installation PostgreSQL de la recette terrain emploie le schéma
  de la copie assemblée (30 migrations) et les services principaux vérifiés
  au SHA fixé. Ce n’est pas la preuve que l’arborescence assemblée entière
  est identique à `main`.

## Résultats et conclusions utiles

| Chaîne | Preuve exécutée | Lecture |
| --- | --- | --- |
| C01/C04/C11, ordonnanceur et transfert | 200 tâches mesurées et 30 d’échauffement, deux processus/essais et vrais Worker Threads Node | Déduplication/annulation/remplacement, reprise, délai et résultats tardifs couverts par Vitest. La mesure exerce l’ordonnanceur, pas le Worker Chromium Studio. Attente et exécution séparées dans chaque trace. |
| C12, projection Studio | 360 mesures et 54 échauffements, trois tailles et trois modes | Un document stable remaille 0 objet, une édition locale 1. Résultat identique au calcul complet, avec réutilisation d’un morceau non touché. À 1 024 boîtes, p50 `4,590 / 0,281 / 0,401 ms` (cache vide / stable / édition). Ce sont trois états de la même version, pas un gain d’un nouveau moteur. |
| C09, import Planche OBJ | 12 mesures et 2 témoins écartés du résumé ; Worker réel et protocole du dépôt, via pont Node | 120 et 1 200 triangles, 6 essais chacun ; intégrité stable, refus 2 400 > 2 000, fichier illisible et annulation. Mesure totale incluant démarrage et échanges ; le temps de pose à l’écran n’est pas inclus. Le débit réglé est explicite, pas une mesure de vitesse mobile. |
| GD-08, lecture analytique | PostGIS réel, requêtes extraites octet pour octet de deux blobs distincts, 48 mesures et 12 échauffements | À la base, le chevauchement renvoie à tort 0 m² hors couverture contre 36 255 134,97 m² attendus sur le témoin. Le candidat déjà remis donne l’aire attendue et refuse 5 001 au lieu de tronquer. À 2 500 entrées ici, p50 ~38 ms (base) / ~104 ms (candidat) : le coût géométrique de l’union ne signifie ni régression de la même fonctionnalité ni budget de production. |
| C17, dérivés | 8 mesures et 2 échauffements sur GDAL local, rasters 60×40 et 192×128 | Altitude/pente/ombrage COG, courbes et couverture, NoData exclu, tailles et empreintes stables. |
| C17/C18/C19, cycle durable terrain | Deux bases jetables et deux volumes distincts ; import, traitement, rejeu idempotent, revue, file, trois artefacts, refus compte tiers et expiration | GeoTIFF, GeoJSON et DXF : octets et SHA-256 relus. Le chemin métier est exécuté directement, distinct de l’exposition HTTP ; la prise de travail par l’exécuteur conteneur n’est pas mesurée. |

111 tests ciblés verts sur la copie locale : 50 Studio ordonnanceur/Worker,
4 import/compression, 57 géométrie / clients OCCT / stockage local. Les clients
d’OCCT sont testés ; ce nombre ne valide pas un vrai chargement OCCT Chromium.

## Rejouer à données identiques

Préparer une copie du SHA de référence avec les dépendances Fadi. Depuis sa
racine exporter `FADI_SOURCE="$PWD"`. Ces scripts n’instrumentent ni la
production ni la préproduction et n’acceptent pas de base distante.
Les sorties JSON contiennent l’ordre et les temps bruts, non un seuil de CI.

- Exécuter `node --import tsx docs/workstreams/moteur-3d/ce-00/banc-ordonnanceur.mts`,
  puis, de la même façon, `banc-maillage.mts`, `banc-import.mts` et
  `banc-derives.mts` (GDAL avec COG requis pour le dernier). Deux bancs sont
  rejoués dans un second processus sans réutiliser les entrées en mémoire.
- `bash docs/workstreams/moteur-3d/ce-00/lancer-postgis.sh` crée un serveur local
  jetable avec PostgreSQL 17 et PostGIS. Choisir `PG_BINDIR` si nécessaire.
  Le script n’écrit pas dans une base existante. `CE00_MODE=terrain` charge
  le schéma Fadi de la copie, crée des comptes synthétiques non connectables,
  effectue le cycle métier puis détruit la base et les fichiers.
- Pour le différentiel SQL uniquement, le second jeu `CE00_VARIANTE=candidate-7450782580`
  exige le blob du candidat, non intégré dans ce lot. On peut passer
  `CE00_SOURCE_ETUDES` vers un fichier source alternatif ; le SHA correspondant
  reste obligatoire. Le candidat est celui de [la recette 08](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7450782580),
  pas un changement publié par CE-00.
- Résumés : p50/p95 par rang supérieur dans chaque groupe en excluant les lignes
  `echauffement`. Avec 4 à 8 mesures d’un groupe, p95 peut être le maximum.
  Mesures de référence locales et synthétiques, sans charge de production ni
  extrapolation aux tailles réelles.

## Frontières et mesures non obtenues

- Les transitions et limites de fichiers, le transfert, la durée Node,
  l’aire PostGIS, les empreintes et la file terrain sont des preuves séparées.
  La lecture d’une zone protégée ou d’une révision obsolète, via la route
  HTTP d’analyse, n’est pas exercée dans le banc SQL. Le contrôle demandeur
  du cycle des exports est exercé au niveau service, pas via une session HTTP.
- **Mesures navigateur hors des bancs fournis** : le lot CE-00 ne livre
  pas de lanceur ni de verdict Chromium pour le Worker (C02/C03), OCCT
  (C05/C06/C07), la pose et la réduction (C09/C10), le rendu (C13/C23),
  les quotas et comptes (C15/C16) ou les déroulés natifs (C25/C26/C28/C30/C31).
  Les preuves Node/PostGIS de ces lignes ne valent pas mesures navigateur.
  Le lot 16 fournit un pilote indépendant à périmètre limité, pas une recette
  navigateur complète des 31 composants. Téléphone physique, WebGPU et
  consommation d’octets GPU ne sont pas mesurés par CE-00.
- Transport de source externe, S3, envoi mail, compose préprod, publication
  C2 par HTTP et client MCP ne sont pas exercés dans cette recette. Les
  mécanismes décrits restent identifiés à leur frontière métier.
- Décisions CE-01 à CE-08 : conserver les branches spécialisées (ordonnanceur
  interactif / calcul exact / file terrain), unifier les contrats de résultat
  et de révision, jamais confondre cache d’objets en mémoire et stockage durable.
  La différence de comportement en cas de chevauchement ou de plafonnement
  relève de la qualification de la donnée, pas d’une optimisation de rendu.
