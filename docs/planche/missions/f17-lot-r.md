# F17.R · Analyses : recette du lot R

État : Recette ou réparation à cadrer sur le prérequis exact. Vague : V4. Cette branche contient la mission de préparation, pas une fonctionnalité livrée.

## Travail à faire

Traiter la reprise F17.R et sa recette : retrouver le prérequis exact, reproduire les cas bloquants, corriger les écarts du seul lot R et ne pas attribuer au Cas 4 une dépendance non démontrée.

## Source, dépendances et limites

- Inventaire « lots-restants-2026-12-04.md » communiqué par Roch et plan d’exécution intégral du 4 décembre 2026. Retrouver le point de décision et la maquette exacts du lot dans le fil de la famille. Ne pas attribuer une fonction à ce numéro sans cette preuve.
- Faire valider la référence et la disponibilité de la capacité consommée. Ne pas attendre une autre vague si ce prérequis est déjà livré.
- Périmètre Planche seulement ; préserver les fonctions déjà livrées. Ne pas modifier la production.

## Preuve de sortie

Vérifier d’abord le socle 0 par PR, code et recette ; #653 ne suffit pas. Pour chaque analyse, vérifier hypothèses, références, unités, résultats attendus et refus si données insuffisantes. Séparer résultat calculé et déclaration de conformité.

Associer chaque changement à sa source. Lorsque le lot est déclenché : ajouter un contrôle positif et un refus motivé, vérifier la recette utilisateur et les régressions pertinentes, noter le SHA exact. Repartir du vrai main avant l’ouverture de la PR, vérifier les conflits et la capacité CI ; conclure seulement après fusion, publication en préprod et recette.

Base de préparation au 4 décembre 2026 : 861215d74d5d5372add24f358b31403a92f22281.

## Prérequis retrouvé (4 décembre 2026, recette du 5 décembre)

« L'extension 5 » est celle du tableau des sept extensions de la famille F17, **pas** la cinquième extension du cas 1
(`analyses/catalogue-extensions/cas-1/regroupement.md`, § 5 « Parois, baies et structure », sans rapport avec le soleil) :

| Source (lecture seule, `/mnt/project-files/analyses/`) | Ligne | Contenu |
|---|---|---|
| `familles/F17-Analyses/Mission.md` | 23 | Extension 5 = Sunpath (R. Wu) : « Course du soleil sur l'année et diagramme de masques depuis un point », état **couvert**, missions « recette, M2 » |
| `catalogue-extensions/analyse-extensions/analyse-extensions.md` | 231 | Fiche de l'extension : diagramme de course du soleil sur l'année pour un lieu et une date choisis ; diagramme de masques pour une journée en tenant compte des bâtiments voisins → tracé 3D (annuel et journalier) depuis l'Emplacement, masques vus d'un point choisi |
| `catalogue-extensions/analyse-extensions/analyse-extensions.csv` | 889 | Même fiche (n° 874, F17, « partiel », lu sur le README) |
| `familles/F17-Analyses/Mission.md` | 37-40 | M2 : état, recette de l'extension 5 (« une journée choisie en plus des trois dates fixes »), hors périmètre (projection orthographique, analemmes, base de villes) |
| `familles/F17-Analyses/Mission.md` | 46, 77 | Relief et bâtiments non modélisés « non évalués » ; course et masques : recette seule |
| `familles/F17-Analyses/Feuille de Route - F17 Analyses (énergie, soleil, structure).md` | 24, 81 | Lot R : recette contre l'extension 5 ; pas de maquette, « la course solaire livrée fait foi » |
| idem | 30 | NOAA vérifié à 0,05° près contre le cas d'essai publié ; masques en tranches de 2° ; course au pas de 10 min |
| idem | 31 | Lieu = Emplacement ; « sans Emplacement, la commande est refusée avec son motif, comme la course solaire » |
| idem | 86-87 | Soleil sans réfraction, tranches de 2°, écart écrit dans la légende « comme pour la course solaire » ; masques incomplets écrits sur la carte |
| idem | 103 | Décision 5 de Roch : journée au choix dans la course solaire, oui (lot 2) |

## Livré (inventaire)

- `packages/sandbox-planche-model/src/soleil-l5.ts` : `positionSoleil` (NOAA d'après Meeus, sans réfraction, heure légale),
  `silhouetteMasques` (intervalles de hauteur par tranche de 2°, face porteuse, auvent), `estMasque`, `courseSolaire`
  (21 juin, 21 mars, 21 décembre, pas de 10 min, `journee` du lot 2). PR #530 (cas 2, lot 5,
  `docs/planche/lots/catalogue-cas-2-lot-5.md` ligne 21) ; journée choisie : lot 2 (`docs/planche/lots/f17-lots-1-2.md` ligne 19).
- Interface : commande `course-solaire` (Ctrl+Maj+Espace, Maj+T, S, panneau Ombres) ; `panneaux-l5.tsx`
  `DiagrammeCourseSolaire` (stéréographique r = R·tan(z/2), ligne 152) ; `Planche.tsx` lignes 5469-5524.
- Tests existants : `soleil-l5.test.ts` (10 tests dont SPA/NREL Golden 2003 à 0,05°), `etude-solaire.test.ts` lignes 91, 124
  (journée choisie, diagramme 3D) ; recettes e2e `planche-emplacement-soleil.mjs` lignes 220-244 et
  `planche-etude-solaire.mjs` lignes 247-322.

## Recette : exigence → source → couverture → preuve

Tests ajoutés : `packages/sandbox-planche-model/src/soleil-recette-r.test.ts` (10 tests, verts). « R:n » renvoie à la ligne
du test dans ce fichier.

| # | Exigence | Source | Couverture | Preuve |
|---|---|---|---|---|
| 1 | Position du soleil exacte (référence publiée, ≤ 0,05°) | FdR 30 | Couverte | `soleil-l5.test.ts:12` (SPA, Golden 17.10.2003) ; R:35 déclinaison −7,78507° (±0,0005°), Meeus exemple 24.a de la 1re édition tel que cité par oce (https://search.r-project.org/CRAN/refmans/oce/html/sunDeclinationRightAscension.html) ; R:40 équation du temps 13 min 42,6 s (±3 s), documentation pymeeus (https://pymeeus.readthedocs.io/en/stable/examples/ex-Sun.html) |
| 2 | Course du soleil sur l'année (solstices, équinoxe) | Mission 23 ; analyse-extensions.md 231 | Couverte (trois dates ; analemmes hors périmètre, Mission 40) | R:47 hauteur à midi = 90° − \|φ − δ\| et azimut (46°, 10°, −33,9°) ; R:57 lever/coucher cos H₀ = −tan φ·tan δ, azimut du lever cos A = sin δ / cos φ, pas de 10 min sans trou ; e2e `planche-emplacement-soleil.mjs:238` |
| 3 | Une date choisie en plus des trois dates fixes | analyse-extensions.md 231 ; Mission 39 ; FdR 103 | Couverte | R:96 (quatrième course = soleil de ce jour) ; `etude-solaire.test.ts:125` ; e2e `planche-etude-solaire.mjs:307-322` |
| 4 | Heure légale du fuseau de l'Emplacement | Mission 11 | Couverte | `soleil-l5.test.ts:21` ; R:82 plus haut point au midi légal 12 h + (décalage − 4λ − E)/60 à 5 min |
| 5 | Diagramme de masques depuis un point, objets voisins compris | analyse-extensions.md 231 ; Mission 23 | Couverte | R:109 mur : tranches 135°–225° seules, hauteur entre atan(H·cos Δ/D) des bords ; R:138 soleil caché sous la hauteur apparente, visible au-dessus, périodes = points masqués ; R:167 seuil 45° ; e2e `planche-emplacement-soleil.mjs:240` |
| 6 | Masques par tranches de 2° | FdR 30, 86 | Couverte | R:109 (`PAS_SILHOUETTE`), R:138 |
| 7 | Azimuts vrais (vrai nord de l'Emplacement) | Mission 38 ; FdR 31 | Couverte | R:130 nord à 90° = décalage de 45 tranches ; `soleil-l5.test.ts:31` |
| 8 | Projection stéréographique | Mission 11 | Couverte par lecture seule (code d'interface) | `panneaux-l5.tsx:152` r = R·tan((90° − h)/2) ; pas de test unitaire (formule dans le composant) |
| 9 | Relief et bâtiments non modélisés « non évalués », écrit | Mission 46 ; FdR 87 | Couverte | message `planche.l5.course.limites` (`messages.ts:1632`) affiché sous le diagramme (`panneaux-l5.tsx`) |
| 10 | Sans réfraction et tranches de 2° écrits dans la légende de la course | FdR 86 | **Écart d'interface**, corrigé après la validation 106 (voir `docs/planche/lots/f17-lot-r.md`) | « sans réfraction » n'est écrit que dans le panneau Ombres (`messages.ts:1646`), pas sous le diagramme ; « tranches de 2° » n'est écrit nulle part pour la course solaire (seulement pour les Heures d'ensoleillement, `messages.ts:1708`) |
| 11 | Sans Emplacement, refus motivé « comme la course solaire » | FdR 31 | **Écart d'interface**, corrigé après la validation 106 (voir `docs/planche/lots/f17-lot-r.md`) | `Planche.tsx:5470` ouvre l'outil sans contrôle ; `disponibiliteSoleil` (`commandes-objets.ts:1117`) ne refuse pas `course-solaire` ; la course prend la latitude du panneau Ombres (défaut 46°, `vue-planche.ts:153`) et n'écrit pas « lieu non déclaré », contrairement au pied d'image du lot 2 |
| 12 | Tracé 3D de la course autour du site | analyse-extensions.md 231 ; Mission 38 | Hors lot R (lot 2, livré) | `etude-solaire.test.ts:63-109` ; e2e `planche-etude-solaire.mjs:247-304` |

Remarque (calcul, hors exigence) : le décalage du fuseau était pris à 12 h pour toute la journée
(`Planche.tsx`, `decalageLegal(…, 12)`). Un jour de changement d'heure, seules les heures qui précèdent le changement
étaient décalées ; en Europe centrale, ce sont des heures de nuit (soleil couché). Ce point est corrigé après la
validation 106 : voir `docs/planche/lots/f17-lot-r.md`.

Aucun écart de calcul trouvé : aucune correction de code. Les écarts 10 et 11 demandent une maquette et une décision.

## Maquettes des écarts 10 et 11 (5 décembre 2026)

`analyses/familles/F17-Analyses/maquettes/f17-lotR/` : `f17-lotR-a-legende-course.png` (écart 10),
`f17-lotR-b-refus-sans-emplacement.png` (écart 11, refus recommandé), `f17-lotR-c-variante-lieu-non-declare.png`
(variante), `README.md` (5 points à valider, dont le décalage lu à 12 h un jour de changement d'heure). Validation 106
(5 décembre 2026, coordinateur par délégation) : toutes les recommandations retenues, livrées comme décrit dans
`docs/planche/lots/f17-lot-r.md`.
