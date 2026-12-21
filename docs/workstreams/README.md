# Chantiers Fadi — index de reprise

Chaque **chantier** dispose d'un dossier de contexte et d'un point de reprise ; un module existant ne doit pas automatiquement donner lieu à une branche permanente. Lire [le protocole de continuité](../continuity/README.md) avant d'ouvrir une tâche.

## Chantiers documentés

| Chantier | État constaté | Dossier | Suivi |
| --- | --- | --- | --- |
| Garde-fous architecture native — L1 | Implémentation sur branche ; CI et revue à confirmer ; administration main séparée | [architecture-guards/](architecture-guards/CONTEXT.md) | [Issue #151](https://github.com/RachEma-ux/Fadi/issues/151) · [Protections #146](https://github.com/RachEma-ux/Fadi/issues/146) |
| Purge DrawAll hors Fadi | **Audit et arbitrage en cours** ; aucun changement au dépôt DrawAll | [purge-drawall/](purge-drawall/CONTEXT.md) | [Issue #147](https://github.com/RachEma-ux/Fadi/issues/147) |
| Architecture WebApp | **À définir** : périmètre futur non décidé | [architecture-webapp/](architecture-webapp/CONTEXT.md) | Nouveau suivi métier à ouvrir après le cadrage ; la présente structure est créée par [Issue #144](https://github.com/RachEma-ux/Fadi/issues/144) |
| Exploitation / sauvegarde Fadi-Serv | Travaux d'exploitation déjà suivis ailleurs, sans duplication | [Déploiement](../deploiement.md) | [PR #143](https://github.com/RachEma-ux/Fadi/pull/143) (état à revérifier) |
| Interface gabarits pleine largeur | PR existante indépendante | Aucune nouvelle fiche avant décision | [PR #142](https://github.com/RachEma-ux/Fadi/pull/142) (état à revérifier) |
| Atelier et Planche | Cahiers, lots et décisions préexistants ; ne pas recréer leur suivi | [Atelier](../atelier/README.md) · [Planche](../planche/README.md) | Les nouveaux chantiers ne sont ouverts qu'en cas de changement cadré |
| Équipe Codex Fadi | Programme documentaire M00–M30 ; aucune correction réalisée par sa création | [ai-team/](ai-team/CONTEXT.md) | [Issue #156](https://github.com/RachEma-ux/Fadi/issues/156) |
| Studio | Cadrage et missions définis ; cases et conformité à qualifier | [studio/](studio/CONTEXT.md) | [Programme #156](https://github.com/RachEma-ux/Fadi/issues/156), Issues #159–#164 |
| GeoData | V1 fusionnée (PR #301), CI verte ; production : Release du maître d'ouvrage | [geodata/](geodata/CONTEXT.md) | [Issue #299](https://github.com/RachEma-ux/Fadi/issues/299) · [Issue #243](https://github.com/RachEma-ux/Fadi/issues/243) |
| Gestion des comptes (Users Management) | **Fusionnée** dans `main` (PR #255) et déployée en préproduction (2026-10-23) ; Issue #253 close ; production sur accord explicite | [users-management/](users-management/CONTEXT.md) | [Issue #253](https://github.com/RachEma-ux/Fadi/issues/253) |
| Organisations, participation et revue externe | **En cours** : plan validé (OP-1, OP-2) ; phase 1 sur branche, revue 🛑 1 attendue | [organisations-participation/](organisations-participation/CONTEXT.md) | [Issue #262](https://github.com/RachEma-ux/Fadi/issues/262) |
| Règles communes de collaboration | Cadrage fusionné (PR #273) ; CR-D1 à CR-D10 répondues ; écarts E1 à E3 et E7 fusionnés (PR #274) ; COM ouvert et fusionné par dérogation à CR-D9 (CR-R3) | [collaboration-rules/](collaboration-rules/CONTEXT.md) | [Issue #272](https://github.com/RachEma-ux/Fadi/issues/272) |
| Communication (COM) | **Fusionnée** dans `main` (PR #285, `173b9f1`, 2026-10-24) ; décisions COM-D1 à COM-D14 acceptées ; non déployée | [communication/](communication/CONTEXT.md) | [Issue #280](https://github.com/RachEma-ux/Fadi/issues/280) |
| Temps réel (Real-time Collaboration) | **Cadrage RTC-0** (documentaire) ; RT-D1 à RT-D3 (Studio seul, canal propre) ; aucun code ; RTC-1 attend les phases 3 et 4 d'Organisations et la PR #282 | [real-time-collaboration/](real-time-collaboration/CONTEXT.md) | [Issue #283](https://github.com/RachEma-ux/Fadi/issues/283) |
| Axes et repères | **En cours** sous délégation totale (AX-D1) : lots AX-0 à AX-5, Sandbox seul (AX-D2) | [axes/](axes/CONTEXT.md) | [Issue #296](https://github.com/RachEma-ux/Fadi/issues/296) · concept [#260](https://github.com/RachEma-ux/Fadi/issues/260) |
| Bases de données | **En cours** : analyse et plan (BD-1 à BD-11) ; PR de remédiation ; BD-7 à BD-9 attendent le maître d'ouvrage | [bases-de-donnees/](bases-de-donnees/CONTEXT.md) · [plan](bases-de-donnees/PLAN.md) | [Issue #379](https://github.com/RachEma-ux/Fadi/issues/379) |
| Base de données : fiabilité et performance | **En cours** : audit (2026-11-02), plan BD-0 à BD-9 et décisions D-BD-1 à D-BD-12 du maître d'ouvrage ; remédiation implémentée (branche `feat/384-base-donnees`), intègre les livraisons de #379 / #380 | [base-donnees/](base-donnees/CONTEXT.md) | [#384](https://github.com/RachEma-ux/Fadi/issues/384) |

| Design WebApp | **En cours** : conception validée (équipe A), lots L0 à L4 autorisés le 26-11-2026, PR empilées ; aucune acceptation | [design/](design/CONTEXT.md) · [lots](design/PLAN-LOTS.md) | [Issue #412](https://github.com/RachEma-ux/Fadi/issues/412) |
| Design | À définir | [design/](design/CONTEXT.md) | [Issue #412](https://github.com/RachEma-ux/Fadi/issues/412) |
| Noyau 3D partagé (moteur-3d) | **Accepté** : principe du noyau commun ; étape 1 sur 6 en PR, aucun code déplacé | [moteur-3d/](moteur-3d/CONTEXT.md) | [Issue #558](https://github.com/RachEma-ux/Fadi/issues/558) |
| F18 Paramétrique (Planche) | **Livré sur branche** : F18.0 à F18.6 et F18.R ; fusion attendue avec le correctif d’angle E1 (CG v1.0) | [f18-parametrique/](f18-parametrique/CONTEXT.md) | [Issue #692](https://github.com/RachEma-ux/Fadi/issues/692) |

## Ouvrir un chantier

1. Vérifier qu'il n'existe pas de dossier ou journal métier équivalent.
2. Créer une Issue à l'aide du modèle « Tâche Fadi / reprise » ; préciser résultat attendu et tests.
3. Exécuter `node scripts/continuity.mjs init <slug> <numéro-issue>` pour créer les quatre fichiers à partir des modèles. Les créations restent locales tant qu'elles ne sont pas commitées.
4. Mettre à jour les points d'entrée de cet index et l'Issue.
5. Créer la branche GitHub **pour la tâche**, pas pour la vie entière du chantier ; ouvrir une PR.
6. Après chaque checkpoint, pousser `STATUS.md` et `HANDOFF.md` avec les modifications concernées.

Les documents hérités restent les sources canoniques de leur sujet. Cet index sert au **routage** de la reprise, et non à recopier les décisions des cahiers.

[Studio 05 — Analyse de sites de projets](studio05/CONTEXT.md)
