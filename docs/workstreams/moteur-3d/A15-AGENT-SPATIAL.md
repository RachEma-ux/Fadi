# A15.0 — Agent spatial IA : cartographie des outils d'agent / Spatial AI agent: agent tool map

**Base / Baseline** : `main@497478f6` (20 décembre 2026). Lot documentaire et de contrôle : aucun changement de produit, de schéma, de route, de données ni de workflow CI. Visa du coordinateur pour A15.0 : 20 décembre 2026.

## Sources

| Source | Ce qu'elle dit |
|---|---|
| Plan exhaustif V1, §2, ligne A15 (`analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md`) | « Extension 12 : agent spatial IA » ; fichiers F23 (`mcp-planche.ts`, `agents-mcp.ts`) ; bloquant F23 lots 4-5 ; preuves « Traçabilité, aperçu, refus » ; charge L ; risque « Droits ». |
| Concept *Fadi-3D-Engine-et-Compute-Engine-V3.md*, ligne 414, tableau des extensions (hors dépôt ; extrait transmis par le coordinateur le 20 décembre 2026) | « 12 \| Agent spatial IA et MCP \| Part de F23 (serveurs MCP, propositions) ; API métier contrôlées, validations et droits \| Exécution traçable, prévisualisation, refus des opérations non autorisées » |
| `docs/workstreams/moteur-3d/MISSION-DOT-FADI.md`, ligne 12 | Sources : Assistant Note 1, F23, SDK/protocole. Écart : « Calcul/diagramme/proposition et politique d'autorisation à spécifier ». Action : « Cartographier consultation, proposition, simulation, validation et écriture avant chaque outil ». |

Le concept V3 complet n'est pas dans le dépôt ; seule la ligne ci-dessus a été transmise. Rien n'est déduit au-delà.

## Dépendance

F23.2 à F23.5 (lecture, propositions, scripts, Blender, catalogue) sont fusionnés sur `main` par la PR #798 (`6e5437c4`). La dépendance « F23 lots 4-5 » du plan est donc satisfaite.

## Cartographie

La table complète est dans [`A15-CARTOGRAPHIE.tsv`](A15-CARTOGRAPHIE.tsv) : une ligne par outil MCP déclaré dans le code, soit 13 pour la Planche (9 en A15.0, `planche_emprises` ajouté en A15.1, `planche_presentation_lire` et `planche_presentation_proposer` en AP-1, `planche_apercu_proposition` en E06) (`packages/sandbox-planche-model/src/agents-mcp.ts`, route `/mcp/planche`) et 7 pour Studio (5 en A15.0, `studio_emprises` ajouté en A15.2, `studio_apercu_proposition` en E06) (`packages/atelier-model/src/studio/agents/mcp.ts`, route `/mcp/studio`). Chaque ligne donne le niveau, l'accord humain, la trace, l'aperçu, les refus, le fichier du code, un test qui le prouve et un constat. Le constat dit si ce test a été joué pour ce lot.

Niveaux (liste fermée, d'après MISSION-DOT-FADI ligne 12) : `consultation`, `consultation-sur-accord`, `proposition`, `simulation`, `validation`, `ecriture`.

| Niveau | Planche | Studio |
|---|---|---|
| consultation | `planche_lister`, `planche_lire`, `planche_quantites`, `planche_emprises` (A15.1), `planche_catalogue`, `planche_proposition_etat`, `planche_presentation_lire` (AP-1), `planche_apercu_proposition` (E06) | `studio_lister_etudes`, `studio_lire_variante`, `studio_emprises` (A15.2), `studio_outils`, `studio_etat_proposition`, `studio_apercu_proposition` (E06) |
| consultation-sur-accord | `planche_selection`, `planche_capture` | — |
| proposition | `planche_proposer`, `planche_proposer_script`, `planche_presentation_proposer` (AP-1) | `studio_proposer_commandes` |
| simulation | aucun outil propre : l'exécution à blanc (`simulerPropositionAgent`) se fait dans `planche_proposer`, avant dépôt | aucun outil propre |
| validation | aucun outil : la personne décide dans sa Planche | aucun outil : la personne confirme dans Studio, par le point d'entrée commun |
| ecriture | **aucun outil d'agent n'écrit** | **aucun outil d'agent n'écrit** |

### Les trois preuves du concept, état sur `main`

| Exigence (concept V3, ext. 12) | Planche | Studio |
|---|---|---|
| Exécution traçable | Journal `sandbox_agents_journal` : chaque appel d'outil (acteur `agent`) et chaque geste de la personne (`apps/api/src/lib/sandbox-agents.ts`) | Journal `studio_agent_events` ; historique des révisions avec source `agent-mcp` (TR-INV-010) |
| Prévisualisation | Exécution à blanc avant dépôt : bilan créés, modifiés, effacés ; scripts relus vers le catalogue fermé | Aperçu de la proposition (commandes, outils, éléments touchés) relu par la personne |
| Refus des opérations non autorisées | Portée du jeton, catalogue fermé, version périmée, effets hors portée, code libre refusés avec motif | Permission du jeton, schéma étranger, champ forgé, révision périmée refusés sans effet |

## Noyau 3D (`apps/web/src/lib/moteur-3d/`) et agents

Le noyau offre des fonctions spatiales pures ou proches : `picking.ts` (`tablePicking`, `designer`), `cameras.ts` (`lirePointDeVue`, `placerPointDeVue`, `projeterSurEcran`), `navigation-immersive.ts` (`commencerVisite`, `avancerVisite`, `guiderVisite`, `preparerParcoursVisite`, avec refus motivés), `terrain-multiechelle.ts` (`maillerTerrain`). Ce code vit dans l'application web. Aucun fichier de `apps/api` ni des paquets n'importe `lib/moteur-3d`, hors deux mentions sans import (une migration SQL et un inventaire de tests). Aucun outil d'agent n'y accède.

## Manques (liste fermée)

| ID | Manque | Constat |
|---|---|---|
| M1 | Aucune consultation spatiale pour l'agent (**levé en partie par A15.1 et A15.2** : emprises Planche et Studio) | Les outils lisent le dessin (Planche) ou le document (Studio), pas de positions, d'emprises, de points de vue ni de trajets calculés par le noyau 3D. |
| M2 | Pas d'outil de simulation séparé | La simulation n'existe que dans le dépôt d'une proposition Planche. Studio n'a pas d'exécution à blanc côté agent. |
| M3 | Aperçu visuel de la proposition (**levé par E06**) | L'aperçu est un bilan chiffré. Une image n'est possible que par `planche_capture`, avec l'accord de la personne, et montre la vue courante, pas la proposition. |
| M4 | Annotation `destructiveHint` incohérente (**levé par A15.1** : `true` partout) | `planche_proposer` et `planche_proposer_script` : `false` ; `studio_proposer_commandes` : `true`. Aucune des deux n'écrit sans accord. |
| M5 | Accès du serveur au noyau 3D | Le noyau est côté navigateur. Un outil spatial serveur demanderait soit un calcul pur partagé, soit le pont navigateur déjà utilisé par la sélection et la capture (`sandbox-agents-pont.ts`). |

## Décisions à prendre avant A15.1 (porte D)

1. Quelle consultation spatiale ouvrir en premier (M1), et sur quel serveur (Planche, Studio ou les deux) ?
2. Calcul côté serveur sur la version enregistrée, ou lecture par le pont navigateur avec accord de la personne (M5) ?
3. Faut-il un outil de simulation séparé (M2) ou garder la simulation dans la proposition ?
4. Harmoniser `destructiveHint` des propositions (M4), et dans quel sens.

## A15.1 — décisions et réalisation (20 décembre 2026)

Décisions du coordinateur, conformes aux recommandations : **D1** un outil Planche en lecture seule, `planche_emprises` ; **D2** calcul serveur sur la version enregistrée, pas le pont navigateur ; **D3** pas d'outil de simulation séparé ; **D4** `destructiveHint: true` sur `planche_proposer` et `planche_proposer_script`.

- `packages/sandbox-planche-model/src/agents-emprises.ts` : `emprisesPourAgent` (pur), sur les fonctions existantes `boiteDuDessin` et `boiteOccurrence` ; au plus 200 objets, le reste compté ; même budget que `metrePourAgent`.
- `agents-mcp.ts` : outil `planche_emprises` (`plancheId`, `objets` facultatif, 1 à 200 identifiants), contrôlé avant le gestionnaire ; D4 sur les deux propositions.
- `apps/api/src/lib/sandbox-agents.ts` : `lireEmprises`, même requête et même portée que `planche_lire` ; réponse avec version, empreinte, unité `m`, coordonnées `locales_planche` ; journal `outil.appeler` avec la Planche nommée.
- Boîte Agents : ligne de journal « a lu les emprises de … » (FR, EN).
- Exigences du concept V3 (ext. 12) pour ce nouvel outil : **exécution traçable** (journal, version, empreinte), **prévisualisation** sans objet (lecture seule), **refus** (hors portée, liste invalide, budget).

## A15.2 — consultation spatiale côté Studio (20 décembre 2026)

Plan visé par le coordinateur, empilé sur A15.1, mêmes décisions D2 et D3 : calcul serveur sur la révision enregistrée, ni pont navigateur, ni simulation, ni aperçu image.

- `packages/atelier-model/src/studio/agents/emprises.ts` : `emprisesStudioPourAgent` (pur). Chaque famille passe par la fonction géométrique déjà livrée qui l'interprète : `studioShapeBoundPoints` (formes ; une forme extrudée porte les cotes de son extrusion, direction comprise, par `studioCotesExtrusion`), `studioTextBox` (textes), `studioPointsInsertion` (insertions de blocs), `geometrieMur` (murs, cotes `base` à `base + height`), `geometrieEchelle` (échelles, cotes `base` à `base + height` du volume enregistré), `empriseStructurelle` et `cotesStructurelles` (poteaux, poutres, dalles), `studioBoiteEnglobante` (solides libres et exacts). Les cotes linéaires prennent leurs deux points mesurés. Les ouvertures, surfaces libres, subdivisions, cotes de faces, graphismes, occurrences et éléments non natifs répondent `non_evalue` avec leur motif : aucune emprise n'est inventée. Au plus 200 objets, le reste compté.
- `mcp.ts` : outil `studio_emprises` (`studyId`, `variantId`, `revisionId` facultatif, `objets` facultatif de 1 à 200 identifiants), lecture seule, permission existante `lire-variante`, liste contrôlée avant le gestionnaire.
- `apps/api/src/lib/studio-agents.ts` : lecture par `readStudioContext`, mêmes droits que `studio_lire_variante` ; réponse avec `revisionId`, unité `m`, plan (x, y) commun aux repères `local-2d` et `local-3d` comme le cadrage de la planche 2D, z en `local-3d` ; journal `outil.appeler` existant.
- Exigences du concept V3 (ext. 12) pour cet outil : **exécution traçable** (journal, révision rendue), **prévisualisation** sans objet (lecture seule), **refus** (permission, liste invalide, révision introuvable).

## E06 — emprises de toutes les familles Studio et aperçu avant accord (25 décembre 2026, PLA-040 et PLA-039)

- **Emprises Studio** : ouvertures (vide à travers l'épaisseur du mur hôte), surfaces libres (maillage d'affichage : `approchee: true`), subdivisions, graphismes (extremums exacts des splines), occurrences de composants et objets importés qui portent une empreinte. Restent « non_evalue », avec leur motif : cotes de face, objets importés sans empreinte, implantations indicatives.
- **Aperçu (M3)** : outils `studio_apercu_proposition` et `planche_apercu_proposition`, en lecture seule. Le serveur rejoue le lot en mémoire sur la version de base et rend une image PNG de 1 024 × 768 : inchangé, place d'avant, supprimé, modifié, créé, chacun avec sa couleur et son trait. Le cadre suit les changements. Un élément changé qui ne se dessine pas est nommé.
- **Calcul à part et borné** : l'aperçu et `studio_emprises` se calculent dans un programme à part (`apps/api/src/lib/calcul-agent.ts`), arrêté au bout de 8 s, un à la fois par compte. L'aperçu admet 50 000 traits et 200 000 triangles par dessin, comptés avant tout maillage ; les emprises, 500 000 triangles par demande. Au-delà, la réponse est « non_evalue » avec son motif, jamais une image tronquée.
- **Rien n'est écrit** hors du journal des appels. L'image n'est rendue qu'au compte qui a proposé (Studio) ou au jeton qui a proposé (Planche), tant que la proposition attend. Un script de la Planche n'a pas d'aperçu : aucun de ses gestes n'est calculé avant l'accord.
- **Limites** : vue de dessus seulement ; un déplacement vertical se voit à la couleur, sans place d'avant ; les textes Studio sont figurés par leur cadre ; les annotations de la Planche (cotes, textes, guides) ne sont pas dessinées.

## Garde

`scripts/validation/a15-cartographie.test.mjs`, raccordé à `npm run test:scripts`, refuse : un outil déclaré dans le code sans ligne, ou une ligne sans outil ; un niveau hors liste ; une consultation dont l'outil n'est pas en lecture seule dans le code, ou une proposition qui l'est ; une proposition sans accord humain ; une colonne vide ; un fichier de preuve introuvable ; un intitulé de test absent de son fichier.

## Contrôles joués pour ce lot (Node 22.24, sans base ni navigateur)

- Vitest `sandbox-planche-model` : `agents-mcp`, `agents-planche`, `agents-propositions`, `agents-script-propose`, `protocole-extensions`, 5 fichiers, 65 tests verts.
- Vitest `atelier-model` : `studio/agents/agents.test.ts`, 15 tests verts.
- Vitest `apps/web` : `moteur-3d` `picking`, `cameras`, `navigation-immersive`, `terrain-multiechelle`, 4 fichiers, 23 tests verts.
- A15.1 : Vitest `agents-emprises` et `agents-mcp` (16 verts), API à base simulée `sandbox-agents-emprises` et `sandbox-agents-quantites` (7 verts).
- `node --test scripts/validation/a15-cartographie.test.mjs` : 4 verts. Trois mutations (niveau faux, ligne retirée, intitulé de test altéré) rendent chacune 1 échec.
- A15.2 : Vitest `atelier-model` `studio/agents` (`emprises.test.ts` et `agents.test.ts`, 19 verts) ; API `routes/studio-agents.test.ts` sur base simulée en mémoire (16 verts, dont 2 pour `studio_emprises`). Correction d'A15.0 : cette suite ne demande pas PostGIS, elle est jouée ici.
- **Non joués** : `apps/api/src/routes/sandbox-agents.test.ts` (PostGIS requis), recettes Chromium `planche-agents-*.mjs` et `studio-lot-f.mjs`. Les lignes qui les citent le disent dans leur constat.

**English summary.** A15.0 maps every MCP agent tool on `main@497478f6` (9 Planche, 5 Studio) to a closed set of levels: consultation, consultation on consent, proposal, simulation, validation, write. No agent tool writes. Every proposal needs the person's decision. Both servers already meet the three proofs of the 3D Engine V3 concept, extension 12: traceable execution (journals), preview (dry run or proposal preview) and refusal of unauthorized operations. Agents cannot reach the 3D kernel. The listed gaps (M1 to M5) and four decisions gate A15.1. A `node --test` guard keeps the map aligned with the code. A15.2 adds the read-only Studio tool `studio_emprises`: per-object extents in metres computed server-side on a recorded revision, using only the geometry functions already shipped; families without one answer `non_evalue` with a reason.
