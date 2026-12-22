# GithubExpSkill — Fadi

Retour d'expérience GitHub acquis dans le projet Fadi (dépôt `RachEma-ux/Fadi`). Ce fichier est la **matière** : la consolidation hebdomadaire en tire les instructions de `Claude HQ/Skills/github-skill.md`, et chaque règle renvoie ici.

Mis à jour : 21.12.2026, 7 h (heure de Zurich). Période couverte : 1er octobre au 21 décembre 2026.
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
- Repris dans github-skill : Face à la CI, Ordre des tâches (30.11.2026)

### E-FADI-25 — Un contrôle de CI compte les assertions des tests supprimés
- Date : 28.11.2026
- Rubrique : Avant de pousser, Face à la CI
- Ce qu'on a cru : remplacer un module permettait de supprimer son fichier de test avec lui.
- Cause réelle : D et B. Le job `validate` compare le nombre d'assertions avant et après la PR ; la suppression de `inflate.test.ts` le faisait passer au rouge « assertions retirées », et la nouvelle décompression se retrouvait sans test.
- Ce qui a été tenté : —
- Ce qui a marché : garder le fichier de test et y porter les assertions sur le nouveau module, puis ajouter la borne de taille qui manquait (441cc13).
- Coût : 1. une CI rouge et un tour de correction sur la PR (mesuré).
- Sources : #537.
- Repris dans github-skill : Avant de pousser (30.11.2026)

### E-FADI-26 — Sans attente entre deux fusions, plus personne ne lit la CI de main
- Date : 28.11.2026
- Rubrique : Fusionner, Livraison, Ordre des tâches
- Ce qu'on a cru : lever l'attente de la CI de main entre deux fusions (E-FADI-21) ne retirait que du temps mort.
- Cause réelle : F. Plus personne ne lisait le résultat de main après une fusion ; deux rouges intermittents (1028795, 4e98ea1) sont restés 30 min sans suite, et le déployeur, qui n'installe que la tête de main, a gardé la préprod sur une version vieille de deux heures.
- Ce qui a été tenté : —
- Ce qui a marché : une veille automatique de la CI de main après chaque fusion, qui alerte au premier rouge ; le correctif part en petite PR en tête de file (#540, #544), ou le rouge est déclaré non reproductible et mis en observation.
- Coût : 3. préprod bloquée environ 2 h (mesuré). 5. question de Roch à 18 h 15 (mesuré).
- Sources : #540, #544 ; retour du fil « Étendre le protocole des extensions (cas 3) ».
- Repris dans github-skill : Fusionner, À plusieurs (30.11.2026)

### E-FADI-27 — Une CI verte ne voit pas ce que les tests ne couvrent pas
- Date : 28.11.2026
- Rubrique : Fusionner
- Ce qu'on a cru : une PR à CI verte et relue par son auteur est prête à fusionner.
- Cause réelle : A. Codex a trouvé six défauts réels sur deux PR vertes (lots 4 et 5 du cas 3, #534 et #538), tous hors du périmètre des tests existants.
- Ce qui a été tenté : —
- Ce qui a marché : traiter chaque remarque avant la fusion, avec un test par remarque et une seule poussée par cycle.
- Coût : 1. un cycle de correction par PR, environ 30 min chacun (estimé).
- Sources : #534, #538 ; `analyses/suivi/passation-file-cas3-vers-cas4.md`.
- Repris dans github-skill : Fusionner (30.11.2026)

### E-FADI-28 — Une PR verte passe devant la tête de file encore en CI
- Date : 28.11.2026
- Rubrique : Fusionner, Ordre des tâches
- Ce qu'on a cru : la file se vide dans l'ordre d'inscription.
- Cause réelle : G. Attendre la CI de la tête laissait la file à l'arrêt alors que d'autres PR étaient vertes et sans conflit.
- Ce qui a été tenté : —
- Ce qui a marché : simuler `git merge-tree --write-tree origin/main <tête>` sur la main du moment, puis fusionner la PR verte (#530, #545, #538 passées devant) ; 6 fusions en 63 min, aucun rouge de main imputable à une PR.
- Coût : 2. gain estimé d'une heure de file (estimé).
- Sources : #530, #545, #538 ; `analyses/suivi/suivi-fusion.md`.
- Repris dans github-skill : Fusionner, Ordre des tâches (30.11.2026)

### E-FADI-29 — Un échec de CI sur une tête déjà remplacée
- Date : 28.11.2026
- Rubrique : Face à la CI
- Ce qu'on a cru : un échec e2e notifié sur #538 demandait un correctif.
- Cause réelle : C. Le run avait été annulé par la poussée suivante ; l'échec portait sur une tête remplacée.
- Ce qui a été tenté : —
- Ce qui a marché : comparer le SHA de l'échec à la tête actuelle de la PR avant de réagir ; aucun correctif ni commentaire.
- Coût : quelques minutes (estimé).
- Sources : #538.
- Repris dans github-skill : Face à la CI, Ordre des tâches (30.11.2026)

### E-FADI-30 — Les outils de la file vivaient dans le /tmp d'une session
- Date : 28.11.2026
- Rubrique : À plusieurs
- Ce qu'on a cru : les scripts de file (fusion, veille de main) n'avaient besoin d'exister que dans la session qui tenait la file.
- Cause réelle : F. À la passation de la file au cas 4, rien n'était partagé ; les scripts, listes et journal ont dû être copiés à la main.
- Ce qui a été tenté : —
- Ce qui a marché : copier les outils dans les fichiers partagés du projet (`analyses/suivi/outils/`) au moment de la passation ; à faire dès la création d'une file.
- Coût : une passation ralentie de quelques minutes (estimé).
- Sources : `analyses/suivi/passation-file-cas3-vers-cas4.md`.
- Repris dans github-skill : À plusieurs (30.11.2026)

### E-FADI-31 — Les fichiers de pilotage vivaient à trois endroits
- Date : 28.11.2026
- Rubrique : À plusieurs
- Ce qu'on a cru : les fils pouvaient tenir à jour une copie de travail dans les fichiers partagés du projet, que le coordinateur recopiait dans Drive quand il y pensait.
- Cause réelle : F. Trois copies (fichiers partagés, Drive, aucune dans le dépôt) et aucune source désignée ; les fils n'ont pas l'écriture Drive, TACHES et CORRECTIONS n'avaient pas de copie locale, et rien ne disait quel projet avait changé.
- Ce qui a été tenté : une tâche quotidienne qui réécrit Drive (écartée par Roch : elle réécrirait des projets non modifiés).
- Ce qui a marché : le dépôt est la source (`analyses/capitalisation/hq/00-Pilotage/`), les fils mettent ces fichiers à jour dans la PR de leur travail, et le coordinateur synchronise Drive en fin de session pour les seuls projets modifiés, avec l'outil `diff-hq.sh` (liste, empreintes, marque au JOURNAL, vérification).
- Coût : non mesuré.
- Sources : fil « Automatiser la mise à jour des fichiers du projet » ; `analyses/capitalisation/hq/SYNCHRONISATION.md`.
- Repris dans github-skill : À plusieurs (30.11.2026)

### E-FADI-32 — Des fusions plus rapides que la CI de main gèlent la préprod
- Date : 29.11.2026
- Rubrique : Fusionner, Livraison
- Ce qu'on a cru : l'attente de la CI de main entre deux fusions étant levée (E-FADI-21), fusionner toutes les 20 à 30 min ne coûtait rien.
- Cause réelle : étranglement. La CI de main durait 45 à 60 min ; chaque fusion remplaçait la tête avant qu'elle soit verte, et le déployeur, qui ne prend qu'une tête verte, n'a plus rien trouvé à installer.
- Ce qui a été tenté : —
- Ce qui a marché : revenir à une fusion à la fois après la CI verte de main (règle 1 de la veille GitHub, 29.11), avec un signal dès que deux fusions se suivent sans vert entre elles.
- Coût : 3. préprod gelée de 22 h 06 à 1 h 31, 3 h 25 (mesuré).
- Sources : `analyses/suivi/REGLES-VEILLE-GITHUB.md` (règle 1, § 4) ; fil « Suivre la file GitHub et la préprod ».
- Repris dans github-skill : Fusionner (30.11.2026), remplace l'instruction tirée de E-FADI-21 (décision du coordinateur sous délégation du maître d’ouvrage, 30.11 6 h 51)

### E-FADI-33 — Une poussée automatique annule la CI d'une PR
- Date : 29.11.2026
- Rubrique : Avant de pousser
- Ce qu'on a cru : pousser un commit intermédiaire sur la branche d'une PR ne faisait qu'ajouter un commit.
- Cause réelle : F et D. Le contrôle de fin de tour de l'environnement cloud invite à pousser les commits non poussés ; le fil a poussé (45826cf) et le groupe de concurrence de la CI a annulé le run en cours de #591.
- Ce qui a été tenté : —
- Ce qui a marché : remettre la tête au commit testé et relancer la CI ; garder ensuite les commits en attente d'accord sur une branche locale à part.
- Coût : 1. environ 35 min de CI perdues sur #591 (estimé, run de 21 h 03 annulé, relancé 21 h 25, vert vers 22 h).
- Sources : #591 ; `analyses/suivi/outils/veille-journal.txt` (29.11 21 h 27).
- Repris dans github-skill : Avant de pousser (30.11.2026)

### E-FADI-34 — Attendre l'état observable ne suffit pas quand l'écran lit un cache
- Date : 29.11.2026
- Rubrique : Face à la CI
- Ce qu'on a cru : `studio-espace.mjs:171` était une course d'affichage de la recette, à régler par une attente.
- Cause réelle : A. L'accueil lisait une donnée gardée 30 s dans un cache partagé et alimenté par `setQueryData` ; l'étude archivée y restait « valide », quelle que soit l'attente.
- Ce qui a été tenté : attendre l'état archivé dans la recette.
- Ce qui a marché : forcer la relecture au montage (`refetchOnMount: "always"`) et attendre l'état observable (#593).
- Coût : 1. main rouge environ 1 h, de la fusion de #584 (21 h 08) à celle de #593 (22 h 05) (mesuré).
- Sources : #584, #593.
- Repris dans github-skill : Face à la CI (30.11.2026)

### E-FADI-35 — Un écouteur de test branché trop tard sous charge
- Date : 30.11.2026
- Rubrique : Face à la CI
- Ce qu'on a cru : `planche-fonds.mjs` échouait au hasard sur main après #602.
- Cause réelle : B et C. L'interception du sélecteur de fichier de Playwright était activée après l'action qui ouvre le sélecteur ; sous charge, l'événement partait avant. Même cause sur onze recettes et sur #603 et #605.
- Ce qui a été tenté : —
- Ce qui a marché : reproduire sous charge (3 échecs sur 14), brancher l'écouteur à la création de la page (22 sur 22), une seule PR pour toutes les recettes (#606) en tête de file.
- Coût : 1 et 4. main rouge 1 h 24, de 4 h 39 (5713a28) à 6 h 03 (08cf866) ; deux autres PR rouges pour la même cause (mesuré).
- Sources : #602, #606, #603, #605.
- Repris dans github-skill : Face à la CI, Ordre des tâches (30.11.2026)

### E-FADI-36 — Un report de main rend le workflow invalide
- Date : 30.11.2026
- Rubrique : Avant de pousser, Ordre des tâches
- Ce qu'on a cru : un report de main sans conflit signalé donnait un `ci.yml` correct.
- Cause réelle : G. La résolution a inséré une étape entre le nom et la commande d'une autre ; le workflow était invalide et aucun job n'a démarré sur #603.
- Ce qui a été tenté : —
- Ce qui a marché : corriger le fichier (31b93ba) ; valider en local tout fichier de workflow touché par un report avant de pousser.
- Coût : 1. un cycle de poussée et quelques minutes (mesuré : 4 h 20 → 4 h 25).
- Sources : #603.
- Repris dans github-skill : Avant de pousser, Ordre des tâches (30.11.2026)

### E-FADI-37 — Un filtre mal nommé compte zéro remarque ouverte
- Date : 30.11.2026
- Rubrique : Fusionner
- Ce qu'on a cru : #601 n'avait aucun fil de relecture Codex ouvert.
- Cause réelle : F. Le filtre portait sur `isResolved` alors que le champ REST s'appelle `resolved` ; le compte valait 0 à tort, la PR en avait 3.
- Ce qui a été tenté : —
- Ce qui a marché : corriger le filtre, l'éprouver sur une PR qui a des fils ouverts, puis traiter les trois remarques avant la fusion.
- Coût : 2. un cycle de correction avant fusion (estimé) ; fusion sans remarque traitée évitée de justesse.
- Sources : #601 ; mémoire du projet, veille GitHub (30.11 3 h 19).
- Repris dans github-skill : Fusionner (30.11.2026)

### E-FADI-38 — Une liste tenue à deux endroits force des reports
- Date : 29.11.2026
- Rubrique : Avant de pousser
- Ce qu'on a cru : ajouter une recette à la CI demandait aussi de l'ajouter à la liste du script de déploiement.
- Cause réelle : G. La liste `E2E_DEFAUT` du déployeur doublait celle de `ci.yml` ; chaque PR de famille touchait les deux, d'où des conflits à chaque report (#590, lot 4b de F15).
- Ce qui a été tenté : résoudre chaque conflit en gardant les deux côtés.
- Ce qui a marché : calculer la liste depuis le `ci.yml` du commit approuvé (#592) ; un job de CI vérifie toujours l'égalité.
- Coût : 2. plusieurs reports en conflit sur 24 h (mesuré dans les messages de report) ; une réinstallation du script reste à faire.
- Sources : #592, 956b9e2, 2363587.
- Repris dans github-skill : Avant de pousser (30.11.2026)

### E-FADI-39 — Le journal du projet modifié par toutes les PR
- Date : 29.11.2026
- Rubrique : À plusieurs
- Ce qu'on a cru : chaque PR pouvait ajouter sa ligne à `JOURNAL.md` et `DECISIONS.md` (E-FADI-31).
- Cause réelle : G. Ces deux fichiers étaient modifiés par presque toutes les PR et causaient la plupart des reports en conflit.
- Ce qui a été tenté : résoudre en union, dans l'ordre des heures.
- Ce qui a marché : chaque fil dépose ses lignes dans son fichier d'entrées hors du dépôt ; la veille les verse une à deux fois par jour dans une PR de pilotage (#595, choix de Roch au point 51).
- Coût : 2. la plupart des reports de la journée du 29.11 (estimé).
- Sources : #595 ; `REGLES-VEILLE-GITHUB.md` (règle 10).
- Repris dans github-skill : À plusieurs (30.11.2026)

### E-FADI-40 — Un test d'altération aléatoire laisse passer 1 fois sur 256
- Date : 30.11.2026
- Rubrique : Face à la CI
- Ce qu'on a cru : `validate` de #597 était tombé sans lien avec le diff.
- Cause réelle : B. Le test remplaçait les deux derniers caractères du chiffré par « AA » ; quand l'octet valait déjà 0x00, le chiffré restait intact et rien n'était levé.
- Ce qui a été tenté : —
- Ce qui a marché : inverser un bit du premier octet chiffré (#599) ; mesure sur 20 000 tirages : 75 non-détections avant, 0 après.
- Coût : 1. une CI rouge sur #597 (mesuré).
- Sources : #597, #599.
- Repris dans github-skill : Face à la CI (30.11.2026)

### E-FADI-41 — Une PR ouverte trop tôt refait report et CI
- Date : 29.11.2026
- Rubrique : Fusionner
- Ce qu'on a cru : ouvrir les PR dès que la branche est prête faisait gagner du temps.
- Cause réelle : étranglement et G. Ouvertes longtemps avant leur tour, les PR occupaient les runners puis devaient de toute façon refaire un report et une CI complète à leur tour.
- Ce qui a été tenté : —
- Ce qui a marché : n'ouvrir une PR qu'à deux places de sa fusion, au plus trois PR en CI à la fois hors main (régulation de la veille, 29.11 19 h 40 et 20 h 40).
- Coût : 4. une CI complète (35 à 60 min de runner) par PR ouverte trop tôt (estimé).
- Sources : `REGLES-VEILLE-GITHUB.md` (§ 4 bis).
- Repris dans github-skill : Fusionner (30.11.2026)

### E-FADI-42 — Deux PR vertes prennent le même pictogramme et cassent main
- Date : 30.11.2026
- Rubrique : Fusionner
- Ce qu'on a cru : deux PR vertes chacune, sans conflit git avec main, fusionnent sans risque l'une après l'autre.
- Cause réelle : #612 (profil-en-long) et #614 (altitude-terrain) ont pris le même pictogramme `tabler:chart-area-line` dans le registre ; aucun conflit textuel, mais le test d'unicité du registre (`registre-sandbox.test`, `registre-commandes.test`) casse une fois les deux dans main (dbce08d, validate).
- Ce qui a été tenté : —
- Ce qui a marché : correctif E-16 en tête de file (C2, bcc92c28 : profil en long → `tabler:chart-line`) ; à l'ouverture de chaque PR, vérifier que ses nouveaux pictogrammes ne sont pris ni sur main ni dans une PR ouverte (`git grep` sur origin/main et sur la tête de chaque PR ouverte).
- Coût : 2. un rouge de main et une PR de correctif (estimé).
- Sources : `REGLES-VEILLE-GITHUB.md` (règle 11) ; veille-journal 30.11 11 h 05.
- Repris dans github-skill : Avant de pousser, Fusionner (07.12.2026)

### E-FADI-43 — Déplacer une recette e2e de tranche révèle un état partagé et une course
- Date : 06.12.2026
- Rubrique : Face à la CI
- Ce qu'on a cru : les recettes e2e étant chacune sur leur compte, on pouvait les répartir librement entre les tranches selon leur durée.
- Cause réelle : deux effets d'ordre. (1) Course : `planche-escaliers-v2-raccord.mjs` rechargeait la page pendant l'envoi de la Planche au serveur, d'où un dialogue de conflit. Le rouge était déjà apparu sur main les 4.12 et 5.12 ; il a reparu dans p2 (PR #742). (2) État global : `planche-site-dispersion` laisse en base une extension d'essai active par défaut pour tous les comptes, et les recettes `extensions-*` ainsi que les catalogues d'un administrateur changent ce que voient les recettes suivantes.
- Ce qui a été tenté : —
- Ce qui a marché : (1) reproduire en local (1 fois sur 3), puis attendre l'état observable de synchro au repos (`data-serveur`, `attendreSynchroAuRepos`) avant chaque rechargement ; (2) laisser en place les recettes qui écrivent un état global, et ne jamais placer une recette déplacée après un état global qu'elle ne voyait pas avant (contrôle par indices). Vérifié par un passage local complet de la tranche p2 (33 recettes sur 33), puis par une CI verte.
- Coût : 1. une CI rouge (mesuré). Gain : run complet de 32–42 min ramené à 26 min, sans job ajouté (run 47682928900).
- Sources : PR #742.
- Repris dans github-skill : Face à la CI (07.12.2026)

### E-FADI-44 — Une PR vieille d'un mois, fusionnée dans une rafale, garde main rouge 38 h
- Date : 02.12.2026
- Rubrique : Fusionner
- Ce qu'on a cru : une PR verte peut fusionner même si sa CI date de plusieurs semaines.
- Cause réelle : G. #385 (ouverte le 3.11) n'avait de CI que sur sa tête d'un mois, jamais sur la main du jour ; deux contrôles ajoutés depuis sur main (liste des préfixes d'API tenue à la fois par le service worker et par le serveur, requêtes sans interpolation) ont cassé à la fusion. Elle est passée dans une rafale de cinq fusions en 4 min (#642, #385, #637, #638, #635, 2.12 1 h 25-1 h 29), sans attendre la CI de main entre deux.
- Ce qui a été tenté : —
- Ce qui a marché : #645 aligne la liste du service worker sur le serveur et remplace les interpolations, sans toucher aux assertions.
- Coût : 2. et 4. main rouge environ 38 h (2.12 1 h 25 → 3.12 vers 16 h, runs de CI de main, mesuré) ; quatre CI de main rouges.
- Sources : #385, #645 ; runs 46778829625 et suivants.
- Repris dans github-skill : Fusionner, Avant de pousser (07.12.2026)

### E-FADI-45 — Un correctif vert attend 6 h la seule personne qui fusionne
- Date : 05.12.2026
- Rubrique : À plusieurs
- Ce qu'on a cru : la fusion d'un correctif de main devait attendre le propriétaire du dépôt.
- Cause réelle : F. Main rouge à 3 h 30 (recette Escaliers V2) ; le correctif #694 était vert et sans remarque à 6 h 09, mais seul le propriétaire pouvait le fusionner ; il l'a fait à 12 h 14. Pendant ce temps, la porte des PR est restée fermée.
- Ce qui a été tenté : passages de veille horaires, sans effet.
- Ce qui a marché : délégation de la fusion des PR vertes (13 h 48) ; la file a repris à 13 h 04 et 9 PR ont fusionné dans l'après-midi.
- Coût : 3. main rouge environ 9 h 30, dont 6 h d'attente de fusion (mesuré) ; 5. décision 6 h.
- Sources : #694 ; veille-journal 05.12 4 h 09 à 13 h 50.
- Repris dans github-skill : À plusieurs (07.12.2026)

### E-FADI-46 — Un rouge déterministe relancé comme un intermittent
- Date : 04.12 et 05.12.2026
- Rubrique : Face à la CI, Ordre des tâches
- Ce qu'on a cru : le rouge de main sur une recette déjà connue comme instable était un intermittent ; on a relancé.
- Cause réelle : A/B. 4.12 : la période de la recette F17 dépassait le plafond de l'application (20 544 instants > 20 000), refus immédiat à chaque passage. 5.12 : la recette Escaliers V2 échouait à chaque passage depuis #670. Les deux relances sont revenues rouges au même endroit.
- Ce qui a été tenté : une relance de main à chaque fois.
- Ce qui a marché : après le deuxième échec identique, chercher la PR fautive entre la dernière tête verte et la première rouge, puis un correctif en tête de file (#684, #694).
- Coût : 1. une relance d'environ 30 min par cas (estimé) ; main rouge 1 h 20 le 4.12 (mesuré).
- Sources : #684, #694 ; veille-journal 04.12 21 h 25, 05.12 5 h 48.
- Repris dans github-skill : Face à la CI, Ordre des tâches (07.12.2026)

### E-FADI-47 — La même course corrigée dans une recette casse dans une autre
- Date : 07.12.2026
- Rubrique : Face à la CI
- Ce qu'on a cru : le correctif #755 (boîte de l'aperçu lue avant décodage de l'image) réglait la course.
- Cause réelle : B. La même lecture existait dans `planche-coupes-details.mjs` ; main est passée au rouge 2 h 30 plus tard sur cette recette. Même schéma le 6.12 : rechargement pendant l'envoi au serveur, à sa 3e occurrence.
- Ce qui a été tenté : —
- Ce qui a marché : #763 met l'attente dans un utilitaire commun (`lib-apercu-feuille.mjs`) utilisé par les deux recettes.
- Coût : 1. et 4. un rouge de main et une PR de correctif de plus (estimé 1 h).
- Sources : #755, #763 ; veille-journal 07.12 0 h 55 et 3 h 30.
- Repris dans github-skill : Face à la CI, Ordre des tâches (07.12.2026)

### E-FADI-48 — Un contrôle à zéro job reste muet plusieurs jours
- Date : 2-7.12.2026
- Rubrique : Face à la CI, Avant de pousser
- Ce qu'on a cru : la « Matrice des fusions » tournait sur chaque PR.
- Cause réelle : D. Tous les runs `pull_request_target` finissaient en échec au démarrage (aucun job) : GitHub restreint ce déclencheur par défaut sur un dépôt public. Le contrôle n'étant pas requis, rien ne bloquait et personne ne l'a vu ; le run de main le masquait en republiant la matrice.
- Ce qui a été tenté : lecture de l'API Actions, refusée depuis l'environnement ; seul le propriétaire voyait l'annotation du run.
- Ce qui a marché : faire lire l'annotation par le propriétaire, puis passer le déclencheur à `pull_request` (#758), sans ouvrir la politique qui exposerait les secrets.
- Coût : 4. matrice absente des PR 3 à 5 jours ; aucune fusion bloquée (mesuré).
- Sources : #758 ; veille-journal 07.12 0 h 15 et 1 h 33.
- Repris dans github-skill : Face à la CI, Avant de pousser (07.12.2026)

### E-FADI-49 — Une CI planifiée prise pour la CI de la fusion
- Date : 30.11.2026
- Rubrique : Fusionner
- Ce qu'on a cru : le commit de tête de main était vert, donc la fusion suivante pouvait partir.
- Cause réelle : F. Le run vert lu était la CI planifiée (`schedule`) du même commit, pas la CI `push` de la fusion, encore en cours. #621 a fusionné 6 min après #618, avant le vert de main.
- Ce qui a été tenté : —
- Ce qui a marché : ne lire que les runs `event=push` du commit de tête.
- Coût : 2. une fusion hors règle, sans rouge (mesuré).
- Sources : veille-journal 30.11 14 h 51-14 h 52.
- Repris dans github-skill : Fusionner (07.12.2026)

### E-FADI-50 — Les fusions hors file d'un autre projet sur le même dépôt
- Date : 6-7.12.2026
- Rubrique : À plusieurs
- Ce qu'on a cru : la file réglait toutes les fusions du dépôt.
- Cause réelle : F. Un autre projet qui fusionne sur le même dépôt ne suivait pas la file : sept fusions hors file en un jour, dont certaines 31 s à 10 min après une autre, sans CI de main, avec des remarques ouvertes ; la dernière (#746) a fusionné sur main rouge.
- Ce qui a été tenté : rappels au coordinateur après chaque constat.
- Ce qui a marché : gel publié à l'autre projet sur son fil de suivi, et correctif de sa recette en tête de file (#766).
- Coût : 2. et 4. un rouge de main, runners saturés (19 runs en file) (mesuré) ; file désordonnée une journée.
- Sources : veille-journal 06.12 0 h 55 à 11 h 55, 07.12 3 h 58.
- Repris dans github-skill : À plusieurs (07.12.2026)

### E-FADI-51 — Une recette fige une date de changement de fuseau
- Date : 06.12.2026
- Rubrique : Face à la CI
- Ce qu'on a cru : la valeur attendue (décalage 0 au 21.09.2026) était juste, et la CI fausse.
- Cause réelle : B. Le navigateur de la CI embarque une base de fuseaux antérieure au changement officiel ; le navigateur local, plus récent, le connaît. La recette affirmait une donnée externe qui dépend de l'environnement.
- Ce qui a été tenté : exiger la source du changement (base IANA et texte officiel) avant d'admettre le constat.
- Ce qui a marché : comparer l'application à la référence du navigateur (`Intl`) au lieu d'une date écrite dans la recette.
- Coût : 1. une PR rouge et un tour de correction (estimé).
- Sources : #747 ; mémoire integration-patchs-dot-series-10-15.
- Repris dans github-skill : Face à la CI (07.12.2026)

### E-FADI-52 — Les contrôles de forme lisent des fichiers, pas des intentions
- Date : 05.12.2026
- Rubrique : Avant de pousser
- Ce qu'on a cru : déplacer un test tel quel, ou modifier un registre, ne changeait rien aux contrôles.
- Cause réelle : B. Le contrôle des régressions lit le diff sans détection de renommage : un test déplacé compte comme « supprimé : N assertions ». Le contrôle de continuité déclare « PÉRIMÉ » les rapports générés dès que leur registre source change.
- Ce qui a été tenté : —
- Ce qui a marché : déclarer le déplacement par la ligne prévue par le contrôle dans le message de commit ; régénérer et commiter les rapports dans la même PR que le registre.
- Coût : 1. un tour de CI par cas (estimé).
- Sources : #691 ; mémoire fadi-ci-pieges-controles.
- Repris dans github-skill : Avant de pousser (07.12.2026)

### E-FADI-53 — Plusieurs lots d'une même famille dans une seule PR
- Date : 06.12.2026
- Rubrique : Avant de pousser
- Ce qu'on a cru : une PR par lot gardait la file la plus sûre.
- Cause réelle : étranglement. Avec environ 150 h de CI en attente, chaque lot payait sa CI complète (environ 30 min) et son tour de file.
- Ce qui a été tenté : rééquilibrage des tranches e2e (E-43).
- Ce qui a marché : décision du propriétaire (6.12 18 h 21) : 2 à 3 lots consécutifs de la même famille dans une PR, un commit par lot, sans squash, tous les tests verts, report de main avant l'ouverture ; file estimée ramenée à environ 42 h.
- Coût : gain estimé 108 h de CI ; non mesuré à ce jour.
- Sources : décision du 6.12 18 h 21 ; MEMORY.md (Lots groupés).
- Repris dans github-skill : Avant de pousser (07.12.2026) ; contradiction avec E-04 tranchée par le coordinateur sous délégation du maître d’ouvrage (07.12 6 h 50) : E-04 devient « un commit par lot dans la PR, sans squash »

### E-FADI-54 — Une limite de dépense arrête toute la CI pendant des jours
- Date : 18.12.2026
- Rubrique : Face à la CI
- Ce qu'on a cru : la file était lente, puis « gelée » par la branche principale rouge.
- Cause réelle : D. À partir du 10 ou du 15.12, aucun job Actions ne démarrait plus : paiement refusé ou limite de dépense atteinte sur le compte. Seul le propriétaire du compte pouvait lire et lever le blocage ; les fils n'ont pas accès à la facturation. Consommation relevée : environ 10 000 minutes par jour pour un quota mensuel d'environ 2 000.
- Ce qui a été tenté : attendre la CI, relancer.
- Ce qui a marché : lire l'annotation d'un run sans job, signaler au propriétaire (facturation réglée le 18.12 vers 20 h 30), puis rendre le dépôt public et décharger une partie des jobs sur des runners auto-hébergés.
- Coût : 2. et 3. aucune fusion du 7 au 18.12, 11 jours avec la cause E-55 (mesuré) ; 4. une quinzaine de PR à reporter sur 11 jours de branche principale (mesuré).
- Sources : relance du 18.12 (fil « Relancer les travaux de Fadi ») ; #792.
- Repris dans github-skill : Face à la CI (21.12.2026)

### E-FADI-55 — Le contrôle de types tué par la mémoire du runner
- Date : 07.12.2026
- Rubrique : Face à la CI
- Ce qu'on a cru : une erreur de types dans le dernier dépôt de documents.
- Cause réelle : D. `tsc --noEmit` de l'application web avait dépassé le tas Node par défaut (2 Go) : 2,65 Go mesurés en local. L'image de production fixait déjà 4 Go, pas la CI.
- Ce qui a été tenté : —
- Ce qui a marché : mesurer en local, puis `NODE_OPTIONS=--max-old-space-size=4096` dans la CI, comme l'image (#792).
- Coût : 1. branche principale rouge du 7.12 21 h 34 au 18.12 21 h 31, masquée par E-54 (mesuré) ; 4. #787 rouge pour la même cause.
- Sources : #792 ; commit 8903e129.
- Repris dans github-skill : Face à la CI (21.12.2026)

### E-FADI-56 — Basculer la CI sur des runners auto-hébergés
- Date : 19.12.2026
- Rubrique : Face à la CI, Ordre des tâches
- Ce qu'on a cru : tous les workflows pouvaient passer d'un coup sur les runners auto-hébergés.
- Cause réelle : D. Une PR qui basculait 26 workflows (#795) a été annulée par le propriétaire (#802). Ensuite, les runners auto-hébergés manquaient d'outils : `gh` trop ancien (option `--slurp` inconnue, rouge de la « Matrice des fusions », #813), Node absent, php et `docker compose` absents. Leurs cœurs sont lents : e2e 33,9 min contre 19,8 (#815), tests de paquets 11,7 min contre 4,4.
- Ce qui a été tenté : bascule totale (#795), puis essai d'une tranche e2e (#815, fermée).
- Ce qui a marché : une variable de dépôt choisit le runner, avec repli sur les runners hébergés (#806). Seuls les jobs légers ont basculé d'abord. Les jobs moyens n'y vont que si un runner est libre (#827). Les jobs lourds y sont non bloquants (#819). Les e2e et la validation restent chez GitHub après mesure. Chaque job déclare ses outils (setup-node, version de gh). Pour revenir en arrière, il suffit de retirer la variable.
- Coût : 1. trois rouges de la branche principale (consolidation, matrice), environ 1 h chacun (mesuré) ; 2. deux PR annulées ou fermées (#795, #815).
- Sources : #795, #802, #806, #813, #814, #815, #819, #827, #833.
- Repris dans github-skill : Face à la CI, Ordre des tâches (21.12.2026)

### E-FADI-57 — Les mises à jour automatiques de l'hôte arrêtent les runners
- Date : 20.12.2026
- Rubrique : Face à la CI
- Ce qu'on a cru : la CI était saturée.
- Cause réelle : D. Les mises à jour automatiques du système et le redémarrage automatique des services ont relancé 5 fois le gestionnaire de conteneurs des runners. Des runners hors ligne laissent les jobs en file, sans repli.
- Ce qui a été tenté : —
- Ce qui a marché : exclure les services des runners du redémarrage automatique et planifier les mises à jour la nuit, hors CI.
- Coût : 1. 17 runs en file pendant 1 h 05 (mesuré).
- Sources : fil « Répartir les runners légers et lourds » (20.12, 7 h 56 à 9 h 01).
- Repris dans github-skill : Face à la CI (21.12.2026)

### E-FADI-58 — Un workflow ponctuel relancé par chaque modification des workflows
- Date : 19.12.2026
- Rubrique : Avant de pousser
- Ce qu'on a cru : #802 avait cassé quelque chose.
- Cause réelle : B. Un workflow de nettoyage ponctuel se déclenchait sur le push de son propre fichier. Toute PR qui touche l'ensemble des workflows le relançait, et il finissait rouge à chaque fois, par construction.
- Ce qui a été tenté : —
- Ce qui a marché : ne lui garder que le lancement manuel (#803).
- Coût : 1. deux rouges de la branche principale, environ 1 h (mesuré).
- Sources : #795, #802, #803 ; run 50500459166.
- Repris dans github-skill : Avant de pousser (21.12.2026)

### E-FADI-59 — Un workflow secondaire rouge sur la branche principale reste invisible
- Date : 19.12.2026
- Rubrique : Fusionner
- Ce qu'on a cru : la branche principale était verte, puisque la « CI » l'était.
- Cause réelle : F. La veille ne lisait que le workflow « CI ». Le workflow « Continuité » était rouge depuis #785 : une copie d'un fichier de Studio/ placée ailleurs violait la règle SUIVI-02. Deux fusions ont suivi sur ce rouge.
- Ce qui a été tenté : —
- Ce qui a marché : retirer les copies (#801) ; la veille lit désormais tous les workflows du push.
- Coût : 1. branche principale rouge 1 h 20 (mesuré) ; 4. #787 fusionnée sur ce rouge.
- Sources : #785, #787, #801.
- Repris dans github-skill : Fusionner (renvoi ajouté à E-26) (21.12.2026)

### E-FADI-60 — Le relecteur automatique à quota épuisé
- Date : 20.12.2026
- Rubrique : Fusionner
- Ce qu'on a cru : la PR avait reçu sa relecture automatique, puisque le relecteur avait commenté.
- Cause réelle : F. Son quota était atteint, et son commentaire ne disait que « usage limits ». Il n'y avait aucune relecture.
- Ce qui a été tenté : —
- Ce qui a marché : lire le contenu du commentaire et faire relire autrement (relecture croisée d'un autre agent ou du coordinateur).
- Coût : 2. relecture à refaire sur au moins 2 PR (estimé).
- Sources : #854, #865.
- Repris dans github-skill : Fusionner (21.12.2026)

### E-FADI-61 — L'issue de coordination pleine à 2 500 commentaires
- Date : 20.12.2026
- Rubrique : À plusieurs
- Ce qu'on a cru : une issue de coordination pouvait servir sans limite.
- Cause réelle : F. GitHub refuse tout commentaire au-delà de 2 500. Les remises des agents ont échoué, et le relevé ne lisait que les premières pages, si bien que des remises ont été manquées.
- Ce qui a été tenté : —
- Ce qui a marché : ouvrir une issue suivante, faire renvoyer le corps de l'ancienne vers elle, puis la verrouiller (#692 → #825 → #847). Le relevé lit toutes les pages, en calculant leur nombre depuis le compteur.
- Coût : 5. un agent déclaré muet à tort, 3 remises non vues (mesuré).
- Sources : #692, #825, #847.
- Repris dans github-skill : À plusieurs (21.12.2026)

### E-FADI-62 — Une PR qu'on ne peut pas mettre à jour se remplace
- Date : 21.12.2026
- Rubrique : À plusieurs
- Ce qu'on a cru : il fallait attendre l'auteur de la branche pour corriger une PR rouge ou en conflit.
- Cause réelle : F. Une session ne pousse que sur ses propres branches. Une PR d'un autre fil, ou d'un agent, restait rouge ou en conflit.
- Ce qui a été tenté : —
- Ce qui a marché : ouvrir une nouvelle PR qui reprend tous les commits, avec le correctif et le report de la branche principale. Comparer fichier par fichier, puis faire renvoyer l'ancienne vers la nouvelle et la fermer à la fusion de celle-ci (8 cas).
- Coût : 2. une CI complète de plus par cas (estimé).
- Sources : #767→#798, #789→#800, #790→#799, #778→#794, #854→#856, #857→#858, #861→#863, #865→#866.
- Repris dans github-skill : À plusieurs (21.12.2026)

### E-FADI-63 — Un mot de passe littéral dans un test repris
- Date : 21.12.2026
- Rubrique : Avant de pousser
- Ce qu'on a cru : le travail repris d'un autre agent était prêt à pousser.
- Cause réelle : A. Une recette reprise contenait un mot de passe littéral, que le contrôle de secrets refuse.
- Ce qui a été tenté : —
- Ce qui a marché : chercher les mots de passe littéraux avant de donner une tête, puis republier avec un mot de passe tiré au hasard.
- Coût : 2. une branche abandonnée et republiée (mesuré).
- Sources : fil « Regrouper les branches prêtes en PR » (21.12, 1 h).
- Repris dans github-skill : Avant de pousser (21.12.2026)

### E-FADI-64 — Un test qui simule à moitié le serveur ferme la session
- Date : 21.12.2026
- Rubrique : Face à la CI
- Ce qu'on a cru : la recette échouait au hasard.
- Cause réelle : B. La recette simulait la lecture de la session, mais pas les autres lectures de la page. Le refus 401 du vrai serveur sur l'une d'elles ramenait à la connexion.
- Ce qui a été tenté : —
- Ce qui a marché : simuler toutes les lectures que la page fait au chargement.
- Coût : 1. une PR rouge et remplacée (mesuré), deux cas (19.12 et 21.12).
- Sources : #854, #856 ; relance du 19.12.
- Repris dans github-skill : Face à la CI (21.12.2026)

### E-FADI-65 — La recette de l'environnement lançait les tests autrement que la CI
- Date : 21.12.2026
- Rubrique : Livraison
- Ce qu'on a cru : une recette verte en CI l'était aussi en préproduction.
- Cause réelle : E. La recette de la préproduction lisait la liste des tests dans le workflow, mais lançait chacun sans le préfixe de lancement de la CI (chargeur TypeScript).
- Ce qui a été tenté : —
- Ce qui a marché : lire aussi la ligne de lancement de chaque test dans le workflow ; une valeur inconnue arrête le test au lieu de le lancer autrement (#853).
- Coût : 3. deux recettes rouges à chaque recette complète (mesuré).
- Sources : #853.
- Repris dans github-skill : Livraison (21.12.2026)

### E-FADI-66 — Des lots finis perdus avec la session
- Date : 19.12.2026
- Rubrique : À plusieurs
- Ce qu'on a cru : un lot prêt « en local » attendait son tour sans risque.
- Cause réelle : F. Le disque des sessions en nuage est éphémère. Six lots prêts, gardés en local pendant le gel, ont disparu avec leurs conteneurs.
- Ce qui a été tenté : —
- Ce qui a marché : déposer chaque lot fini en patch dans le dossier partagé du projet, ou le pousser sur une branche, le jour même ; une session sans droit d'écriture sur GitHub livre en patch.
- Coût : 3. six lots à refaire (mesuré), environ 2 à 4 jours de travail (estimé).
- Sources : relance du 18-19.12 (F12 5a/5b, F07 7, F17, A6, A8, B3).
- Repris dans github-skill : À plusieurs (21.12.2026)

### E-FADI-67 — Des numéros de migration pris deux fois
- Date : 20.12.2026
- Rubrique : À plusieurs
- Ce qu'on a cru : chaque branche pouvait prendre le numéro de migration suivant celui de la branche principale.
- Cause réelle : F. Plusieurs agents travaillaient en parallèle et ont pris les mêmes numéros (0047, 0052).
- Ce qui a été tenté : renuméroter à la seconde fusion.
- Ce qui a marché : un registre des numéros dans l'issue de coordination ; chaque numéro est attribué avant d'écrire la migration.
- Coût : 2. une renumérotation et une CI de plus par collision (estimé).
- Sources : #790→#799 (0047 → 0048) ; branches studio05-l02 et src-3ab (0052) ; #847.
- Repris dans github-skill : À plusieurs (renvoi ajouté à E-42) (21.12.2026)
