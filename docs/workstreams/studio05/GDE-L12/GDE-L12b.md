# GDE-L12b · Diagramme GeoData publié dans Présenter › Vues

Base : PR #896 (`c0ca6516`). Maquette v2 visée le 22.12.2026, avec quatre corrections : légende, provenance et
préférences en sections pliées par défaut avec un résumé d'une ligne ; aucune légende sans diagramme ;
« Vérifié à l'ouverture ». Décisions : D1, la référence est un champ facultatif `diagramme` de la configuration de
l'étude, sans migration ; D2, le diagramme n'est lisible que par son auteur (relecture GeoData, motif `absent`).

## Ce que fait le lot

- Présenter › Vues lit `GET /geodata/api/diagrammes/publies?zoneId=` pour la zone d'étude retenue dans Cadrer et ne
  propose que les révisions publiées pour la révision retenue de la zone ; une forme inattendue est écartée, une panne
  est « indisponible », jamais une liste vide.
- Le diagramme choisi est rendu par l'entrée publique GeoData (D6) après relecture, en Plan 2D seulement, en lecture
  seule. Un diagramme indisponible affiche son motif et rien de lui.
- D6 reçoit une propriété facultative `legende` : la légende de GeoData et son nombre d'entrées sont rendus à l'appelant,
  qui la place dans une section pliée. Sans elle, le rendu de D6 est inchangé.
- La référence est gardée dans la configuration (`diagramme`, validé par `ReferenceDiagrammeEtudeSchema`). Sans choix,
  le champ est absent : une étude sans diagramme garde sa configuration identique, octet pour octet (témoins
  domain-model et recette). Le champ s'unit aux autres extensions de la configuration sans conflit de sens.
- La vue courante du Récit cite le diagramme choisi quand la vue est Plan 2D, avant la mesure et la zone.
- Aucun calcul, aucune écriture GeoData ; les 21 étapes du Parcours ne sont pas touchées.

## Preuves

- Tests : `diagramme-etude-client.test.ts`, `studio05-configuration.test.ts`, `src/lib/i18n/presenter-vues.test.ts`,
  `public/diagramme.test.ts` (imports de D6 mis à jour).
- Recette `apps/web/e2e/studio-gde.mjs` (partie 1), CI `complements`, reprise par E2E_DEFAUT : FR 1280 souris et
  EN 390 tactile. La légende n'y est pas affichée (composition de recette sans couche).

## Reste

- GDE-L12c : remise K5 au Portfolio (partie 2 de la recette).
