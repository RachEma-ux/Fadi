# G01 — Matrice de conformité et portes / Compliance matrix and gates

**Référence / Baseline** : `main@743dbb78d5fcefbb3112d3e6d6432c51774057f2`, vérifiée le 6 décembre 2026. Source fonctionnelle : matrice V2.1 `01-matrice-V2.1-moteurs.md`, et GeoData V3 §50–56 pour les portes supplémentaires. Les 140 identifiants d’origine restent inchangés. Ce lot documentaire ne change ni les données, ni la CI, ni le produit.

La [matrice TSV](G01-MATRICE-CONFORMITE.tsv) relie chaque exigence à un fichier source contrôlé, une recette attendue et, lorsque repéré, un test voisin. Le [relevé G00](G00-AUDIT-PERIMETRE.md) sépare le code visible, les tests et les fonctions seulement déclarées par ArchiMap. Pour **96** exigences, un test apparenté a été relevé ; **44** réclament un test propre ou une qualification de l’oracle. Dans les deux cas, la recette par exigence décrit l'objectif et ne déclare pas une parité acquise. Aucun accès authentifié ArchiMap n’a été utilisé.

| État / Status | V2.1 | Fadi au SHA audité | Lecture / Meaning |
|---|---:|---:|---|
| E | 14 | 15 | Capacité identifiée côté GeoData, sans verdict de recette / Implementation found, not acceptance |
| P | 30 | 33 | Couverture partielle / Partial coverage |
| R | 13 | 33 | Réemploi candidat ailleurs dans Fadi / Reuse candidate elsewhere in Fadi |
| N | 55 | 18 | Non identifié dans le périmètre inspecté / Not found in the audited scope |
| I | 14 | 13 | Indices insuffisants / Insufficient evidence |
| D | 14 | 28 | Source, droit ou qualification externe requis / External data, rights or qualification needed |
| **Total** | **140** | **140** | 46 reclassements statiques ; **aucun taux de parité** / No parity rate |

Les reclassements R incluent notamment les calculs solaires F17, les encodeurs Studio et les primitives de fabrication Planche. Ils ne changent pas le périmètre de GeoData ni l’autorisation de portage. La capacité technique ne justifie ni une donnée par bâtiment extrapolée d’un recensement agrégé, ni l’export d’un fond interdit, ni un modèle scientifique déclaré conforme sans étalon.

## Portes transversales V3 / V3 cross-cutting gates

| ID | Preuve constatée à ce SHA / Evidence at this SHA | Recette de clôture / Acceptance check | État statique |
|---|---|---|---|
| INT-01 | [Tests indépendance interface](../../../apps/web/src/modules/geodata/independance.test.ts) et [API](../../../apps/api/src/routes/geodata-independance.test.ts). **16 tests passés** sur cette archive, et contrôle des frontières réussi. | Refuser les imports inverses et les dépendances au contexte d’un projet ; rejouer à chaque raccord. | E |
| INT-02 | [Machine d’état cartographique](../../../apps/web/src/modules/geodata/carte/etat-moteur.ts), [tests](../../../apps/web/src/modules/geodata/carte/etat-moteur.test.ts) et test d’indépendance pour le chargement différé. | Naviguer sans WebGL, vérifier le message/repli au navigateur et le chargement de MapLibre à l’ouverture réelle. Pas de test Chromium exécuté ici. | P |
| INT-03 | [Coordonnées GeoData](../../../packages/geodata-model/src/coordonnees.ts) et [référence métier](../../../packages/geodata-model/src/reference-site.ts). | Aller-retour sur deux points connus, axes, unités et datum vertical vérifiés ; sans transformation qualifiée, refuser la conversion. | P |
| INT-04 | [Méthode d’intersection déclarée](../../../apps/api/src/routes/geodata/etudes.ts), [analyse terrain pure](../../../packages/geodata-model/src/terrain/analyse.ts). | Comparer chaque analyse à un étalon avec unité, source, tolérance documentée, limites et cas de refus. Les autres analyses restent ouvertes. | P |
| INT-05 | [Ordonnanceur Studio](../../../apps/web/src/modules/studio/taches/ordonnanceur.ts) et [tests](../../../apps/web/src/modules/studio/taches/ordonnanceur.test.ts) ; aucune équivalence automatique avec stockage GeoData. | Remplacer et annuler un résultat en cours, vérifier que réponses tardives et anciennes versions ne changent pas le dernier résultat valide. | R |
| INT-06 | [Hôte Worker](../../../apps/web/src/modules/studio/workers/hote-worker.ts) et [tests](../../../apps/web/src/modules/studio/workers/hote-worker.test.ts) ; acquisition serveur dans un périmètre distinct. | Déclencher panne, délai, annulation et concurrence ; mesurer reprise et quota sur base jetable puis navigateur, sans contourner les gardes. | R |
| INT-07 | [Moteur 3D Studio](../../../apps/web/src/modules/studio/vue3d/moteur-3d.ts) et [fond terrain](../../../apps/api/src/lib/geodata/terrain/fond-mondial.ts). | Raccord multiscalaire terrain/bâti, désignation, temps de trame, mémoire mobile et perte de contexte sur scène qualifiée. | R |
| INT-08 | [Décisions et rapports terrain](terrain/DECISIONS.md). Le rapport reprend des mesures historiques, pas les performances de ce SHA. | Répéter mesure à froid/chaud avec machine, navigateur, dataset et budget déclarés ; rapporter p50/p95, pas un seul temps. | P |
| INT-09 | [Référence de site](../../../packages/geodata-model/src/reference-site.ts), [recette du plan de situation](../../../apps/web/e2e/geodata-diagramme-p118.mjs). | P.118 : source et couverture autorisées, révision figée, réemploi inspectable en Studio et livrable validé seulement dans Parcours. | P |
| INT-10 | 140 entrées, chacune avec constat et critère. Les chiffres et gabarits des guides publics ne sont pas un catalogue nominatif. | Inventorier la référence par accès légitime, puis jouer toutes les recettes, ou noter une porte externe par exigence. | I |
| INT-11 | Frontières et `npm run typecheck` complets réussis sur l’archive avec le correctif modèle séparé ; GeoData : **438/438**. | Build, CI et recette navigateur sur la tête réellement intégrée, puis SHA préprod attesté. Les tests locaux ne remplacent pas ce contrôle. | P |

### Contrôles associés, sans changer le dénominateur

- **V3-DONNÉE** : distinguer valeur, style et fond fournisseur. D-GD-32 ne doit pas être cité comme interdit absolu : D-GD-55 lève en partie la règle pour la coloration activée d’après un indicateur réel, sans écraser son style sauvegardé. [ADR GeoData](../../continuity/decisions/ADR-GEODATA-02.md). Recette : zéro explicitement mesuré, valeur absente et style utilisateur ; vérifier l’export selon les droits.
- **V3-PORTÉE** : [Site de référence](../../../packages/geodata-model/src/reference-site.ts) et registre versionné, données privées par défaut ; exiger une preuve d’autorisation séparée à chaque projection de donnée.
- **V3-DONNÉES TÉMOINS** : les cas synthétiques mesurent un comportement, pas l’aptitude d’un territoire ni une qualification scientifique. À la clôture, comparer les huit types de territoires du §55, dont un pauvre en données, sans compléter artificiellement.
- **V3-DÉPENDANCES** : G05/G07 peuvent réemployer carte, couches et mesures légères ; G10/G17/G18 et les analyses lourdes exigent leurs dépendances 3D/Compute validées. Un succès de recette locale ne vaut pas approbation de ce raccord.

**English summary.** This source audit maps all 140 original requirements to a repository artifact and an acceptance check; it does not assert parity, shipment or deployment. The commercial benchmark has no authenticated catalogue here. Access rights, data coverage and computational validity must each be demonstrated, with no estimate substituted for a missing value. The 11 V3 gates are reported separately.
