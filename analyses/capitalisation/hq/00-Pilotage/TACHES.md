# Fadi — Chantiers et prochaines actions

État relevé dans le dépôt le 28.11.2026 à 12 h 31 (heure de Zurich), `main` = `b5f48b4`. Les PR et Issues ouvertes
n'ont pas été consultées en direct (accès à l'API GitHub non disponible dans cette session) : à revérifier.

## Chantiers

| Chantier | État constaté | Prochaine étape |
|---|---|---|
| Planche | Très actif : 21 PR fusionnées le 28.11 avant 12 h 31 (cas 2 lots 4 à 8, calage, référence, PDF, DXF, IFC, KML, fabricants, redressement, deux temps / familles) | Suivre la file de fusion ; préprod à constater |
| Studio | Registre : 526 vérifiées, 59 acceptées, 29 à faire, 9 bloquées (25.10) ; pousser / tirer et export glTF / Blender livrés (26.11) | Recette navigateur du geste pousser / tirer ; tâches bloquées |
| GeoData | V1 fusionnée (PR #301) ; améliorations équipe A vérifiées mais non fusionnées (consigne du 27.11) | Déploiement complet, puis fusion ; production par Release |
| Design WebApp | Lots L0 à L4 sur PR empilées, non acceptés (26.11) | Revue et acceptation par Roch |
| Bases de données | BD-1 à BD-6 et BD-10 implémentés ; BD-7 à BD-9 vérifiés en local | Décision de Roch sur BD-7 à BD-9 |
| Gestion des comptes | Fusionnée, en préprod depuis le 23.10, pas en production | UM-SERVICE : mise en service en préprod à consigner ; production sur accord |
| Organisations et revue externe | Accepté (OP-5) ; lot OP-AUTOCONTROLE implémenté, non accepté | CI et acceptation d'OP-AUTOCONTROLE |
| Règles de collaboration | E1 à E3 et E7 corrigés ; autres écarts ouverts | Planifier les écarts restants |
| Communication | Fusionnée (PR #285), non déployée ; COM-13 (photos et épingles) vérifié en local | PR de COM-13 ; déploiement |
| Temps réel | RTC-1 à RTC-5 acceptés ; aucun lot suivant engagé | Préprod et mise en service par Roch |
| Axes et repères | Lots AX-0 à AX-5 fusionnés ou en PR #303 | Clôture de la délégation à la dernière fusion |
| Garde-fous d'architecture | Implémenté (PR #152) ; ruleset de `main` non activé | Activation par un administrateur |
| Purge DrawAll | Audit et arbitrage en cours (Issue #147) | Qualifier les références restantes |
| Architecture WebApp | À définir | Cadrage |

## Actions pour Roch
- [ ] Activer la notification d'échec du déployeur (Healthchecks) : aujourd'hui la capture après fusion est la seule alerte.
- [ ] Décider BD-7 à BD-9.
- [ ] Accepter ou commenter Design L0 à L4.
- [ ] Mettre en service la gestion des comptes en préprod (UM-SERVICE), puis décider de la production.
- [ ] Activer le ruleset de protection de `main`.

## À faire dès que possible (Roch, 28.11 21 h 48)

Source : rapport de conformité des extensions à la proposition du 25.11 (`analyses/conformite-extensions/rapport-conformite-proposition.md`, fichiers partagés du projet Planche).

- [x] **Vérification serveur des opérations d'extension** (écart 7 ; option A retenue le 29.11 4 h 51, maquettes validées par Roch le 29.11 12 h 27) : Planches du compte enregistrées sur le serveur (privées, versionnées, copie locale gardée), relecture serveur du dessin et des opérations d'extension avec les règles du navigateur, dialogue de conflit à trois choix, bandeau de refus ; PR #568.
- [x] **Catalogue d'éléments en base** (murs, portes, fenêtres ; écart 8 ; maquettes validées le 29.11 4 h 51, PR #566). Table de bibliothèque (élément, version, source), API de lecture, panneau de pose dans la Planche (maquette d'abord).

## Suite du cas 3 (Roch, 28.11 23 h 07)

Source : `analyses/catalogue-extensions/cas-3/regroupement.md`, section « En attente du noyau » (fichiers partagés du projet Planche). Deux extensions selon le protocole existant, maquettes d'abord, après l'étape télémètre du lot C1 du cas 4 ; fil du cas 4.

- [ ] **N° 4 · D9-F15e-002 · Calculer la surface habitable (SHAB)** : s'appuie sur les locaux (C0) et la ligne de 1,80 m (cas 1).
- [ ] **N° 16 · D4-F22-017 · Partager niveaux, trame et hypothèses de structure avec le BET** : s'appuie sur les niveaux d'étage (#541) et la trame (lot 2 du cas 3).

## Cas 4, lot C1 (28.11)

- [x] D4-F5-053 : la Planche reste indépendante de l'Atelier ; ses objets du bâtiment sont recopiés un à un, maquette d'abord (choix de Roch, 22 h 49).
- [ ] Étape 2, baies dans les murs (D4-F5-006, D4-F5-038) : PR #553.
- [ ] Étape 3, télémètre laser (D1-F19-028) : profils d'appareils en base, livrée vide ; l'essai sur un vrai télémètre revient à Roch une fois un profil sourcé rangé.
