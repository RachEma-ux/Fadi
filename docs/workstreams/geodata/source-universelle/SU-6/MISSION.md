# SU-6 — Champs environnementaux, niveau scientifique E0–E3 et récit analytique : mission

Programme GeoData « Source universelle » (Issue parapluie [#687](https://github.com/RachEma-ux/Fadi/issues/687), étape P6
« Analytical Data Storytelling » et « Dynamic Environmental Visualization »). Branche `claude/geodata-su6-champs-recit`,
partie de `main`.

## Concept

Un champ environnemental (température, ensoleillement, bruit, vent…) se montre comme une couche de GeoData versionnée,
rattachée à un résultat analytique prouvé (entrées versionnées, droits, méthode, rapport qualité). Le rendu dit toujours
**à quel niveau scientifique** il se place, et un récit analytique enchaîne des étapes qui citent des couches et des
résultats par leur révision, sans inventer de chiffre. Le Geospatial Diagram Engine (#682, spécification
`docs/workstreams/moteur-3d/GEOSPATIAL-DIAGRAM-ENGINE.md`) reste le moteur de diagrammes : SU-6 lui fournit des contrats
purs, il ne crée ni second modèle cartographique ni second moteur.

## Mandat

1. **SU-6a — contrats purs** (`packages/geodata-model/src/champs-recit.ts`) : niveau E0–E3 déduit de la preuve, couches de
   champs scalaires et vectoriels versionnées (repère explicite, pas de temps ordonnés, grilles identiques), échantillonnage
   spatial et temporel sans extrapolation ni zéro de substitution, récit analytique évalué contre les révisions disponibles.
2. **SU-6b — base et API** : tables `geodata_champs_*` chargées par la chaîne d'import depuis des versions qualifiées
   seulement (D-GD-29), lecture `GET /geodata/api/champs`, récits enregistrés par compte, révision figée.
3. **SU-6c — rendu** : couche de champ dans la carte GeoData (MapLibre, palette Colorgram appliquée), mention du niveau,
   légende chiffrée seulement à partir de E1, animation temporelle et particules de vent seulement à partir de E2 ; repli
   sans WebGL ; FR + `en.json`.
4. Tests, documentation de lot et sections SU-6 de `STATUS.md` / `HANDOFF.md` dans chaque PR.

Aucune donnée réelle n'est livrée par SU-6 : un champ n'existe que si une version qualifiée le fournit ; sinon la famille
reste « indisponible ».
