# Fadi — Choix de méthode

Questionnaire « Choix d'une méthode de gestion de projet » (Claude HQ/Methode/Questionnaire.md), **parcours court + agents IA**.
Rempli par Claude le 28.11.2026, à partir du dépôt `RachEma-ux/Fadi` (`main` = `b5f48b4`), de la skill `fadi-github-expert`
(bilan du 27-28.11.2026) et des conversations. **Proposition à valider par Roch** : les réponses marquées « inconnu »
ou « à confirmer » doivent être complétées par lui.

## 1. Préparer la décision

| Champ | Réponse |
|---|---|
| Projet, phase et lots concernés | Fadi, application en développement continu ; tous les chantiers logiciels (Planche, Studio, GeoData, Design, Bases de données…) |
| Décision à prendre, date limite et décideur | Mode de livraison, gouvernance et preuves pour Fadi ; décideur : Roch (maître d'ouvrage) ; date : à fixer par Roch |
| Participants | Roch (décide, accepte, met en production) ; agents IA Claude Code et Codex (exécutent les lots) ; Claude (analyse, coordination) |
| Contraintes communes héritées | Règles non négociables d'`AGENTS.md` ; protocole de continuité Issue → branche → PR → checkpoint (`docs/continuity/README.md`) ; dépôt public |
| Options déjà envisagées et raison | Kanban recommandé par Claude le 28.11 (flux continu, solo avec agents) ; Scrum écarté faute d'équipe stable à trois rôles |

## 2. Réponses (parcours court et agents IA)

| Réf. | Question (abrégée) | Réponse | Source |
|---|---|---|---|
| Q04 | Première version utile seule | Déjà atteinte : Fadi est en ligne (www.fadimmo.com). Chaque lot fusionné est un incrément utilisable en préprod | README du dépôt ; `docs/deploiement-automatique.md` |
| Q10 | Qui teste un résultat représentatif, avec quel délai | Roch, sur preprod.fadimmo.com, environ 41 à 49 min après la fusion (mesuré le 27.11). Aucun autre testeur ou utilisateur pilote connu | Skill `fadi-github-expert` §3, §4 · **inconnu** : utilisateurs pilotes (responsable : Roch) |
| Q14 | Demandes connues, périodiques ou imprévisibles | Imprévisibles : demandes de Roch au fil des sessions, plus correctifs de CI intermittents (26 échecs de job en 14 h le 28.11) | Conversations ; skill §2 |
| Q16 | Peut-on protéger un objectif commun sur une courte période | Oui, mais seulement par décision explicite (gels des 27-28.11). Sans gel, chaque nouvelle demande ouvre un fil | Skill §5 (gel, étranglement) |
| Q24 | Si date, coût et contenu deviennent incompatibles | Aucune date externe connue. Le contenu est la variable d'ajustement, décidé par Roch | **À confirmer** par Roch : existe-t-il une date de lancement ou de démonstration ? |
| Q25 | Méthode, jalon ou livrable imposé | Aucune méthode imposée de l'extérieur. Imposés en interne : les 21 étapes intouchables, le bilinguisme (D-163), la règle d'or de la Planche (D-202), le protocole de continuité, la Release GitHub par Roch pour la production | `AGENTS.md` ; `docs/deploiement-automatique.md` |
| Q27 | Ce que l'équipe décide seule, seuil d'escalade | Délégation ADR-GIT-10 : le coordinateur valide la file gelée ; jamais une production, une réinstallation serveur ni un choix produit. Question bloquante : notification à Roch avec 2 à 4 options | Skill §6 |
| Q32 | Équipe stable et autonome de bout en bout | Les agents livrent de bout en bout (code, tests, PR, CI) mais leur production n'a de valeur qu'après validation par Roch. Pas d'équipe humaine stable | Skill ; conversations |
| Q38 | Découpage en incréments testables séparément | Oui : lots bornés, une PR par lot ; 21 PR de la Planche fusionnées le 28.11 avant 12 h 31 | Historique Git ; protocole de continuité |
| Q45 | Preuve recevable pour une exigence critique, et par qui | CI verte sur le SHA de tête (validate, e2e, image), recette e2e de la fonction touchée, capture préprod ; acceptation par Roch. Statuts distincts Implémenté / Vérifié / Accepté | `docs/continuity/README.md` ; STATUS des chantiers |
| Q50 | Fenêtres de bascule, autorisations | Préprod : automatique, minuteur de 3 min sur le dernier commit vert de `main`. Production : Release GitHub publiée par Roch seulement | `docs/deploiement-automatique.md` |
| Q60 | Quand réexaminer la méthode | Proposé : après 4 semaines d'application, ou dès qu'un signal d'étranglement apparaît (voir § 4) | Proposition |
| Q61 | Ce que les agents font seuls / ce qui exige un humain | Seuls : code, tests, PR, correction des rouges, mise à jour des fiches de chantier. Humain obligatoire : fusion hors délégation, choix produit, acceptation, production, réinstallation serveur | Skill §0, §6 |
| Q62 | Qui valide, combien de lots par jour, en cas d'absence | Roch seul. Capacité quotidienne **inconnue** (à mesurer). En son absence : délégation ADR-GIT-10 pour la file gelée uniquement | Skill §6 · **inconnu** : capacité (responsable : Roch) |
| Q63 | Preuves automatiques recevables sans relecture | Recevables : CI verte, tests, recettes e2e, contrôles de règles (règle d'or, continuité). Jamais suffisantes seules : rendu visuel (capture et comparaison à la référence), « en ligne » en préprod (capture de Roch), acceptation métier | Skill §4, §8 ; corrections de Roch |
| Q64 | Sessions en parallèle, ressources partagées, limite | Plusieurs fils Claude Code en parallèle sur une même CI et une même file de fusion. 27.11 : 195 CI, 48 % des heures de runner dans des CI annulées, jusqu'à 106 min d'attente d'un runner. Après le gel : 1 % et 16 min au plus. Aucune limite permanente aujourd'hui | Skill §5 et repères chiffrés (mesuré) |

## 3. Comparaison des options

| Option | Faits favorables | Obligation incompatible ou condition manquante | Coût ou risque | Verdict |
|---|---|---|---|---|
| A · Kanban avec limite de travail en cours fixée sur la capacité de validation | Q14, Q16, Q38, Q61-64 | Capacité de validation de Roch non mesurée (Q62) | Discipline de la limite à tenir à chaque nouvelle demande | **Retenue** |
| B · Scrum | Q38 (incréments) | Pas de responsable produit distinct ni d'équipe stable (Q32) ; demandes imprévisibles qui cassent un objectif de sprint (Q14, Q16) | Rituels sans personnes pour les tenir | Écartée |
| C · Pilotage léger (liste ordonnée seule) | Q04, Q25 (pas de méthode imposée) | Ne maîtrise pas la saturation multi-sessions (Q64) | Rechute dans l'étranglement du 27.11 | Écartée |

**Question d'arbitrage :** quel fait ferait choisir B ? L'arrivée d'une équipe humaine stable avec un responsable produit distinct de Roch.
**Vérification prévue :** mesurer pendant 2 semaines le nombre de lots que Roch valide par jour · responsable : Roch · en attendant : limite provisoire de 3 lots en cours.

## 4. Hybride retenu

| Lot ou activité | Mode de travail et motif | Responsable et marge de décision | Cadence ou déclencheur | Résultat, preuve et destinataire |
|---|---|---|---|---|
| Cadrage et priorités | Liste ordonnée tenue par Roch (Q14, Q27) | Roch ordonne ; Claude propose | À chaque nouvelle demande | `00-Pilotage/TACHES.md` mis à jour |
| Réalisation | **Kanban** : au plus 3 lots en cours, un seul fil pousse dans la file de fusion (Q61, Q64) | Agents ; coordinateur dans les limites ADR-GIT-10 | Flux continu, lot démarré seulement quand une place se libère | PR conforme au modèle, Issue liée |
| Vérification | Vérification par incrément (Q45, Q63) | Agents | À chaque PR | CI verte sur la tête, recette e2e, capture comparée à la référence |
| Acceptation | Validation humaine (Q45, Q62) | Roch | Lot par lot, ou par lot de PR présenté en fin de journée | Statut « Accepté » dans le STATUS du chantier |
| Déploiement | Préprod automatique, production par Release (Q50) | Roch pour la production | Préprod : 3 min après CI verte ; production : sur décision | Capture `fadi-preprod status` ; Release GitHub |
| Incidents de CI | Flux prioritaire (Q14) | Fil qui tient la file | Dès le premier rouge intermittent | Correctif en tête de file (ADR-GIT-12) |

**Règles de fonctionnement**
- **Entrée du travail :** Roch propose et ordonne ; un lot n'entre en cours que si la limite le permet.
- **Travail terminé :** CI verte, recette jouée, capture si l'écran change, fiche de chantier à jour (critères de `00-Pilotage/CRITERES.md`).
- **Urgence :** un rouge sur `main` ou un correctif de recette passe devant tout.
- **Suivi :**

| Mesure | Valeur de départ | Seuil d'alerte | Fréquence | Action |
|---|---|---|---|---|
| Lots en cours | Non mesuré (plusieurs fils en parallèle le 27.11) | > 3 | Quotidienne | Ne plus rien démarrer avant d'avoir fini |
| CI par jour | 195 (27.11) | > 100 | Quotidienne | Proposer un gel des pushs |
| Attente d'un runner | Jusqu'à 106 min (27.11) | > 15 min | À chaque fusion | Un seul fil pousse |
| Lots fusionnés mais non acceptés | Non mesuré | Plus de 2 jours d'âge | Hebdomadaire | Réduire la limite de travail en cours |

## 5. Décision à faire valider par Roch

| Champ | Conclusion |
|---|---|
| Projet, lot, date et version | Fadi, tous chantiers logiciels, proposition du 28.11.2026, v1 |
| Mode de livraison, gouvernance, preuve | Kanban (limite de 3 lots en cours, 1 fil dans la file de fusion) · gouvernance légère, Roch maître d'ouvrage avec délégation ADR-GIT-10 · vérification par incrément puis acceptation humaine |
| Trois faits déterminants | Demandes imprévisibles (Q14) ; saturation mesurée de la CI quand plusieurs fils poussent (Q64) ; un seul validateur humain (Q62) |
| Obligations et preuves | 21 étapes, D-163, D-202, protocole de continuité ; production par Release de Roch (Q25, Q50) |
| Alternative examinée | Scrum : écarté, pas d'équipe stable ni de responsable produit distinct |
| Hypothèse ouverte | Capacité de validation quotidienne de Roch · mesure sur 2 semaines · responsable : Roch |
| Première décision attendue | Valider la limite de 3 lots en cours et la règle « un seul fil pousse » |
| Signal de réexamen | Plus de 100 CI par jour, attente d'un runner > 15 min, ou lots non acceptés depuis plus de 2 jours · réexamen au plus tard le 28.12.2026 |
| Décideur, avis divergents, date de revue | Roch · aucun avis divergent consigné · revue le 28.12.2026 |
