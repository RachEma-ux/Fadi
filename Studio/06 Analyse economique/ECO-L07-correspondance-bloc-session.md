# ECO-L07 · Correspondance de l'ancien bloc « Scénario local et rentabilité » (session) vers les flux enregistrés

Règle : rien du concept ne se perd. Chaque fonction ou affichage de l'ancien bloc (`ScenarioEconomique` dans
`AnalyseEconomique.tsx`, recette `studio-s02-s03.mjs`) et sa place dans le bloc « Flux par période ».

| # | Ancien bloc (session, rien n'est enregistré) | Flux enregistrés (ECO-L07) | Équivalent |
|---|---|---|---|
| 1 | Devise (code à trois lettres) saisie dans le bloc | Convention « Devise » de Cadrer, commune à toute l'étude | Oui |
| 2 | Période des flux et des taux (mois / année) | Convention « Pas » de Cadrer ; rappelée en tête du bloc | Oui |
| 3 | Nombre de périodes (Ajouter / Retirer la dernière période, 2 à 61) | Convention « Horizon » de Cadrer (périodes 0 à horizon, jusqu'à 1 200) | Oui |
| 4 | Taux d'actualisation par période (%) | Taux par scénario, hypothèse avec justification obligatoire | Oui (plus strict) |
| 5 | Flux de la période n saisi à la main | Flux calculé : montant des postes × part de leur échéancier, sorties et entrées séparées | Oui, par un poste |
| 6 | Saisie directe d'un flux sans poste | Un poste forfait (hypothèse justifiée) avec un échéancier sur une seule période | Oui, par un poste ; la saisie libre sans poste disparaît |
| 7 | « La période 0 est le flux initial » | Période 0 = date de référence de Cadrer, rappelée en tête du bloc | Oui |
| 8 | « Saisissez 0 si un flux est nul » | Une période sans échéance vaut 0 calculé ; un poste compté non valorisé ou sans échéancier rend ses périodes (ou toutes) « Non évaluée » avec le motif | Oui |
| 9 | VAN avec motifs (cadre absent, flux incomplets, taux absent, hors plage) | Même VAN (même fonction `evaluerScenario`), mêmes motifs, plus le poste en cause | Oui |
| 10 | TRI par période avec motif (pas de changement de signe unique) | Même TRI, même motif | Oui |
| 11 | Effacer le scénario | « Retirer le scénario » (onglet Analyser) ; « Nouvelle étude » | Oui |
| 12 | États du bloc vide / saisi / évalué (data-etat) | Mêmes états sur le bloc Flux | Oui |
| 13 | Session temporaire, rien n'est enregistré | Les flux sont enregistrés avec la révision de l'étude ; une étude non enregistrée reste une session | Oui (élargi) |
| 14 | Outils d'analyse de projet (S03, `scenarios/OutilsAnalyseProjet.tsx`) qui affichent ce même bloc de session et le comparateur A/B | Inchangés : le composant est déplacé dans `economie/ScenarioEconomique.tsx`, seule la page Studio 06 ne l'affiche plus | Oui (conservé) |
| 15 | Recette `studio-s02-s03.mjs` (VAN 10 MAD, TRI 10 %, effacer) | Reprise sur le bloc Flux : même cas chiffré (-100 en période 0, 110 en période 1, taux 0 puis VAN -100 / 10, TRI 10 %) | Oui, recette migrée |

Point n° 6, accepté par le coordinateur (visa de la maquette ECO-L07, 21.12.2026 0 h 47) : un flux nu passe par un
poste forfaitaire justifié avec une seule échéance, conformément au §6.2 ; la fonction reste disponible.
