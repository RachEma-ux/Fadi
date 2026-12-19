# Règles de la veille GitHub et préprod

Mis à jour : 29.11.2026 (heure de Zurich). Responsable : le fil « Suivre la file GitHub et la préprod », par la tâche planifiée
« Veille GitHub et préprod » (toutes les 30 min). Demande de Roch, 29.11 19 h 02 : anticiper les encombrements et gagner du
temps pour un déploiement rapide en préprod ; la veille fixe ses propres règles (ci-dessous). Accord : celui de Roch, ou du
coordinateur par délégation (Roch 28.11 2 h 26) ; jamais celui d'un autre fil.

Fiches liées : [RB-01](../capitalisation/docs/continuity/runbooks/RB-01-fusionner-la-pr-suivante.md) (fusion),
[RB-05](../capitalisation/docs/continuity/runbooks/RB-05-job-ci-en-echec.md) (job rouge),
[RB-06](../capitalisation/docs/continuity/runbooks/RB-06-desengorger-les-runners.md) (runners),
[RB-10](../capitalisation/docs/continuity/runbooks/RB-10-enchainer-la-file-avec-le-fil-auteur.md) (signal et report unique).
Les fiches RB vivent dans le dossier partagé du projet (`analyses/capitalisation/docs/continuity/runbooks/`).

## Point commun Codex et Claude

Les auteurs annoncent leurs PR prêtes dans [#692](https://github.com/RachEma-ux/Fadi/issues/692). Le workflow
`veille-file-github.yml` y actualise un même commentaire toutes les 15 minutes lorsque le relevé change. Le contrôle
peut aussi être lancé manuellement. Les fusions et l’attribution des réparations restent prises en charge par la coordination.
La tâche historique « Veille GitHub et préprod » et les règles de fusion référencées ci-dessous restent applicables.

## 1. Règles de la file (rappel, elles priment)

1. **Une fusion à la fois, après le vert de main.** Une PR ne fusionne que lorsque la CI du dernier commit de main est
   entièrement verte (workflow « CI » : validate, image, toutes les tranches e2e). Piège du 29.11 : des fusions toutes les
   20 à 30 min avec une CI de main de 45 à 60 min ont laissé le déployeur sans tête verte ; préprod gelée de 22 h 06 à 1 h 31.
2. **Aucune PR rouge ne fusionne.** La CI doit être verte sur la tête même de la PR (`head.sha`), relue juste avant.
3. **Jamais annuler une CI**, jamais sauter ou mettre en quarantaine un test, jamais de commit vide pour relancer. Un rouge
   se résout ([RB-05](../capitalisation/docs/continuity/runbooks/RB-05-job-ci-en-echec.md)).
4. **Merge commit** avec le trailer `Fil: <titre exact du fil auteur>`.
5. **Remarques Codex traitées avant fusion** (E-27) : chaque fil de relecture Codex a une réponse du fil auteur et est
   résolu, ou la remarque est expliquée.
6. **Pas de report de main dans les piles**, sauf la tête de file en conflit : un seul report, préparé en local, poussé au
   signal (E-24, RB-10).
7. **Le fil auteur fusionne sa PR**, ou le fil qui tient la file. La veille ne fusionne jamais à leur place, sauf consigne
   écrite du coordinateur pour une PR nommée.
8. **GeoData** (autre projet, injoignable d'ici) fusionne aussi sur main : la tête de main se relit avant chaque fusion, et
   une PR GeoData compte dans la file comme les autres.
9. **Ok avant toute PR** (Roch, 29.11 19 h 05, point 5) : chaque fil prépare son travail en local et demande l'Ok du
   coordinateur avant de pousser une branche et d'ouvrir une PR. La veille tient la liste des branches prêtes (§ 4 bis),
   propose au coordinateur l'ordre d'ouverture selon la charge de la CI et de la file, dit à chaque fil quand ouvrir sa PR (au plus 3 PR en CI), et signale
   toute PR ouverte sans Ok.
   Un correctif de rouge de main ou de test intermittent demande aussi l'Ok, mais passe en premier.
10. **JOURNAL et DECISIONS par dépôt d'entrées** (Roch, 29.11 21 h 31, point 51, option A) : aucun fil ne modifie plus
   `analyses/capitalisation/hq/00-Pilotage/JOURNAL.md` ni `DECISIONS.md` dans sa PR (ces deux fichiers causaient la
   plupart des reports). Chaque fil écrit ses lignes dans **son** fichier d'entrées du dossier partagé, hors git :
   `/mnt/project-files/analyses/capitalisation/hq/00-Pilotage/entrees/<fil>.md` (`<fil>` = titre du fil en minuscules,
   mots reliés par des tirets, sans accents : `f04-solides-et-booleens.md`, `cas-4.md`, `discuter-du-projet-avec-roch.md`).
   Format, ajout en fin de fichier, jamais de réécriture des lignes d'un autre :
   ```
   JOURNAL | 29.11 21 h 40 | <texte de la ligne, au style du JOURNAL> | PR #nnn (ou branche)
   DECISIONS | 29.11 21 h 40 | <texte de la décision, avec l'auteur et l'heure de l'accord> | PR #nnn (ou —)
   ```
   La veille **verse** les entrées dans JOURNAL / DECISIONS par une **PR de pilotage**, une à deux fois par jour (vers
   12 h et 23 h, heure de Zurich) et en fin de session, dans l'ordre chronologique ; elle déplace ensuite les lignes
   versées dans `entrees/versees/<jj-mm>.md`, avec le numéro de la PR de pilotage. Une entrée dont la PR n'est pas encore
   fusionnée attend le versement suivant. Les PR déjà ouvertes au 29.11 21 h 31 gardent leurs lignes ; une branche pas
   encore en PR retire les siennes (et les dépose en entrées) si cela évite un report. La règle 8 de CLAUDE.md
   (contrôle « JOURNAL au moins ») se lit désormais : une entrée JOURNAL du fil, versée ou en attente.
11. **Contrôles d'ouverture d'une PR** (coordinateur, 30.11 11 h 05, E-FADI-42 ; leçons de la nuit du 30.11) : au report de
   main fait en local avant l'ouverture, le fil vérifie (a) que `ci.yml` reste valide (chaque étape a sa commande ; #603
   n'a lancé aucun job après un report) ; (b) que **chaque nouveau pictogramme** de sa PR n'est déjà pris ni sur main
   (`git grep -n "<icone>" origin/main -- packages/sandbox-planche-model/src/registre-sandbox.ts`) ni dans une PR ouverte
   (`git grep` sur la tête de chaque PR ouverte) : deux PR vertes séparément ont cassé l'unicité des pictogrammes une fois
   fusionnées (#612 et #614, `tabler:chart-area-line`, main dbce08d) ; (c) que toute recette e2e qui ouvre un sélecteur
   de fichier pose `page.on("filechooser", …)` dès la création de la page (#606). Une relance de job d'une PR rejoue
   l'ancien commit de fusion, sans les correctifs fusionnés depuis : pour profiter d'un E-16, il faut un report de main.

## 2. Ordre de priorité de la file

1. Correctif de test intermittent ou de rouge de main (petite PR basée sur main), en tête, sans suspendre la file (E-16).
2. Puis les PR vertes, dans l'ordre d'ouverture.
3. **Passe-devant (E-28)** : une PR verte et sans conflit peut passer devant une tête encore en CI. Contrôle avant :
   `git merge-tree --write-tree origin/main <tête>` sans conflit, CI verte sur la tête, main vert.
4. Une PR en conflit ne bloque pas la file : elle reçoit le signal de report (RB-10) et repasse quand sa nouvelle tête est verte.
5. Une PR empilée (base ≠ main) passe après sa base ; elle est reciblée sur main au moment de sa fusion.

## 3. Ce que relève chaque passage

| Élément | Source | Note |
|---|---|---|
| CI du dernier commit de main | runs `push` de main, workflow « CI » | verte / rouge / en cours, depuis quand |
| Dernière CI de main verte | idem | commit que le déployeur peut prendre |
| PR ouvertes | liste des PR, check-runs de la tête | verte / rouge / en cours ; job relancé (tentative 2) |
| Remarques Codex | fils de relecture de chaque PR | non résolus ou sans réponse |
| Conflits et piles | `analyses/suivi/outils/veille-github.sh` (git local) | retard sur main, conflit, branche empilée |
| Candidates à une CI parallèle | `analyses/suivi/outils/ci-parallele.sh --journal <veille-journal.txt>` (1 appel API pour les PR, 1 pour main, le reste en git local) | paires de PR pouvant tourner en CI ensemble (jamais plus de 2), raisons d'exclusion ; **repérage seul** : la règle de fusion (E-32) et `ci.yml` restent inchangés tant que la phase 2 n'est pas décidée |
| Runners | runs `queued` | attente la plus longue |
| Préprod | règle du déployeur (§ 6) | heure attendue ; seule la capture de Roch fait foi |

## 4. Seuils d'alerte (encombrement)

| Signe | Seuil | Réponse |
|---|---|---|
| CI de main rouge | dès le premier rouge | signal au coordinateur dans la minute (E-26), analyse, correctif |
| CI de main en cours trop longtemps | > 75 min | vérifier runners et job bloqué ; signaler |
| PR vertes en attente de fusion | > 3 | proposer l'ordre au fil de la file ; **porte fermée** aux nouvelles PR |
| Job en file d'attente | > 20 min | RB-06 : proposer au coordinateur de retenir les pushs |
| Fusions rapprochées | 2 fusions sans CI de main verte entre elles | signaler aussitôt (règle 1) |
| Pile dont la base a bougé | base fusionnée ou en conflit | prévenir le fil auteur, report préparé en local |
| Test intermittent | même recette rouge 2 fois en 24 h sans lien avec le diff | petite PR de correctif en tête (E-16) |
| Préprod en retard | main vert depuis > 30 min sans tête déployable ou refus du déployeur | signaler, demander la capture |

**Porte des nouvelles PR** (règle 9) : *ouverte* si main est vert ou en cours sans rouge, 3 PR vertes en attente au plus,
aucun job en file depuis plus de 20 min ; sinon *fermée*. Une PR de correctif d'un rouge de main passe toujours.

## 4 bis. Branches prêtes et ordre d'ouverture des PR

- Registre : `analyses/suivi/outils/branches-pretes.txt` (dossier partagé), une ligne par branche :
  `branche | fil | objet | prête à (heure Zurich) | dépend de | Ok (heure, ou vide) | PR`.
  Le fil y inscrit sa branche quand il demande l'Ok ; le coordinateur (ou la veille, sur son Ok écrit) remplit « Ok » ;
  le fil remplit « PR » à l'ouverture.
- **Régulation (coordinateur, 29.11 19 h 40)** : les fils de famille poussent leur branche avec l'Ok du coordinateur,
  l'inscrivent au registre et préviennent la veille ; **c'est la veille qui dit à chaque fil quand ouvrir sa PR**, pour
  garder **au plus 3 PR en CI en même temps** (hors CI de main), et aucune ouverture tant qu'un job attend un runner depuis
  plus de 20 min. Un push de relecture compte comme une nouvelle CI : les corrections se groupent en un seul push.
  Ordre fixé le 29.11 : #582, #584, #588 (F23), #589 (F04), les quatre PR de la suite C1 du cas 4 (points 3, 4, 5a, 5b,
  une à une), #590 (F06), puis les branches de famille dans leur ordre d'arrivée au registre (F10 la première).
- **E2E_DEFAUT calculé depuis ci.yml** (coordinateur, 29.11 20 h 10) : `fadi-preprod` lit la recette complète dans
  le `ci.yml` du commit approuvé. Une recette e2e ajoutée à la CI n'oblige plus à toucher `deploy/preprod/fadi-preprod`
  (au report, garder la version de main) ; le job `deployment-sources` vérifie toujours l'égalité. La préprod
  automatique ne joue que `E2E_COURT` (`fadi-preprod-auto`). Après la fusion de cette PR, **une seule réinstallation**
  du script par Roch (empreinte de la tête de main, commandes de RB-04), annoncée par la veille au coordinateur ;
  liste : `analyses/suivi/outils/reinstallation-preprod.txt`.
- **Ouverture à deux places de la fusion** (coordinateur, 29.11 20 h 40) : une PR de famille n'est ouverte que lorsqu'elle
  est à deux places de sa fusion ; une PR ouverte plus tôt referait report et CI à son tour.
- Ordre d'ouverture proposé à chaque passage, quand la porte (§ 4) est ouverte : correctifs d'abord ; puis une branche dont
  la base est déjà dans main avant une branche empilée ; puis l'ordre « prête à » ; au plus **2 PR en CI en même temps**
  hors file, pour garder des runners à la CI de main.
- **PR ouverte sans Ok** : toute PR ouverte après le 29.11 19 h 05 dont la branche n'a pas d'« Ok » au registre est
  signalée au coordinateur au passage suivant (numéro, fil, heure). La veille ne la ferme pas.
- Les PR ouvertes avant cette règle (#579, #582, #584, #586, #559, #385) restent dans la file sans nouvel Ok.

## 4 ter. CI parallèle (phase 2)

Accord de Roch : 7.12.2026 3 h 18 (« ça vaut la peine d'être essayé »). Au plus **2 PR** en CI en même temps (dépôt
public : 20 jobs simultanés, ~10 jobs par run). Outil : `analyses/suivi/outils/ci-parallele.sh` (lecture seule ;
test `ci-parallele.test.sh`).

1. **Choisir la paire** : à chaque passage, `ci-parallele.sh --journal <veille-journal.txt>`. Une paire n'est candidate que
   si l'outil la donne éligible : matrice des fusions (contrôle « Analyse des conflits ») verte sur les deux têtes et sans
   conflit entre elles, aucun fichier commun, pas les deux sur Planche.tsx, le catalogue de traductions (messages.ts,
   en.json), ci.yml ou les migrations, pas de recette e2e dans une même tranche, chaque tête à 3 fusions de main au plus.
   On prend la première paire proposée (ordre d'ancienneté), sauf correctif de rouge en tête (il passe seul).
2. **Lancer** : les deux CI tournent ensemble. Pas de troisième PR en CI pendant ce temps. Si la CI de main tourne, la
   paire attend des runners : c'est accepté, sans relance.
3. **Première fusion (A)** : la plus ancienne des deux, CI verte sur sa tête, main vert, 0 fil Codex, merge commit. Règle
   E-32 inchangée pour A.
4. **Retest de B** : après la fusion de A, un seul report de main (avec A) dans B, poussé une fois (E-18 : c'est son tour) ;
   la CI de B tourne sur la nouvelle tête, en même temps que la CI de main avec A.
5. **Seconde fusion (B)**, E-32 adapté : `ci-parallele.sh --seconde <B> <A>` doit répondre « FUSIONNABLE » : A dans main,
   CI de main verte avec A, tête de B contenant A et verte (exécution du workflow CI sur cette tête exacte, rattachée à la
   PR B vers main), fichiers toujours disjoints ; main et B sont relus juste avant le verdict. Sinon B attend (code 3).
   La fusion se fait avec `sha=<tête de B citée dans le verdict>` : si B a bougé entre-temps, GitHub refuse.
6. **Arrêt** : un rouge de main après A ou après B se traite comme tout rouge (RB-05) ; la paire suivante attend son
   vert. Deux rouges de main imputables à une paire dans la même journée : retour au mode une PR à la fois et signal au
   coordinateur.

La matrice ne voit que les conflits Git ; deux PR sans conflit peuvent casser ensemble (E-08). Le retest de B sur une tête
qui contient A, puis la CI de main, couvrent ce risque.

## 5. Ce que la veille fait seule, et ce qu'elle remonte

**Sans demander à personne :**
- lire GitHub (PR, CI, relectures, runs) et la branche locale (conflits, piles) ;
- relancer **une fois** les seuls jobs en échec d'un run quand l'échec est intermittent (catégorie C ou D de RB-05 : sans
  lien avec le diff, déjà vu ou d'infrastructure), sur une PR ou sur main ;
- prévenir le fil auteur d'une remarque Codex sans réponse, d'un conflit, d'une base de pile qui a bougé ;
- proposer l'ordre de fusion au fil qui tient la file, et l'ordre d'ouverture des PR au coordinateur (§ 4 bis) ;
- tenir le journal `analyses/suivi/outils/veille-journal.txt` (dossier partagé).
- verser les entrées de JOURNAL / DECISIONS des fils (règle 10) par une PR de pilotage, une à deux fois par jour.

**Ce qu'elle remonte au coordinateur (règle 7 de CLAUDE.md : signaler, investiguer, rendre l'analyse et la proposition) :**
- tout rouge de main, tout rouge qui revient après une relance, tout seuil du § 4 franchi ;
- toute fusion faite hors règle 1 ;
- l'état de la porte quand il change ;
- toute PR ouverte sans Ok (§ 4 bis) ;
- toute action qui sort du cadre ci-dessus (gel, report, fusion, annulation — cette dernière jamais).

**Jamais :** annuler une CI, fusionner, pousser sur la branche d'un autre fil, modifier `ci.yml` ou le déployeur.

## 6. Préprod

Le serveur n'est pas joignable du cloud ; **seule la capture de Roch** (`sudo fadi-preprod status`, champ `en_ligne`)
fait foi. Le déployeur `fadi-preprod-auto` passe toutes les 3 min : il prend la tête de main si sa CI est verte, sinon la
dernière exécution CI réussie plus récente que la version en ligne. Heure attendue = fin de la CI verte + environ 20 min
(synchronisation, image, recettes du jeu court). Un refus sur tête rouge est normal.

## 7. Compte rendu

- Rien à signaler : une ligne « RAS, main vert sur `<sha>`, préprod attendue vers `<heure>` ».
- Sinon, court : ce qui bloque, l'analyse, la proposition, et l'ordre de la file.

## 8. Rappel pour les fils (à transmettre par le coordinateur)

> Rappel des règles GitHub (Roch, 29.11) : 1) préparez votre travail en local, inscrivez la branche dans
> `analyses/suivi/outils/branches-pretes.txt` et demandez l'Ok du coordinateur avant de pousser la branche et d'ouvrir la PR ; 2) une fusion à la fois, après la CI de main verte ; 3) aucune PR rouge ne fusionne, aucune CI ne
> s'annule ; 4) remarques Codex traitées avant fusion ; 5) trailer `Fil:` ; 6) pas de report de main dans une pile, sauf
> au signal ; 7) tout problème se signale tout de suite au coordinateur avec son analyse (règle 7).

## Historique

- 07.12.2026 7 h 30 : § 4 ter point 5, CI de B liée à sa tête et à la PR B vers main, relecture avant verdict, fusion avec `sha=` (revue Codex D de #764, PR E-16).
- 07.12.2026 3 h 30 : § 4 ter, CI parallèle (phase 2, accord de Roch 3 h 18) ; matrice des fusions et retest de la seconde PR (coordinateur, 3 h 21).
- 06.12.2026 18 h 35 : repérage des candidates à une CI parallèle (`ci-parallele.sh`, test `ci-parallele.test.sh`), lancé à chaque passage ; aucune règle de fusion changée (Roch, 6.12 18 h 26).
- 30.11.2026 11 h 05 : règle 11, contrôles d'ouverture d'une PR (ci.yml, pictogrammes uniques, filechooser), E-FADI-42 (coordinateur).
- 29.11.2026 21 h 31 : règle 10, entrées de JOURNAL / DECISIONS versées par la veille (Roch, point 51, option A).
- 29.11.2026 : création (demande de Roch, 19 h 02) ; Ok avant toute PR et registre des branches prêtes (19 h 06) ; régulation des ouvertures par la veille, 3 PR en CI au plus, ordre de la file (19 h 40).
