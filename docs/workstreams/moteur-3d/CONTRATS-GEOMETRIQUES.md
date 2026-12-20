# Contrats géométriques des services paramétriques (voie A, préalable du lot A14)

| Référence | Valeur |
|---|---|
| Identifiant | `CG` (contrats CG-1 à CG-9) |
| Version | **1.0**, 20 décembre 2026 |
| Statut | **Adopté (coordinateur, 20.12.2026, 22 h 34, heure suisse)**, par délégation du maître d'ouvrage, comme ADR-COMPUTE-01. Décisions D1 à D6 tranchées (§11) |
| Demande | Maître d'ouvrage, 20 décembre 2026, 22 h 31 (heure suisse) : « La spécification des contrats géométriques doit être ajoutée de suite » |
| Bloquant levé | Lot A14 « Extension 11 : services paramétriques », colonne « Bloquant » = « Contrats géométriques » ([plan V1, §2](../../../analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md)) |
| Base relue | `main@465f026c` ; branche F18 `claude/project-thread-1sgn9b-f18r-f236@bd087866` (non fusionnée, voir D6) |
| Nature | Document seul. Aucun type, fichier de code, table ni route n'est créé par cette version (D1) |

## 0. Portée et règle de lecture

Un **contrat géométrique** est l'accord écrit entre un **producteur** de géométrie paramétrique (schéma F18, paquet métier,
script borné) et l'**hôte** qui l'appelle et engage le résultat dans le modèle. Il dit ce qui entre, ce qui sort, dans quel
repère et quelle unité, avec quelle tolérance, comment le résultat se reproduit, quand il est refusé et qui l'écrit.

Ce document ne crée pas de nouvelle règle de fond : il **rassemble** des règles déjà décidées ou déjà tenues par le code, et
il les cite. Chaque règle porte sa source entre crochets. Ce qui n'a pas de source est listé au §11 comme décision, jamais
écrit comme règle.

Sources abrégées :

| Abréviation | Document ou code |
|---|---|
| [V3] | Concept *3D Engine et Compute Engine V3* (`analyses/concepts/`, copie au dépôt [`3D-ENGINE-ET-COMPUTE-ENGINE.md`](3D-ENGINE-ET-COMPUTE-ENGINE.md)) |
| [PLAN] | [Plan exhaustif d'implémentation V1](../../../analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md), §2 |
| [M3D-01], [M3D-02] | [ADR-MOTEUR3D-01](../../continuity/decisions/ADR-MOTEUR3D-01.md), [ADR-MOTEUR3D-02](../../continuity/decisions/ADR-MOTEUR3D-02.md) |
| [CE-01] | [ADR-COMPUTE-01](../../continuity/decisions/ADR-COMPUTE-01.md) |
| [CLE] | [`apps/web/src/lib/calcul/cle-calcul.ts`](../../../apps/web/src/lib/calcul/cle-calcul.ts) |
| [ORD] | [`apps/web/src/lib/calcul/ordonnanceur.ts`](../../../apps/web/src/lib/calcul/ordonnanceur.ts), l. 96-107 (`ResultatNonEngage`, `engagerApresVerification`) |
| [VEC] | [`packages/sandbox-planche-model/src/vecteur.ts`](../../../packages/sandbox-planche-model/src/vecteur.ts), l. 1-10 |
| [REP] | [`packages/sandbox-planche-model/src/reperes.ts`](../../../packages/sandbox-planche-model/src/reperes.ts), l. 1-30 |
| [VAR] | [`packages/sandbox-planche-model/src/variation.ts`](../../../packages/sandbox-planche-model/src/variation.ts), l. 1-12, 47-52 |
| [ENT] | [`packages/domain-model/src/entities.ts`](../../../packages/domain-model/src/entities.ts), l. 34-65 (repères `cadastral`, `geographic`, `local`) |
| [LOTS] | [`apps/web/src/lib/moteur-3d/lots.ts`](../../../apps/web/src/lib/moteur-3d/lots.ts), l. 13-19 (`MaillageGenerique`) |
| [SCH] | `schema-parametrique.ts` @bd087866 ([lien](https://github.com/RachEma-ux/Fadi/blob/bd087866a0f8af1860f60db9b147b14270d96ba4/packages/sandbox-planche-model/src/schema-parametrique.ts)) |
| [PORTS] | `schema-parametrique-ports.ts` et `schema-parametrique-catalogue.ts` @bd087866 ([ports](https://github.com/RachEma-ux/Fadi/blob/bd087866a0f8af1860f60db9b147b14270d96ba4/packages/sandbox-planche-model/src/schema-parametrique-ports.ts), [catalogue](https://github.com/RachEma-ux/Fadi/blob/bd087866a0f8af1860f60db9b147b14270d96ba4/packages/sandbox-planche-model/src/schema-parametrique-catalogue.ts)) |
| [POSE] | `schema-parametrique-planche.ts` @bd087866, l. 23-50 ([lien](https://github.com/RachEma-ux/Fadi/blob/bd087866a0f8af1860f60db9b147b14270d96ba4/packages/sandbox-planche-model/src/schema-parametrique-planche.ts#L23-L50)) |
| [SITE] | `site-calc.ts` @bd087866 ([lien](https://github.com/RachEma-ux/Fadi/blob/bd087866a0f8af1860f60db9b147b14270d96ba4/packages/sandbox-planche-model/src/site-calc.ts)) |
| [F18.6] | `docs/sandbox/schema-parametrique-editeur.md` @bd087866 ([lien](https://github.com/RachEma-ux/Fadi/blob/bd087866a0f8af1860f60db9b147b14270d96ba4/docs/sandbox/schema-parametrique-editeur.md)) |
| [A14] | Fiche `analyses/missions/voie-a-lot-14-mission.md` @bd087866 ([lien](https://github.com/RachEma-ux/Fadi/blob/bd087866a0f8af1860f60db9b147b14270d96ba4/analyses/missions/voie-a-lot-14-mission.md)) |

## 1. Acteurs et chemin d'un appel

```
paquet métier ou schéma  ──(entrées qualifiées, CG-3)──▶  producteur (Worker, calcul pur)
        ▲                                                        │
        │                                             résultat non engagé (CG-4, CG-5)
        │                                                        ▼
   commande de l'hôte  ◀──(révision vérifiée, CG-6)──  hôte (Planche) : pose en une opération
                                                                 │
                                                    maillages génériques (CG-8)
                                                                 ▼
                                                     noyau 3D (aperçu, rendu)
```

- Le producteur calcule, l'hôte engage, le noyau 3D affiche. Aucun des trois ne fait le travail d'un autre
  [V3 §2, principes 2 et 5 ; CE-01 §3 ; M3D-01 décision 3].
- L'appel métier passe par une commande déclarée du paquet, sous ses permissions, dans la transaction de l'hôte
  [A14, ligne « Appel métier » et « Pose et refus »].

## 2. CG-1 · Repère et unités

1. Les longueurs sont en **mètres**, dans le **repère local** du contenu ouvert de la Planche, main droite, x rouge, y vert,
   z bleu [VEC l. 1 ; VAR l. 10-11].
2. Un producteur ne lit **ni repère cadastral ni repère géographique** ; s'il en a besoin, l'hôte convertit avant l'appel,
   par une conversion explicite et nommée, et transmet des coordonnées `local` [VAR l. 11 ; ENT l. 34-65 ; V3 §2, principe 6 ;
   CLAUDE.md, « Repères … tagués ; conversions explicites ; jamais mélangés »].
3. Un **repère de travail** ne déplace jamais la géométrie : les coordonnées remises au producteur et rendues par lui sont
   celles du repère du modèle [REP l. 5-6].
4. Les angles portent leur unité. Les contrôles d'un schéma déclarent `m`, `degres` ou `sans` [SCH l. 14]. L'unité déclarée
   d'un paramètre doit être celle que lit le nœud qui le consomme ; sinon une conversion explicite est un nœud du schéma
   (décision D5, écart relevé au §10).
5. Une valeur inconnue n'est jamais remplacée par zéro ni par une valeur par défaut inventée : elle est refusée (CG-7) ou
   « non évaluée » [CLAUDE.md, « une valeur absente est non évaluée »].

## 3. CG-2 · Tolérances

| Grandeur | Valeur | Source |
|---|---|---|
| Fusion de sommets | `TOL = 1e-6` m | [VEC l. 9-10] (« choix Fadi ») |
| Nullité numérique | `EPS = 1e-9` | [VEC l. 8] |
| Repères : norme minimale, colinéarité, base | `1e-9` m, sinus `1e-6`, `1e-9` | [REP, `TOLERANCES_REPERE`] |

1. Un producteur n'introduit pas de tolérance propre sans la déclarer dans sa fiche ; il réutilise les constantes ci-dessus.
2. La comparaison de deux variantes « identiques » se fait selon CG-5 (exacte sur un même moteur, `TOL` entre moteurs : D4).

## 4. CG-3 · Entrées qualifiées

1. **Forme stricte** : un schéma est un objet aux clés exactes (`version`, `id`, `nom`, `noeuds`, `controles` en v2) ; un
   identifiant suit `^[a-z][a-z0-9-]{0,39}$` ; un nombre est fini [SCH l. 26-31, 53-58].
2. **Paramètres bornés** : un contrôle `{min, max, unite}` exige `min < max`, `max − min` fini et la valeur courante dans
   l'intervalle ; sinon refus `forme` nommant le paramètre [SCH l. 60-67].
3. **Ports typés** : `nombre`, `texte`, `point`, `points`, `entite`, `entites`, `rien` ; une liste de faces n'est ni une liste
   de points ni une distance ; une entrée `cible` accepte `entite` ou `entites` [PORTS, catalogue l. 3-5 et 49-51].
4. **Catalogue fermé** : un appel ne vise qu'une fonction de `SIGNATURES_SCHEMA`, qui décrit l'API Planche existante ;
   aucun nœud personnalisé ni code libre [PORTS, catalogue l. 24 ; F18.6, « Exécution et état »].
5. **Instantané** : les lectures (sélection, dessin) proviennent de l'instantané remis au Worker quand le calcul est
   déclenché, jamais du modèle vivant [F18.6].
6. **Données géographiques d'un paquet** (exemple : dispersion) : contour d'au moins 3 points plans finis, aire ≥ 0,
   exclusions polygonales, total borné à 50 000 coordonnées, densité et écart ≥ 0, graine entière dans [0, 2³²−1]
   [SITE l. 4-14].

## 5. CG-4 · Sortie éditable et isolée

1. Le résultat est fait d'**objets éditables du modèle** (groupe, composant, occurrences de définitions), jamais d'un
   maillage opaque sans sémantique [V3 §4.1, « Les générateurs doivent produire des objets éditables et valides »].
2. Le producteur écrit dans un **dessin isolé** à espace d'identifiants distinct ; une action visant un objet de
   l'instantané est refusée [F18.6]. Le résultat contient une seule occurrence racine de genre `groupe`, sans face, arête,
   sommet ni courbe à la racine, et seulement des définitions nouvelles [POSE l. 24-40].
3. La **pose** se fait sur le fil principal, sans relancer le code, en **une opération d'historique** : elle crée le groupe ou
   remplace l'ancien en gardant son identité, son placement et ses références externes [POSE l. 23 et 46-50 ; F18.6].
4. Un groupe **verrouillé, partagé ou copie** n'est pas remplacé [POSE l. 44-45 ; F18.6].
5. Les variantes d'un paquet sont des **occurrences** des définitions de composants, pas des copies de géométrie [A14,
   « Entrées qualifiées et résultat »].
6. L'export d'un schéma contient le schéma et ses réglages, jamais le modèle, la sélection ni un exécutable [F18.6].

## 6. CG-5 · Reproductibilité

1. **Aléa** : seul le tirage à graine `creerTirage` (mulberry32, entiers 32 bits) est permis ; `Math.random` n'est jamais
   appelé (contrôlé par test) [VAR l. 6-8, 51-52]. Une graine texte est hachée (FNV-1a) [VAR, `normaliserGraine`].
2. **Forme canonique** : les nœuds sont triés par identifiant et l'ordre d'évaluation est un tri topologique déterministe
   [SCH l. 63, 95-97].
3. **Définition** : mêmes entrées qualifiées (CG-3), même graine, même version d'algorithme ⇒ mêmes poses, même ordre, mêmes
   définitions [A14, « Reproductibilité métier » : témoin F18.2 bit à bit, relance à graine identique].
4. **Égalité** : exacte (bit à bit) sur un même moteur JavaScript ; à `TOL` près entre moteurs, parce que `Math.sin` et
   `Math.cos` ne sont pas garantis identiques d'un moteur à l'autre par la norme ECMAScript (décision D4).
5. **Clé** : un résultat conservé ou réutilisé est identifié par la clé de calcul commune — `methode`,
   `versionAlgorithme`, `parametres` canoniques, `references` `{id, revision}`, `crs`, `unite`, `porteeDroits` — sérialisée
   à clés triées et hachée en SHA-256 [CLE l. 8-37 ; CE-01 §1]. Pour un schéma Planche : `crs = null`, `unite = "m"` (CG-1),
   `versionAlgorithme` selon D3. Les empreintes FNV de session ne sont pas des preuves d'intégrité [V3 §9.5].

## 7. CG-6 · Révision et engagement

1. Un résultat porte la **révision** de l'instantané dont il est issu ; l'hôte ne l'engage que si cette révision est encore
   celle de son modèle, et après sa propre vérification [ORD l. 101-107 ; CE-01 §3].
2. Un résultat périmé, annulé ou remplacé est jeté sans effet [CE-01 §3]. Révision périmée et annulation font partie de la
   recette Worker F18.6a [A14, « Schémas natifs F18.6 »].
3. Le Compute Engine et le producteur **n'écrivent jamais** dans le modèle ; seul l'hôte engage, par une commande métier
   traçable [CE-01 §3 ; V3 §2, principe 5].
4. Le calcul paramétrique d'un geste reste sur le plan navigateur (Worker) ; il ne devient pas une tâche serveur par
   mutualisation [CE-01 §4 ; V3 §2, principe 13].

## 8. CG-7 · Refus et limites

| Cas | Réponse | Source |
|---|---|---|
| Forme, référence absente, cycle, type de port, limite | `{ok:false, raison, noeud?}` avec `forme`, `reference`, `cycle`, `type`, `limite` | [SCH l. 33, 53-97] |
| Nombre non fini, série invalide, index hors liste, trop de formes | Erreurs `F18_SCHEMA_NUMBER`, `F18_SCHEMA_SERIE`, `F18_SCHEMA_INDEX`, `F18_SCHEMA_GEOMETRY` levées dans le Worker | [SCH l. 115-131, 152] |
| Plafonds | 24 schémas par Planche, 64 nœuds, séries de 64, 480 formes, texte compilé ≤ `MAX_CODE_SCRIPT` (8 000), opérations ≤ `MAX_OPERATIONS_SCRIPT` (2 000) | [SCH l. 24-25, 112, 154 ; `scripts.ts` l. 43, 211] |
| Pose impossible (révision, groupe verrouillé ou partagé, résultat mal formé) | `null`, aucun changement du modèle | [POSE l. 24-48] |
| Paquet : densité insuffisante, plafond, sélection de mauvaise nature | Refus nommé, transaction abandonnée par l'hôte | [A14, « Pose et refus »] |

Aucun repli silencieux : un refus est nommé et rien n'est écrit [REP l. 7-8 pour le principe ; SCH ; POSE].

## 9. CG-8 · Frontière avec le noyau 3D · CG-9 · Appel par un paquet métier

**CG-8.** L'aperçu et le rendu reçoivent des **maillages génériques** `{objetId, positions, indices, couleur, opacite}` ; le
noyau ne calcule aucune géométrie métier et n'importe ni module, ni `lib/calcul` [LOTS l. 13-19 ; M3D-01 décision 3 ;
CE-01 §5.3]. L'aperçu de F18.6 est une surbrillance filaire temporaire qui ne modifie pas le résultat [F18.6]. Une
interaction de rendu ne modifie jamais le modèle [V3 §2, principe 5].

**CG-9.** Un paquet métier appelle un service paramétrique par une **commande déclarée** dans son manifeste `fadi-addon/1`
(identifiant, libellé bilingue, icône, raccourci du menu par familles) et sous ses **permissions** déclarées ; la commande
s'exécute dans la transaction de l'hôte, qui la valide ou l'abandonne [A14, « Appel métier » ; manifeste
`apps/web/extensions/site/fiche.json` @bd087866, l. 8-34]. Le paquet enregistre avec le résultat les données qui le
reproduisent (graine comprise) [A14, « Pose et refus »].

## 10. Écarts relevés entre le code et ce contrat

| N° | Écart | Où | Traitement |
|---|---|---|---|
| E1 | Un contrôle peut déclarer `unite: "degres"` alors que le nœud `sinus` / `cosinus` passe sa valeur à `Math.sin` / `Math.cos`, qui lisent des radians | [SCH l. 14 et 138] | D5 : résultat faux ; **corrigé** sur `claude/project-thread-6oy8qh-f18-angles` (témoin rouge `f2ba4c65`, vert `c2fa3e3c`), à fusionner avec F18.6 |
| E2 | Aucun schéma ne porte de version d'algorithme distincte de sa version de format (`1` ou `2`) | [SCH l. 15-21] | D3 |
| E3 | Deux producteurs de graphes coexistent : F18 (Planche) et les graphes de génération de l'Atelier P2-8 (`packages/atelier-model/src/automatisation/graphes.ts`) | — | D2 |
| E4 | Les sources F18.6 et la fiche A14 ne sont pas sur `main` | branche `1sgn9b` | D6 |

## 11. Décisions à trancher

Le coordinateur a tranché le 20.12.2026 à 22 h 34 (heure suisse) : options recommandées retenues pour D1 à D6. Pour D5, la
règle est adoptée et l'écart E1 est qualifié de **résultat faux** : sa correction est un **préalable à la fusion de F18.6**
(le code n'est que sur la branche `1sgn9b`, absent de `main@465f026c`), avec un témoin rouge avant et vert après.

| N° | Question | Options | Décision |
|---|---|---|---|
| D1 | Forme de la v1 | (a) document seul, types TypeScript au premier lot qui les consomme ; (b) types dès maintenant | **(a) retenue** : aucun code sans lot autorisé [PLAN §0] |
| D2 | Portée | (a) Planche (schémas F18, paquets) ; Atelier P2-8 aligné plus tard par décision à part ; (b) les deux d'emblée | **(a) retenue** : P2 est clos et toute suite Atelier attend le maître d'ouvrage (CLAUDE.md, D-193) |
| D3 | Version d'algorithme | (a) `schema-v<version>` + version du paquet appelant ; (b) champ nouveau dans le schéma | **(a) retenue** : rien à ajouter au format existant |
| D4 | Égalité entre appareils | (a) bit à bit sur un même moteur, `TOL` entre moteurs ; (b) bit à bit partout | **(a) retenue** : (b) imposerait une réimplémentation de `sin` / `cos` |
| D5 | Unité des angles (E1) | (a) unité déclarée = unité lue, conversion par nœud explicite, correction par un lot F18 ; (b) radians seuls | **(a) retenue** ; correction d'E1 préalable à la fusion de F18.6 |
| D6 | Preuve d'A14 | (a) bloquant levé par CG v1, clôture A14 effective à la fusion de la branche F18 ; (b) attendre la fusion pour lever | **(a) retenue** |

## 12. Vérification attendue d'un service paramétrique conforme

Pour chaque producteur qui se réclame de CG v1, sa fiche de lot montre : (1) un test de refus par ligne du §8 qui le
concerne ; (2) un test de reproductibilité (même graine ⇒ mêmes matrices et ordre ; graine suivante ⇒ autre disposition)
[A14] ; (3) un test d'isolement (écriture refusée sur l'instantané) [F18.6] ; (4) un test de pose en une opération et de
révision périmée [POSE ; CE-01 §3] ; (5) le respect de `frontieres.json` (`check-module-deps`) [M3D-01 ; CE-01 §5].

## Historique

| Version | Date | Changement |
|---|---|---|
| 1.0 | 20.12.2026 | Première rédaction, à la demande du maître d'ouvrage ; décisions D1-D6 tranchées par le coordinateur (22 h 34) |
