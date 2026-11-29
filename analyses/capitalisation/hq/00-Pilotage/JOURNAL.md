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

29.11 17 h 15 — Suite du lot C1 du cas 4, point 2 « Types de murs en couches » : types dans la Planche (`annotations.typesMurs`), une couche changée reconstruit tous les murs du type en un pas (murs modifiés à la main listés, non reconstruits), remplacement du type d'un ou plusieurs murs dans Info entité (axe, côté de référence, baies, niveau gardés), champ Type dans la barre de l'outil Mur, export IFC en IfcWall + IfcWallType + IfcMaterialLayerSet ; recette `planche-types-murs.mjs` ajoutée à la tranche planche de la CI et à la liste du déployeur.

29.11 16 h 45 — Suite C1, point 1 « Contrôle de la maquette bâtiment » : modèle `controle-batiment.ts` (cinq rubriques, relevé sans modification, tolérances `raccord` et `escalier`), section du panneau Contrôle et nettoyage, marques numérotées sur le dessin, parcours, recette `planche-controle-batiment.mjs` (18 contrôles verts en local) ajoutée à la CI et à la liste de la préproduction.

29.11 17 h 35 — Suite du lot C1 du cas 4, point 3 « Scinder et joindre des murs » : modèle `murs-scinder.ts` (coupe à une distance, baies réaffectées à leur place, attributs et niveau gardés, coupe dans une baie refusée ; fusion de murs alignés, mur prolongé ou raccourci jusqu'à l'axe d'un autre, refus dits), rubrique « Cotes à réparer » du contrôle bâtiment, panneaux et commandes Maj+B, K et Maj+B, J, « Scinder… » dans Info entité, point de coupe cliqué sur l'axe ; recette `planche-scinder-joindre.mjs` (16 contrôles verts en local) ajoutée à la CI et à la liste de la préproduction. Branche empilée sur #584 et #582.

29.11 18 h 40 — Suite du lot C1 du cas 4, point 4 « Réduire le maillage » : modèle `maillage-reduction.ts` (contraction de demi-arêtes par quadriques, sommets des arêtes vives et des bords fixes, écart mesuré dans les deux sens, refus 18c), `remplacerContenuDefinition` (18a), travailleur 5 s, panneau et commande Ctrl+Maj+Espace, Maj+I, R ; recette `planche-reduire-maillage.mjs` verte en local ; écarts dans `docs/planche/reference/ecarts-fadi-reduire-maillage.md` (aperçu dessiné et entrée « objet lourd » de Contrôle et nettoyage non livrés). Branche empilée sur le point 3.

29.11 18 h 54 — Suite du lot C1 du cas 4, point 5a « Volume vers bâtiment » : modèle `volume-batiment.ts` (lecture d'un prisme droit vertical, étages dont le dernier prend le reste, niveaux, dalles et murs rattachés en un pas, volume masqué ; refus dits), panneau, commande Maj+B, W, recette `planche-volume-batiment.mjs` verte en local (CI et préproduction : 133 recettes), écarts dans `docs/planche/reference/ecarts-fadi-volume-batiment.md`. Point 20 accordé par Roch (20a, 20c, 20e).

29.11 19 h 16 — Suite du lot C1 du cas 4, point 5b « Murs depuis un plan scanné » : modèle `murs-scan.ts` (seuil d'Otsu, traits de l'image, murs pochés ou en paires de traits, baies porte / fenêtre, bouts jusqu'à l'axe perpendiculaire ; pose d'une proposition en un pas, épaisseur au cm, 20e), travailleur et panneau, dessin des propositions sur le fond, commande Maj+B, Q, recette `planche-murs-scan.mjs` verte en local (CI et préproduction : 134 recettes), écarts dans `docs/planche/reference/ecarts-fadi-murs-scan.md`. Branche préparée en local, poussée après l'Ok du coordinateur (règle de Roch du 29.11 19 h 05).

29.11 19 h 53 — Suite du lot C1 du cas 4, point 6 « Congé et chanfrein » (point 43 accordé par Roch) : modèles `conges-2d.ts` (angles d'une face, deux arêtes concourantes, refus de l'angle fautif) et `conges-3d.ts` (bandes tangentes ou chanfrein, arêtes rentrantes, onglet à deux arêtes, coin à trois arêtes arrondi ou en onglet, contrôle de forme fermée, refus d'ensemble), primitive `remplacerFaces`, panneau, aperçu bleu / rouge, segments + / − et Ctrl + molette, commande Maj+Q, W (porte Maj+Q reprise à l'identique du fil F02), recette `planche-conge.mjs` verte en local (CI et préproduction : 135 recettes), écarts dans `docs/planche/reference/ecarts-fadi-conge.md`. Préparé en local ; PR après celles de la file, avec l'Ok du coordinateur.
