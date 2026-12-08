# État ASP-L05

| Critère J1 | Preuve locale |
| --- | --- |
| Trou, union, doublon et lacune | Zone de 100 m² avec trou de 4 m². Après découpe et union, la couverture vaut 66 m² sur 96 m², la lacune 30 m², soit 68,75 % de couverture. Requête produit exécutée sur PostgreSQL 16.9, PostGIS 3.5.2, PROJ 7.2.1 et GEOS 3.9.0. |
| Cas limites géométriques | La recette native vérifie aussi un multipolygone de 2 m², un simple contact de bord, une couche vide, un objet auto-intersecté, le domaine polaire, un autre espace et une autre révision. Tolérance absolue de recette de 0,000001 m² sur géométrie synthétique. |
| Qualification numérique | 13 tests Vitest sur l’absence ou la nullité du dénominateur, les géométries rejetées, les valeurs incohérentes, les lacunes et la tolérance de bruit numérique. |
| Accès et provenance | 8 tests du handler Express avec pilote de base simulé, dont version invisible, droit de calcul inconnu, révision de zone obsolète, couche provisoire et type incompatible. |
| Lecture par l’utilisateur | Chromium 156.0.8078.79, shell L01 et composant L05 réels, réponses HTTP simulées. Action explicite, surface non classée, origine, effacement du résultat après changement de couche et refus de calcul vérifiés. |

Le ratio mesure l’emprise documentée de la seule couche choisie. Une zone sans objet intersecté est entièrement non classée. L’API refuse la géométrie hors du domaine de projection et les entrées candidates invalides. La version 1 s’applique aux sommets projetés et reliés par segments droits. Aucune aire cadastrale, validation réglementaire ou aptitude à la mesure géodésique d’un long segment ne s’en déduit.

Le résultat HTTP est une mesure éphémère accompagnée de provenance. L’association à une révision d’étude sauvegardée, la publication d’un rapport et sa transmission relèvent des lots de persistance et de livraison. La chaîne HTTP authentifiée et les droits réels en préproduction restent à éprouver sur l’intégration.
