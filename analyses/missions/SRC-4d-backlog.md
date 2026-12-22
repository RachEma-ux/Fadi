# SRC-4d — Backlog et témoins

Les étapes commencent après visa du plan. Les délais relatifs expriment l’ordre de travail et dépendent du témoin numérique et des créneaux des fichiers partagés. Les éléments conditionnels demeurent ouverts jusqu’à un arbitrage écrit.

| Ordre | Travail et dépendance | Témoin attendu |
|---|---|---|
| 1 | Dès visa, nouvelle lecture de main, du créneau SRC-4c-R4 avec B et des droits. | SHA de départ et inventaire des fichiers convenus. Version, empreinte et état de lecture attribués à la révision de sélection. |
| 2 | Qualifier avec le fil GeoData un reçu surfacique existant et autorisé, puis soumettre son identité à Claude. | Provenance, produit, droits, couverture, repère, unité, résolution et empreinte vérifiables. En leur absence, statut non évalué ou motif d’indisponibilité selon la cause et décision sur le complément. |
| 3 | Après accord sur les fichiers, réutiliser le registre et implémenter le garde de disponibilité. | Couples exacts admis, versions différentes ou obsolètes écartées, statuts visibles. Fixtures uniquement en test. |
| 4 | Après preuve du reçu et accord visuel, intégrer le canevas et la libération avec A10. | Rendu WebGL2, géométrie réemployée, invalidation prouvée. Inscrire cette étape comme bloquée si le reçu manque. |
| 5 | Après validation du raccord, jouer les recettes et le cycle complet, puis soumettre à C et B. | Journaux par commande et SHA, captures à 1 280 et 390 px, diff SRC-0a et avis croisés. Lier la preuve du lot au registre SRC-7. |

## Témoins à exécuter

| ID | Donnée ou action | Assertion |
|---|---|---|
| T1 — Entrées admissibles | Terrain MNT autorisé, MNS distinct, bâti avec cotes ou géométrie autorisées. Fixture synthétique cantonnée au banc, site réel autorisé si fourni. | Le couple et l’empreinte correspondent. La scène et la provenance portent le bon produit, l’unité, le repère, la résolution effective et l’attribution. Un terrain valide seul s’affiche avec motif clair pour le bâti absent ou irrecevable. |
| T2 — Refus | Version voisine, empreinte incompatible, inventaire documentaire, droit inconnu ou refusé, emprise disjointe, repère vertical manquant, bâti 2D sans cote, profil seul, PNG ou courbes seules. | Rien de ces entrées n’alimente le noyau. 3D reste désactivé si aucune entrée ne passe, avec le motif visible. Un MNS n’est jamais recatégorisé en MNT. |
| T3 — Lacunes | Une cellule vide au sein d’une grille admissible, et une grille entièrement vide. | La cellule reste absente et n’obtient ni altitude zéro ni triangle comblant le vide. La grille entièrement vide conduit à un motif et aucun rendu de relief. |
| T4 — Révocation et réponses asynchrones | Retirer ou changer la révision, l’empreinte, les droits ou le territoire durant une lecture ou un maillage, puis livrer deux réponses en ordre inverse. | La vue invalide est retirée immédiatement. Seule la génération encore courante peut installer des ressources. Annulation quand l’API le permet et libération du reste, y compris au démontage. |
| T5 — Caméra et matériaux | Après obtention d’une géométrie, déplacer la caméra, redimensionner, puis changer la couleur par le banc d’intégration sans ajouter de commande. | Mêmes références de maillage, mêmes comptes de lecture et de calcul après la série. Le compte d’images peut augmenter. Une révision autorisée différente compte comme un nouveau calcul. |
| T6 — Socle WebGL2 | Chromium en rendu logiciel WebGL2, `navigator.gpu` absent, puis profil où `getContext("webgl2")` est refusé pour le canevas 3D. | La scène est rendue par WebGL2 dans le premier cas. Le second affiche le motif FR/EN, ne laisse ni boucle de rendu ni canevas orphelin et conserve l’accès aux autres modes et à la carte de Source. |
| T7 — Parcours Source | Carte, Tableau, Diagramme, Série temporelle, Profil / Coupe, 3D selon leur admissibilité, départ et retour à la fiche, sortie de Source. | Quatre blocs et ordre des six modes inchangés. Même carte et mêmes calques natifs. Sélection, filtre, territoire et état de consultation conservés selon la recette SRC-4c. Les droits et restrictions d’export et de fonds s’appliquent toujours. |
| T8 — Restitution | FR puis EN, clavier jusqu’au mode et retour, tactile à 390 puis desktop à 1 280 px, états admissible et indisponible. | 44 px minimum des commandes touchées, focus visible, contraste texte 4,5:1 minimum, aucun défilement horizontal et état annoncé en texte. Aucun nouveau raccourci global. |
| T9 — Non-régression et confidentialité | Diff des fichiers du lot contre SRC-0a et contrôle des requêtes sur changement de mode, retrait et déplacement de caméra. | Aucun appel d’acquisition ni sortie réseau privée. Aucun nouvel appel fetch dans l’adaptateur. Les recettes `geodata.mjs`, `geodata-terrain.mjs`, `geodata-emplacements.mjs` et `geodata-diagramme-p118.mjs` passent, avec les recettes Source de la base intégrée. |

## Répartition des preuves

- Tests purs du contrat et du cycle d’invalidation avec T1 à T4. Les outils de simulation ne fournissent jamais de données au code de production.
- Banc d’intégration et recette ciblée `geodata-source-3d.mjs` pour T5 à T8 sur le moteur réel dans Chromium. Relever le rendu effectif, le nombre d’appels au maillage et les motifs textuels, et conserver les deux captures dimensionnées. Un cas d’indisponibilité en production est nécessaire même si le rendu positif est joué avec une fixture.
- T9, garde d’indépendance et cycle complet de la [mission](SRC-4d-mission.md). Si une route API reçoit un mandat séparé, tests DB-3 en CI pour publication, identité et droits, avec preuve de la cible. Une restriction de banc est déclarée avec son résultat, sans masquer un test rouge.
- Rattacher aux critères V4.2 9, 12 à 18 et 23 à 27, 29. SRC-7 conserve la recette globale, la matrice complète et le créneau CI, notamment `E2E_DEFAUT`.

## Visa et suite conditionnelle

Le plan et les deux états de la maquette sont visés. La maquette reste dans #825. Claude attribue le créneau de `SourcePanel.tsx` à SRC-4d et l’intégration fournit celui de `en.json`. La remise de la garde et des témoins T2, T3 et T4 est fixée à 23 h 45 Zurich. G1 relève le témoin autorisé pour 22 h 30. Si aucun reçu n’est établi, livrer la seule garde et conserver le canevas bloqué. Le contrat relève alors du mandat séparé SRC-4e. [Visa](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7893926597) · [Décision](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7893931142)
