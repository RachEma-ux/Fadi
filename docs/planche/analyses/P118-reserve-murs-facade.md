# P.118 · réserve : murs de façade non rentrés (DALLES-P118)

22 décembre 2026 · réserve documentée, adoptée par le coordinateur ; corpus `p118-native-model.json` inchangé (sha
`160c8566…`).

## Constat

- **Ce que dit la source.** La source d'architecture `projets/p118-architecture/P118-baies-et-murs.json` (21.12.2026,
  statut « estimé · choix de conception (non vérifié) ») donne la règle d'emprise : « murs de façade rentrés de 0,010 m
  vers l'intérieur (décalage d'implantation 5,15774 m au lieu de 5,14774 m) ; baies à position physique inchangée ;
  poteaux périphériques suivis ».
- **Ce qu'a fait DALLES-P118.** Le lot a recalé les dalles et `buildingFootprint` sur cette emprise de 671,908 m². Il n'a
  pas déplacé les 24 murs de façade (EXT-0 à EXT-3, six niveaux, axe déclaré, épaisseur 0,30 m), ni les 120 poteaux
  périphériques.
- **Conséquence.** L'axe de ces murs est à 0,140 m de la rive : leur parement sort de **0,010 m** hors de l'emprise. Ce
  n'est pas une convention d'axe, puisque le corpus et la source déclarent tous deux l'axe.

## Contrôle

`ecartsMursEmprise` (`packages/atelier-model/src/dalles-emprise.ts`), placé à côté d'`ecartsDallesEmprise`, compare le
parement de chaque mur extérieur à `site.emprise`.
- Seuil : `TOLERANCE_RIVE_EMPRISE`, soit 5 mm.
- L'écart est signalé, jamais corrigé.
- Sans emprise, ou pour un mur courbe, l'écart est « non évalué ».

Le témoin P.118 du test attend les 24 murs en écart, avec un débord de 0,010 m. Un mur au parement sur l'emprise sert
de témoin négatif. Le contrôle n'est pas raccordé aux collisions d'architecture : `collisions(P118)` reste vide, et
aucun golden ne change.

## Levée de la réserve

Le lot « Façade P.118 » appliquera la révision de la source en une fois : murs, poteaux, et baies avec leurs recalages.
Chaque baie déplacée y citera son motif tiré de la source. L'empreinte du corpus ne changera qu'une fois.
- **Préalables** : la fusion de DALLES-P118 et de LOD-S2, puis un plan visé par le coordinateur.
- **Au moment du lot** : le témoin passera à 24 murs conformes.
