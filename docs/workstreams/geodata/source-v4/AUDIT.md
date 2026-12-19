# SRC-0a · Audit de l’onglet Source et des composants partagés

19 décembre 2026 · Codex C · [mandat de Claude](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7872408921) · [plan §3](https://github.com/RachEma-ux/Fadi/blob/5918eb3f/analyses/concepts/Fadi-Mission-Design-Source-Plan-Implementation-V1.md#L91) · [concept V4.2, §6 à 8 et §13](https://github.com/RachEma-ux/Fadi/blob/5918eb3f/analyses/concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md#L321).

**Constat.** La carte et les lectures documentaires sont réutilisables. La conservation versionnée des données retenues reste à construire. Les quatre commandes de consultation subsistent dans le bloc 2. Leur retrait demande une vérification fonction par fonction. Les six commandes du bloc 4 sont désactivées sur le candidat examiné.

**Références de lecture.** Socle [main 5918eb3f](https://github.com/RachEma-ux/Fadi/tree/5918eb3f), après #799 et #807. [PR-S2 #808](https://github.com/RachEma-ux/Fadi/pull/808) à `f3d5c869`, [PR-S3](https://github.com/RachEma-ux/Fadi/compare/d085abca...96e501e4) à `96e501e4` sur `d085abca`, [patch d’intégration](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7871753449) séparé. [PR-S4](https://github.com/RachEma-ux/Fadi/compare/3b599ce1...1b0bc8e2) gelée à `1b0bc8e2`. Ces candidats sont distingués du code fusionné. Les chemins web courts partent de `apps/web/src/modules/geodata/`, ceux des routes de `apps/api/src/routes/geodata/`.

## 1. Carte, actions et consommateurs

| Élément lu | Contrat et non-régression attendue |
|---|---|
| [PageGeoData.tsx](https://github.com/RachEma-ux/Fadi/blob/5918eb3f/apps/web/src/modules/geodata/PageGeoData.tsx#L1284-L1344), lignes 573–595, 669–693, 1284–1344, 1477–1489 et 1548–1550 | Une carte montée. Source reçoit catalogue, erreur, territoire, zone pays/code/rang, retour des emprises, rechargement et centrage. Globe quand Source est actif et le site privé inactif. Contours, pays au clic, longitude normalisée, réponse tardive écartée. Rotation, pause et reprise, préférence de mouvement, interaction et recentrage. Au retour, restaurer la caméra de la composition. Le zoom ne choisit aucun territoire. |
| `carte/moteur.ts` 163–170, `carte/moteur-maplibre.ts` 723–769, `panneaux/Disponibilite.tsx` 109–116 | Projection globe ou Mercator, ciel, contours et emprises temporaires. Le survol, le focus et la sélection pilotent les emprises SU-4. Les effacer en quittant la vue ou le contexte. Aucun ajout de couche à la composition par simple centrage. Préserver attribution et restrictions des fonds. |
| `panneaux/BarreOutilsCarte.tsx` 152–200, `geodata.css` 594 et 620–623 | Zoom, nord, position, plein écran, étiquettes, mini-carte, légende, impression, synthèse, regroupement, lien et site. Export et impression de la composition bloqués depuis le globe, PageGeoData 1187–1188 et 1234. Carte à gauche, panneau 46 % au bureau, carte en tête et panneau en dessous sur téléphone. Aucun second moteur ni déplacement permanent. |
| `panneaux/BarreTerritoriale.tsx`, `site-prive-ops.ts`, PageGeoData 153, 282, 573, 890–896 et 1522 | Le pays, le chemin territorial, la zone et la révision du site ont leur propre identité. Vérifier le chargement initial du statut privé et le changement de fond avant cadrage. Le booléen initial à faux ne suffit pas à prouver l’absence de fuite. SU-3 protège les requêtes serveur, SU-7 doit aussi contrôler le trafic navigateur. |
| `client.ts`, `etat/usePanneaux.ts`, `panneaux/TableauDeBord.tsx`, `panneaux/consultation.tsx`, `panneaux/FicheTerritoriale.tsx` | Le catalogue est partagé avec Catalogue et Gestion des données. L’objet sélectionné alimente la fiche et le volet. Maintenir table attributaire, styles, couches, légende, Terrain, Champs et Colorgram dans leurs usages actuels. Le tableau de bord reste monté pendant les transitions. |
| [Navigation](https://github.com/RachEma-ux/Fadi/blob/5918eb3f/packages/geodata-model/src/tableau-de-bord.ts#L312-L332) | Outre Source, vérifier Cartes thématiques (caméra et composition), Chiffres clés 2024 (zone et valeurs absentes), Tableaux RGPH 2024 (tri, CSV et thèmes sans CEE), CEE 2024 (indicateurs séparés), Concepts et définitions (FR/AR) et Fiche d’information (objet et retour). Préserver historique et navigation globale. |

## 2. Destination des vues

Le plan §1.1 décrit trois vues historiques. [Sur main](https://github.com/RachEma-ux/Fadi/blob/5918eb3f/apps/web/src/modules/geodata/panneaux/SourcePanel.tsx#L167-L205), le parcours Fournisseurs de #799 s’y ajoute. [Sur PR-S3](https://github.com/RachEma-ux/Fadi/blob/96e501e4/apps/web/src/modules/geodata/panneaux/SourcePanel.tsx#L275-L432), le bloc 2 conserve les quatre accès. Le tableau distingue la destination prévue et les contrôles à garder avant toute suppression.

| Accès actuel | Destination et vérifications |
|---|---|
| Sources (registre), ancien registre documentaire | Axe Fournisseurs et fiche fournisseur/produit du bloc 2. Conserver recherche, domaine, famille, sous-famille, preuve, référence directe ou retirée, identifiant, licence, formats, accès HTTPS, limites, natures avec rang et provenance, liens métier et huit droits. Conserver le diagnostic explicite sans exécution et les actions SU-5 contrôlées. |
| Données, ancienne Disponibilité | Fiche de donnée du bloc 2 et matrice SU-4. Conserver regroupements domaine/famille/nature, filtre d’état, compteurs, publié, vérifié, déclaré, candidat, aucun et hors territoire. Distinguer inconnu et absence, justificatifs et motifs commerciaux. Garder l’ordre documentaire des pistes indépendant du classement SU-4, l’aperçu autorisé et le retour avec emprises et focus. |
| Couches publiées, anciennes Données publiées | Consultation d’une version depuis la qualification, puis référence explicite dans le bloc 3. Conserver recherche, famille et sans rattachement, attribution, version, licence, droits, retrait, détail ciblé et centrage. Le catalogue complet ne devient jamais une sélection implicite. |
| Fournisseurs, réglages complémentaires de #799 | Préserver catégories, types, préférences de l’espace, droits de modification, conflits de révision et motifs de refus. Proposer au coordinateur un accès contextuel depuis l’axe Fournisseurs ou sa fiche. Un libellé producteur, un fournisseur actif et un produit qualifié restent distincts. |

Préserver `GuideSource`, fermeture clavier et retour du focus, sélection et position de consultation. Le bloc 1 combine Familles, Nature et Fournisseurs par union dans un axe et intersection entre axes. La preuve reste un filtre. Les lectures métier et référentiels sont dans Familles. Le correctif `f3d5c869` empêche une recherche taxonomique de contourner les axes dans SU-4. La fiche de donnée utilise le registre complet pour les pistes. L’hôte ne fournit pas encore de priorité contextuelle. La qualité reste non évaluée sans mesure, même pour une version qualifiée.

## 3. Persistance du bloc 3 et garde des droits

| Socle examiné | Ce qu’il porte et limite pour SRC-4a |
|---|---|
| SU-1 et SU-2, `registre-sources.ts`, migrations 0023, 0024 et 0043 | Registre, natures, métier, référentiels, projections, sélection croisée et diagnostic à la demande. Les générations identifient la révision lue. Aucun ensemble de références retenues par l’espace. |
| SU-4, `disponibilite.ts`, 0026 | Correspondances, matrice et emprises calculées pour un territoire. Ni l’état de la cellule ni la couverture déclarée ne confèrent un droit à la référence. |
| `fournisseurs.ts`, 0044, et `acquisitions.ts`, 0027, 0045, 0046, 0048 | Préférences révisionnées par espace, activation et plans SU-5 avec capacités, portée et motifs. Garder le contrôle d’accès serveur et l’action explicite. Une retenue ne déclenche ni activation, ni préparation, ni téléchargement. |
| [cartes.ts](https://github.com/RachEma-ux/Fadi/blob/5918eb3f/apps/api/src/routes/geodata/cartes.ts#L49-L87), D-GD-36 | Compositions et collections référencent des couches/versions ou des cartes. Réutiliser le principe de références, le contrôle de révision et la relecture par `GET /versions/etats` pour retrait, droit perdu et version plus récente, sans substitution automatique. Une référence en instruction peut ne posséder aucune couche. |
| `etudes.ts`, `sites.ts` (0025), `colorgram.ts` (0028), `champs.ts` (0033) | Zones et analyses, sites privés, palettes et brouillons, champs et récits ont des finalités propres. Aucun de ces supports ne réunit le contrat du §8.2. |

**Lacune confirmée sur les bases inspectées.** Aucune route de retenues ni stockage complet dans Source. Dans `panneaux/source/QualificationSource.tsx` et `BoutonRetenir.tsx`, Retenir reste désactivé avec un motif. Le bloc 3 est vide. Pour SRC-4a, soumettre à Claude le stockage Postgres additif et la route `/geodata/api/source/retenues` prévus en cas de lacune. La décision de schéma reste au coordinateur.

Conserver identifiants et versions, contexte et emprise, période, usage, variables, droits, limites et état. Distinguer instruction et version consultable. Réévaluer les droits par usage et espace avant réutilisation, signaler révocation et obsolescence, permettre le retrait. Aucune copie des données ni persistance de projet dans le navigateur. Conserver les gardes de `routes/geodata/index.ts` (authentification, site privé et réponses privées). Aucun élargissement d’autorisation par la sélection.

## 4. Six modes, capacités constatées

Dans `SourcePanel.tsx` à `96e501e4`, lignes 421–432, les six boutons portent le motif « aucune donnée retenue consultable ». La présence d’un outil ailleurs ne rend aucun de ces modes opérant dans le bloc 4.

| Mode | Ressource existante | Condition d’ouverture |
|---|---|---|
| Carte | Carte unique de Source, emprises SU-4, styles et Colorgram | Raccorder seulement les couches retenues et consultables, conserver légende, attribution, droits, échelle et résolution effective. |
| Tableau | `panneaux/consultation.tsx` et `GET /couches/:id/table` dans `consultation.ts` | Vérifier variables, unités, tri, pagination et compatibilité avant comparaison. |
| Diagramme | `GraphiqueFiche.tsx` et `GraphiqueSvg` de `TableauDeBord.tsx` | Distribution, barres et pyramides selon la donnée. Distinguer effectifs et taux, dénominateur vérifié. GDE #682 sur mandat seulement, selon la réserve E6 du plan. |
| Série temporelle | Courbe du tableau de bord avec interruption aux valeurs manquantes | Vérifier au moins deux dates et l’unité de comparaison. Une courbe disponible ne garantit pas une série temporelle qualifiée. |
| Profil / Coupe | `Terrain.tsx`, `terrain-ops.ts` et `POST /terrain/profil` | Échantillonnage altimétrique sur tracé, lacunes et transitions explicites. Aucune coupe générale déduite du seul profil de terrain. |
| 3D | Noyau `apps/web/src/lib/moteur-3d/`, navigation, sélection et ressources GPU | Pas de scène de présentation Source observée. Attendre le contrat A10 et des entrées autorisées. Le globe sert à naviguer. Aucun moteur parallèle ni recalcul métier sur changement de couleur ou de caméra. |

## 5. Périmètre gelé et fichiers sous contrôle

La référence est la rubrique « Fichiers autorisés » de chaque [mission](https://github.com/RachEma-ux/Fadi/tree/5918eb3f/analyses/missions), complétée par les visas écrits de #692. Le relevé des fichiers changés ne vaut pas extension de mandat.

| Lot | Périmètre de travail |
|---|---|
| SRC-0a et 0b | `docs/workstreams/geodata/source-v4/AUDIT.md` pour cet audit. Maquette séparée dans `maquette/` selon SRC-0b. La [V4.2 validée](https://github.com/RachEma-ux/Fadi/tree/5918eb3f/analyses/concepts/maquette-source-v4.2-validee) reste la référence. Aucun changement de code par l’audit. |
| SRC-0c à 0e, #772 | `docs/geodata/sources/registre/` pour natures, référentiels et matrice, migration additive 0043, import `apps/api/src/lib/geodata/registre-*`, routes de regroupement, `packages/geodata-model/src/source/selection-croisee.ts` et tests. Socle en lecture pour les autres lots. |
| SRC-1a à 1c, #808 | `panneaux/SourcePanel.tsx`, composants, filtres, instantané, styles dédiés et tests de `panneaux/source/`, client et catalogue anglais. CSS limité au panneau. Isoler le correctif de restriction des axes de `Disponibilite.tsx` et son test. La modification de `geodata-source-refus.mjs` ligne 50 cible désormais le bouton de mode et conserve les assertions. Faire vérifier ces écarts à la liste initiale et les inscriptions CI par la veille. |
| SRC-2a à 2c, PR-S3 | Composants de qualification et fiches, tests, styles et catalogues locaux. [Visa de lecture du registre](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7870293580) limité à la requête existante, son test et le type reçu. [Raccord](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7870720328) limité à l’import et au bloc 2. Réutilisation de PlansAcquisition intact. [Catalogue anglais et CI](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7871674057) remis au fil d’intégration. |
| SRC-3a et 3b, PR-S4 autonome | `panneaux/source/ContexteTerritorial.tsx`, modèle `packages/geodata-model/src/blocs.ts`, D-GD-60, structure Bloc additive et lecture associée selon [plan et visas](https://github.com/RachEma-ux/Fadi/blob/1b0bc8e2/analyses/missions/SRC-3ab-plan-execution.md). Le raccord UI n’existe pas encore dans le diff gelé. Soumettre les points de raccord, tests et fichiers partagés avant de les modifier. |
| SRC-4a, 4b et 5 | `panneaux/source/BlocRetenues.tsx`, `BlocPresentation.tsx`, `ModeCarte.tsx`, `ModeTableau.tsx`, raccords à `PlansAcquisition.tsx` et `apps/api/src/lib/geodata/acquisitions/`. La lacune de persistance est documentée au §3. Aucun schéma décidé par cet audit. |
| SRC-4c et 4d | `panneaux/source/ModeDiagramme.tsx`, `ModeSerie.tsx`, `ModeProfil.tsx`, `ModeTroisD.tsx` et adaptateur autorisé. Réutiliser les composants natifs sous leurs contrats existants. |
| SRC-6a, 6b et 7 | Fiches de `docs/geodata/sources/`, `docs/workstreams/geodata/source-v4/ESSAIS.md` puis `RECETTE.md`, `apps/web/e2e/geodata-source.mjs` et inscription CI avec vérification de la liste E2E_DEFAUT. |

**Accès exclusif.** `PageGeoData.tsx`, `apps/web/src/lib/i18n/en.json` et `.github/workflows/ci.yml` exigent le créneau du coordinateur. Dans `SourcePanel.tsx`, respecter l’auteur et le point d’insertion désignés. Réutiliser les outils territoriaux, la carte, les services de confidentialité et le modèle de site. Geler les autres onglets, la navigation et les moteurs partagés, Studio, Parcours, Planche, le référentiel administratif et `init.sql`. Toute extension requiert une décision distincte.

### Contrôle des écarts

- PR-S2 à `f3d5c869` sur `5918eb3f` comporte 26 fichiers. Le [diff de #808](https://github.com/RachEma-ux/Fadi/pull/808/files) est à relire à chaque changement de tête.
- PR-S3 à `96e501e4` sur `d085abca` comporte 22 fichiers. Les deux blocs de patch ajoutent quatre chemins à l’intégration. Dans la simulation contre `f3d5c869`, les 26 chemins du delta sont exactement ces 22 et ces quatre. Aucun changement de PageGeoData, moteur, autre onglet ou module consommateur dans ce delta.
- PR-S4 à `1b0bc8e2` comporte cinq commits sur `3b599ce1` et 21 fichiers. La simulation directe contre `5918eb3f` signale un conflit ajout/ajout sur `analyses/missions/SRC-3ab-mission.md`. Rejouer les commits après PR-S3 selon le signal de la veille. Avant la remise, vérifier 0052 et 0053 sur main et dans les PR ouvertes, puis renuméroter si Studio a pris le premier numéro. Préserver l’ordre index concurrent puis tables et gardes.

<details>
<summary>PR-S3 · branche publiée · 22 fichiers</summary>

```text
analyses/missions/SRC-2abc-mission.md
analyses/missions/SRC-2abc-plan-execution.md
apps/api/src/lib/geodata/registre-sources.test.ts
apps/api/src/lib/geodata/registre-sources.ts
apps/web/src/modules/geodata/client.ts
apps/web/src/modules/geodata/panneaux/SourcePanel.tsx
apps/web/src/modules/geodata/panneaux/source/BlocQualification.test.ts
apps/web/src/modules/geodata/panneaux/source/BlocQualification.tsx
apps/web/src/modules/geodata/panneaux/source/BoutonRetenir.tsx
apps/web/src/modules/geodata/panneaux/source/FicheDonnee.test.ts
apps/web/src/modules/geodata/panneaux/source/FicheDonnee.tsx
apps/web/src/modules/geodata/panneaux/source/FicheFournisseur.test.ts
apps/web/src/modules/geodata/panneaux/source/FicheFournisseur.tsx
apps/web/src/modules/geodata/panneaux/source/NaturesReference.tsx
apps/web/src/modules/geodata/panneaux/source/PastilleEtat.tsx
apps/web/src/modules/geodata/panneaux/source/QualificationSource.tsx
apps/web/src/modules/geodata/panneaux/source/donnee/messages.ts
apps/web/src/modules/geodata/panneaux/source/fiche-donnee.css
apps/web/src/modules/geodata/panneaux/source/fiche-fournisseur.css
apps/web/src/modules/geodata/panneaux/source/fournisseur/messages.ts
apps/web/src/modules/geodata/panneaux/source/messages.ts
apps/web/src/modules/geodata/panneaux/source/qualification.css
```

</details>

<details>
<summary>PR-S3 · fil d’intégration · 4 fichiers</summary>

```text
.github/workflows/ci.yml
apps/web/e2e/geodata-source-qualification-hote.tsx
apps/web/e2e/geodata-source-qualification.mjs
apps/web/src/lib/i18n/en.json
```

</details>

<details>
<summary>PR-S4 · branche gelée · 21 fichiers</summary>

```text
analyses/missions/SRC-3ab-backlog.md
analyses/missions/SRC-3ab-mission.md
analyses/missions/SRC-3ab-plan-execution.md
analyses/missions/design-source/maquettes/SRC-3ab/LISEZ-MOI.md
analyses/missions/design-source/maquettes/SRC-3ab/bureau-contexte.png
analyses/missions/design-source/maquettes/SRC-3ab/bureau-fond-neutre-actif.png
analyses/missions/design-source/maquettes/SRC-3ab/bureau-fond-neutre-proposition.png
analyses/missions/design-source/maquettes/SRC-3ab/mobile-contexte.png
analyses/missions/design-source/maquettes/SRC-3ab/mobile-fond-neutre-actif.png
analyses/missions/design-source/maquettes/SRC-3ab/mobile-fond-neutre-proposition.png
apps/api/src/db/migrations/0052_geodata_couches_version_bloc.concurrent.sql
apps/api/src/db/migrations/0053_geodata_blocs.sql
apps/api/src/db/schema-ecart.test.ts
apps/api/src/routes/geodata-blocs.test.ts
apps/api/src/routes/geodata/blocs.ts
apps/api/src/routes/geodata/index.ts
docs/continuity/decisions/ADR-GEODATA-02.md
packages/geodata-model/src/blocs.test.ts
packages/geodata-model/src/blocs.ts
packages/geodata-model/src/index.ts
scripts/check-api-tests-db3.mjs
```

</details>

## 6. Preuves et décisions attendues

**Contrôle local du 19 décembre.** Dans une copie en tête détachée, rapprochement sans conflit de `96e501e4` et `f3d5c869`, application des deux blocs relus depuis #692 et contrôle du diff. Le filtre `restrictionAxes` de #808 est conservé. 205 tests ciblés sur 31 fichiers (GeoData, indépendance, i18n, design), typage web et contrôle des dépendances réussis. Recette sur le vrai panneau, services simulés, catalogue intégré, Chromium en FR/EN sur 1440 et 390 px, 450 contrôles réussis. Ces résultats ne valent pas validation des autres onglets ni de la base.

**À rejouer avant clôture.** Sur la base effective, contrôler les quatre accès et la fermeture du guide, croisement et retrait d’axes, recherche taxonomique sans élargissement, statut non évalué, rang et preuves, refus explicites, rôle et licence, versions retirées, retour clavier à la ligne, conservation de la zone et des filtres. Contrôler également emprises et attribution, caméra au retour vers Cartes, protection de la composition, absence d’acquisition sur consultation, zoom et panoramique. Tester le site privé et les bascules de fond. Prévoir FR/EN, clavier, 44 px tactiles, 36 px pour les barres denses au bureau, focus 3 px, contraste 4,5:1, états en toutes lettres et aucun débordement.

**Recettes à préserver** dans `apps/web/e2e/` · `geodata.mjs` (globe et carte 1216–1252, registre 1289–1313, disponibilité et navigation 1392–1517, EN 2132–2177), `geodata-source-refus.mjs`, `geodata-source-axes.mjs` et son auxiliaire, recette de qualification du patch, `geodata-terrain.mjs`, `geodata-emplacements.mjs` et `recette-p118.mjs`. Couvrir explicitement le retour de Fiche d’information à son objet. Préserver les contrôles d’indépendance et de frontières. Les suites SQL/HTTP DB-3 nécessitent la CI attestée. Les essais de site réel nécessitent un fichier autorisé. Aucune preuve de production, de préproduction ou d’exécution sur un site privé réel n’est revendiquée ici.

**Arbitrages demandés au coordinateur.** Valider la destination des réglages Fournisseurs de #799, la séquence de retrait des commandes parallèles après preuve d’équivalence, le périmètre partagé et la solution de persistance de SRC-4a. La recette SRC-7 reste chargée de prouver les 29 critères du §13.

