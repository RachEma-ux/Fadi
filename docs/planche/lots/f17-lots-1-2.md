# Famille F17 « Analyses » — lots 1 et 2 : étude solaire, série d'images, diagramme solaire 3D

Feuille de route : `analyses/familles/F17-Analyses/Feuille de Route - F17 Analyses (énergie, soleil, structure).md`
(dossier partagé du projet). Maquettes `f17-lot1a-etude-solaire.png`, `f17-lot1b-serie-images.png`,
`f17-lot2a-diagramme-3d.png` et `f17-lot2b-journee-choisie.png` validées par le maître d'ouvrage le 29 novembre 2026
(point 34, « Ok pour tout »), avec les recommandations du fil : 21 mars, 21 juin et 21 décembre par défaut ; un seul
.zip ; scène du même nom gardée ; diagramme centré au point de base ; journée choisie = date du champ Date des Ombres,
avec une case à cocher. Commandes dans la porte Site (Maj+T), lettres convenues avec F09 (règle 21a, aucune nouvelle
porte).

## Ce qui est livré

| Mission | Entrée | Où |
|---|---|---|
| M1 | Étude solaire : dates (trois proposées, d'autres au calendrier), heures De / À / Pas ; une scène par date et par heure depuis la vue courante, nommée « 21 juin, 13:00 », soleil (date, heure, année) et ombres gardés ; un seul pas d'annulation ; scène du même nom gardée, pas remplacée ; refus motivés (aucune date, heures inversées, pas nul, plus de 96 scènes) | `etude-solaire.ts` `planEtudeSolaire`, `heuresEtude`, `texteHeureEtude` ; panneau Ombres, section « Étude solaire » (`panneaux-f17.tsx`) |
| M1 | Série d'images : chaque scène a sa case dans le panneau Scènes (cochée par défaut) ; une image PNG par scène cochée, à la taille de la vue, rendue hors écran, avec un pied d'image (date, heure légale ou solaire avec fuseau et décalage, lieu, position, nord vrai, azimut et hauteur du soleil) ; un seul .zip, images nommées comme leurs scènes ; la vue retrouve sa caméra et son soleil, le modèle n'est pas modifié | `Planche.tsx` `exporterSerieSoleil`, `piedImage` ; `vue-planche.ts` `tailleVue` + `captureDefinition` ; `zip.ts` `ecrireZip` |
| M2 | Diagramme solaire 3D autour du point de base : courses du 21 juin, 21 mars, 21 décembre et de la journée choisie (pointillé bleu), lignes des heures toutes les 2 h, cercle d'horizon et points cardinaux calés sur le vrai nord, soleil du moment relié au centre ; rayon réglé en glissant la poignée bleue, par un clic ou dans Mesures (1 à 5 000 m) ; affichage seul | `etude-solaire.ts` `diagrammeSolaire3D` ; outil `pointage-diagramme-solaire` (`outils/pointage-l5.ts`, machine propre : appui, glisser, relâcher, clic, saisie) ; `vue-planche.ts` `poserDiagrammeSolaire` |
| M2 | Poser dans le modèle : un groupe d'arêtes « Diagramme solaire » sous la balise « Étude solaire » (créée une fois), en un pas ; refusé sans Emplacement, avec son motif | `poserDiagrammeSolaire`, `segmentsDiagramme` |
| M2 | Course solaire depuis un point (#530) : la date des Ombres devient une quatrième course (pointillé bleu), sauf si elle est l'une des trois dates ; case « Ajouter la date des Ombres » ; périodes masquées des courses dans le panneau Ombres | `soleil-l5.ts` `courseSolaire({ journee })` ; `panneaux-l5.tsx` `DiagrammeCourseSolaire` ; `SectionPeriodesMasquees` |

Rien n'est inventé : la position du soleil reste l'algorithme NOAA déjà en place (#530) ; sans Emplacement, le
diagramme suit la latitude du panneau Ombres et le nord du dessin, et le pied d'image dit « lieu non déclaré ».

## Règle d'or

Famille `emplacement`, quatre commandes, chacune avec son icône Tabler, sa barre (panneau Ombres ou Scènes) et un
raccourci en trois temps dans la porte Site :

| Commande | Icône | Raccourci | Panneau |
|---|---|---|---|
| `etude-solaire` — Créer les scènes | `calendar-time` | Ctrl+Maj+Espace, Maj+T, E | Ombres |
| `exporter-serie-soleil` — Exporter la série | `library-photo` | Ctrl+Maj+Espace, Maj+T, Maj+E | Scènes |
| `diagramme-solaire-3d` — Diagramme solaire 3D | `sunrise` | Ctrl+Maj+Espace, Maj+T, D | Ombres |
| `poser-diagramme-solaire` — Poser dans le modèle | `sun-high` | Ctrl+Maj+Espace, Maj+T, Maj+D | Ombres |

## Écarts déclarés par rapport aux maquettes

- « Poser dans le modèle » n'avait pas de raccourci sur la maquette ; la règle d'or en exige un : Maj+T, Maj+D, lettre
  que F09 réserve à F17.
- Les noms des images suivent le nom de la scène (« 21 juin, 13:00 » → `21-juin_13h00.png`) ; la maquette montrait
  l'année en plus (`21-juin-2026_13h00.png`), le nom de la scène ne la porte pas.
- La série applique la caméra, les ombres et le soleil de chaque scène, pas l'état mémorisé (balises, plans, objets
  masqués) : l'appliquer modifierait le modèle, que la série ne touche pas.
- Les champs De / À sont des champs d'heure du navigateur : leur écriture (9:00 ou 9:00 AM) suit la langue du système.

## Contrôles

- `packages/sandbox-planche-model` : `etude-solaire.test.ts` (plan, refus, 29 février, diagramme, cardinaux, journée
  choisie, pose et balise unique, quatrième course) ; `outils/altitudes-outils-l5.test.ts` (rayon par glisser,
  relâcher, Mesures, Échap) ; `registre-sandbox.test.ts` (icônes et raccourcis uniques).
- Recette `apps/web/e2e/planche-etude-solaire.mjs` (CI, tranche `planche`) : 46 contrôles, captures dans
  `atelier-captures/planche-etude-solaire`. La recette `planche-emplacement-soleil.mjs` reste verte (la date des Ombres
  y est le 21 juin : trois courses, comme avant).
