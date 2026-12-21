# F18.R — Report et recette de famille

Base figée : `01ae290cb915f3667b3d90eeed33fab42b735688`. Série d’origine : `36ff8dd9` (8 commits, dont les deux du lot 2 assemblés en un seul lot). Report local : lot 2 `a0bd4b00`, lot 3 `1f372f0e`, lot 4 `a2d5d65f`, correctif 4 `d7e9f4fc`, lot 5 `e2745c3b`, lot 6a `fba5c7d4`, lot 6b `f7d1115a`, puis la présente recette. Pas de fusion globale, d’effacement de dépendance ni de déploiement. Visa de report : #692, commentaire 7877399912.

## Conflits : comportement conservé et preuve

| Chemin en conflit (répertoire raccourci) | Comportement de main conservé | Delta F18 reporté | Contrôle |
|---|---|---|---|
| `apps/web/src/lib/i18n/en.json` (2, 4, 5) | Clés et valeurs du catalogue main, dont F22 et couches | Textes en plus pour dispersion/variation, ajuster et formules | Catalogue EN : toutes les clés de la base présentes avec même valeur ; aucun doublon |
| `apps/web/src/modules/sandbox/messages.ts` (2, 4, 5) | Catalogues et clés FR/EN déjà sur main | Messages natifs F18 ajoutés sans remplacer les sections voisines | Vérification des catalogues et typecheck Web ; témoins des panneaux |
| `apps/web/src/modules/sandbox/planche/Planche.tsx` (2, 3, 4, 6b) | Mise en évidence Agents, aperçu Congé/F22, dépliage et collage ; leurs dépendances restent observées | Branche d’aperçu de variation et loi, ajustement + dialogue/curseur distincts, puis lignes du schéma | Toutes les branches conservées dans le même effet de dessin ; témoins Chromium F18 détaillés ci-dessous ; aucun signal que les recettes navigateur héritées F22/Agents ont été rejouées |
| `apps/web/src/modules/sandbox/planche/scripts-planche.worker.ts` (6b) | Chemin Agent séparé de l’exécution native | `OptionsScript.lectureSchema` est passée à l’exécution native seulement | Vrai Worker Node : lecture sélection figée et refus des mutations de cette sélection ; les tests Agent du modèle restent présents |
| `apps/web/src/modules/sandbox/sandbox.css` (6b) | Styles main, dont couches F12 | Styles spécifiques du graphe et des schémas, sans remplacer la section F12 | Fenêtre du panneau 412 px sans débordement ; aucun écart de pixels hérité déclaré couvert |
| `packages/sandbox-planche-model/src/delta.ts` (3) | Validation main des inventaires textures, matières et coloris | Validation stricte des originaux `imagesVariation` et concordance clé/ID | Tests de delta/variations et conservation des contrôles de validation |
| `packages/sandbox-planche-model/src/extensions-sandbox.test.ts` (2, 3, 4) | Les 32 commandes masquées déjà attendues sont maintenues | Ajout à ce test de disperser, varier, varier-loi et ajuster ; 36 attendues | Témoin extensions et registre ; aucune suppression de déclaration |
| `packages/sandbox-planche-model/src/index.ts` (2) | Surface d’export main inchangée, dont F22 | Nouveaux exports natifs F18 | Imports résolus par TypeScript et tests du modèle |

Le report séquentiel déclenche 5, 3, 4, 0, 2, 0 et 3 fichiers en conflit respectivement. Les conflits « modification / absent » du diagnostic sur base main seule n’étaient pas des suppressions : les fichiers créés en amont, notamment le panneau de variation et le témoin du lot 4, ont été repris dans l’ordre.

## F18.4 : diagnostic et quatre contrôles distincts

- Original `7074ead6`, vrais clics Chromium à 1440 et 1920 : le premier point était hors de f40, le témoin non parallèle hors de f58 et f49 était incliné. Les cibles ont été livrées au canevas ; la Planche répondait correctement « face invalide ». Le défaut était la fixture.
- Correctif d’origine `c545ecd9` : centres de face valides, f49 et f40 parallèles, plage de la sœur intacte. Première face acceptée et seconde demandée ; le contre-exemple doit afficher le motif du non-parallélisme ; ni le refus ni l’aperçu ne modifient le dessin.
- Écart exact de 2 m ; la pose est une opération. Curseur LenX à 2,5 m, une opération ; Annuler rétablit précisément la seule pose, sans modifier l’occurrence sœur.
- La relecture attend des PUT de curseur et d’annulation distincts et acquittés, une incarnation inchangée, une version croissante, le brouillon et le serveur « enregistré », puis l’absence de PUT en vol et le GET exact du dessin restauré. Rechargement seulement après ces conditions ; comparaison de tout le modèle. Un contexte navigateur neuf, sans brouillon ni IndexedDB, rouvre la Planche du compte par GET et compare de nouveau le modèle complet, son incarnation et sa version. Aucun délai fixe.

## Huit témoins et répartition

| Script `apps/web/e2e/` | Tranche | Objet |
|---|---|---|
| `planche-f18-dynamiques.mjs` | `p2` (inchangée) | Composants dynamiques |
| `planche-site-dispersion.mjs` | `planche` (inchangée) | Dispersion sur site et giration, base de recette jetable attestée |
| `planche-dispersion-variation.mjs` | `atelier` | Lot 2 : natives, graine et variante |
| `planche-variation-loi.mjs` | `atelier` | Lot 3 : lois, archive image, annulation |
| `planche-ajuster-dynamique.mjs` | `atelier` | Lot 4 : visées, refus, curseur, relecture |
| `planche-formules-aidees.mjs` | `atelier` | Lot 5 : aide à la saisie, graphes et diagnostic |
| `planche-schema-parametrique.mjs` | `atelier` | Lot 6a : vrai Worker Node, sans navigateur |
| `planche-editeur-schemas.mjs` | `atelier` | Lot 6b : vrai Worker Chromium, gestes et géométrie de quatre graphes, relecture et téléphone |

**E-19, préproduction** : `planche-site-dispersion` est ajoutée à `E2E_HORS` et à l’attente du test de parité. Elle écrit directement `addon_packages/default_active`, donc reste dans la CI jetable uniquement. Ne pas la lancer sur une base persistante. Vérification locale de la parité de l’extracteur : CI filtrée 244 / préproduction 244 ; le script site ne figure pas dans cette liste. Cette exclusion doit figurer dans la description de la PR (E-19).

Les quatre graphes (poteaux, escalier, hélice, spirale) viennent du même corpus que le témoin Node. Celui-ci produit seulement la fixture synthétique de départ via `--fixture-chromium`. Le navigateur ouvre ce dessin, choisit chaque schéma, modifie un paramètre, attend un véritable Worker Scripts, vérifie l’aperçu non destructif, applique en un pas, vérifie une cote exacte et l’identité du groupe, contrôle l’absence d’altération des trois voisins, puis enregistre et relit les quatre schémas. Le parcours Boîte de 6b (limites, clavier, réouverture, 412 px) est maintenu.

## Résultats et limites


- Modèle Sandbox complet : **2 831 réussis, 1 ignoré** (283 fichiers verts, 1 ignoré). Sélections par lot : 36 en 2, 39 en 3, 35 en 4, 38 en 5, 10 en 6a. Les totaux détaillés se recoupent avec le total du modèle et ne s’y ajoutent pas.
- Web ciblé : **69/69** (curseur, aide formule, édition de schémas, extension site sans écriture SQL). Les deux tests de rendu SSR du report suivent désormais le glob `*.test.ts` : assertions maintenues, pas d’élargissement de la configuration.
- Frontières : **3 001 fichiers / 16 287 imports** conformes, 10/10 pour le test du vérificateur. Pas de perte des entrées main FR/EN.
- Worker Node : les quatre graphes sont relancés sans doublon ; relecture et delta acceptés ; cycle, calcul interrompu et résultat périmé refusés ; lecture de sélection figée sans mutation du dessin d’origine. Ce témoin ne mesure pas l’interface et ne remplace pas Chromium.
- Chromium 141, Node 24.24 : l’interface et les Workers sont réels. Authentification, persistance et archivage de fichiers tournent sur un banc HTTP synthétique privé, en mémoire, sur loopback. Cela n’atteste ni l’API PostgreSQL réelle ni la CI. Le banc dev initial a montré `ERR_INSUFFICIENT_RESOURCES` sur les modules avant toute scène (document chargé, aucun canevas) ; le multiplexage HTTP/2 local permet le rejeu sans changer les assertions métier.
- Le build Vite de production n’est pas attesté dans ce conteneur : premier essai arrêté au plafond du tas Node (134, 3 430 Mio), second tué (137, 4 016 Mio). Typechecks Web/API non attestés (processus tués dans les essais locaux ; la dépendance API manquante au premier essai a été raccordée avant le second). Aucune conclusion sur un build ou typecheck sur runner doté de plus de mémoire.
- Base jetable DB‑3 attestée indisponible : **pas de test SQL** `planche-site-dispersion`, d’authentification serveur réelle, de déploiement ni de préproduction. Le témoin unitaire de l’extension site ne remplace pas sa recette SQL. Aucune migration ni modification de routes API n’est introduite par ce report.

### Recettes navigateur : 6 parcours passés sur banc synthétique

| Lot | Résultat observé |
|---|---|
| 1 | Étagères : unités, lecture de `Projet!module`, changement groupé, redessin en un pas, suppression signalée, sans erreur JS. |
| 2 | Même graine, poses bit à bit sur deux comptes ; refus d’espacement, aperçu non destructif, variante et Annuler. L’interrupteur actif remplace le délai fixe de l’ancien test. |
| 3 | Attracteur pointé, formule rejetée puis appliquée, un seul Annuler, image projetée et fichier original relu octet pour octet. Le banc respecte l’identifiant d’archive `sbxfond_` du vrai contrat. |
| 4 | À **1920 px**, visée correcte, vrai refus non parallèle, pose à 2 m, curseur à 2,5 m, Annuler exact ; version **4** acquittée sans écriture en vol, relecture après reload et compte rouvert sans brouillon. |
| 5 | Complétion `Projet!` au curseur sans publication, diagnostic à la frappe, cycle et graphe lisibles sur bureau et à **412 px**. |
| 6b | Boîte : bornes, refus, pose, réouverture et **412 px**. Puis poteaux (x max 7,75 m), escalier (x max 2 m), hélice (z max 2,24 m), spirale (x max 2,8112812921 m) dans le vrai Worker Chromium : un seul pas par figure, mêmes groupes, trois voisins intacts et quatre schémas relus. |

Commandes de contrôle du code : `node scripts/check-module-deps.mjs`, `node --test scripts/check-module-deps.test.mjs`, `node node_modules/vitest/vitest.mjs run --root packages/sandbox-planche-model --maxWorkers=2`, `node apps/web/e2e/planche-schema-parametrique.mjs`. Les six scripts du tableau ont été lancés à l’identique avec `BASE_URL`, `API_LOG`, `CHROMIUM_PATH` et `OUT` pointant vers ce banc. Les résultats proviennent de reprises isolées, pas d’un run CI intégré.
