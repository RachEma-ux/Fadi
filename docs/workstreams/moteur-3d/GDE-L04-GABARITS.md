# GDE-L04 · gabarits du diagramme, preuve L02 et témoins DB-3 (21.12.2026)

Pile GDE linéaire : L05-R3b → L05-R4 (points 1 et 2) → L04-R, R2, R3 → L05-R4 (point 3) → L04-R4 → raccord L05 →
L04b → L08 (+ L08-R4) → L09. Aucune migration propre à L04.

## Témoins

- Suite DB-3 `apps/api/src/routes/geodata-gde-gabarits-postgis.test.ts` (scénarios
  `geodata-gde-gabarits-postgis.scenarios.ts`, inscrite dans `DB3_PENDING_SUITES`), qui remplace l'ancienne recette
  `geodata-gde-gabarits-postgis.mjs` :
  - T07 Superposition enregistrée, publiée et relue ; zone polaire refusée « repere » sans persistance.
  - R3 `relirePreuve` : preuve L02 relue à l'écriture et à la lecture, `preuve_alteree` (422), brouillon analytique sans
    définition, dérive de la carte (409 `actualisation_requise`, cause `composition`) et de la zone (cause `zone`).
  - `preuves()` comparé à `VERSION_CONSULTABLE` (voir l'écart ci-dessous).
  - T07 topographie sur terrain synthétique (GDAL) : tuile d'altitude décodée par `pngjs` avec au moins un pixel non
    transparent, courbes servies ; COG altéré, absent, tronqué à 16 blocs, restauré, retiré. L04-R4 : second terrain
    candidat sans calcul d'empreinte à la liste, un seul client retenu au début du calcul, cache invalidé par le ctime à
    taille et mtime égaux, référence ou SHA-256 changés entre la lecture et la reprise refusés.

## Écart documenté : `preuves()` est plus strict que `VERSION_CONSULTABLE`

Une couche n'entre dans un diagramme que si la version est consultable par l'espace **et** :

- **consultation** déclarée `autorise` par la version elle-même, y compris pour une version privée de l'espace
  (`VERSION_CONSULTABLE` accepte toute version de l'espace, quel que soit ce droit) ;
- **stockage** déclaré `autorise` (le diagramme enregistre une révision) ;
- **tuiles** déclarées `autorise` (le plan et l'aperçu servent les géométries) ;
- la source commune n'est **pas inscrite au registre des prix**, même active et revue (`VERSION_SOURCE_PRIX_AUTORISEE`
  l'admet en consultation).

Sinon la couche est « indisponible » (404, existence non révélée). Le témoin couvre 24 versions (espace commun, propre,
étranger × consultation × qualification × état, sources provisoires admises ou non), stockage puis tuiles refusés dans
l'espace privé et en source commune, et une source du registre des prix active : chacun de ces derniers cas est vérifié
consultable puis refusé par le diagramme. Contrôle commun : `apps/api/src/lib/geodata/controle-couche-plan.ts`.
