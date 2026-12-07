# PR-S5 · Plan d’exécution SRC-4a, SRC-4b et SRC-5

| Champ | Valeur |
| --- | --- |
| Auteur et branche | Codex D · `codex/src-4ab-5-retenues-presentation` |
| Base du plan | `origin/main@cc836aa6305d8e7283656906366d1bb2aef06089` |
| Sources | [PR documentaire #769](https://github.com/RachEma-ux/Fadi/pull/769), tête `871b7e878bd6f203dcb3ebe2cad7187e5a2e8caa` · concept Source V4.2 §§1.1, 6.5–6.8, 7.2–7.4, 8.2, 9, 13 · plan V1 §3 · [attribution](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7472961529) |
| Charge | SRC-4a M · SRC-4b M · SRC-5 M |
| Démarrage du code | Visa du plan, audit SRC-0a, porte M et fusion de PR-S3. Relever alors sa tête intégrée sur `main` et rebaser la branche de plan avant d’éditer. |
| Échéances | Plan dans les 30 minutes du PRÊT de #768, selon [la consigne de reprise](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7472972058). Objectif de mission : PR le lendemain de la fusion de PR-S3, sous réserve de la levée des portes. |
| Revue et intégration | Dot en lecture seule. La veille ordonne les fichiers chauds, la CI, le push et la PR après accord du coordinateur. |

## Périmètre et état de départ

Le panneau Source de GeoData accueille les blocs Données retenues et Présentation issus du concept. Le point d’entrée actuel est `apps/web/src/modules/geodata/panneaux/SourcePanel.tsx`. À cette base, il offre encore les vues Registre documentaire, Disponibilité et Données publiées. `PageGeoData.tsx` monte ce panneau sous `ongletPage === "source"` et possède déjà le moteur cartographique partagé et le raccord Colorgram. Reprendre le point de montage livré par PR-S3 et les consommateurs identifiés par SRC-0a. Le périmètre de la PR se limite à Source. Les autres onglets GeoData et Studio, Parcours et Planche en sont exclus.

`PlansAcquisition.tsx` utilise le client GeoData et le routeur SU-5 existant (`apps/api/src/routes/geodata/acquisitions.ts`). Son ouverture explicite charge la liste et les capacités. Préparer, autoriser et lancer sont des actions distinctes déjà contrôlées par le serveur. Les collections et cartes sauvegardées exposent des références et révisions, mais leur aptitude à porter la sélection retenue, ses droits et ses états reste à établir dans SRC-0a. La décision de stockage du bloc 3 sera reprise du rapport d’audit et visée avant écriture. La route `/geodata/api/source/retenues` et une table additive sont conditionnelles à une lacune démontrée.

### SRC-4a · Données retenues

- Raccorder les commandes explicites des fiches PR-S3 à `panneaux/source/BlocRetenues.tsx`. Conserver séparément la sélection des trois axes et la liste retenue. Retrouver la fiche correspondante en gardant le contexte de sélection. Prévoir un retrait accessible avec une cible de 44 px.
- Conserver côté serveur des références versionnées avec les champs du §8.2 : identifiants et versions, territoire et emprise, période, usage, variables, droits, limites et état. Réutiliser le stockage qualifié par l’audit si son périmètre correspond. L’éventuelle route dédiée lit ou modifie seulement les références de la portée autorisée. Réévaluer disponibilité, révision et droit au moment de lire ou de réutiliser la référence. L’indisponibilité, l’obsolescence et la révocation restent explicites et ne conduisent pas à substituer une autre version. Une actualisation de liste ne déclenche ni publication ni acquisition.
- Montrer l’état consultable ou instruction par un libellé en toutes lettres et par les fonds de la maquette. Afficher les informations reçues par l’API et un motif explicite en cas d’absence. La sélection retenue persiste en base et ne duplique pas une ressource, une géométrie, une série ou un fichier publié. Une valeur d’interface temporaire ne fait pas fonction de stockage.
- **Touches prévues** : le dossier `apps/web/src/modules/geodata/panneaux/source/` et le câblage de ses fiches livré en PR-S3. Selon le visa stockage, contrat client dans `apps/web/src/modules/geodata/client.ts` et route/service GeoData dédiés. Une migration éventuelle reste additive, avec numéro déclaré par la veille, `init.sql` gelé, table SQL seule inscrite, absence d’interpolation SQL et preuve de compatibilité avec l’image précédente. Relever le prochain numéro sur `main`, les PR ouvertes et le registre de la veille avant d’écrire la migration.

### SRC-4b · Présentation

- `BlocPresentation.tsx` porte les six commandes dans l’ordre du §6.6, en grille de trois colonnes sur deux rangées y compris à 390 px. État actif plein, état utilisable cerclé et accompagné de l’aide validée, état indisponible désactivé avec motif en clair. Les modes livrés ici sont Carte et Tableau. Diagramme, Série temporelle et Profil / Coupe attendent SRC-4c ; le raccord 3D attend SRC-4d et A10. Leurs commandes portent leur motif d’indisponibilité.
- `ModeCarte.tsx` utilise le moteur et le canevas déjà montés. Raccorder les seules versions retenues, consultables et autorisées pour l’usage à la composition de Source. Garder les contrôles natifs, la légende, l’attribution, les calques étrangers à la sélection et les restrictions D-GD-32. Réutiliser le point d’entrée Colorgram et le mécanisme natif de composition. Vérifier à l’entrée, à la sortie et après un déplacement que la carte existante, son état hors Source et les traitements sous-jacents restent corrects.
- `ModeTableau.tsx` utilise les données consultables et le rendu natif effectivement identifié par l’audit. Afficher les valeurs exactes, unités et période, ainsi que provenance et lacunes. Les sélections non qualifiées restent dans le bloc 3. Aucun calcul, conversion implicite, profil, diagramme ni moteur supplémentaire n’est requis pour cette tranche.
- **Touches prévues** : les trois composants dans `panneaux/source/`. Le raccord à la carte hôte n’est envisagé que si PR-S3 ne fournit pas déjà de point d’entrée. Un changement de `PageGeoData.tsx` est alors limité au montage Source et arbitré avant édition. Pas de modification des moteurs partagés ni du système Colorgram dans ce plan.

### SRC-5 · Raccord SU-5

- Depuis les fiches et le bloc 3, ouvrir le mécanisme existant `PlansAcquisition.tsx` au contexte autorisé de source, fiche et version. Vérifier les données d’entrée contre les contrats de PR-S3 et le client SU-5. Une valeur non qualifiée reste non qualifiée. La préparation peut aboutir à un refus motivé. L’autorisation et le lancement restent des actions distinctes soumises aux rôles, droits, couverture et confidentialité contrôlés côté serveur.
- Garder le déclenchement dans les gestes explicites SU-5. Ouvrir une fiche, retenir ou retirer une référence, changer de mode, déplacer ou zoomer la carte ne publie rien et ne contacte pas un fournisseur. Lorsque le contexte est privé, respecter les restrictions existantes de sortie réseau, de stockage et d’attribution.
- **Touches prévues** : raccord dans les composants Source livrés par PR-S3 et SRC-4a. `PlansAcquisition.tsx`, `client.ts` ou `apps/api/src/lib/geodata/acquisitions/*` seulement si un passage du contexte réel l’exige et dans le périmètre de SRC-0a. Pas de connecteur, route SU-5 parallèle ni modification de la file existante.

## Vérification et remise

| Preuve | Témoin à préparer |
| --- | --- |
| Données retenues et isolation | Référence documentaire et version consultable synthétiques, ajout explicite, retrait, relecture après rechargement, conservation de la sélection. Révocation et version obsolète restent affichées avec motif. Tester refus de lecture ou d’écriture d’une portée voisine et reprise sans doublon. Les tests API sur base réelle de test restent dans DB-3 en CI. |
| Modes et carte | Vérifier les six commandes, ordre, états textuels, motif 3D, Carte existante unique, Tableau à unités et périodes reçues, aucune donnée factice devant un manque. Vérifier les critères 23, 24, 29, clavier, focus, cible de retrait, ordinateur et 390 px, FR/EN et préservation d’une composition native. |
| SU-5 | Intercepter les écritures et les sorties fournisseur pendant consultation, sélection, retrait, déplacement et zoom. Critère 8 : zéro déclenchement automatique. Un clic d’ouverture lit seulement les plans. Sur fixtures, vérifier la préparation explicite, le refus d’un rôle inadéquat et l’indépendance des étapes d’autorisation/lancement. |
| Frontières et non-régression | Relire `apps/web/src/modules/geodata/independance.test.ts`, déclarer toute nouvelle lecture client au garde pertinent, lancer le contrôle d’indépendance et `node scripts/check-module-deps.mjs`. Comparer le diff au périmètre gelé par SRC-0a. Rejouer les recettes existantes `geodata.mjs`, `geodata-terrain.mjs`, `geodata-emplacements.mjs` et `geodata-diagramme-p118.mjs` si leurs prérequis sont présents. |
| Livraison | `npm run build`, `npm run typecheck`, `npm test`, build API si modèle modifié, simulation d’intégration à `origin/main`, recette locale du lot et rejeu des contrôles après rebase. Reporter explicitement tout refus `TARGET_REQUIRED` et la vérification DB-3 qui le couvre. `geodata-source.mjs`, l’ajout CI et l’inscription à `E2E_DEFAUT` relèvent de PR-S8. |

Le texte d’interface reste source en français avec traduction dans `apps/web/src/lib/i18n/en.json`, lors du créneau autorisé. Employer les icônes SVG locales pour les symboles, sans nouveau raccourci. La présentation à 390 px et la conservation du canevas sont soumises à la porte M sur les écrans 1 et 5. Lorsqu’une hypothèse d’intégration touche une frontière ou une surface partagée, documenter le constat et demander l’arbitrage dans #692 avant l’édition concernée.

Premier commit : mission copiée de #769 et présent plan. Après visa, commits unitaires SRC-4a, SRC-4b et SRC-5, dans cet ordre, sans squash. Donner à Dot les SHA, la liste des fichiers, le verdict des contrôles et les écarts encore ouverts. Aucune annonce de code prêt sans le cycle de vérification du lot.
