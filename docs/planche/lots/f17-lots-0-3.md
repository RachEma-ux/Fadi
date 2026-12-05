# Famille F17 « Analyses » — socle 0 et lot 3 : heures d'ensoleillement

Feuille de route : `analyses/familles/F17-Analyses/Feuille de Route - F17 Analyses (énergie, soleil, structure).md`
(dossier partagé du projet). Plan d'exécution intégral (4 décembre 2026) : « F17.0 : vérifier la preuve du socle. Le
documenter comme livré si code + recette le prouvent ; sinon le remettre en tête de F17 avant ses lots qui l'exigent. Ne
pas coder un second socle. »

## Vérification du socle 0 (4 décembre 2026)

Le socle n'était **pas livré** : sur main, ni grille de points sur les faces, ni période d'analyse, ni calcul hors du fil
principal pour le soleil ; #653 (lots 1 et 2) ne s'en sert pas. Seules existaient la palette et la légende de l'extension
Contexte et analyses (#534). Le socle est donc remis en tête de F17 et écrit **une seule fois** ici, comme module partagé
des lots 3 à 6 ; la palette de l'extension est reprise telle quelle (test d'égalité), pas réécrite autrement.

## Ce qui est livré : modèle et calcul

| Lot | Entrée | Où |
|---|---|---|
| 0 | Faces analysées de tout le modèle (niveaux composés, normale et aire dans le dessin) | `analyse-solaire.ts` `facesAnalyse` |
| 0 | Grille de points par face au pas choisi (0,1 à 20 m), trous exclus, petite face = un point ; plafond de 2 000 points, refus motivés (`faces`, `pas`, `trop`) | `grilleFace`, `grilleAnalyse` |
| 0 | Période : du / au (passage d'année), pas en jours pondéré par les jours représentés, de / à, pas en minutes, soleil au milieu du pas ; plafond de 20 000 instants ; refus (`dates`, `heures`, `pas`, `trop`) | `instantsPeriode` |
| 0 | Légende commune : palette des Couleurs d'analyse, cinq classes d'égale étendue | `PALETTE_ANALYSE`, `classesAnalyse`, `classeAnalyse` |
| 0 | Calcul hors du fil principal : avancement, « Annuler » sans résultat partiel, calcul direct sans travailleur (tests) ; le décalage légal passe en table de 366 jours | `apps/web/.../planche/ensoleillement-hors-fil.ts`, `ensoleillement.worker.ts` |
| 3 | Heures d'ensoleillement par point et par face (moyenne pondérée par l'aire, min, max), en heures par jour ; refus sans Emplacement | `ensoleillement.ts` `calculerEnsoleillement` (générateur), `ensoleillement` |
| 3 | Résultat calculé et comparaison séparés : `conformite: "non-evaluee"` sur tout résultat ; un seuil n'est comparé que saisi **avec sa source**, statut « comparaison au seuil saisi », jamais « conforme » ; aucun seuil fourni par Fadi | `comparerSeuil` |
| 3 | CSV : en-têtes (période, heure légale ou solaire, hypothèses, « Conformité : non évaluée »), une ligne par face, unité h/j | `csvEnsoleillement` |

## Vérification de l'analyse (consigne du plan)

- **Hypothèses** écrites dans chaque résultat et dans le CSV (`HYPOTHESES_ENSOLEILLEMENT`) : soleil NOAA sans
  réfraction ; masques = objets de la Planche, par tranches de 2° ; relief lointain et bâtiments non modélisés non
  évalués ; soleil au milieu du pas ; « ensoleillé » = au-dessus de l'horizon, devant la face, non masqué.
- **Références** : `positionSoleil` (NOAA, #530) ; durée du jour astronomique pour les cas témoins.
- **Unités** : heures par jour (h/j), aires en m², angles en degrés.
- **Résultats attendus** (tests) : toit plat le 21 juin = durée du jour calculée à la main (écart < 0,1 h) ; façade sud
  le 21 mars = 2·acos(tan δ / tan φ)/15 (± 0,15 h) ; façade nord en décembre = 0 ; cour au nord d'un mur haut le
  21 décembre = 0, sans le mur plusieurs heures.
- **Refus si données insuffisantes** : sans Emplacement, période ou grille invalides, plafonds dépassés.

## Correction apportée au calcul des masques (#530)

Le cas témoin de la cour a montré que `silhouetteMasques` sautait des tranches quand une longue arête passe près du
point (un mur vu de près) : le découpage uniforme de l'arête laissait des tranches vides ou réduites à une seule
hauteur. Le découpage suit désormais la distance au point (pas angulaire au plus d'un quart de tranche, et au plus
0,5 m). Les tests de la course solaire et de l'étude solaire restent verts.

## Interface (maquettes validées le 4 décembre 2026, n° 95)

Maquettes `maquettes/f17-lot0-3a-grille-periode.png` et `f17-lot0-3b-carte-heures.png` (dossier partagé F17), validées
par le coordinateur sous délégation totale (n° 95, 4 décembre 2026, 13 h 37).

| Entrée | Où |
|---|---|
| Section « Heures d'ensoleillement » du panneau Ombres : faces choisies (la sélection de la vue, Maj pour en ajouter ; une sélection vide garde les faces), pas de la grille, points sur le plafond, période (du, au, pas en jours ; de, à, pas en minutes ; heure légale ou solaire), jours calculés et instants, « Calculer », avancement et « Annuler », refus motivés | `panneaux-f17.tsx` `SectionHeuresEnsoleillement` ; `Planche.tsx` |
| Grille dans la vue (points bleus) et poignée du pas : outil `pointage-pas-grille` (glisser, clic, Mesures, Échap) | `outils/pointage-l5.ts` `MACHINE_PAS_GRILLE` ; `heures-ensoleillement-ui.ts` ; `vue-planche.ts` `poserAnalyseSolaire` |
| Carte des heures par jour (un carré par point, de l'aire qu'il représente, à la couleur de sa classe) et légende commune en surcouche, affichage seul | `vue-planche.ts` `poserAnalyseSolaire` ; `LegendeAnalyse` |
| Tableau par face (orientation, aire, moyenne, min, max en h/j), hypothèses, « Conformité : non évaluée », seuil saisi avec sa source, « Effacer la carte » | `SectionHeuresEnsoleillement` |
| CSV (noms d'interface des faces, séparateur décimal de la langue) | `exporterHeuresCsv` |

Règle d'or : famille `emplacement`, porte Site.

| Commande | Icône | Raccourci | Panneau |
|---|---|---|---|
| `heures-ensoleillement` — Calculer | `clock-hour-4` | Ctrl+Maj+Espace, Maj+T, Maj+H | Ombres |
| `exporter-ensoleillement-csv` — Exporter le CSV | `file-spreadsheet` | Ctrl+Maj+Espace, Maj+T, Maj+X | Ombres |

## Écarts déclarés par rapport aux maquettes

- Raccourcis : la maquette disait Maj+T, H et Maj+T, Maj+H ; H est pris depuis par la plateforme de l'extension Site (F09),
  relevé par son test de règle d'or au report de main du 4 décembre. Calculer passe à Maj+T, Maj+H (H comme heures) et
  l'export CSV à Maj+T, Maj+X, deux touches libres de la porte Site.
- L'outil de la poignée s'active en cliquant la valeur du pas dans le panneau (la maquette ne disait pas comment) ;
  Échap rend l'outil de sélection.
- Les faces sans objet sont nommées « face 1 », « face 2 »… (la maquette montrait « Façade sud », « Toiture » : Fadi ne
  devine pas l'usage d'une face) ; une face d'un groupe ou composant porte son nom (« Bâtiment, face 2 »).
- La légende est en bas à gauche de la vue, pour laisser libres les icônes des panneaux, à droite.
- Les heures De / À sont des listes d'heures pleines (0:00 à 24:00), pour permettre 24:00.

## Contrôles

- `packages/sandbox-planche-model` : `ensoleillement.test.ts` (13 tests), `registre-sandbox.test.ts` ; suite complète
  verte (2 241 tests).
- `apps/web` : `ensoleillement-hors-fil.test.ts`, `heures-ensoleillement-ui.test.ts` ; tests du Sandbox verts ;
  `npm run typecheck` et `npm run build` verts.
- Recette `apps/web/e2e/planche-heures-ensoleillement.mjs` (CI, tranche `planche`, reprise par E2E_DEFAUT) : 33
  contrôles verts en local. `planche-etude-solaire.mjs` et `interface-anglais.mjs` restent verts.
