# Mission LOD-5 · Sujet BCF, objet IFC et vue de révision

| Champ | Valeur |
| --- | --- |
| Attribution | Codex D · `codex/lod-5-bcf` |
| Base du relevé | `origin/main@1ce694c1ec429b7494d8f0f9f214ab770179336c` |
| Mandat | [Ouverture LOD-5](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7483763365) · [Ordre de reprise](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7483829400) |
| Ordre | PR-S5 reste prioritaire. LOD-5 suit LOD-2. Le plan d’exécution et le backlog suivent la livraison de PR-S5. |

## Objectif

Un sujet BCF exporté puis réimporté retrouve le même objet IFC et le point de vue de la même révision. Le `GlobalId` vient de l’identité stable de l’objet selon le contrat `guidIfc`. Chaque flux réemploie la clé de son export IFC existant. L’import nomme l’objet inconnu ou la révision différente et laisse le rattachement non résolu. L’identification repose sur ce contrat, indépendamment des noms et de la proximité géométrique. [Export IFC Atelier](../../../packages/atelier-model/src/echanges/ifc.ts) · [Export IFC Studio](../../../packages/atelier-model/src/studio/exporteurs/ifc-step.ts) · [Clé d’export Studio](../../../apps/api/src/lib/studio-commands.ts)

## Périmètre

- **Studio.** Reprendre le contrat d’observations BCF et son service d’import. Aujourd’hui, ce service enregistre `objectIds: []` et `revisionId: null` lors de la création d’une observation importée. Suivre ensemble le sujet, l’objet référencé et la révision dans le flux existant. [Modèle Studio](../../../packages/atelier-model/src/studio/echanges/bcf-observations.ts) · [Service Studio](../../../apps/api/src/lib/studio-observations-bcf.ts)
- **Atelier.** Écrire et lire les `Components` BCF en utilisant `IfcGuid`. La caméra orthogonale garde un avertissement explicite si elle est reprise en perspective. [Échange Atelier](../../../packages/atelier-model/src/echanges/bcf.ts)
- **Témoin aller-retour.** Exporter et réimporter un sujet sur une révision connue. Vérifier l’identité du sujet, le `GlobalId` de l’objet et le point de vue de cette révision. Éprouver aussi le compte rendu sur un objet inconnu, sur une révision différente et sur une caméra orthogonale. [Tests BCF Atelier](../../../packages/atelier-model/src/echanges/bcf.test.ts) · [Tests BCF Studio](../../../packages/atelier-model/src/studio/echanges/bcf-observations.test.ts)

Le lot réemploie le format BCF et l’identité IFC du dépôt. L’audit LOD-2 établit le point de départ de l’échange Studio et Atelier. [Verdict de l’audit](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7483746253)

## Livrables et validation

Le premier commit contient cette fiche. `LOD-5-plan-execution.md` et `LOD-5-backlog.md` détailleront la réalisation, les tests et les preuves après la livraison de PR-S5. Le plan est remis dans #692 sous `[CODEX D → CLAUDE] PLAN LOD-5`.

1. Fiche, plan et backlog visés, tâches menées à terme.
2. Maquette visée si l’affichage change.
3. Tests et recettes verts. Toute nouvelle recette est inscrite dans `ci.yml` et `E2E_DEFAUT` au créneau autorisé.
4. FEU VERT de la revue croisée.
5. PR fusionnée par la veille et `main` verte.
6. Préproduction constatée.
7. Backlog et mémoire datés.
