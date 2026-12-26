# E70 · GWS-308 · Huit territoires représentatifs (GeoData V3, §55)

## Portée de la recette livrée

`apps/web/e2e/geodata-territoires.mjs` relit les trois producteurs inscrits dans
`apps/api/src/lib/geodata/producteurs/index.ts` : topographie, courbes de niveau et pentes. Une fiche est disponible
si la lecture retourne au moins une rubrique évaluée avec ses preuves. Une fiche de relief fermée porte son motif.

Les autres producteurs, dont la population, la densité, l’occupation du sol et les prix immobiliers, sont absents de
cette tête. La recette contrôle que leurs fiches restent fermées et les signale comme « producteur absent » dans
le relevé, sans donner de valeur. Elle compare le catalogue entier sur deux lectures HTTP 200, durée exclue.
Elle vérifie l’empreinte de l’édition livrée et exige chacune des familles de `GDE-L09-0-SOURCES.tsv` exactement
une fois. Une famille omise ou répétée invalide le relevé.
Les cas de terrain haute résolution et de repli mondial restent à jouer sur une base peuplée.

## Relevé historique du 26 décembre 2026

Les constats et tableaux qui suivent proviennent du passage d’origine sur une autre tête. Ils conservent les
observations de ce passage, dont les mesures de population, de densité, d’occupation du sol et de prix.

La recette du passage d’origine a été jouée vers 0 h (heure suisse) sur une base locale
jetable construite depuis le dépôt seul : migrations, `geodata:import-reference -- --archiver`, `--fiche toutes --livraison`
(64 fiches livrées publiées), `--decoupage` (1 487 communes). Service terrain-distant local pour l'occupation du sol à 10 m.
La base de CI n'a ni les fiches ni le découpage : la recette n'est pas inscrite en CI (elle s'arrête si le découpage manque).

Méthode. Une commune HCP RGPH 2024 par type est désignée par son code (choix de Fadi, raison dans chaque section). Le contour
est relu en base et le catalogue thématique est lu deux fois. La zone reprend le contour s'il est formé d'un seul polygone.
S'il comporte plusieurs polygones, la recette retient celui dont l'anneau extérieur a la plus grande aire plane dans les
coordonnées du contour (formule du lacet), avec tous ses trous. À égalité, elle retient le premier. La recette et le relevé
n'inscrivent aucune coordonnée et ne consultent aucun site privé.

Contrôlé à chaque fiche : une rubrique évaluée a une source publiée (version, empreinte, licence, attribution, date) ; une
rubrique non évaluée n'a aucune valeur et dit son motif. Dans le relevé ci-dessous, les deux lectures donnaient la même
projection des fiches sur les huit territoires. La recette corrigée vérifie les deux statuts HTTP 200 et compare aussi
l'empreinte, les pièces manquantes, la méthode et la portée, avec le reste du catalogue et hors durée.

### Constats du passage d’origine

1. **Relief non évalué partout, montagne comprise, dans cette base.** Les fiches topographie, courbes et pentes lisaient
   seulement le terrain haute résolution publié (`geodata_terrain_versions`) ; une base faite des fiches livrées n'en a aucun
   (les grilles Copernicus DEM à 0,01° sont des couches, pas un relief). Tranché par le coordinateur et fait au commit
   suivant : sans relief haute résolution, la topographie lit le terrain mondial déjà servi par Fadi (MNT lu à la demande,
   GEDTM30 en préproduction), le nomme avec sa source et son pas, et reste « partielle » (« Relief haute résolution » non
   évalué) ; pentes et courbes restent fermées avec un motif qui le dit ; source muette ou hors couverture : « non évalué ».
   Ici, aucun terrain mondial n'était publié (GLO-30 en quarantaine, hôte de GEDTM30 non joignable du conteneur).
   La recette corrigée distingue la fiche fermée avec son motif, la lecture d'un relief haute résolution et la lecture
   partielle du fond mondial. Cette dernière vérifie la version effectivement lue, son pas et la rubrique haute résolution
   sans valeur. La présence d'un jeu mondial dans l'inventaire ne suffit pas à constater une lecture. Le cas positif reste à rejouer.
2. **Population et densité lues sur les huit**, à la commune entière (RGPH 2024), y compris la commune saharienne.
3. **Occupation du sol lue sur les huit**, part couverte 100 % : à 10 m (tuiles d'origine) pour les zones sous le plafond de
   cellules (Béni Mellal, Sidi Abdelkhaleq, Moulay Bousselham), sur la grille publiée d'environ 1,1 km pour les autres.
4. **Prix immobiliers : Casablanca seule**, partiels (13 prix au m² publiés ; types de bien sans prix au m² : « non publié par
   l'éditeur »). Partout ailleurs : aucun prix publié et autorisé.
5. **Visibilité, ombres, transports, isochrones fermés partout**, avec leur motif (aucune source qualifiée, ou calcul fait
   dans la Planche). Les 25 autres familles du catalogue restent fermées sans composition de carte.
6. **Pauvre et riche en données ne diffèrent que par les prix** : les grilles nationales couvrent aussi la commune saharienne.
   La pauvreté d'un territoire ne se voit donc pas dans ces fiches ; elle se verrait sur des sources locales non livrées.
7. **Durées** : première lecture de 65 à 526 ms (plus lente quand le 10 m est lu une première fois ; jusqu'à 1,5 s au tout
   premier passage, cache distant vide), seconde de 67 à 559 ms (Casablanca la plus lente, prix compris). Mesures locales,
   sans charge, à titre indicatif.

### Relevé par type du passage d’origine


#### grande métropole : Commune de Tanger (code 1511010)

Raison du choix : commune urbaine de plus d'un million d'habitants (RGPH 2024).
Lu 3, partiel 0, non évalué 8 sur 11 fiches ; lectures 317 puis 256 ms, identiques ; autres familles du catalogue : 25, 0 disponibles.

| Fiche | État | Lu, ou motif | Source (édition, période) |
|---|---|---|---|
| topographie | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| courbes de niveau | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| pentes | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| visibilité | non évalué | Aucun relevé attesté des obstacles dans cette zone. | — |
| population | lu | 1 275 428 personnes | Limites administratives — communes (RGPH 2024) (RGPH 2024) |
| densité | lu | 8 555 personnes/km² | Limites administratives — communes (RGPH 2024) (RGPH 2024) |
| occupation du sol | lu | Bâti 37 %, Prairies 26 %, Couvert arboré 20 % ; 152 cellules d'environ 1 110 m | Occupation du sol du Maroc (ESA WorldCover 2021) (ESA WorldCover 10 m 2021 v200, lu le 2026-10-25, 2021) |
| prix immobiliers | non évalué | Aucun prix publié et autorisé pour les communes de cette zone. | — |
| ombres | non évalué | Les ombres sont calculées dans la Planche, pour une date et une heure données. Aucun résultat n’est gardé pour cette zone. | — |
| transports | non évalué | Aucun horaire de transport n’est qualifié pour cette zone. | — |
| isochrones | non évalué | Aucun réseau routable n’est qualifié pour cette zone. | — |

#### ville moyenne : Commune de Béni Mellal (code 50910101)

Raison du choix : commune entièrement urbaine, chef-lieu de région, environ deux cent mille habitants (RGPH 2024).
Lu 3, partiel 0, non évalué 8 sur 11 fiches ; lectures 401 puis 89 ms, identiques ; autres familles du catalogue : 25, 0 disponibles.

| Fiche | État | Lu, ou motif | Source (édition, période) |
|---|---|---|---|
| topographie | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| courbes de niveau | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| pentes | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| visibilité | non évalué | Aucun relevé attesté des obstacles dans cette zone. | — |
| population | lu | 209 594 personnes | Limites administratives — communes (RGPH 2024) (RGPH 2024) |
| densité | lu | 4 074 personnes/km² | Limites administratives — communes (RGPH 2024) (RGPH 2024) |
| occupation du sol | lu | Couvert arboré 37 %, Prairies 22 %, Bâti 22 % ; 709 631 cellules d'environ 9 m | Occupation du sol du Maroc (ESA WorldCover 2021) (ESA WorldCover 10 m 2021 v200, tuiles d’origine, 2021) |
| prix immobiliers | non évalué | Aucun prix publié et autorisé pour les communes de cette zone. | — |
| ombres | non évalué | Les ombres sont calculées dans la Planche, pour une date et une heure données. Aucun résultat n’est gardé pour cette zone. | — |
| transports | non évalué | Aucun horaire de transport n’est qualifié pour cette zone. | — |
| isochrones | non évalué | Aucun réseau routable n’est qualifié pour cette zone. | — |

#### zone industrielle : Commune de My Abdellah (code 61810501)

Raison du choix : commune du complexe industriel et portuaire de Jorf Lasfar (choix de Fadi).
Lu 3, partiel 0, non évalué 8 sur 11 fiches ; lectures 126 puis 110 ms, identiques ; autres familles du catalogue : 25, 0 disponibles.

| Fiche | État | Lu, ou motif | Source (édition, période) |
|---|---|---|---|
| topographie | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| courbes de niveau | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| pentes | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| visibilité | non évalué | Aucun relevé attesté des obstacles dans cette zone. | — |
| population | lu | 103 993 personnes | Limites administratives — communes (RGPH 2024) (RGPH 2024) |
| densité | lu | 565 personnes/km² | Limites administratives — communes (RGPH 2024) (RGPH 2024) |
| occupation du sol | lu | Cultures 74 %, Prairies 19 %, Bâti 6 % ; 182 cellules d'environ 1 109 m | Occupation du sol du Maroc (ESA WorldCover 2021) (ESA WorldCover 10 m 2021 v200, lu le 2026-10-25, 2021) |
| prix immobiliers | non évalué | Aucun prix publié et autorisé pour les communes de cette zone. | — |
| ombres | non évalué | Les ombres sont calculées dans la Planche, pour une date et une heure données. Aucun résultat n’est gardé pour cette zone. | — |
| transports | non évalué | Aucun horaire de transport n’est qualifié pour cette zone. | — |
| isochrones | non évalué | Aucun réseau routable n’est qualifié pour cette zone. | — |

#### zone rurale : Commune de Sidi Abdelkhaleq (code 61170527)

Raison du choix : commune sans population urbaine (RGPH 2024).
Lu 3, partiel 0, non évalué 8 sur 11 fiches ; lectures 427 puis 85 ms, identiques ; autres familles du catalogue : 25, 0 disponibles.

| Fiche | État | Lu, ou motif | Source (édition, période) |
|---|---|---|---|
| topographie | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| courbes de niveau | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| pentes | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| visibilité | non évalué | Aucun relevé attesté des obstacles dans cette zone. | — |
| population | lu | 6 141 personnes | Limites administratives — communes (RGPH 2024) (RGPH 2024) |
| densité | lu | 57 personnes/km² | Limites administratives — communes (RGPH 2024) (RGPH 2024) |
| occupation du sol | lu | Cultures 81 %, Prairies 17 %, Arbustes 1 % ; 1 502 368 cellules d'environ 9 m | Occupation du sol du Maroc (ESA WorldCover 2021) (ESA WorldCover 10 m 2021 v200, tuiles d’origine, 2021) |
| prix immobiliers | non évalué | Aucun prix publié et autorisé pour les communes de cette zone. | — |
| ombres | non évalué | Les ombres sont calculées dans la Planche, pour une date et une heure données. Aucun résultat n’est gardé pour cette zone. | — |
| transports | non évalué | Aucun horaire de transport n’est qualifié pour cette zone. | — |
| isochrones | non évalué | Aucun réseau routable n’est qualifié pour cette zone. | — |

#### territoire montagneux : Commune d'Asni (code 70410703)

Raison du choix : commune du Haut Atlas, sans population urbaine (choix de Fadi).
Lu 3, partiel 0, non évalué 8 sur 11 fiches ; lectures 78 puis 67 ms, identiques ; autres familles du catalogue : 25, 0 disponibles.

| Fiche | État | Lu, ou motif | Source (édition, période) |
|---|---|---|---|
| topographie | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| courbes de niveau | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| pentes | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| visibilité | non évalué | Aucun relevé attesté des obstacles dans cette zone. | — |
| population | lu | 22 637 personnes | Limites administratives — communes (RGPH 2024) (RGPH 2024) |
| densité | lu | 84 personnes/km² | Limites administratives — communes (RGPH 2024) (RGPH 2024) |
| occupation du sol | lu | Prairies 54 %, Couvert arboré 30 %, Sol nu ou végétation clairsemée 14 % ; 256 cellules d'environ 1 109 m | Occupation du sol du Maroc (ESA WorldCover 2021) (ESA WorldCover 10 m 2021 v200, lu le 2026-10-25, 2021) |
| prix immobiliers | non évalué | Aucun prix publié et autorisé pour les communes de cette zone. | — |
| ombres | non évalué | Les ombres sont calculées dans la Planche, pour une date et une heure données. Aucun résultat n’est gardé pour cette zone. | — |
| transports | non évalué | Aucun horaire de transport n’est qualifié pour cette zone. | — |
| isochrones | non évalué | Aucun réseau routable n’est qualifié pour cette zone. | — |

#### littoral : Commune de Moulay Bousselham (code 42811107)

Raison du choix : commune côtière atlantique avec sa lagune (choix de Fadi).
Lu 3, partiel 0, non évalué 8 sur 11 fiches ; lectures 376 puis 93 ms, identiques ; autres familles du catalogue : 25, 0 disponibles.

| Fiche | État | Lu, ou motif | Source (édition, période) |
|---|---|---|---|
| topographie | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| courbes de niveau | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| pentes | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| visibilité | non évalué | Aucun relevé attesté des obstacles dans cette zone. | — |
| population | lu | 32 643 personnes | Limites administratives — communes (RGPH 2024) (RGPH 2024) |
| densité | lu | 276 personnes/km² | Limites administratives — communes (RGPH 2024) (RGPH 2024) |
| occupation du sol | lu | Cultures 41 %, Couvert arboré 23 %, Prairies 20 % ; 1 680 383 cellules d'environ 9 m | Occupation du sol du Maroc (ESA WorldCover 2021) (ESA WorldCover 10 m 2021 v200, tuiles d’origine, 2021) |
| prix immobiliers | non évalué | Aucun prix publié et autorisé pour les communes de cette zone. | — |
| ombres | non évalué | Les ombres sont calculées dans la Planche, pour une date et une heure données. Aucun résultat n’est gardé pour cette zone. | — |
| transports | non évalué | Aucun horaire de transport n’est qualifié pour cette zone. | — |
| isochrones | non évalué | Aucun réseau routable n’est qualifié pour cette zone. | — |

#### territoire pauvre en données : Commune de Tichla (code 120660307)

Raison du choix : commune saharienne de moins de dix mille habitants (RGPH 2024), loin de toute source locale.
Lu 3, partiel 0, non évalué 8 sur 11 fiches ; lectures 65 puis 71 ms, identiques ; autres familles du catalogue : 25, 0 disponibles.

| Fiche | État | Lu, ou motif | Source (édition, période) |
|---|---|---|---|
| topographie | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| courbes de niveau | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| pentes | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| visibilité | non évalué | Aucun relevé attesté des obstacles dans cette zone. | — |
| population | lu | 6 735 personnes | Limites administratives — communes (RGPH 2024) (RGPH 2024) |
| densité | lu | 1 personnes/km² | Limites administratives — communes (RGPH 2024) (RGPH 2024) |
| occupation du sol | lu | Sol nu ou végétation clairsemée 100 % ; 10 878 cellules d'environ 1 107 m | Occupation du sol du Maroc (ESA WorldCover 2021) (ESA WorldCover 10 m 2021 v200, lu le 2026-10-25, 2021) |
| prix immobiliers | non évalué | Aucun prix publié et autorisé pour les communes de cette zone. | — |
| ombres | non évalué | Les ombres sont calculées dans la Planche, pour une date et une heure données. Aucun résultat n’est gardé pour cette zone. | — |
| transports | non évalué | Aucun horaire de transport n’est qualifié pour cette zone. | — |
| isochrones | non évalué | Aucun réseau routable n’est qualifié pour cette zone. | — |

#### territoire riche en données : Commune de Casablanca (code 6141010)

Raison du choix : seule commune avec une édition de prix publiée (FeenWay), en plus du recensement et des grilles nationales.
Lu 3, partiel 1, non évalué 7 sur 11 fiches ; lectures 526 puis 559 ms, identiques ; autres familles du catalogue : 25, 0 disponibles.

| Fiche | État | Lu, ou motif | Source (édition, période) |
|---|---|---|---|
| topographie | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| courbes de niveau | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| pentes | non évalué | Aucun relief publié et autorisé ne couvre cette zone. | — |
| visibilité | non évalué | Aucun relevé attesté des obstacles dans cette zone. | — |
| population | lu | 3 215 935 personnes | Limites administratives — communes (RGPH 2024) (RGPH 2024) |
| densité | lu | 14 876 personnes/km² | Limites administratives — communes (RGPH 2024) (RGPH 2024) |
| occupation du sol | lu | Bâti 81 %, Cultures 13 %, Prairies 4 % ; 212 cellules d'environ 1 109 m | Occupation du sol du Maroc (ESA WorldCover 2021) (ESA WorldCover 10 m 2021 v200, lu le 2026-10-25, 2021) |
| prix immobiliers | partiel | 13 prix au m² publiés (prix-m2-vente, prix-m2-location) ; non évalué : Prix au m² non publié par l’éditeur. | Prix immobiliers affichés — baromètre FeenWay, Casablanca (28.02.2026 - 30.10.2026) |
| ombres | non évalué | Les ombres sont calculées dans la Planche, pour une date et une heure données. Aucun résultat n’est gardé pour cette zone. | — |
| transports | non évalué | Aucun horaire de transport n’est qualifié pour cette zone. | — |
| isochrones | non évalué | Aucun réseau routable n’est qualifié pour cette zone. | — |
