# Données de regroupement de l'onglet Source (Mission Design Source)

7 décembre 2026, 7 h 05 heure suisse. **Propositions à viser par le coordinateur ; rien n'est chargé en base** (D-GD-29 : le chargement passe par le lot SRC-0d, depuis un fichier archivé dans `geodata_fichiers`).

Recherche faite à la demande de Roch (« regarde dans GitHub ou dans Drive les derniers fichiers ajoutés par ChatGPT ») : aucune liste des natures ni `matrice-metier.json` dans les branches du dépôt (209 branches lues), les issues et PR, ni dans le Drive accessible. Les données se trouvaient **dans la maquette HTML** fournie par Roch (écran 7, données embarquées) ; elles en sont extraites par `outils/extraire.py`.

| Fichier | Contenu | Origine | Contrôle |
|---|---|---|---|
| `natures-109.json` | Nature de chacune des 109 références | 59 relevées dans la maquette (rangs 1-6 → N02-N07, 0 → inconnue) ; 50 **reconstituées** par producteur (`outils/completer.py`), chaque ligne marquée | Comptes exacts du concept §4.3 retrouvés : N02 47, N03 3, N04 47, N05 6, N06 4, N07 1, inconnue 1, N01 0 ; 109 identifiants, tous présents au registre de main |
| `referentiels-logiques.json` | 15 référentiels logiques, sous-familles natives et pistes **ordonnées par identifiant du registre** | Maquette, écran 7 (identique au concept §4.2) | Toutes les sous-familles existent dans la taxonomie (267 codes) ; toutes les pistes existent au registre |
| `domaines-metier-familles.json` | 15 domaines métier M01–M15 → familles natives | Maquette, écran 6 | 32 familles sur 33 : A04 (imagerie) n'apparaît dans aucun domaine de l'écran 6 alors que le concept compte 28 sous-familles en M01 (A01–A04) |

**Toujours manquant** : `matrice-metier.json` (333 rattachements par sous-famille). La correspondance par familles de l'écran 6 permet une lecture métier au niveau famille ; la lecture par sous-famille reste « non disponible » tant que le fichier n'est pas fourni.

Choix de reconstitution à viser (50 lignes) : institutions publiques marocaines et OFS → N02 (dont MA-SOIL, INRA Maroc) ; PRIVATE-GEOTECH → N03 ; organismes internationaux et programmes scientifiques → N04 (dont GL-GBIF, GL-EPSG) ; PROJ, Natural Earth, Nominatim, OurAirports → N05 (exemples du concept) ; Climate Central → N06. Les comptes du §4.3 imposent cette répartition.

## Décision du coordinateur (7 décembre 2026, 6 h 55 heure suisse ; délégation de Roch du 6.12 18 h 46, « mode auto »)

`natures-109.json` et `referentiels-logiques.json` sont retenus comme sources de SRC-0c, à une condition. Chaque nature garde sa provenance (« maquette » ou « reconstitué par producteur ») en base, dans l'API et dans l'interface. Les 50 lignes reconstituées restent corrigibles avec justification et ne sont jamais présentées comme vérifiées. En attendant `matrice-metier.json`, redemandé à Roch, la lecture métier se fait par famille seulement (M01–M15), avec A04 affichée « non rattachée ».

## `matrice-metier.json` fournie par Roch (7 décembre 2026, 7 h 06 heure suisse)

Le fichier est versé tel quel. Schéma `fadi-proposition/vue-metier/1`, statut `proposition_soumise_validation`, commit source `ceea5f49`. Le blob du registre `ca86aeef` est identique sur main. Contrôle `outils/controler-matrice.py` :

- Les 267 sous-familles sont rattachées, sans doublon ni code inconnu ; 333 rattachements, 63 sous-familles transversales.
- Le nombre de sous-familles par domaine (M01 28 … M15 36) est identique au tableau du concept §4.1.
- Les 109 références de `natures-109.json` sont toutes couvertes : chacun des 267 codes cités par le registre a au moins un domaine. **Aucun code ne manque et aucun n'est en trop.**
- Les règles se répartissent en 238 « héritage famille à valider » et 29 « exception explicite à valider ».
- A04 (imagerie) est rattachée à M01 : la lacune de l'écran 6 venait de la maquette, pas des données. `domaines-metier-familles.json` n'est plus nécessaire et reste comme trace.

**Statut pour SRC-0c/0d/0e** (lecture du coordinateur) : la matrice est chargée telle quelle, avec son statut. Chaque rattachement garde sa règle (« héritage famille » ou « exception explicite ») et l'état « à valider ». L'API et l'interface l'affichent ; rien n'est présenté comme validé. La lecture métier par sous-famille devient possible, avec cette mention.
