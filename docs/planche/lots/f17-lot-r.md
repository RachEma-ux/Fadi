# Famille F17 « Analyses » — lot R : recette de la course solaire et des masques (#530)

Recette contre l'extension 5 (course du soleil sur l'année, masques depuis un point ; `Mission.md` ligne 23). La fiche
de la recette, avec les sources de chaque exigence, est `docs/planche/missions/f17-lot-r.md`. Les maquettes
`analyses/familles/F17-Analyses/maquettes/f17-lotR/` (a, b, c) ont été validées le 5 décembre 2026 par le
coordinateur, par délégation du maître d'ouvrage (validation 106). Toutes les recommandations ont été retenues : la
ligne d'exactitude, le refus sans Emplacement (maquette b), le bouton grisé avec son motif, les recettes mises à jour
et le décalage horaire lu à chaque pas.

## Ce qui est livré

| Point | Entrée | Où |
|---|---|---|
| 1 | Sous le diagramme de la course, une ligne en plus : « Exactitude : soleil NOAA, hauteur géométrique sans réfraction ; masques par tranches de 2° d'azimut, courses au pas de 10 min. » (FR et EN) | `panneaux-l5.tsx` `DiagrammeCourseSolaire` (`data-planche-course-exactitude`) ; message `planche.l5.course.exactitude` |
| 2 | Sans Emplacement, la course solaire est refusée avec son motif, au pied de la vue : « Déclarez d'abord l'Emplacement : la course solaire en dépend (aucune latitude devinée). » L'outil n'est pas choisi et rien n'est calculé. Un clic resté en attente est refusé lui aussi. | `commandes-objets.ts` `disponibiliteSoleil` ; `Planche.tsx` `executerSoleil`, `surPointObserveRef` ; message `planche.f17.course.refus.emplacement` |
| 3 | Dans Ombres, sans Emplacement, le bouton de la course est grisé et son motif apparaît dans l'infobulle. Le message « Course solaire : déclarez d'abord l'Emplacement (latitude, longitude, vrai nord et fuseau viennent du Site de projet). » s'affiche sous la section | `Planche.tsx` (`data-planche-course-refus`, style existant `planche-f17-refus`) ; message `planche.f17.course.refus.panneau` |
| 5 | Le décalage du fuseau est lu à l'heure de chaque pas de la course, et non plus une fois à midi | `soleil-l5.ts` `courseSolaire({ decalage(mois, jour, heure) })` ; `Planche.tsx` passe l'heure à `decalageLegal` |

Le point 4 (recettes mises à jour) est décrit sous « Contrôles ».

Écart déclaré par rapport à la maquette b : le texte « Comme les Heures d'ensoleillement (lot 3) et « Poser dans le
modèle » (lot 2) : refus avec son motif, rien n'est calculé. », ainsi que la légende placée dans la vue, étaient des
annotations de maquette. Ils ne sont pas repris dans l'interface : les numéros de lot n'y apparaissent jamais.

Effet réel du point 5 : avec les fuseaux qui changent d'heure la nuit (Europe centrale : à 2 h en mars, à 3 h en
octobre), seules les heures de nuit qui précèdent le changement étaient décalées. Le soleil est alors sous l'horizon,
donc le diagramme ne change pas. La correction sert les fuseaux qui changent d'heure dans la journée. Le diagramme 3D
du lot 2 lit toujours le décalage à midi (`Planche.tsx`, `diagrammeSolaire3D`) : ce n'est pas dans le périmètre de la
validation 106.

Aucune commande, aucun raccourci, aucun panneau, aucune couleur nouveaux. La commande reste `course-solaire`
(Ctrl+Maj+Espace, Maj+T, S).

## Contrôles

- Modèle : `soleil-recette-r.test.ts` (11 tests, dont le décalage demandé à chaque pas le dernier dimanche de mars).
  Le paquet passe en entier (2 386 tests).
- Web : `heures-ensoleillement-ui.test.ts` (refus sans Emplacement, autorisé avec, en consultation aussi) ;
  `fuseaux.test.ts` (Zurich, 29 mars et 25 octobre 2026 : décalage avant et après le changement). Le dossier `sandbox`
  passe en entier (637 tests).
- Recettes (point 4) : `planche-emplacement-soleil.mjs` contrôle d'abord le refus sans Emplacement (pied de la vue,
  bouton grisé, motif dans Ombres), puis déclare l'Emplacement avant la course, ce qu'il faisait déjà ; il contrôle
  aussi le bouton actif, l'absence de refus et la ligne d'exactitude. `planche-etude-solaire.mjs` déclarait déjà
  l'Emplacement avant la course ; il contrôle en plus l'absence de refus et la ligne d'exactitude. Aucune autre
  recette ne lance la course : `planche-ifc.mjs` ne fait que lister la porte Site.
- Le raccourci refusé suit la règle commune des raccourcis refusés : il affiche le motif au pied de la vue et n'ouvre
  aucun panneau. Le bouton grisé et le motif se voient quand on ouvre Ombres, comme sur la maquette b.
- Recettes lancées en local le 5 décembre 2026, sous verrou, après une nouvelle construction :
  `planche-emplacement-soleil` (41 contrôles), `planche-etude-solaire` (48), `planche-heures-ensoleillement` (35) et
  `interface-anglais` (7 ; 0,27 % de textes restés en français, sous le seuil de 2 %) sont toutes vertes. Comme la copie
  est sous un dossier `.claude/`, le serveur ne servait pas le dist du web, qu'il refuse sur un chemin contenant un
  segment commençant par un point : `WEB_DIST` pointe donc vers un lien sans point.
