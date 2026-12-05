# Famille F17 « Analyses » — lot 5 : ombre ajoutée sur les voisins, avant et après projet

Feuille de route : `analyses/familles/F17-Analyses/Feuille de Route - F17 Analyses (énergie, soleil, structure).md`,
ligne 5 (mission M5). Exigence D6-F9a-020, transférée du lot C3 du cas 4 à F17 (décision 2 de Roch du 29.11). Fiche
source : `docs/planche/missions/f17-lot-05.md`. Maquettes `maquettes/f17-lot5/` du dossier partagé F17
(`f17-lot5a-designation.png`, `f17-lot5b-avant-apres.png`, `f17-lot5c-carte-difference.png`), validées par le
coordinateur sous délégation de Roch le 5 décembre 2026 (n° 103), avec les 13 recommandations du README.

## Ce qui est livré : modèle et calcul

Aucun second moteur : le calcul du lot 3 (`calculerEnsoleillement`, socle 0) tourne deux fois par date, sans puis avec
les maillages des objets du projet.

| Entrée | Où |
|---|---|
| Faces voisines désignées (faces, ou objets sans leurs faces tournées vers le bas) | `ombre-voisins.ts` `facesVoisins`, `objetDeFace` |
| Avant / après par période, ombre ajoutée par point (avant − après), par face (moyenne pondérée, max, aire d'ombre ajoutée) et pour l'ensemble | `calculerOmbreVoisins` (générateur), `ombreVoisins` |
| Refus motivés : `emplacement`, `voisins`, `projet`, `chevauchement`, `periodes`, refus du socle (pas, dates, heures, plafond de 2 000 points), plafond de 20 000 instants toutes dates ensemble | `preparerOmbreVoisins` |
| Hypothèses (celles du lot 3 et trois propres à l'avant / après), `conformite: "non-evaluee"` | `HYPOTHESES_OMBRE_VOISINS` |
| Légende de la carte de différence : cinq classes sur les seuls points qui perdent du soleil | `classesOmbreAjoutee` |
| Seuil d'heures par jour « après », saisi avec sa source (`comparerSeuil` du lot 3) | `comparerSeuilVoisins` |

Unités : heures sur la période et heures par jour (h/j), aires en m², angles en degrés.

## Interface

| Entrée | Où |
|---|---|
| Section « Ombre sur les voisins » du panneau Ombres, sous « Heures d'ensoleillement » : voisins et projet par « Prendre la sélection » / « Vider », pas de la grille, points sur le plafond, dates (20 mars, 21 juin, 21 décembre proposés, autres au calendrier), De / À / Pas, instants sur le plafond, « Calculer », avancement (date et passe) et « Annuler », refus motivés | `panneaux-f17.tsx` `SectionOmbreVoisins` ; `Planche.tsx` |
| Résultat : onglets des dates, tableau par face (orientation, aire, avant, après, ombre ajoutée en h/j, aire d'ombre ajoutée) et ensemble, date et projet, aires, ombre ajoutée la plus forte, choix de la carte (ombre ajoutée, avant, après), hypothèses, « Conformité : non évaluée », seuil et source, « Effacer la carte » | `SectionOmbreVoisins` |
| Sélection → voisins (faces, objets) et projet (objets de premier niveau) ; valeurs et couleurs de la carte | `ombre-voisins-ui.ts` |
| Calcul hors du fil principal : le travailleur du lot 3 reçoit `genre: "voisins"` ; avancement, annulation sans résultat partiel, résultat retiré si le modèle, l'Emplacement ou le nord changent | `ensoleillement.worker.ts`, `ensoleillement-hors-fil.ts` `calculerOmbreVoisinsHorsFil` |
| Carte dans la vue : un carré par point à la couleur de sa classe, gris neutre sans ombre ajoutée ; légende commune en surcouche (ligne « sans ombre ajoutée » pour la carte de différence ; même légende pour avant et après) ; objets du projet en arêtes ocre tiretées ; affichage seul | `vue-planche.ts` `poserAnalyseSolaire` (`contours`) ; `LegendeAnalyse` (`zero`) |

Règle d'or : famille `emplacement`, porte Site.

| Commande | Icône | Raccourci | Panneau |
|---|---|---|---|
| `ombre-voisins` — Calculer l'ombre sur les voisins | `building-community` | Ctrl+Maj+Espace, Maj+T, Maj+N | Ombres |

## Écarts déclarés par rapport aux maquettes

- Le pas de la grille est celui de la section « Heures d'ensoleillement » (une seule poignée, un seul champ Mesures) :
  la maquette ne montrait que la valeur. La poignée s'ancre sur les faces des heures d'ensoleillement, sinon sur les
  voisins.
- « autre date… » reprend le libellé de l'étude solaire (« + date du calendrier »), pour un seul texte dans le panneau.
- Le résultat montre en une colonne le contenu des panneaux des maquettes 5b et 5c (tableau, puis aires, carte, seuil).
- Les objets du projet sont tiretés aussi avant le calcul (la maquette 5a les montrait en trait plein) : une seule
  représentation du projet dans la vue. L'ocre est celui des courses solaires de mars, déjà en usage ; le gris neutre est
  celui des bordures du tableau.
- Pendant que le panneau Ombres est ouvert, la sélection désigne aussi les faces des heures d'ensoleillement (règle du
  lot 3, inchangée) : les deux grilles s'affichent ensemble.

## Contrôles

- `packages/sandbox-planche-model` : `ombre-voisins.test.ts` (8 tests), `registre-sandbox.test.ts`.
- `apps/web` : `ombre-voisins-ui.test.ts` (3 tests), `ensoleillement-hors-fil.test.ts`, `heures-ensoleillement-ui.test.ts`,
  `extension-site.test.ts` (unicité des raccourcis de la porte Site), pictogrammes régénérés, `plafonds.test.ts`.
- Recette `apps/web/e2e/planche-ombre-voisins.mjs` (CI, tranche `planche`, reprise par E2E_DEFAUT) ; non-régression
  `planche-heures-ensoleillement.mjs` et `interface-anglais.mjs`. **Non lancées en local au 5 décembre** : le verrou
  commun des recettes était tenu par le serveur PostgreSQL, qui en avait hérité au démarrage ; à lancer avant la PR.
- Suites vertes : paquet 2 383 tests, Sandbox web 645 tests ; `tsc` du paquet et de `apps/web` verts ; `vite build` vert.
