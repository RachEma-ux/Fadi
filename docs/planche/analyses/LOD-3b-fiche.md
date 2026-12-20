# LOD-3b · Rapport IFC par représentation

**But.** En export Atelier, compter par couple classe métier / représentation. Une dalle plate avec trou et une dalle inclinée restent deux IfcSlab dans le STEP, et apparaissent en deux lignes distinctes dans le rapport. Pour les toitures, séparer les corps extrudés des corps tessellés sans changer les agrégats IFC. Visibilité, géométrie, import et format du fichier restent inchangés. Base : `45ac0fe8ecdd142a9aa19a5345f32c5e5b8ab4d7`. [Mandat LOD-3b](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7479071303).

**Contrat.** Le champ Atelier se nomme `rapport.classes` ; `lignes` est la table interne de l’exporteur. Ni nouveau champ ni changement de valeur. Effectifs source et cible additionnés par classe identiques à ceux d’avant ; avertissements toujours dédupliqués dans leur ligne. Le rapport d’import, les rapports Studio et les rapports de la Planche ne passent pas par ce comptage.

## Lecteurs, effet et contrôle

| Lecteur | Effet du changement | Contrôle |
| --- | --- | --- |
| `Echanges.tsx`, export et dialogue Atelier | Les colonnes existantes affichent déjà les deux représentations. La clé React actuelle est la classe seule : double clé dans un export mixte. | Clé couple classe/représentation côté export uniquement, visée le 7 décembre, et limitée à `Echanges.tsx:357`. Aucun changement de libellé ou du rendu nominal. [Signalement](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7479307693). |
| `AtelierNouveau.tsx` et état `RapportAffiche` | Transportent le rapport entier au dialogue ; pas d’hypothèse sur le nombre de lignes. | Garder le contrat. |
| `apps/api/src/lib/atelier-documents.ts`, `routes/atelier-commands.ts` | Les exports concernés ne lisent que `contenu`. Le rapport d’import est produit séparément. Le client web somme les objets importés ; l’API et ses assertions d’import ne changent pas. | Vérifier les octets STEP et rejouer les tests d’échanges existants. |
| `apps/api/test-corpus/ifc/generer.ts`, `valider.py` | Le petit rapport JSON peut détailler les groupes ; la référence `petit.attendu.ifc`, les fichiers IFC et les effectifs attendus ne doivent pas changer. La recherche IfcWall de P.118 vise uniquement le rapport d’import. | Générer avant/après ; comparer les trois STEP et les effectifs, contrôler la référence inchangée ; exécuter IfcOpenShell si disponible. |
| Tests Atelier `echanges.test.ts`, `batiment-p2`, `p2-7-documentation`, ontologies et solides | Assertions sur la présence d’une classe, sa représentation dans un cas homogène ou les effectifs d’import. Aucun test existant ne doit être assoupli. | Nouveaux témoins mixtes, puis suite complète si le banc réunit tous ses fichiers et peut démarrer ses workers. |

- [x] [Fiche et ligne de dialogue visées](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7480160165).
- [ ] Isoler le changement dans `compter` et un commit logique distinct ; garder les témoins LOD-3 autonomes.
- [ ] Vérifier deux lignes et les sommes dalle/toiture dans les témoins mixtes, avec l’avertissement de repli sur la bonne représentation.
- [ ] Confirmer le diff STEP et des effectifs vide, corpus petit conforme au fichier versionné.
- [ ] Exécuter typecheck, tests, vérifications de périmètre et relever les limites exactes.
- [ ] Remettre à Claude pour revue croisée, avec les signatures des fichiers.
- [ ] Ne constater PR, fusion et préprod qu’avec preuves distinctes.

**Risque.** Un lecteur qui suppose une ligne par classe peut n’afficher que le premier groupe, ou produire des clés ambiguës. Ne pas traiter le défaut côté écriture IFC ni la sérialisation en changeant le contenu produit.
