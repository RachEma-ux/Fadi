# Fadi — Journal

Une ligne par session : date, sujet, résultat, lien. Les sessions Claude Code des fils de fusion sont consignées
dans le dépôt (STATUS.md des chantiers), pas ici.

| Date | Sujet | Résultat | Conversation |
|---|---|---|---|
| 05.10.2026 | Lot 118 et skills Maroc | Données P.118 retrouvées dans le dépôt (KMZ, règlement zone I5) ; emprise max 673 m², ~2 690 m² de plancher | [lien](https://claude.ai/chat/1a7a049e-7b21-427e-8abc-a7c82bcc090d) |
| 06.10.2026 | Cahier des charges Atelier architecture | Cahier « plan de dessin » à la SketchUp, 7 phases, non-régression | [lien](https://claude.ai/chat/0fc4b11a-967e-4371-8fba-7de3de1c4f0d) · [suite](https://claude.ai/chat/fadd601f-e62f-46a4-98a1-ffc197bcab36) |
| 10.10.2026 | Structure des outils de la Planche | Analyse V1 / V2 du cahier : garder la V1 comme référence | [lien](https://claude.ai/chat/8b1885a3-9787-4ce0-a93d-d356e9f55f86) |
| 20.10.2026 | Console du Studio | Console, Sandbox, enregistrement dans un projet ; PR #210 et #211 fusionnées | [lien](https://claude.ai/chat/c1420fef-c0b5-4d4c-ad9e-f8a881723018) |
| 22.10.2026 | Règles communes de collaboration | Plan C0 à C7 pour Claude Code | [lien](https://claude.ai/chat/241a550d-5410-456f-8159-801093b16f8f) |
| 22.10.2026 | Temps réel | Plan RTC-0 à RTC-7 ; faces blanches de la Planche du Sandbox (PR #254) | [lien](https://claude.ai/chat/490dbaf2-0552-4e62-a1e2-6ac3190b6a82) |
| 23.10.2026 | Gestion des comptes | Plan UM, décisions D-1 à D-7, amendement schémas et rôles | [lien](https://claude.ai/chat/135ea646-ed8d-4748-b2ab-70c434e34639) |
| 23.10.2026 | Outils SketchUp et menu de la Planche | Audit des écarts, corrections fusionnées | [lien](https://claude.ai/chat/f9359371-0c1c-4742-ae1a-264615be758b) |
| 26.10.2026 | GeoData et HCP | Analyse, droits CC BY 4.0, plan en 7 lots, 4 décisions | [lien](https://claude.ai/chat/e99e1105-162e-4e9e-884d-2d16e842f44b) |
| 30.10.2026 | Analyse FeenWay | Concurrent marocain ; recherche vocale en darija, indice de prix | [lien](https://claude.ai/chat/bf866aa1-5ee4-47bc-8c9d-0b3ee6fc1100) |
| 28.11.2026 | Organisation Claude HQ | Dossier Fadi complété dans Drive à partir du dépôt et des conversations | Cette conversation |
| 27-28.11.2026 | Capitaliser l'expérience GitHub | Bilan chiffré (411 PR, 2 539 CI), décisions ADR-GIT-01 à 15, fiches RB-01 à 10 ; skill refondu en fichier central neutre `Skills/github-skill.md` (instructions avec renvoi au cas source, ordre des tâches, détail des cas), alimenté par `00-Pilotage/GithubExpSkill.md` (E-FADI-01 à 23) ; skill du compte github-skill enregistré ; consolidation hebdomadaire le lundi 6 h 43 | Fil « Capitaliser l'expérience GitHub en un skill » (projet Planche) |

28.11 19 h 40 — Cas 3 clos côté livraison : protocole 1.8 et lots 4 et 5 fusionnés (main be72c61), six remarques de Codex corrigées ; la file de fusion passe au fil du cas 4 (#542, #543, #546). Cas 2 clos : 8 lots fusionnés (#530 dernier, 18 h 32).

28.11 22 h 30 — Fichiers de pilotage : le dépôt devient la source (`analyses/capitalisation/hq/00-Pilotage/`, règle 8 de Claude HQ) ; synchronisation Drive en fin de session pour les seuls projets modifiés (outil `diff-hq.sh`) ; grille de contrôle des règles de CLAUDE.md (`CONTROLE-CLAUDE-MD.md`). Fil « Automatiser la mise à jour des fichiers du projet ».

29.11 4 h 51 — Écart 8 de l'audit des extensions : bibliothèque d'éléments en base (tables `sandbox_bibliotheque_*`, import CSV sourcé jugé avant l'ajout, fichiers archivés, `GET /sandbox/bibliotheque`, panneau Maj+B, L, pose par les outils Mur et Baie), maquettes validées par Roch, PR #566. Écart 7 : option A retenue (Planches du compte sur le serveur). Fil « Vérifier côté serveur et cataloguer les éléments ».

29.11 9 h 05 — Lot C1 du cas 4, étapes 4 et 5 fusionnées : dalle (#569), toiture (#570), escalier droit (#571), variantes nommées (#572) ; main verte sur 638a2c7. Étape 7 « Raccord des murs » (couches, croix, nœuds signalés, suivi du mur déplacé) en PR. Fil « Faire évoluer le noyau ou l'hôte (cas 4) ».

29.11 12 h 50 — Écart 7 de l'audit des extensions (lot 7) : interface livrée selon les maquettes validées (Informations, conflit, refus), première synchronisation des Planches locales, reprise hors ligne, retrait du serveur à la suppression ; recette `planche-serveur.mjs` ajoutée à la tranche planche de la CI et à la liste du déployeur ; PR #568 sortie du brouillon.

29.11 14 h 00 — Lot C1 du cas 4, étape 8 « Élévations développées cotées » : modèle (déroulé, côté intérieur, objets jusqu'à la profondeur saisie, numéros de la numérotation en série, sans-numéro signalé, hauteurs depuis le sol fini), panneau et commande Maj+B, V, fenêtre d'élévation sur une feuille cotée au mm ; recette `planche-elevations.mjs` ajoutée à la tranche planche de la CI et à la liste du déployeur. PR après la fusion de #574. Fil « Faire évoluer le noyau ou l'hôte (cas 4) ».

29.11 16 h 45 — Suite C1, point 1 « Contrôle de la maquette bâtiment » : modèle `controle-batiment.ts` (cinq rubriques, relevé sans modification, tolérances `raccord` et `escalier`), section du panneau Contrôle et nettoyage, marques numérotées sur le dessin, parcours, recette `planche-controle-batiment.mjs` (18 contrôles verts en local) ajoutée à la CI et à la liste de la préproduction.

29.11 16 h 00 — Lot C1 du cas 4, étape 6 « Dessiner à plusieurs » : report d'opération dans le modèle, canal et routes des sessions de dessin, commande Maj+B, M, panneau des participants, bandeau de présence, curseurs nommés avec inférence et saisie, tracé en cours, envoi et réception des opérations, annuler / rétablir ses seules opérations ; recette à deux navigateurs `planche-a-plusieurs.mjs` ajoutée à la tranche planche de la CI (pas au déployeur : drapeau absent en préproduction). Fil « Faire évoluer le noyau ou l'hôte (cas 4) ».


29.11 19 h 20 — Famille F23 « IA et assistants », lot 0 : catalogue fermé des actions qu'un assistant peut proposer (contrat `planche-actions/1`, dix fonctions de dessin des scripts, schémas typés en mètres et degrés), validation d'une proposition (références « $n », hypothèses), exécution à blanc sans toucher au modèle reçu, bilan créés / modifiés / effacés et portée (`packages/sandbox-planche-model/src/agents-planche.ts`). Modèle pur, aucune interface. Fil « F23 IA et assistants ».


29.11 21 h 20 — Famille F23 « IA et assistants », lot 1 (points 44 et 47) : jetons d'agent de la Planche (mot de passe redemandé, montrés une fois, portée une Planche ou toutes, 1 à 90 jours, révocables, révoqués avec ceux de Studio), serveur MCP `/mcp/planche` en lecture seule (`planche_lister`, `planche_lire` sur la version enregistrée), journal ; bouton « Agents » en bas à droite (Maj+L, A gardé), boîte plein écran au téléphone ; recette `planche-agents.mjs` verte en local et ajoutée à la CI (hors préproduction : lit les courriels d'inscription). Prêt en local, Ok de push demandé au coordinateur.


29.11 21 h 27 — F23 lot 1b, sans écran : la Planche se branche directement comme connecteur personnalisé de claude.ai (décision de Roch « connecte-le directement ») ; jeton fadi_pl_ en en-tête fixe, sans OAuth ni relais ; origines de Claude admises par /mcp/planche ; modèle Caddy de la préprod : /mcp/planche hors du basic_auth (procédure root pour Roch dans analyses/familles/F23-IA/preprod-connecteur-claude.txt, intervention groupée).
