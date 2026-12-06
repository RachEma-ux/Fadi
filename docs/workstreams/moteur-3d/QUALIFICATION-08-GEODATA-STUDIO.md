# Mission Dot 08 — GeoData : qualification et transfert de provenance

## Périmètre de la preuve

Sur API réelle et PostgreSQL/PostGIS jetables, le témoin importé obtient un couple couche/version identique dans la réponse de couche, dans la composition et dans l'analyse. Il garde la référence de zone et sa révision. La couverture est mesurée par la méthode 2 (patch précédent), qui n'additionne pas les parties qui se recouvrent. 5 000 unités : 201 et couverture exacte sur le témoin ; 5 001 : 422 et aucun résultat partiel enregistré.

La qualification locale peut préparer une référence seule pour un futur passage à Studio. Elle refuse : source masquée ou remplacée, révision différente, source retirée ou non qualifiée, méthode obsolète, absence de droits ou données de test présentées comme données réelles. Une modification de style donne une nouvelle révision de composition mais ne change pas l'analyse, la géométrie ni son empreinte.

L'accès d'un compte à GeoData ne donne aucun droit d'attacher à un projet ou de diffuser à ses collaborateurs. En serveur : résoudre d'abord le droit d'écrire dans le projet ; résoudre les objets GeoData dans leur espace ; vérifier de nouveau droits, versions et audience ; attacher une référence dans le même acte de validation. Ne pas copier les réponses, la géométrie ou la fiche dans un champ de texte. Le contexte de référence ne prouve pas que le périmètre est P.118. Sur réouverture, une ancienne révision indisponible doit rester indisponible, jamais remplacée par la courante. Une révocation doit empêcher la lecture du futur rattachement sans effacer l'histoire technique.

**Frontière démontrée :** IF‑001, au blob ef0417eb, accepte les parcelles et pièces d'étape natives ; une source de type analyse-geodata reçoit 400 et ne crée aucune étude. Ne pas détourner piece-etape. Le premier passage natif requiert une extension explicite du contrat Studio et un port de résolution GeoData côté serveur, sans ouvrir une route ou une réserve de fichiers parallèle. Le lot 08 prépare et vérifie le signal côté GeoData ; cet état n'est pas une intégration S01/S02.

## Référence fonctionnelle : le bon archiMap

Le [produit Masslabs archiMap](https://archimap.masslabs-archi.com/fr) est la référence architecture. Le [dépôt theislab/archmap](https://github.com/theislab/archmap) est un homonyme destiné aux données unicellulaires ; il ne justifie aucun constat sur la cartographie d'un site.

| Capacité du produit de référence (déclarée par l'éditeur) | Réemploi Fadi | Preuve et limite |
| --- | --- | --- |
| Couches thématiques, styles, calques et palettes | Versions GeoData, composition, styles et Colorgram | Références réelles concordantes dans la recette ; pas d'évaluation exhaustive des palettes ou de la disponibilité de chaque couche. |
| Plan et analyses à partir d'une même zone | Zones, PlanZone, intersection PostGIS | Flux 2D / révision et analyse éprouvés localement ; aucun site P.118 attesté. Soleil F17 et autres méthodes sont à qualifier séparément. |
| [Axonométrie, éclatement et empilement](https://archimap.masslabs-archi.com/fr/site-diagram) | Contrats et primitives 3D du programme GDE | Hors portée de cette preuve : pas de parité native 3D attestée. |
| [Rapport multi-thèmes](https://archimap.masslabs-archi.com/fr/site-analysis-report) | Studio (étude), C2 (présentation), Parcours (portfolio) | Contrat de rattachement à compléter ; le résultat figé d'une analyse ne prouve pas la production du rapport. |
| [DXF / SVG / PDF des plans de site](https://archimap.masslabs-archi.com/fr/cad-site-plan) | Sorties natives à qualifier dans GDE et C2 | La fiche GeoData n'est pas un DXF, un SVG multicouche ni un plan d'architecte. Droits par usage à conserver. |

Cette matrice compare les workflows documentés, pas un nombre de pays, de fournisseurs ni de jeux de données. La disponibilité et l'attribution restent attachées à la source réellement résolue.

## Rejouer ces preuves

En local API avec base jetable et transport e-mail console :

    BASE_URL=http://127.0.0.1:3024 API_LOG=/chemin/journal node --import tsx apps/web/e2e/geodata-studio-contrat-lot08.mts

Le script du plafond fabrique des sources synthétiques via le service natif, avant publication ; il exige le nom de base jetable fadi_gde08_plafond et n'abaisse aucun garde-fou.
