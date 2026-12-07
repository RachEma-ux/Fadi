# PR-S5 · Plan d’exécution SRC-4a, SRC-4b et SRC-5

| Champ | Valeur |
| --- | --- |
| Auteur et branche | Codex D · `codex/src-4ab-5-retenues-presentation` |
| Base du plan | `origin/main@cc836aa6305d8e7283656906366d1bb2aef06089` |
| Sources | [PR documentaire #769](https://github.com/RachEma-ux/Fadi/pull/769), tête `871b7e878bd6f203dcb3ebe2cad7187e5a2e8caa` · concept Source V4.2 §§1.1, 6.5–6.8, 7.2–7.4, 8.2, 9, 13 · plan V1 §3 · [attribution](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7472961529) |
| Charge | SRC-4a M · SRC-4b M · SRC-5 M |
| Démarrage du code | Visa du plan, audit SRC-0a et porte M pour les composants isolés. Pour le raccord aux fiches, attendre la fusion de PR-S3, relever la tête intégrée sur `main` et rebaser la branche. |
| Échéances | Plan dans les 30 minutes du PRÊT de #768, selon [la consigne de reprise](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7472972058). Objectif de mission : PR le lendemain de la fusion de PR-S3, sous réserve de la levée des portes. |
| Revue et intégration | Dot en lecture seule. La veille ordonne les fichiers chauds, la CI, le push et la PR après accord du coordinateur. |

## Périmètre et état de départ

Le panneau Source de GeoData accueille les blocs Données retenues et Présentation issus du concept. Le point d’entrée actuel est `apps/web/src/modules/geodata/panneaux/SourcePanel.tsx`. À cette base, il offre encore les vues Registre documentaire, Disponibilité et Données publiées. `PageGeoData.tsx` monte ce panneau sous `ongletPage === "source"` et possède déjà le moteur cartographique partagé et le raccord Colorgram. Reprendre le point de montage livré par PR-S3 et les consommateurs identifiés par SRC-0a. Le périmètre de la PR se limite à Source. Les autres onglets GeoData et Studio, Parcours et Planche en sont exclus.

`PlansAcquisition.tsx` utilise le client GeoData et le routeur SU-5 existant (`apps/api/src/routes/geodata/acquisitions.ts`). Son ouverture explicite charge la liste et les capacités. Préparer, autoriser et lancer sont des actions distinctes déjà contrôlées par le serveur. L’[audit SRC-0a](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7473667895) identifie les collections et cartes sauvegardées comme stockage de vues et de références vers ces vues. Une sélection Source en cours n’a pas de stockage dédié. L’[arbitrage SRC-4a](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7474870302) vise une seule table additive limitée à `espacePersonnel` et le gel de `init.sql`. Le coordinateur a attribué [**0045** à PR-S5](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7476275110), après 0043 de PR-S1 et 0044 de C5. Le raccord de `/geodata/api/source/retenues` reprend l’identité des fiches livrée par PR-S3.

### SRC-4a · Données retenues

- Raccorder les commandes explicites des fiches PR-S3 à `panneaux/source/BlocRetenues.tsx`. Conserver séparément la sélection des trois axes et la liste retenue. Retrouver la fiche correspondante en gardant le contexte de sélection. Prévoir un retrait accessible avec une cible de 44 px.
- Conserver côté serveur des références versionnées avec les champs du §8.2 : identifiants et versions, territoire et emprise, période, usage, variables, droits, limites et état. Réutiliser le stockage qualifié par l’audit si son périmètre correspond. L’éventuelle route dédiée lit ou modifie seulement les références de la portée autorisée. Réévaluer disponibilité, révision et droit au moment de lire ou de réutiliser la référence. L’indisponibilité, l’obsolescence et la révocation restent explicites et ne conduisent pas à substituer une autre version. Une actualisation de liste ne déclenche ni publication ni acquisition.
- Montrer l’état consultable ou instruction par un libellé en toutes lettres et par les fonds de la maquette. Afficher les informations reçues par l’API et un motif explicite en cas d’absence. La sélection retenue persiste en base et ne duplique pas une ressource, une géométrie, une série ou un fichier publié. Une valeur d’interface temporaire ne fait pas fonction de stockage.
- **Touches prévues** : le dossier `apps/web/src/modules/geodata/panneaux/source/` et le câblage de ses fiches livré en PR-S3. Contrat client dans `apps/web/src/modules/geodata/client.ts` et route/service GeoData dédiés. La migration 0045 ajoute une seule table, déclarée dans `TABLES_SQL_SEULEMENT`, sans modifier les autres tables ni `init.sql`. Les requêtes restent paramétrées. Vérifier la compatibilité avec l’image précédente et la réservation auprès de la veille avant la PR.

### SRC-4b · Présentation

- `BlocPresentation.tsx` porte les six commandes dans l’ordre du §6.6, en grille de trois colonnes sur deux rangées y compris à 390 px. État actif plein, état utilisable cerclé et accompagné de l’aide validée, état indisponible désactivé avec motif en clair. Les modes livrés ici sont Carte et Tableau. Diagramme, Série temporelle et Profil / Coupe attendent SRC-4c ; le raccord 3D attend SRC-4d et A10. Leurs commandes portent leur motif d’indisponibilité.
- `ModeCarte.tsx` utilise le moteur et le canevas déjà montés. Raccorder les seules versions retenues, consultables et autorisées pour l’usage à la composition de rendu de Source. Retirer les couches ainsi projetées au retrait de la retenue ou en quittant Source. Garder les contrôles natifs, la légende, l’attribution, les calques étrangers à la sélection et les restrictions D-GD-32. Vérifier l’état hors Source et l’absence de lancement d’acquisition au déplacement de la carte.
- `ModeTableau.tsx` ouvre le rendu natif après vérification de l’identité couche/version à la lecture des retenues par le serveur. Le composant compare aussi la version de la couche renvoyée par la consultation avant de monter la table native. Si la lecture des lignes est ensuite refusée, les anciennes lignes disparaissent. Le raccord vérifie si le refus vient de la couche ou d’une zone avant de qualifier la retenue. Une option dans `panneaux/consultation.tsx` affiche au format français les valeurs reçues sans arrondi, unités, périodes et provenance lues. Une absence est signalée explicitement. Un test protège le rendu par défaut de Cartes. Une retenue raster sans tableau natif laisse le mode indisponible avec motif FR/EN visible.
- **Touches prévues** : les composants dans `panneaux/source/` et l’option Tableau dans `panneaux/consultation.tsx`. Pour Carte, utiliser le montage Source de PR-S2/PR-S3. S’il manque, le raccord `PageGeoData.tsx` se limite à un appel dans Source, au créneau de la veille. Aucun changement du moteur MapLibre ni de Colorgram. [`PageGeoData.tsx` et `en.json` après la fusion de PR-S3, au signal de la veille](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7474967329).

### SRC-5 · Raccord SU-5

- Depuis les fiches et le bloc 3, ouvrir le mécanisme existant `PlansAcquisition.tsx` au contexte autorisé de source, fiche et version. Vérifier les données d’entrée contre les contrats de PR-S3 et le client SU-5. Le registre SU-5, la fiche approuvée et son empreinte identifient la préparation. L’empreinte SU-5 est distincte de la version de couche. Transmettre la portée explicitement et conserver les motifs du serveur si une demande privée est refusée. L’autorisation et le lancement restent des actions distinctes soumises aux rôles, droits, couverture et confidentialité contrôlés côté serveur.
- Garder le déclenchement dans les gestes explicites SU-5. Ouvrir une fiche, retenir ou retirer une référence, changer de mode, déplacer ou zoomer la carte ne publie rien et ne contacte pas un fournisseur. Lorsque le contexte est privé, respecter les restrictions existantes de sortie réseau, de stockage et d’attribution.
- **Touches prévues** : raccord dans les composants Source livrés par PR-S3 et SRC-4a. `PlansAcquisition.tsx`, `client.ts` ou `apps/api/src/lib/geodata/acquisitions/*` seulement si un passage du contexte réel l’exige et dans le périmètre de SRC-0a. Pas de connecteur, route SU-5 parallèle ni modification de la file existante.

## Prescriptions de la porte M

1. Un seul mode est plein à la fois. Les autres modes disponibles sont cerclés et leur aide est visible.
2. Sur ordinateur, les commandes s’intitulent « Série temporelle » et « Profil / Coupe ». Sur téléphone, elles affichent « Série temp. » et « Profil ». L’en-tête du bloc 3 affiche « n retenues » avec le nombre effectif.
3. Chaque commande grisée est accompagnée d’une phrase visible qui explique son indisponibilité. La phrase française figure au catalogue et sa traduction dans `en.json`. Un code de lot ou une infobulle seule ne suffit pas.
4. Le retrait d’une retenue et le choix d’un mode se font dans le panneau. Aucun raccourci n’est ajouté dans cette tranche. Si une touche devient nécessaire, l’inscrire dans `geodata/raccourcis.ts` avec une combinaison Alt et lettre libre et son icône. SRC-4c réutilisera Alt+U pour Profil. Les combinaisons Ctrl+Alt sont exclues.

[Visa de Claude pour la maquette V4.2 et ces quatre prescriptions](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7474701972).

## Vérification et remise

| Preuve | Témoin à préparer |
| --- | --- |
| Données retenues et isolation | Référence documentaire et version consultable synthétiques, ajout explicite, retrait, relecture après rechargement, conservation de la sélection. Révocation et version obsolète restent affichées avec motif. Tester refus de lecture ou d’écriture d’une portée voisine et reprise sans doublon. Les tests API sur base réelle de test sont inscrits au registre de `scripts/check-api-tests-db3.mjs` et restent dans DB-3 en CI. |
| Modes et carte | Vérifier les six commandes, ordre, états textuels, motif 3D, Carte existante unique, Tableau à unités et périodes reçues, aucune donnée factice devant un manque. Vérifier les critères 23, 24, 29, clavier, focus, cible de retrait, ordinateur et 390 px, FR/EN et préservation d’une composition native. |
| SU-5 | Intercepter les écritures et les sorties fournisseur pendant consultation, sélection, retrait, déplacement et zoom. Critère 8 : zéro déclenchement automatique. Un clic d’ouverture lit seulement les plans. Sur fixtures, vérifier la préparation explicite, le refus d’un rôle inadéquat et l’indépendance des étapes d’autorisation/lancement. |
| Frontières et non-régression | Relire `apps/web/src/modules/geodata/independance.test.ts`, déclarer toute nouvelle lecture client au garde pertinent, lancer le contrôle d’indépendance et `node scripts/check-module-deps.mjs`. Comparer le diff au périmètre gelé par SRC-0a. Rejouer les recettes existantes `geodata.mjs`, `geodata-terrain.mjs`, `geodata-emplacements.mjs` et `geodata-diagramme-p118.mjs` si leurs prérequis sont présents. |
| Livraison | `npm run build`, `npm run typecheck`, `npm test`, build API si modèle modifié, simulation d’intégration à `origin/main`, recette locale du lot et rejeu des contrôles après rebase. Reporter explicitement tout refus `TARGET_REQUIRED` et la vérification DB-3 qui le couvre. `geodata-source.mjs`, l’ajout CI et l’inscription à `E2E_DEFAUT` relèvent de PR-S8. |

Le texte d’interface reste source en français avec traduction dans `apps/web/src/lib/i18n/en.json`, lors du créneau autorisé. Employer les icônes SVG locales pour les symboles, sans nouveau raccourci. La présentation à 390 px et la conservation du canevas sont soumises à la porte M sur les écrans 1 et 5. Lorsqu’une hypothèse d’intégration touche une frontière ou une surface partagée, documenter le constat et demander l’arbitrage dans #692 avant l’édition concernée.

Premier commit : mission copiée de #769 et présent plan. Après visa, commits unitaires SRC-4a, SRC-4b et SRC-5, dans cet ordre, sans squash. Donner à Dot les SHA, la liste des fichiers, le verdict des contrôles et les écarts encore ouverts. Aucune annonce de code prêt sans le cycle de vérification du lot.

Le [backlog du lot](SRC-4ab-5-backlog.md) est mis à jour à chaque commit. La fin du lot requiert sa validation avec le plan et la mission, le visa de la maquette, les tests verts et le FEU VERT de la revue croisée. La veille consigne ensuite la fusion autorisée, la préproduction et la mémoire datée dans le backlog général.
