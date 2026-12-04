# Famille F17 « Analyses » — socle 0 et lot 3 : heures d'ensoleillement (modèle et calcul hors du fil principal)

Feuille de route : `analyses/familles/F17-Analyses/Feuille de Route - F17 Analyses (énergie, soleil, structure).md`
(dossier partagé du projet). Plan d'exécution intégral (4 décembre 2026) : « F17.0 : vérifier la preuve du socle. Le
documenter comme livré si code + recette le prouvent ; sinon le remettre en tête de F17 avant ses lots qui l'exigent. Ne
pas coder un second socle. »

## Vérification du socle 0 (4 décembre 2026)

Le socle n'était **pas livré** : sur main, ni grille de points sur les faces, ni période d'analyse, ni calcul hors du fil
principal pour le soleil ; #653 (lots 1 et 2) ne s'en sert pas. Seules existaient la palette et la légende de l'extension
Contexte et analyses (#534). Le socle est donc remis en tête de F17 et écrit **une seule fois** ici, comme module partagé
des lots 3 à 6 ; la palette de l'extension est reprise telle quelle (test d'égalité), pas réécrite autrement.

## Ce qui est livré dans cette branche (sans interface)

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

## Ce qui attend la validation des maquettes

`maquettes/f17-lot0-3a-grille-periode.png` et `f17-lot0-3b-carte-heures.png` (dossier partagé F17) : section « Heures
d'ensoleillement » du panneau Ombres, pas réglé dans la vue, carte et légende, tableau par face, CSV. Commandes
proposées : `heures-ensoleillement` (Ctrl+Maj+Espace, Maj+T, H) et `exporter-ensoleillement-csv` (Maj+T, Maj+H). Aucune
interface n'est codée avant l'accord.

## Contrôles

- `packages/sandbox-planche-model` : `ensoleillement.test.ts` (13 tests) ; suite complète verte (2 241 tests).
- `apps/web` : `ensoleillement-hors-fil.test.ts` (3 tests) ; vérification des types du web et du modèle verte.
- Non lancé localement : la vérification des types de `apps/api` échoue sur `@aws-sdk/client-s3` absent des modules
  installés du conteneur (sans lien avec cette branche) ; la CI fera foi.
