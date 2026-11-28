# GithubExpSkill — Fadi

Retour d'expérience GitHub acquis dans le projet Fadi (dépôt `RachEma-ux/Fadi`). Ce fichier est la **matière** : la consolidation hebdomadaire en tire les instructions de `Claude HQ/Skills/github-skill.md`, et chaque règle renvoie ici.

Mis à jour : 28.11.2026, 13 h 30 (heure de Zurich). Période couverte : 1er octobre au 28 novembre 2026 (411 PR, 2 539 CI).
Sources détaillées (fichiers du projet Planche) : `analyses/capitalisation/` (bilan chiffré `kpi/bilan-temps.md`, décisions `docs/continuity/decisions/ADR-GIT-*.md`, fiches `runbooks/RB-*.md`, retours `retours/*.md`).

## Comment écrire une entrée

Une entrée par expérience, jamais de consigne du moment (gel, ordre de file, délégation : ils vont dans `TACHES.md` et `DECISIONS.md`).

```
### E-FADI-NN — titre court
- Date :
- Rubrique : rubrique de `Skills/github-skill.md` (Avant de pousser, Face à la CI, Fusionner, Livraison, À plusieurs, Ordre des tâches), ou « nouvelle : … »
- Ce qu'on a cru :
- Cause réelle : catégorie (A code produit · B test ou recette à corriger · C intermittent · D infrastructure CI · E déploiement · F coordination ou consigne · G piles et reports de main · étranglement), puis la cause en une phrase
- Ce qui a été tenté :
- Ce qui a marché :
- Coût : sur les axes (1 passage au vert · 2 fusion · 3 déploiement et achèvement · 4 cascade · 5 décision), chaque chiffre marqué mesuré ou estimé
- Sources : PR, décision, retour
- Repris dans github-skill : rempli par la consolidation (rubrique et date), sinon « — »
```

## Entrées

### E-FADI-01 — Une règle de test nouvelle casse 11 branches d'un coup
- Date : 18.10.2026
- Rubrique : Avant de pousser, Face à la CI
- Ce qu'on a cru : chaque branche avait son propre problème de tests.
- Cause réelle : D. La garde de base (les tests d'API refusent de tourner sans base jetable attestée) est arrivée sur toutes les branches avant la CI qui savait la respecter.
- Ce qui a été tenté : corrections branche par branche.
- Ce qui a marché : une seule PR (#184) qui adapte la CI à la garde, sans l'affaiblir ; les suites non exécutées sont déclarées.
- Coût : 4. 13 CI rouges sur 11 branches, 4,5 h-mur (mesuré).
- Sources : #184 ; retour `2026-10-18-garde-db-cascade-npm-test.md`.
- Repris dans github-skill : Avant de pousser, Face à la CI (28.11.2026)

### E-FADI-02 — Allonger les délais des recettes e2e ne règle rien
- Date : 1er au 19.10.2026
- Rubrique : Avant de pousser, Face à la CI
- Ce qu'on a cru : la CI était lente, il fallait attendre plus longtemps.
- Cause réelle : B. Les recettes lisaient avant la fin d'un recalcul, d'un zoom ou d'une réponse.
- Ce qui a été tenté : une dizaine de commits `[Recette]` qui allongent des délais ou retentent un clic.
- Ce qui a marché : attendre un état observable ; e2e découpée en tranches (E-FADI-03).
- Coût : 1. 34 CI rouges sur 9 branches le 04.10 (mesuré). 3. main rouge 69 h du 1er au 20.10 (mesuré).
- Sources : retour `2026-10-recettes-e2e-instables.md`.
- Repris dans github-skill : Avant de pousser, Face à la CI (28.11.2026)

### E-FADI-03 — Une CI séquentielle de 36 min ramenée à 14 min
- Date : 18.10.2026
- Rubrique : Face à la CI
- Ce qu'on a cru : —
- Cause réelle : l'e2e tournait en un seul job.
- Ce qui a été tenté : —
- Ce qui a marché : 6 tranches parallèles (#189).
- Coût : gain de 22 min par fusion sur la CI de main, environ 98 h sur 268 fusions (mesuré).
- Sources : #189 ; bilan §3.
- Repris dans github-skill : Face à la CI (28.11.2026)

### E-FADI-04 — 18 branches longues et divergentes à réunir
- Date : 20.10.2026
- Rubrique : Avant de pousser
- Ce qu'on a cru : —
- Cause réelle : G. Plusieurs agents (ChatGPT, Codex, Claude) avaient produit des branches longues, parfois incompatibles.
- Ce qui a été tenté : —
- Ce qui a marché : un merge commit qui garde l'historique de chaque branche, puis une suppression qui vérifie chaque tête et son ascendance.
- Coût : une PR au lieu de 18 (mesuré).
- Sources : `docs/continuity/BRANCH-CONSOLIDATION-2026-10-20.md` (dépôt) ; retour `2026-10-20-consolidation-des-branches.md`.
- Repris dans github-skill : Avant de pousser (28.11.2026)

### E-FADI-05 — Les commits directs sur main la gardent rouge
- Date : 1er au 21.10.2026
- Rubrique : Avant de pousser
- Ce qu'on a cru : aller plus vite en poussant sur main.
- Cause réelle : A. Des défauts arrivaient sur main sans passer par une CI de PR.
- Ce qui a été tenté : —
- Ce qui a marché : tout passe par PR depuis le 21.10 (protection de main).
- Coût : 3. main rouge 24 h par semaine avant, 5,5 h après (mesuré).
- Sources : bilan §3 ; `docs/continuity/GITHUB-SETTINGS.md` (dépôt).
- Repris dans github-skill : Avant de pousser (28.11.2026)

### E-FADI-06 — La préprod figée 17 h sans que personne le voie
- Date : 26.11.2026
- Rubrique : Livraison
- Ce qu'on a cru : la CI de main était verte, donc la préprod était à jour.
- Cause réelle : E. Une PR (#428, inscription par lien) cassait la recette du serveur ; aucune alerte d'échec n'était active.
- Ce qui a été tenté : —
- Ce qui a marché : capture de `fadi-preprod status` par Roch, lecture du journal, correctif #458.
- Coût : 3. 17 h sans déploiement, dont 14 h de détection pour environ 1 h de correction ; 20 commits de main hors préprod (mesuré). 5. 9 min de décision (mesuré).
- Sources : #428, #458 ; retour `2026-11-26-preprod-bloquee-inscription.md`.
- Repris dans github-skill : Livraison (28.11.2026)

### E-FADI-07 — Les intermittents de main avaient des causes
- Date : 26.11.2026
- Rubrique : Face à la CI, Ordre des tâches
- Ce qu'on a cru : du hasard, à relancer.
- Cause réelle : C, réglé en B. Délai du pool de test trop court (`QUERY_FAILED` à 3 s), recettes qui lisaient avant la réponse ou depuis le cache.
- Ce qui a été tenté : relances (63 CI vertes seulement après relance en deux mois).
- Ce qui a marché : une PR qui corrige les causes (#462), verte au premier essai.
- Coût : 3. déploiements refusés toute la soirée (mesuré).
- Sources : #462 ; retour `2026-11-26-ci-de-main-instable.md`.
- Repris dans github-skill : Face à la CI, Ordre des tâches (28.11.2026)

### E-FADI-08 — Deux PR fusionnées à la même minute cassent main
- Date : 27.11.2026
- Rubrique : Fusionner
- Ce qu'on a cru : chaque PR était verte, donc main le serait.
- Cause réelle : A et F. Deux fils touchaient le même registre de raccourcis ; la collision n'existait que dans la combinaison (ab6b7e0).
- Ce qui a été tenté : deux PR de correctif (#486, #489).
- Ce qui a marché : une fusion à la fois, la suivante après la CI de main verte.
- Coût : 3. main rouge ou sans CI concluante 2 h 20 (mesuré). 4. fusions des cas 1 et 4 et préprod gelées (mesuré). Après la file sérielle : 0 rouge de main imputable à une PR du 27.11 20 h au 28.11 6 h 45 (mesuré).
- Sources : #480, #486, #489 ; retour `2026-11-27-fil-add-ons-multi-arena.md` ; ADR-GIT-01.
- Repris dans github-skill : Fusionner (28.11.2026)

### E-FADI-09 — La préprod saute des commits
- Date : 27.11.2026
- Rubrique : Livraison
- Ce qu'on a cru : chaque fusion arrive en préprod.
- Cause réelle : le déployeur ne prend que le dernier commit de main dont la CI est verte, toutes les 3 min.
- Ce qui a été tenté : —
- Ce qui a marché : savoir que c'est normal ; vérifier `en_ligne` sur la capture.
- Coût : e6bf28c et ca42b42 jamais déployés seuls (mesuré).
- Sources : `docs/deploiement-automatique.md` (dépôt) ; RB-03.
- Repris dans github-skill : Livraison (28.11.2026)

### E-FADI-10 — L'étranglement des 26 et 27.11
- Date : 26 et 27.11.2026
- Rubrique : Avant de pousser, Face à la CI
- Ce qu'on a cru : une panne de GitHub.
- Cause réelle : étranglement. Trop de demandes et d'allers-retours : jusqu'à 20 CI par branche dans la journée, 30 reports de main en 4 jours, pushs de relecture ; sur main, aucune CI n'est annulée.
- Ce qui a été tenté : annuler 13 CI de main intermédiaires (accord de Roch).
- Ce qui a marché : gel des pushs, un seul fil qui pousse, plus de report de main.
- Coût : 4. 252 heures-runner dans des CI annulées en deux jours, 48 % le 27.11 ; attente d'un runner jusqu'à 106 min (mesuré). Après le gel : 1 % d'heures perdues, attente au 90e centile de 28 à 6 min, CI de main après fusion de 73 à 24 min (mesuré).
- Sources : retour `2026-11-27-etranglement-des-runners.md` ; bilan §6 et « Dernières 24 h ».
- Repris dans github-skill : Avant de pousser, Face à la CI (28.11.2026)

### E-FADI-11 — Relancer des CI de main annulées ne sert à rien
- Date : 27.11.2026
- Rubrique : Face à la CI
- Ce qu'on a cru : il fallait l'historique complet de chaque commit.
- Cause réelle : leur code était contenu dans un descendant vert (2daad63).
- Ce qui a été tenté : 7 relances sur 13.
- Ce qui a marché : ne pas relancer les 6 dernières (accepté par Roch le 28.11, 12 h 36).
- Coût : environ 690 min de runner gagnées (estimé). 5. question tranchée après 14 h 20 (mesuré).
- Sources : `analyses/ci/reprise-runs-annules.md` ; ADR-GIT-06.
- Repris dans github-skill : Face à la CI (28.11.2026)

### E-FADI-12 — Une fusion pendant le gel
- Date : 27.11.2026
- Rubrique : À plusieurs
- Ce qu'on a cru : tous les fils connaissaient le gel.
- Cause réelle : F. Le gel annoncé dans un projet n'avait pas atteint le fil d'un autre projet (GeoData), qui a fusionné #494 à 17 h 27.
- Ce qui a été tenté : —
- Ce qui a marché : relayer la consigne à Roch pour tous les projets qui poussent sur le dépôt.
- Coût : 3. préprod perturbée environ 1 h (estimé).
- Sources : #494 ; retour `2026-11-27-verrou-du-deployeur.md`.
- Repris dans github-skill : À plusieurs (28.11.2026)

### E-FADI-13 — Le verrou du déployeur gardé par git
- Date : 27.11.2026
- Rubrique : Face à la CI, Livraison, Ordre des tâches
- Ce qu'on a cru : deux déploiements en même temps.
- Cause réelle : E. La maintenance automatique de git, lancée par `fetch`, héritait du verrou et le gardait.
- Ce qui a été tenté : relance du déploiement.
- Ce qui a marché : lire le journal du serveur ; contournement `gc.auto 0` ; correctif durable #506, réinstallé par Roch.
- Coût : 3. 1 h de blocage (capture).
- Sources : #506 ; retour `2026-11-27-verrou-du-deployeur.md` ; RB-03, RB-04.
- Repris dans github-skill : Face à la CI, Livraison, Ordre des tâches (28.11.2026)

### E-FADI-14 — Une panne apt cachée par une annulation
- Date : 27.11.2026
- Rubrique : Face à la CI, Ordre des tâches
- Ce qu'on a cru : la CI était annulée, donc rien à voir.
- Cause réelle : D. `apt-get update` recevait un 403 d'un dépôt tiers (Microsoft) pendant l'installation de Chromium ; l'annulation en masse a caché le rouge de #496.
- Ce qui a été tenté : —
- Ce qui a marché : relancer seulement le job en échec ; corriger la source dans `ci.yml` (#496).
- Coût : 1. 8 échecs de job sur 7 branches en une journée, 0 après le correctif (mesuré).
- Sources : #496, #505 ; retour `2026-11-27-apt-microsoft-403.md`.
- Repris dans github-skill : Face à la CI, Ordre des tâches (28.11.2026)

### E-FADI-15 — Une recette intermittente casse 10 fois avant son correctif
- Date : 27 au 28.11.2026
- Rubrique : Face à la CI
- Ce qu'on a cru : relancer suffisait.
- Cause réelle : C, réglé en B. `collaboration-audience.mjs` lisait avant l'état attendu ; aucun fil n'en était responsable.
- Ce qui a été tenté : relances.
- Ce qui a marché : petite PR de correctif basée sur main, passée en tête de file (#517, 31 min de l'ouverture à la fusion).
- Coût : 1. 10 échecs de job en 12 h sur main et 6 branches, environ 2 h 30 de runner (mesuré / estimé). 4. une grappe (mesuré).
- Sources : #517, #515 ; retour `2026-11-27-recettes-intermittentes-de-la-file.md` ; ADR-GIT-12.
- Repris dans github-skill : Face à la CI (28.11.2026)

### E-FADI-16 — Une attente ajoutée dans une recette cache un défaut de l'application
- Date : 28.11.2026
- Rubrique : Face à la CI, Ordre des tâches
- Ce qu'on a cru : une recette fragile (C).
- Cause réelle : A. Course de focus dans l'application, visible seulement sous charge.
- Ce qui a été tenté : une attente ajoutée dans la recette (#522) : un rouge de main de plus.
- Ce qui a marché : reproduire en local avec des images retardées, corriger l'application (#523).
- Coût : 3. main rouge 20 min (mesuré). Cause trouvée en 22 min une fois reproduite (mesuré).
- Sources : #522, #523 ; retour `2026-11-28-studio-faces-rouge-de-main.md`.
- Repris dans github-skill : Face à la CI, Ordre des tâches (28.11.2026)

### E-FADI-17 — Désempiler des PR après un squash
- Date : 24 au 27.11.2026
- Rubrique : Fusionner
- Ce qu'on a cru : le squash garde un historique propre.
- Cause réelle : G. Le squash efface l'ascendance : la PR du dessus montrait les commits déjà fusionnés et demandait une fusion de main avec `-X ours`.
- Ce qui a été tenté : `-X ours` après vérification que main égale la branche du dessous.
- Ce qui a marché : merge commit (depuis #503), avec le trailer `Fil:` qui dit quel fil a produit le commit.
- Coût : non mesuré.
- Sources : ADR-GIT-02 ; RB-07.
- Repris dans github-skill : Fusionner (28.11.2026)

### E-FADI-18 — Un report de main poussé avant le tour de la PR
- Date : 28.11.2026
- Rubrique : Fusionner, Ordre des tâches
- Ce qu'on a cru : reporter main tôt ferait gagner du temps.
- Cause réelle : F et G. Signal donné hors tour ; une autre fusion a recréé le conflit 4 min plus tard.
- Ce qui a été tenté : —
- Ce qui a marché : report seulement au tour exact, simulé avant en local (`git merge-tree --write-tree origin/main <tête>`).
- Coût : 1. une CI complète pour rien, environ 115 min de runner (estimé). 4. trois PR empilées en attente d'un second report (mesuré).
- Sources : #507 ; retour `2026-11-28-report-de-main-pousse-trop-tot.md` ; ADR-GIT-13, RB-10.
- Repris dans github-skill : Fusionner, Ordre des tâches (28.11.2026)

### E-FADI-19 — Une extension en ligne mais invisible
- Date : 27.11.2026
- Rubrique : Livraison
- Ce qu'on a cru : la préprod n'avait pas pris le commit.
- Cause réelle : F. Une extension n'apparaît qu'une fois importée par l'administrateur ; l'étape n'avait pas été annoncée avec la fusion.
- Ce qui a été tenté : —
- Ce qui a marché : dire l'étape manuelle dans le message de fusion.
- Coût : 3. environ 1 h (estimé).
- Sources : retour `2026-11-27-fil-add-ons-multi-arena.md`.
- Repris dans github-skill : Livraison (28.11.2026)

### E-FADI-20 — Roch numérote les fils, pas les cas
- Date : 27.11.2026, 23 h
- Rubrique : À plusieurs
- Ce qu'on a cru : « 3, 1, 2 puis 4 » désignait les cas.
- Cause réelle : F. Roch numérotait les fils dans l'ordre de la liste qu'on venait de lui donner.
- Ce qui a été tenté : file réordonnée par cas.
- Ce qui a marché : reprendre ses mots et la liste qu'il a sous les yeux.
- Coût : une réorganisation de la file (estimé).
- Sources : ADR-GIT-08.
- Repris dans github-skill : À plusieurs (28.11.2026)

### E-FADI-21 — Une file sérielle qui attend chaque CI de main
- Date : 27 au 28.11.2026
- Rubrique : Fusionner
- Ce qu'on a cru : —
- Cause réelle : la file attendait la CI de main verte entre deux fusions.
- Ce qui a été tenté : —
- Ce qui a marché : une fois main stabilisée, Roch a levé l'attente (28.11, 4 h 06).
- Coût : 2. une fusion toutes les 35 min avec attente, toutes les 19 min sans (mesuré) ; un rouge intermittent de main dans la seconde phase, sans suspension de la file (mesuré).
- Sources : ADR-GIT-11, ADR-GIT-14 ; bilan « Dernières 24 h ».
- Repris dans github-skill : Fusionner (28.11.2026)

### E-FADI-22 — Une question qui dort 14 h
- Date : 27 au 28.11.2026
- Rubrique : À plusieurs
- Ce qu'on a cru : Roch verrait la question dans le fil.
- Cause réelle : F. La question restait dans un fil, sans notification.
- Ce qui a été tenté : —
- Ce qui a marché : sollicité directement, Roch répond en 2 à 9 min.
- Coût : 5. 14 h 20 pour la non-relance des CI ; jusqu'à 3 h 30 pour d'autres questions le 27.11 (mesuré).
- Sources : ADR-GIT-09.
- Repris dans github-skill : À plusieurs (28.11.2026)

### E-FADI-23 — Un contrôle de PR qui relit l'ancienne description
- Date : 28.11.2026
- Rubrique : Face à la CI
- Ce qu'on a cru : le contrôle « PR — protocole Studio » était intermittent ; une relance suffirait.
- Cause réelle : F. Le contrôle lit la description de la PR (modèle, « Refs #n », « Unité de travail ») ; une relance rejoue la description du run d'origine.
- Ce qui a été tenté : relance de l'ancien run, restée rouge.
- Ce qui a marché : corriger la description de la PR, ce qui lance un run neuf, vert.
- Coût : 1. une relance perdue, quelques minutes (estimé).
- Sources : #522.
- Repris dans github-skill : Face à la CI (28.11.2026)

### E-FADI-24 — Une PR en conflit n'a plus de CI
- Date : 28.11.2026
- Rubrique : Face à la CI, Fusionner, Ordre des tâches (report de main)
- Ce qu'on a cru : pousser le correctif de revue sur la PR allait relancer sa CI, et on pourrait annoncer « vert » avant son tour dans la file.
- Cause réelle : G. La CI du dépôt ne tourne qu'en `pull_request` pour les branches (en `push`, seulement main). Quand main rend la PR en conflit, GitHub ne construit plus la fusion de test et ne lance aucune CI de PR. La règle « un seul report de main, au tour exact » interdit de lever le conflit plus tôt.
- Ce qui a été tenté : attendre une CI sur la nouvelle tête (#530, e76a1a8a) : aucun run.
- Ce qui a marché : garder le report à jour en local à chaque mouvement de main (simulation `git merge-tree --write-tree origin/main <tête>`), y rejouer typecheck, tests et recettes du lot, puis compter une CI complète après la poussée unique, au tour exact.
- Coût : 2. Une CI complète (environ 35 min) s'ajoute au tour de la PR dans la file (estimé).
- Sources : #530 ; retour `2026-11-28-fil-cas-2-catalogue.md`.
- Repris dans github-skill : —

### E-FADI-25 — Un contrôle de CI compte les assertions des tests supprimés
- Date : 28.11.2026
- Rubrique : Avant de pousser, Face à la CI
- Ce qu'on a cru : remplacer un module permettait de supprimer son fichier de test avec lui.
- Cause réelle : D et B. Le job `validate` compare le nombre d'assertions avant et après la PR ; la suppression de `inflate.test.ts` le faisait passer au rouge « assertions retirées », et la nouvelle décompression se retrouvait sans test.
- Ce qui a été tenté : —
- Ce qui a marché : garder le fichier de test et y porter les assertions sur le nouveau module, puis ajouter la borne de taille qui manquait (441cc13).
- Coût : 1. une CI rouge et un tour de correction sur la PR (mesuré).
- Sources : #537.
- Repris dans github-skill : —

### E-FADI-26 — Sans attente entre deux fusions, plus personne ne lit la CI de main
- Date : 28.11.2026
- Rubrique : Fusionner, Livraison, Ordre des tâches
- Ce qu'on a cru : lever l'attente de la CI de main entre deux fusions (E-FADI-21) ne retirait que du temps mort.
- Cause réelle : F. Plus personne ne lisait le résultat de main après une fusion ; deux rouges intermittents (1028795, 4e98ea1) sont restés 30 min sans suite, et le déployeur, qui n'installe que la tête de main, a gardé la préprod sur une version vieille de deux heures.
- Ce qui a été tenté : —
- Ce qui a marché : une veille automatique de la CI de main après chaque fusion, qui alerte au premier rouge ; le correctif part en petite PR en tête de file (#540, #544), ou le rouge est déclaré non reproductible et mis en observation.
- Coût : 3. préprod bloquée environ 2 h (mesuré). 5. question de Roch à 18 h 15 (mesuré).
- Sources : #540, #544 ; retour du fil « Étendre le protocole des extensions (cas 3) ».
- Repris dans github-skill : —

### E-FADI-27 — Une CI verte ne voit pas ce que les tests ne couvrent pas
- Date : 28.11.2026
- Rubrique : Fusionner
- Ce qu'on a cru : une PR à CI verte et relue par son auteur est prête à fusionner.
- Cause réelle : A. Codex a trouvé six défauts réels sur deux PR vertes (lots 4 et 5 du cas 3, #534 et #538), tous hors du périmètre des tests existants.
- Ce qui a été tenté : —
- Ce qui a marché : traiter chaque remarque avant la fusion, avec un test par remarque et une seule poussée par cycle.
- Coût : 1. un cycle de correction par PR, environ 30 min chacun (estimé).
- Sources : #534, #538 ; `analyses/suivi/passation-file-cas3-vers-cas4.md`.
- Repris dans github-skill : —

### E-FADI-28 — Une PR verte passe devant la tête de file encore en CI
- Date : 28.11.2026
- Rubrique : Fusionner, Ordre des tâches
- Ce qu'on a cru : la file se vide dans l'ordre d'inscription.
- Cause réelle : G. Attendre la CI de la tête laissait la file à l'arrêt alors que d'autres PR étaient vertes et sans conflit.
- Ce qui a été tenté : —
- Ce qui a marché : simuler `git merge-tree --write-tree origin/main <tête>` sur la main du moment, puis fusionner la PR verte (#530, #545, #538 passées devant) ; 6 fusions en 63 min, aucun rouge de main imputable à une PR.
- Coût : 2. gain estimé d'une heure de file (estimé).
- Sources : #530, #545, #538 ; `analyses/suivi/suivi-fusion.md`.
- Repris dans github-skill : —

### E-FADI-29 — Un échec de CI sur une tête déjà remplacée
- Date : 28.11.2026
- Rubrique : Face à la CI
- Ce qu'on a cru : un échec e2e notifié sur #538 demandait un correctif.
- Cause réelle : C. Le run avait été annulé par la poussée suivante ; l'échec portait sur une tête remplacée.
- Ce qui a été tenté : —
- Ce qui a marché : comparer le SHA de l'échec à la tête actuelle de la PR avant de réagir ; aucun correctif ni commentaire.
- Coût : quelques minutes (estimé).
- Sources : #538.
- Repris dans github-skill : —

### E-FADI-30 — Les outils de la file vivaient dans le /tmp d'une session
- Date : 28.11.2026
- Rubrique : À plusieurs
- Ce qu'on a cru : les scripts de file (fusion, veille de main) n'avaient besoin d'exister que dans la session qui tenait la file.
- Cause réelle : F. À la passation de la file au cas 4, rien n'était partagé ; les scripts, listes et journal ont dû être copiés à la main.
- Ce qui a été tenté : —
- Ce qui a marché : copier les outils dans les fichiers partagés du projet (`analyses/suivi/outils/`) au moment de la passation ; à faire dès la création d'une file.
- Coût : une passation ralentie de quelques minutes (estimé).
- Sources : `analyses/suivi/passation-file-cas3-vers-cas4.md`.
- Repris dans github-skill : —

### E-FADI-31 — Les fichiers de pilotage vivaient à trois endroits
- Date : 28.11.2026
- Rubrique : À plusieurs
- Ce qu'on a cru : les fils pouvaient tenir à jour une copie de travail dans les fichiers partagés du projet, que le coordinateur recopiait dans Drive quand il y pensait.
- Cause réelle : F. Trois copies (fichiers partagés, Drive, aucune dans le dépôt) et aucune source désignée ; les fils n'ont pas l'écriture Drive, TACHES et CORRECTIONS n'avaient pas de copie locale, et rien ne disait quel projet avait changé.
- Ce qui a été tenté : une tâche quotidienne qui réécrit Drive (écartée par Roch : elle réécrirait des projets non modifiés).
- Ce qui a marché : le dépôt est la source (`analyses/capitalisation/hq/00-Pilotage/`), les fils mettent ces fichiers à jour dans la PR de leur travail, et le coordinateur synchronise Drive en fin de session pour les seuls projets modifiés, avec l'outil `diff-hq.sh` (liste, empreintes, marque au JOURNAL, vérification).
- Coût : non mesuré.
- Sources : fil « Automatiser la mise à jour des fichiers du projet » ; `analyses/capitalisation/hq/SYNCHRONISATION.md`.
- Repris dans github-skill : —
