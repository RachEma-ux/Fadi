# Voie A · lot 14 · Services paramétriques

## Mandat et base

- A14 est l’extension 11 du plan V1. La preuve attendue est une variante reproductible appelée par un paquet métier à travers un contrat géométrique, en réutilisant F18. [Plan V1](https://github.com/RachEma-ux/Fadi/blob/79f886fc4f3b7b38f58b742f7cabe4fb13ea3e0f/analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md#L48-L56)
- Étape 1 visée. Rapprochement sur `claude/project-thread-1sgn9b-f18r-f236@79f886fc4f3b7b38f58b742f7cabe4fb13ea3e0f`. `main@0d0d3d21` est ancêtre de cette tête. La recette de famille F18.R est au commit `c0389890f908529370fc4266672a55c03ce9c312`. [Visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878214680) · [Historique](https://github.com/RachEma-ux/Fadi/compare/0d0d3d21...79f886fc)
- Fichier remis par l’étape 1, `analyses/missions/voie-a-lot-14-mission.md`. Périmètre du relevé en lecture, paquet Site, exécutant et service de dispersion, contrats des schémas, tests du modèle et recettes F18.R. A10 et A11 restent conditionnés par K1 (G2), et A15 dépend de F23.4–5. [Transfert K1](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7876957333)

## Contrat géométrique de référence

- Le bloquant « Contrats géométriques » d'A14 est levé par [CG v1.0](https://github.com/RachEma-ux/Fadi/blob/cab8221527291078e1e28477d77c765530bca4df/docs/workstreams/moteur-3d/CONTRATS-GEOMETRIQUES.md) (`docs/workstreams/moteur-3d/CONTRATS-GEOMETRIQUES.md`), adopté par le coordinateur le 20.12.2026 (22 h 34, heure suisse). Les preuves ci-dessous se lisent contre ses contrats : CG-3 entrées qualifiées, CG-4 sortie éditable et pose en une opération, CG-5 reproductibilité, CG-6 révision, CG-7 refus, CG-9 appel par un paquet.
- Écart E1 de CG v1.0 (paramètre en degrés lu en radians par `sinus` / `cosinus`) : corrigé avant la fusion de F18.6, témoin rouge `f2ba4c65` puis vert `c2fa3e3c` (`schema-parametrique-angles.test.ts`), sur la sous-branche `claude/project-thread-6oy8qh-f18-angles`.
- La clôture d'A14 devient effective à la fusion de F18.6 (décision D6).

## A14.1 · Conformité des producteurs à CG v1.0 (grille §12)

Visa du plan par le coordinateur le 20.12.2026 (22 h 42, heure suisse) : A14.1 et A14.2 clôturent A14 ; A14.3 va au backlog. Nouveaux témoins : `packages/sandbox-planche-model/src/services-parametriques-conformite.test.ts` (9 cas).

| Grille CG §12 | Schémas natifs F18.6 | Tirage de dispersion du paquet Site |
| --- | --- | --- |
| (1) Refus §8 | Forme, référence, cycle, type : `schema-parametrique.test.ts`, `-ports.test.ts`, `-catalogue.test.ts`. Unité d'angle : `schema-parametrique-angles.test.ts`. **Ajouté** : limite de 64 nœuds et de 24 schémas | Densité, plafond, nature de la sélection : `extension-site.test.ts` (« refus nommés »). **Ajouté** : graine non entière, négative ou hors 32 bits, coordonnée non finie, contour de plus de 50 000 points |
| (2) Reproductibilité | Code compilé stable : `schema-parametrique.test.ts`. **Ajouté** : sommets identiques bit à bit, même ordre, sur les quatre graphes de recette, y compris nœuds donnés en ordre inverse | Relance à graine identique et graine suivante : `extension-site.test.ts` ; parité F18.2. **Ajouté** : même tirage sur `tirerSurfaceSiteLocale`, autre tirage à la graine suivante |
| (3) Isolement | Écriture refusée sur la face d'origine : `schema-parametrique-v2.test.ts` ; recette Worker F18.6b | Le paquet écrit par les opérations natives de l'hôte, dans sa transaction ([Hôte](https://github.com/RachEma-ux/Fadi/blob/79f886fc4f3b7b38f58b742f7cabe4fb13ea3e0f/apps/web/src/modules/sandbox/planche/hote-extensions.ts#L419-L439)) |
| (4) Pose en une opération, révision périmée | Groupe stable, delta relu : `schema-parametrique.test.ts` ; périmé et annulation : recette Worker F18.6a. **Ajouté** : groupe verrouillé non remplacé, résultat déjà consommé ou sans groupe unique refusé | Une étape d'historique, un seul groupe après relance : `extension-site.test.ts` |
| (5) Frontières | `check-module-deps` dans `npm run typecheck` (vert) | Idem |

## A14.2 · Traçabilité de la variante (CG-5, décision D3)

- Schémas : la version d'algorithme est `schema-v<version>` ; elle se lit dans le schéma enregistré avec le groupe (`annotations.schemasParametriques`), sans champ nouveau.
- Dispersion : la donnée `dispersion` du groupe porte désormais `versionAlgorithme: "dispersion@<version du paquet>"` en plus de la graine ; paquet Site passé en **1.9.2** (fiche, code, paquet assemblé). Témoin : `extension-site.test.ts`, cas « disperse sur la zone… reproductibles ».

## A14.3 · Appel d'un schéma par un paquet (protocole 1.15, 21.12.2026)

- Décision du coordinateur (21.12.2026) : option (A), nouvelle API du protocole des extensions ; surcharge des paramètres de
  projet pour l'appel seul, sans écriture. Plan et maquette visés le même jour.
- `planche.schemas.lister()` (`modele.lire`) : schémas enregistrés, paramètres du projet lus, contrôles déclarés.
- `planche.schemas.executer(id, { parametres })` (`modele.modifier`), pendant une commande : préparation pure
  (`schemas-extensions.ts`), code du schéma dans le Worker de script de la Planche, pose F18.6 dans l'opération de
  l'extension (un pas, validé ou abandonné par l'hôte, CG-9). Rend `{ groupe, schema: { id, version: "schema-v<n>" },
  parametres, crees }`, données de reproduction (D3). Refus nommé `schema_refuse`, motif F18 en détail (CG-7).
- Écarts acceptés au visa : pas de graine (aucun nœud de schéma n'est aléatoire) ; preuve par les tests de l'hôte
  (exécutant réel dans le fil) au lieu d'une recette navigateur, faute d'API et de base dans l'environnement de l'auteur.
- Témoins (CG §12) : `packages/sandbox-planche-model/src/schemas-extensions.test.ts` (12 cas) et le bloc « protocole
  1.15 » de `apps/web/src/modules/sandbox/planche/hote-extensions.test.ts` (5 cas).

## Verdict proposé (rapprochement du 20.12, avant CG v1.0)

Le critère de l’étape 1 est couvert. Le paquet **Site et terrain** v1.9.1 exécute la commande **Disperser des composants** via son contrat géométrique de dispersion. À terrain, composants, contour, exclusions, réglages et graine identiques, les poses gardent leurs coordonnées, leur ordre et leur définition. F18.2 apporte la boucle commune utilisée par le paquet et F18.R conserve les deux preuves complémentaires de parité et de reproductibilité. Je propose de clore A14 avec cette fiche.

| Point du contrat | Source et comportement vérifié |
| --- | --- |
| Appel métier | Le manifeste `fadi-addon/1` déclare la commande existante de la porte T, lettre O, ainsi que les permissions de lecture, modification, sélection et données. Le registre du paquet lance `disperser`. [Manifeste](https://github.com/RachEma-ux/Fadi/blob/79f886fc4f3b7b38f58b742f7cabe4fb13ea3e0f/apps/web/extensions/site/fiche.json#L9-L34) · [Commande](https://github.com/RachEma-ux/Fadi/blob/79f886fc4f3b7b38f58b742f7cabe4fb13ea3e0f/apps/web/extensions/site/code.js#L4898-L4902) |
| Entrées qualifiées et résultat | Le paquet valide la zone, les composants et les réglages. Le tirage partagé contrôle les coordonnées finies, le contour, les exclusions, la densité, l’écart et la graine entière admissible. Il reprend la même suite de tirage pour les poses. Les variantes sont des occurrences des définitions de composants. [Réglages du paquet](https://github.com/RachEma-ux/Fadi/blob/79f886fc4f3b7b38f58b742f7cabe4fb13ea3e0f/apps/web/extensions/site/code.js#L4229-L4261) · [Contrat de calcul](https://github.com/RachEma-ux/Fadi/blob/79f886fc4f3b7b38f58b742f7cabe4fb13ea3e0f/packages/sandbox-planche-model/src/site-calc.ts#L5-L22) |
| Pose et refus | Le paquet transmet les poses aux opérations natives, enregistre les données de dispersion dont la graine et remplace le groupe lors du nouveau tirage. La transaction de la commande se valide ou s’abandonne dans l’hôte existant. Le test métier couvre aussi le manque de densité, le plafond et une sélection de nature incorrecte. [Exécution du paquet](https://github.com/RachEma-ux/Fadi/blob/79f886fc4f3b7b38f58b742f7cabe4fb13ea3e0f/apps/web/extensions/site/code.js#L4337-L4382) · [Hôte](https://github.com/RachEma-ux/Fadi/blob/79f886fc4f3b7b38f58b742f7cabe4fb13ea3e0f/apps/web/src/modules/sandbox/planche/hote-extensions.ts#L419-L439) · [Refus](https://github.com/RachEma-ux/Fadi/blob/79f886fc4f3b7b38f58b742f7cabe4fb13ea3e0f/apps/web/src/modules/sandbox/planche/extension-site.test.ts#L1617-L1636) |
| Reproductibilité métier | Le témoin F18.2 compare les matrices de transformation et leur ordre, bit à bit, entre la boucle commune et le repli historique, avec deux cas terrain et deux graines. L’autre témoin relance le paquet à graine identique, retrouve les mêmes positions et un seul groupe, puis observe une autre disposition avec la graine suivante. [Parité](https://github.com/RachEma-ux/Fadi/blob/79f886fc4f3b7b38f58b742f7cabe4fb13ea3e0f/apps/web/src/modules/sandbox/planche/extension-site.test.ts#L1506-L1542) · [Relance par le paquet](https://github.com/RachEma-ux/Fadi/blob/79f886fc4f3b7b38f58b742f7cabe4fb13ea3e0f/apps/web/src/modules/sandbox/planche/extension-site.test.ts#L1544-L1568) |
| Schémas natifs F18.6 | Versions 1 et 2, contrôles déclarés, ports typés et calcul sur un instantané. La recette Worker couvre les quatre graphes, la relance sans doublon, la relecture, le delta, le cycle refusé, l’annulation et la révision périmée. La recette navigateur de Dot atteste la pose en un pas et la relecture sur son banc synthétique. [Contrat F18.6](https://github.com/RachEma-ux/Fadi/blob/79f886fc4f3b7b38f58b742f7cabe4fb13ea3e0f/docs/sandbox/schema-parametrique-editeur.md#L10-L39) · [Worker Node](https://github.com/RachEma-ux/Fadi/blob/79f886fc4f3b7b38f58b742f7cabe4fb13ea3e0f/apps/web/e2e/planche-schema-parametrique.mjs#L40-L91) |

## Contrôles rejoués pour A14

- Les sources ont été relues au SHA visé et leurs blobs contrôlés. Six suites du stock ont été rejouées sous Node 24.22.3 dans une copie de lecture, avec un adaptateur des assertions et du lanceur Vitest vers Node, avec les cas et assertions du stock. **78 réussites, zéro échec et zéro test écarté**. Ce total inclut les 64 tests de l’extension Site et 14 tests purs de dispersion et de schémas. Les six cas de dispersion utilisent l’exécutant et les services réels dans le banc du test amont, qui simule le transport Worker.
- Les assertions de la recette F18.6a ont aussi été rejouées dans de vrais fils Node avec le module Worker de la tête visée. Le chargement direct des modules TypeScript remplace l’assemblage esbuild sur cette copie. Quatre graphes, relance, relecture, delta et refus passent, dont la lecture v2 de la sélection et le refus d’écriture sur la face d’entrée.
- La recette navigateur `planche-site-dispersion.mjs` reste réservée à la base de recette jetable car elle écrit dans le catalogue SQL. La présente revue s’appuie sur l’exécution du paquet dans le banc unitaire pour le témoin métier. Build de production, cycle npm global, Chromium et DB-3 n’ont pas été rejoués par cette lecture. Les résultats Chromium sur banc synthétique de F18.R et les limites de ce banc sont consignés par Dot. [Recette F18.R](https://github.com/RachEma-ux/Fadi/blob/79f886fc4f3b7b38f58b742f7cabe4fb13ea3e0f/docs/sandbox/f18-parametrique/RECETTE-F18R.md#L27-L67)

## Suite

Validation de la clôture documentaire par Claude. Le prochain lot nécessitera son instruction dans #692.
