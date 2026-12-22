# État ASP-L07 — Trajectoires solaires et masques

Mis à jour : 2026-12-22 (UTC).

Les familles 09 « Trajectoires solaires » et 10 « Ombres et exposition » (indices 8 et 9) affichent `SoleilSite` au lieu de « Résultat indisponible ». Le calcul réutilise le modèle astronomique F17 de la Planche par le sous-chemin `@parcours/sandbox-planche-model/soleil`, sans code de calcul nouveau.

## Emplacement

- Site retenu dans le contexte de l’étude (`contexte.selection.site`, couple id et révision), lu par `lireSite` du client Sites, sans `useQuery`. La révision lue doit égaler la révision retenue, sinon « Révision du site modifiée : non évalué » et aucun calcul.
- Latitude et longitude du site en lecture seule, avec la source de la position et la mention « Hypothèse » le cas échéant. Sans position : « Position du site : non évalué ».
- Nord du modèle : affiché seulement s’il est renseigné sur le site. Sinon « Nord du modèle non renseigné : orientation dans le modèle non évaluée ». Aucune valeur par défaut, aucun résultat affiché ne dépend du nord.
- Sans contexte d’étude : saisie libre des coordonnées WGS 84, sans second sélecteur de sites.

## Calcul

- Date et heure civiles avec fuseau IANA (UTC par défaut). Une heure sautée ou répétée au changement d’heure est refusée explicitement.
- Méthode `f17-noaa/1`. Hauteur géométrique et azimut géographique à l’instant de début, puis six échantillons au milieu de chaque intervalle de dix minutes, en UTC.
- Famille 10 : durée d’exposition « Non évalué : aucun obstacle ni récepteur référencé » ; irradiation « Non évalué : aucune méthode énergétique ». Le noyau `courseSite` calcule la durée avec une silhouette référencée et complète (révisions obstacles, récepteur, repère vertical), mais aucune source qualifiée n’en fournit encore : l’interface n’en passe pas.

## Vérifications

- Vitest : `soleil.test.ts` (référence SPA à 0,05°, nord absent ou tourné, heure répétée et sautée, domaine, durée masquée, provenance), `SoleilSite.test.tsx`, `independance.test.ts` étendu, `soleil-l5.test.ts`.
- TypeScript strict de apps/web.
- Chromium : `apps/web/e2e/studio05-soleil.mjs` à 1 280 px et 390 px, réponses HTTP de recette ; aucune requête `/projects` ni `/studio05/api/studies`, aucune écriture, pas de débordement horizontal.

Aucune migration, aucune route d’API.

## Correctif du 22.12.2026 (maquette validée et relecture)

- Sections « Emplacement », « Date et heure », « Course du soleil », « Tableau sur une heure » et « Exposition » pliées par défaut, résumé d’une ligne.
- Curseurs jour de l’année et heure civile (pas de 10 min), Lecture/Pause, calcul en direct (plus de bouton Calculer), diagramme hauteur/azimut avec point à faire glisser ; contrôles désactivés et « Non évalué » sans emplacement.
- Relecture (P2) : aucun fuseau par défaut. Le modèle de site ne porte pas de fuseau : « Non évalué » tant qu’aucun fuseau IANA n’est saisi.
- Recette `apps/web/e2e/studio05-soleil.mjs` réécrite (1 280 et 390 px).
