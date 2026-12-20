# LOD-3 · Qualification des exports IFC Atelier

Mandat : [LOD-3 dans #692](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7478678740). Base lue : `45ac0fe8ecdd142a9aa19a5345f32c5e5b8ab4d7`. Lot léger de **tests et documentation seulement**. Pas de changement de l’exporteur `ifc.ts`, pas de commande, pas de modification du produit Atelier, de Planche ou de Studio, et pas d’IfcStairFlight. Maquette sans objet. Échéances Zurich : fiche 11 h 45, patch 14 h.

**Fichiers réservés :** `packages/atelier-model/src/echanges/ifc-classes-atelier.test.ts`, `docs/atelier/matrice-echanges.md` et cette fiche. Construire des cas synthétiques via `appliquerLot` et les commandes `niveau.creer`, `dalle.creer`, `toiture.creer`, `escalier.creer`. Relire les entités et références STEP par identité, pas par un simple mot détecté dans tout l’export.

- [ ] Fiche visée et base du patch actualisée.
- [ ] **Dalle** : deux dalles du même export, une plate avec trou et une inclinée. Chacune a sa propre `IfcSlab .FLOOR.` ; rattacher au bon corps `SweptSolid` avec profil à vides ou `Tessellation`. Deux exports isolés vérifient chacun une ligne de rapport de la représentation attendue, effectif 1.
- [ ] **Toiture** : plate, monopente, bipente et bipente sans pente renseignée. Résoudre `IfcRelAggregates` de chaque `IfcRoof` vers son `IfcSlab .ROOF.`, types FLAT/SHED/GABLE, et résoudre les corps. Le cas sans pente reste identifié par son type déclaré, mais émis avec corps plat et mention « pente non renseignée : écrite plate ». Vérifier les corps dans le STEP mixte et les lignes du rapport par représentation avec effectif 1 dans deux exports isolés.
- [ ] **Escalier** : comparer deux cas synthétiques, avec valeurs renseignées et sans. Résoudre `IfcStair .NOTDEFINED.` et le corps tessellé quand calculable, puis les propriétés réellement rattachées par `IfcRelDefinesByProperties`. Marches et contremarches doivent être exactes quand fournies ; aucune propriété inventée quand absentes. Si la géométrie sans compte n’est pas calculable, constater la limite plutôt que forcer un corps. Pas de passage par la recette d’échelle.
- [ ] Documenter uniquement la dalle inclinée et le repli déclaré de la bipente sans pente dans la matrice d’échanges. Ne changer aucun C/T/O.
- [ ] Exécuter test ciblé, `npm test -w packages/atelier-model`, typecheck, build applicables, frontières et `git diff --check` sur le SHA exact. Consigner réussite et limites séparément ; corpus IfcOpenShell et revue croisée à la suite.
- [ ] Après FEU VERT, suivre PR/fusion, main verte, journal préprod et mémoire datée avec Claude.

**Risque :** des tests par recherche globale pourraient attribuer à un toit la représentation d’un autre objet ou faire passer une échelle pour l’escalier ciblé. Un écart reproductible sera signalé « Dot · PROBLÈME LOD-3 » avec témoin et preuve ; ce lot ne corrige pas l’exporteur.
