# LOD-0 · Q15 — Niveau Planche, témoin P.118

Ligne « Niveau », colonne « Planche » de la [matrice LOD-0](LOD-0-MATRICE.md). Écrit sur main `465f026c`, repris le 22.12.2026
sur le groupe B (`43eebe56`).

## Témoin

Les six niveaux de P.118 (corpus `p118-demo-v819`). La Planche ne lit pas le jeu natif : le témoin est l'IFC réel que
l'Atelier exporte depuis `apps/api/src/data/examples/p118-native-model.json` (6 IfcBuildingStorey, objets rattachés par
IfcRelContainedInSpatialStructure), importé par le dialogue « Import IFC structuré » de la Planche.

## Ce que le lot change

- Un niveau importé garde l'étage IFC d'origine : `Niveau.ifc = { globalId, hauteur? }`. Le document refuse un GlobalId
  mal formé, une provenance hors liste ou une clé inconnue. Un second import du même fichier ne duplique aucun GlobalId.
- L'export IFC de la Planche réutilise ce GlobalId quand un seul niveau le porte. Un niveau créé dans la Planche, ou un
  document ancien sans ce champ, garde le GlobalId dérivé de son identifiant, comme avant.
- Reprise du 22.12 : un seul calcul du GlobalId d'étage (`globalIdsNiveaux`, `echanges-ifc.ts`) sert à l'export et aux
  relectures de qualification (LOD-P1 à P8). Réimporter l'export d'une Planche ne donne jamais deux étages de même
  identité. Les essais P.118 constatent maintenant le GlobalId des six étages gardé au réexport (il était
  perdu). LOD-P4 garde « identité non conservée » : il exige aussi le même identifiant interne de niveau, attribué à neuf
  à chaque import.
- Un IfcBuildingStorey ne porte pas de hauteur. La hauteur importée est marquée « déduite » (écart à l'étage suivant) ou
  « non évaluée » (dernier étage, la valeur n'est qu'une hauteur de dessin). Le panneau Niveaux l'affiche à côté de la
  valeur, dans le tableau et sous la saisie. Modifier la hauteur la rend déclarée ; l'étage d'origine reste.

## Critères par niveau

Comparaison par identifiant seulement (GlobalId d'étage et d'objet), jamais par nom ni par position :
source IFC → niveau de la Planche (import, enregistrement serveur, réouverture) → IFC exporté par la Planche, relu.

| Critère | Prouvé si | Sinon |
| --- | --- | --- |
| Identité | un seul niveau porte le GlobalId de l'étage dans chaque document relu, avec le même identifiant de niveau, et l'IFC exporté a un seul étage de ce GlobalId | refusé, motif nommé |
| Élévation | même altitude (à 1e-6 m) dans la source, chaque document et l'export | refusé, valeurs citées |
| Nom | même nom dans la source, chaque document et l'export | refusé, noms cités |
| Objets | mêmes GlobalId d'objets contenus dans la source, rattachés dans chaque document, contenus dans l'export | refusé, écarts comptés |
| Hauteur | jamais par un IFC | « déduite » ou « non évaluée » |

## Résultat de la chaîne pure (locale, non qualifiante)

`NODE_OPTIONS=--import=tsx node apps/web/e2e/q15-preuves-p118.mjs` : import dans une Planche vide, enregistrement simulé
par relecture JSON du document, export, relecture. 6 étages source, 1 421 objets.

| Niveau | Élévation | Objets | Identité, nom | Hauteur |
| --- | --- | --- | --- | --- |
| Sous-sol technique | −3,20 m | 141 | prouvés | déduite (3,20 m) |
| RDC | ±0,00 m | 243 | prouvés | déduite (3,20 m) |
| Mezzanine | +3,20 m | 244 | prouvés | déduite (3,20 m) |
| R+1 · Formation | +6,40 m | 284 | prouvés | déduite (3,40 m) |
| R+2 · Bureaux | +9,80 m | 318 | prouvés | déduite (3,40 m) |
| R+3 · Direction | +13,20 m | 191 | prouvés | non évaluée |

## Recette

`apps/web/e2e/q15-planche-niveaux-p118.mjs`, en CI (tranche `planche-suite`), reprise par E2E_DEFAUT. Elle fait le
parcours réel : Planche vide du compte, import par le dialogue, enregistrement relu sur le serveur, page rechargée,
provenance des hauteurs au panneau, export Maj+U relu, verdicts par niveau (`verdicts.json`).

Le dessin de P.118 en entier (8,5 Mio) dépasse la borne d'enregistrement du serveur (8 Mo). La recette laisse donc hors
de son témoin les 870 solides libres : 586 objets sur les six étages. Les 1 421 objets restent couverts par la chaîne pure
et par l'essai LOD-P4. À élargir quand la borne sera relevée.

Statut : recette verte en local le 22.12.2026 (sans valeur de qualification) ; **non constatée** en CI tant qu'elle n'a pas
tourné sur le SHA intégré. La matrice LOD-0 garde « Non évalué » pour P.118 · Planche jusqu'à ce constat. Hors lot :
Q01–Q14, LOD-1, chiffrage, F11.4.
