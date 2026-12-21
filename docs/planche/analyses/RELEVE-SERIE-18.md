# Planche — Relevé série 18

**Référence vérifiée :** [main `6931a7eb55f1456cc0c5a353e187a06523e6d588`](https://github.com/RachEma-ux/Fadi/tree/6931a7eb55f1456cc0c5a353e187a06523e6d588), relevé du 7 décembre 2026 (Zurich). **Lecture seule, Planche uniquement.**

**92 lignes, 13 familles :** 51 livrées, 21 partielles, 16 absentes sur main, 1 en cours (complément sous PR), 3 hors engagement immédiat. Une ligne peut être une recette, un sous-lot ou une option, pas nécessairement une tâche de développement.

**Méthode.** Croisement des informations de fusion GitHub (SHA de fusion, et non tête de branche), du code Planche et des recettes existantes. Les mentions « absent » signifient « parcours non retrouvé sur la référence auditée » ; une primitive isolée, une branche d’intégration ou un test sur copie de travail ne vaut pas livraison. Une PR ouverte est signalée sans détail. Les autres PR ouvertes du relevé (#746, #752–754) relèvent de GeoData, de l’API transversale ou des moteurs et n’établissent pas un lot Planche. Ne pas déduire un déploiement, même après fusion.

**Exclusions :** F08, F12, F09.R, F21, Cas 4 et F15.3 STEP en tant que chantiers, Colorgram CG-A à CG-E, GeoData SU-1 à SU-6 et K1, voies des moteurs A0–A6 et B0a–B0f. Les références historiques à des prérequis Cas 4 apparaissent uniquement comme preuves de recettes des familles demandées.

## F02 — Modification et déformation

| Lot | État | PR / SHA de fusion et code ou test | Reste ou limite |
|---|---|---|---|
| F02.0 | **Livré** | [#624](https://github.com/RachEma-ux/Fadi/pull/624) [`e83db52d`](https://github.com/RachEma-ux/Fadi/commit/e83db52dbcd632cf938246391536854c0247b332) ; `planche-f02-lots-0-1.mjs` | Porte Modification et socle de déformation couverts. |
| F02.1 | **Livré** | [#624](https://github.com/RachEma-ux/Fadi/pull/624) [`e83db52d`](https://github.com/RachEma-ux/Fadi/commit/e83db52dbcd632cf938246391536854c0247b332) ; `planche-f02-lots-0-1.mjs` | Pente et mise en plan couverts. |
| F02.2 | **Livré** | [#639](https://github.com/RachEma-ux/Fadi/pull/639) [`b05b1c5f`](https://github.com/RachEma-ux/Fadi/commit/b05b1c5fc98108450efb03ad7102c07b8b42264e) ; `planche-f02-lot2.mjs` | Étirer : recette dédiée. |
| F02.3 | **Livré** | [#639](https://github.com/RachEma-ux/Fadi/pull/639) [`b05b1c5f`](https://github.com/RachEma-ux/Fadi/commit/b05b1c5fc98108450efb03ad7102c07b8b42264e) ; `planche-f02-lot3.mjs` | Copie sur chemin : recette dédiée ; le lot F07.7 est distinct. |
| F02.4 | **Livré** | [#639](https://github.com/RachEma-ux/Fadi/pull/639) [`b05b1c5f`](https://github.com/RachEma-ux/Fadi/commit/b05b1c5fc98108450efb03ad7102c07b8b42264e) ; `planche-f02-lot4.mjs` | Pousser/Tirer étendu et Épaissir : recette dédiée. |
| F02.5 | **Livré** | [#639](https://github.com/RachEma-ux/Fadi/pull/639) [`b05b1c5f`](https://github.com/RachEma-ux/Fadi/commit/b05b1c5fc98108450efb03ad7102c07b8b42264e) ; `deformer-projeter-f02.test.ts`; `planche-f02-lot5.mjs` | Projection et familles de déformation couvertes. |
| F02.6 | **Livré** | [#668](https://github.com/RachEma-ux/Fadi/pull/668) [`e0ffa9f8`](https://github.com/RachEma-ux/Fadi/commit/e0ffa9f8d61fc1e1bb3756e54121e7725acd46a9) ; `planche-f02-lot6.mjs` | Trois modes livrés ; ne pas rouvrir « Plier ». |
| F02.R | **Livré** | [#620](https://github.com/RachEma-ux/Fadi/pull/620) [`4aad47b3`](https://github.com/RachEma-ux/Fadi/commit/4aad47b37f54f8a257bd55040831d343db0a8387) ; [#750](https://github.com/RachEma-ux/Fadi/pull/750) [`50a866bd`](https://github.com/RachEma-ux/Fadi/commit/50a866bd5d9bec647ae74df72fd66ea045f20acf) ; `conges-recette-r.test.ts`; `conges-2d.test.ts`; `planche-conge.mjs` | Recettes 2D/3D présentes, dont ouverture conservée et attributs ; cas courbe fermé corrigé séparément. |
## F03 — Surfaces et courbes libres

| Lot | État | PR / SHA de fusion et code ou test | Reste ou limite |
|---|---|---|---|
| F03.0 | **Livré** | [#626](https://github.com/RachEma-ux/Fadi/pull/626) [`8cc873ea`](https://github.com/RachEma-ux/Fadi/commit/8cc873ea6a59cf29ce92faadfc02a2ea2e89f517) ; `courbes-libres.ts`; `courbes-libres.test.ts`; `planche-courbes-libres.mjs` | Le modèle et la recette native sont présents. |
| F03.1 | **Livré** | [#626](https://github.com/RachEma-ux/Fadi/pull/626) [`8cc873ea`](https://github.com/RachEma-ux/Fadi/commit/8cc873ea6a59cf29ce92faadfc02a2ea2e89f517) ; `outils/courbe-libre.ts`; `planche-courbes-libres.mjs` | Deux modes de création natifs. |
| F03.2 | **Livré** | [#636](https://github.com/RachEma-ux/Fadi/pull/636) [`24741bf4`](https://github.com/RachEma-ux/Fadi/commit/24741bf42a20e8b3e66504f9398f3fd1e2787618) ; `outils/modifier-courbe.ts`; `modifier-courbe.test.ts` | Poignées et recalcul dans le modèle. |
| F03.3 | **Livré** | [#666](https://github.com/RachEma-ux/Fadi/pull/666) [`6585cab7`](https://github.com/RachEma-ux/Fadi/commit/6585cab71825b6be9a1111f23646280c49c5564e) ; `courbes-libres-echanges.test.ts` | Ne pas rouvrir les échanges SVG/PDF/DXF au titre de l’ancien inventaire. |
| F03.R | **Livré** | [#620](https://github.com/RachEma-ux/Fadi/pull/620) [`4aad47b3`](https://github.com/RachEma-ux/Fadi/commit/4aad47b37f54f8a257bd55040831d343db0a8387) ; [#750](https://github.com/RachEma-ux/Fadi/pull/750) [`50a866bd`](https://github.com/RachEma-ux/Fadi/commit/50a866bd5d9bec647ae74df72fd66ea045f20acf) ; `f03r-conge-bezier-contre-epreuve.test.ts`; `planche-conge.mjs` | Le correctif R-c garantit face conservée, facettes balisées, refus sans écriture si rayon impossible et gomme intacte. |
| F03.Option | **Hors engagement** | roadmap | Lissage de la main levée différé explicitement. |
## F04 — Solides

| Lot | État | PR / SHA de fusion et code ou test | Reste ou limite |
|---|---|---|---|
| F04.0 | **Livré** | [#589](https://github.com/RachEma-ux/Fadi/pull/589) [`8e20d021`](https://github.com/RachEma-ux/Fadi/commit/8e20d021b4fef17809cceb2192d694a1811adf7b) ; `outils/solides.ts` | Sources et résultat du volume composé présents dans le modèle. |
| F04.1 | **Livré** | [#621](https://github.com/RachEma-ux/Fadi/pull/621) [`706da2a4`](https://github.com/RachEma-ux/Fadi/commit/706da2a48009a96d9a4cfb82255fd7c01421bbbb) ; `outils/solides.ts` | Édition de la source et recalcul du volume composé livrés. |
| F04.2 | **Absent** | `outils/solides.ts`; panneau d’information Planche | Le calcul n’est pas la liste interactive permettant ordre, activation et retraits ; intégration de branche signalée séparément de main. |
| F04.3 | **Partiel** | [#621](https://github.com/RachEma-ux/Fadi/pull/621) [`706da2a4`](https://github.com/RachEma-ux/Fadi/commit/706da2a48009a96d9a4cfb82255fd7c01421bbbb) ; [#622](https://github.com/RachEma-ux/Fadi/pull/622) [`d524daf4`](https://github.com/RachEma-ux/Fadi/commit/d524daf46415ffc3f77b1a82bb81a5ccbcb06102) ; `outils/solides.ts`; `reparation-solide.test.ts` | La réparation générique ne remplace pas la finalisation et l’indication de l’arête fautive dans le parcours volume composé. |
| F04.4 | **Absent** | `outils/solides.ts` | Recalcul en Worker au-delà d’un seuil et aperçu provisoire non attestés sur main ; ne pas reprendre la branche déjà signalée sans arbitrage. |
## F07 — Architecture

| Lot | État | PR / SHA de fusion et code ou test | Reste ou limite |
|---|---|---|---|
| F07.0 | **Livré** | [#632](https://github.com/RachEma-ux/Fadi/pull/632) [`b96e47ce`](https://github.com/RachEma-ux/Fadi/commit/b96e47ce89ad43a9cc494d04a4a528a671a12d9d) ; `planche-garde-corps.mjs`; `garde-corps.ts` | Socle du chemin livré dans le parcours bâtiment. |
| F07.1 | **Livré** | [#632](https://github.com/RachEma-ux/Fadi/pull/632) [`b96e47ce`](https://github.com/RachEma-ux/Fadi/commit/b96e47ce89ad43a9cc494d04a4a528a671a12d9d) ; `planche-garde-corps.mjs` | Garde-corps et tableau de la famille ne doivent pas être dupliqués ; main courante d’étude Escaliers est un complément. |
| F07.2 | **Livré** | [#632](https://github.com/RachEma-ux/Fadi/pull/632) [`b96e47ce`](https://github.com/RachEma-ux/Fadi/commit/b96e47ce89ad43a9cc494d04a4a528a671a12d9d) ; `menuiseries.test.ts`; `planche-menuiseries.mjs` | Export CSV confirmé dans la livraison. |
| F07.3 | **Livré** | [#676](https://github.com/RachEma-ux/Fadi/pull/676) [`8e9d3194`](https://github.com/RachEma-ux/Fadi/commit/8e9d319442b6cbd8794b9f32aee6f55844035f5a) ; `rampes.test.ts`; `planche-rampe.mjs` | Tronçons, paliers, pente. |
| F07.4 | **Partiel** | [#670](https://github.com/RachEma-ux/Fadi/pull/670) [`3527869e`](https://github.com/RachEma-ux/Fadi/commit/3527869ef46efede158da3a7e3d0f0f2fc105e70) ; [#661](https://github.com/RachEma-ux/Fadi/pull/661) [`2c25360f`](https://github.com/RachEma-ux/Fadi/commit/2c25360f4a6de922b3e6c2d9e3bda1119c8775bd) ; [#694](https://github.com/RachEma-ux/Fadi/pull/694) [`001971b0`](https://github.com/RachEma-ux/Fadi/commit/001971b09bc69a5a2ee59433e0b1baae18d097f4) ; `escaliers-typologies-v2.test.ts`; `planche-escaliers-v2-etude.mjs`; `planche-escaliers-v2-rouvrir.mjs` | Piloter la parité des formes d’étude courbe/hélicoïdale avec les objets natifs historiques, le BIM et la réédition ; ne pas refaire le calculateur. |
| F07.5 | **Livré** | [#696](https://github.com/RachEma-ux/Fadi/pull/696) [`3e7331f9`](https://github.com/RachEma-ux/Fadi/commit/3e7331f9f1c0db3e20a7917cff75b6aa938b80db) ; `menuiseries-generees.test.ts`; `planche-menuiserie.mjs` | Menuiserie native depuis la baie. |
| F07.6 | **Livré** | [#696](https://github.com/RachEma-ux/Fadi/pull/696) [`3e7331f9`](https://github.com/RachEma-ux/Fadi/commit/3e7331f9f1c0db3e20a7917cff75b6aa938b80db) ; `planche-sol-plinthes.mjs` | Sol et plinthes, interruptions aux ouvertures. |
| F07.7 | **Absent** | outils de profil et de copie Planche | Les opérations séparées ne prouvent ni un profil architectural régénérable ni sa répétition paramétrée sur le même objet. |
| F07.8a | **Partiel** | [#570](https://github.com/RachEma-ux/Fadi/pull/570) [`14b09702`](https://github.com/RachEma-ux/Fadi/commit/14b097025cb3770ec353009d8ad3d6cd835e1e28) ; `toitures.ts`; `toitures.test.ts`; `planche-toiture.mjs` | Toiture plate, monopente ou deux pans présente. Le modèle exclut explicitement les débords ; croupes et raccord des murs sous rampant non prouvés. |
| F07.8b | **Absent** | `toitures.ts`; extension Toitures | Aucun percement paramétrique de lucarne attesté dans le parcours toiture ; dépend de 8a. |
| F07.R | **Partiel** | [#620](https://github.com/RachEma-ux/Fadi/pull/620) [`4aad47b3`](https://github.com/RachEma-ux/Fadi/commit/4aad47b37f54f8a257bd55040831d343db0a8387) ; `planche-murs-scan.mjs`; `planche-volume-batiment.mjs` | Les deux recettes 5a/5b existent ; le complément conditionnel DXF par niveau n’est pas attesté et le besoin reste à décider. |
## F10 — Cotation et sorties 2D

| Lot | État | PR / SHA de fusion et code ou test | Reste ou limite |
|---|---|---|---|
| F10.1 | **Livré** | [#627](https://github.com/RachEma-ux/Fadi/pull/627) [`38682b30`](https://github.com/RachEma-ux/Fadi/commit/38682b30b7ab29df794fab1ee5d4d72a925e91c5) ; `planche-mesure-resolution.mjs` | Mesure et calage par résolution. |
| F10.2 | **Livré** | [#656](https://github.com/RachEma-ux/Fadi/pull/656) [`abd9eff2`](https://github.com/RachEma-ux/Fadi/commit/abd9eff25dc6f134a347d4fb0476f6cb68bde405) ; `hachures-extensions.test.ts` | Poché, échelle et familles de motifs. |
| F10.3 | **Livré** | [#731](https://github.com/RachEma-ux/Fadi/pull/731) [`b573576f`](https://github.com/RachEma-ux/Fadi/commit/b573576ffd00799c243258d34317f66452b59356) ; `planche-faces-coupe.mjs` | Face de coupe et actualisation liées. |
| F10.4 | **Livré** | [#731](https://github.com/RachEma-ux/Fadi/pull/731) [`b573576f`](https://github.com/RachEma-ux/Fadi/commit/b573576ffd00799c243258d34317f66452b59356) ; `planche-cotes-feuille.mjs`; `cotes-feuille.test.ts` | Cotes de niveau associées. |
| F10.5 | **Partiel** | [#731](https://github.com/RachEma-ux/Fadi/pull/731) [`b573576f`](https://github.com/RachEma-ux/Fadi/commit/b573576ffd00799c243258d34317f66452b59356) ; `facades-communes.test.ts`; `planche-facades-communes.mjs` | Quatre SVG à échelle commune et PNG hors écran livrés ; un export DXF dédié au même jeu de quatre façades n’est pas prouvé. |
| F10.C2 | **Livré depuis le relevé** (en cours sur `6931a7eb`, base du relevé) | [#749](https://github.com/RachEma-ux/Fadi/pull/749) [`9755fa75`](https://github.com/RachEma-ux/Fadi/commit/9755fa752055142027fbce57da26d20a38651f29) ; `planche-facades-c24.mjs` | La recette C2.4 démontre quatre façades sur une feuille et leur échelle, sans assertion sur le DXF de ce même ensemble : la limite DXF de F10.5 (exigée par le mandat initial) reste ouverte. |
## F11 — Métrés

| Lot | État | PR / SHA de fusion et code ou test | Reste ou limite |
|---|---|---|---|
| F11.R | **Livré** | [#709](https://github.com/RachEma-ux/Fadi/pull/709) [`8c876f7c`](https://github.com/RachEma-ux/Fadi/commit/8c876f7c2c869065b091b35663597e362d2d39ba) ; `metres.test.ts`; `planche-metres.mjs` | Métrés géoréférencés et concordance Info entité, patch déjà fusionné. |
| F11.0 | **Livré** | [#647](https://github.com/RachEma-ux/Fadi/pull/647) [`9aa1d0c2`](https://github.com/RachEma-ux/Fadi/commit/9aa1d0c2f44bc6f3eafe0a293584eec9268a44e4) ; `metres.ts`; `metres.test.ts` | Modèle des quantités imbriquées, panneau et export. |
| F11.1 | **Livré** | [#647](https://github.com/RachEma-ux/Fadi/pull/647) [`9aa1d0c2`](https://github.com/RachEma-ux/Fadi/commit/9aa1d0c2f44bc6f3eafe0a293584eec9268a44e4) ; `panneau-metres.tsx`; `planche-metres.mjs` | Sélection, copie et tableau actualisés. |
| F11.2 | **Partiel** | [#647](https://github.com/RachEma-ux/Fadi/pull/647) [`9aa1d0c2`](https://github.com/RachEma-ux/Fadi/commit/9aa1d0c2f44bc6f3eafe0a293584eec9268a44e4) ; `metres.ts`; `panneau-metres.tsx` | Agrégation et tableau présents ; onglets dédiés Matières et Composants non prouvés dans le panneau. |
| F11.3 | **Partiel** | [#647](https://github.com/RachEma-ux/Fadi/pull/647) [`9aa1d0c2`](https://github.com/RachEma-ux/Fadi/commit/9aa1d0c2f44bc6f3eafe0a293584eec9268a44e4) ; `metres.ts`; `planche-enveloppe.mjs` | Métré général et enveloppe distincte ; raccorder le métré net des baies par couche, matière et orientation. |
| F11.4 | **Partiel** | [#647](https://github.com/RachEma-ux/Fadi/pull/647) [`9aa1d0c2`](https://github.com/RachEma-ux/Fadi/commit/9aa1d0c2f44bc6f3eafe0a293584eec9268a44e4) ; `metres.ts`; recette Classification distincte | Un classement de scène n’est pas le métré classé ; manque l’agrégation/règle, unité et lot dans le parcours Métrés. |
| F11.5 | **Partiel** | `planche-locaux.mjs`; panneau Locaux | Locaux et quantités existants ; une détection des pièces de tout le niveau à partir des raccords n’est pas démontrée. |
| F11.6 | **Absent** | `panneau-metres.tsx` | Aucun coût de variantes sur bordereau sourcé attesté dans le flux ; dépend du métré classé. |
| F11.7 | **Absent** | `metres.ts`; outils Mètre | Mesure manuelle distincte du jeu au voisin ; commande et recette dédiées non attestées. |
## F14 — Scenes

| Lot | État | PR / SHA de fusion et code ou test | Reste ou limite |
|---|---|---|---|
| F14.0 | **Livré** | [#634](https://github.com/RachEma-ux/Fadi/pull/634) [`27ec8342`](https://github.com/RachEma-ux/Fadi/commit/27ec83425db480b612f2b0f58536ce395afa0175) ; `registre-commandes.ts`; `liste-scenes.tsx` | La porte Rendu et les outils existants sont la référence. |
| F14.1 | **Livré** | [#634](https://github.com/RachEma-ux/Fadi/pull/634) [`27ec8342`](https://github.com/RachEma-ux/Fadi/commit/27ec83425db480b612f2b0f58536ce395afa0175) ; `scenes-liste.test.ts`; `liste-scenes.tsx` | Dossiers, ordre, renommage et duplication livrés. |
| F14.2 | **Partiel** | [#634](https://github.com/RachEma-ux/Fadi/pull/634) [`27ec8342`](https://github.com/RachEma-ux/Fadi/commit/27ec83425db480b612f2b0f58536ce395afa0175) ; `scenes-liste.ts`; `liste-scenes.tsx` | Actions individuelles présentes ; création/renommage par motif et propagation contrôlée non attestés. |
| F14.3 | **Partiel** | [#653](https://github.com/RachEma-ux/Fadi/pull/653) [`befecb9d`](https://github.com/RachEma-ux/Fadi/commit/befecb9dcd7fea332c2532aea455d1ea9bcc7f46) ; `etude-solaire.ts`; `planche-etude-solaire.mjs` | ZIP solaire distinct d’un export de scènes arbitraires avec filigrane et lot d’échange. |
| F14.4 | **Absent** | `liste-scenes.tsx` | Aucune capture/vignette de scène intégrée à cette liste prouvée. |
| F14.R | **Partiel** | `planche-etage.mjs` | Le script crée deux niveaux (RDC, R+1), pas trois ; ajouter le témoin à trois niveaux si aucune autre recette exacte n'est retrouvée. |
## F17 — Analyses

| Lot | État | PR / SHA de fusion et code ou test | Reste ou limite |
|---|---|---|---|
| F17.0 | **Livré** | [#680](https://github.com/RachEma-ux/Fadi/pull/680) [`a3504a08`](https://github.com/RachEma-ux/Fadi/commit/a3504a08c1032f8ba4af80a766beaa0266b6d8c5) ; `analyse-solaire.ts`; `planche-heures-ensoleillement.mjs` | Grille/période/Worker/légende livrés ; qualification des instants civils encore sur branche au dernier relevé, sans confusion avec #747. |
| F17.1 | **Livré** | [#653](https://github.com/RachEma-ux/Fadi/pull/653) [`befecb9d`](https://github.com/RachEma-ux/Fadi/commit/befecb9dcd7fea332c2532aea455d1ea9bcc7f46) ; `etude-solaire.test.ts`; `planche-etude-solaire.mjs` | Scènes et série d’images solaires. |
| F17.2 | **Livré** | [#653](https://github.com/RachEma-ux/Fadi/pull/653) [`befecb9d`](https://github.com/RachEma-ux/Fadi/commit/befecb9dcd7fea332c2532aea455d1ea9bcc7f46) ; `etude-solaire.test.ts`; `planche-etude-solaire.mjs` | Diagramme et pose native. |
| F17.3 | **Livré** | [#680](https://github.com/RachEma-ux/Fadi/pull/680) [`a3504a08`](https://github.com/RachEma-ux/Fadi/commit/a3504a08c1032f8ba4af80a766beaa0266b6d8c5) ; [#684](https://github.com/RachEma-ux/Fadi/pull/684) [`a363c94b`](https://github.com/RachEma-ux/Fadi/commit/a363c94bf08f4080e2d82edeee5c4efadba0dde7) ; `planche-heures-ensoleillement.mjs` | Heures par face, résultats et chemin d’annulation. |
| F17.4 | **Livré** | [#712](https://github.com/RachEma-ux/Fadi/pull/712) [`c46d750e`](https://github.com/RachEma-ux/Fadi/commit/c46d750ef3514964f7034bcc0358124194ccfeec) ; `ombres-capturees.test.ts`; `planche-ombres-capturees.mjs` | Capture, série et cumul. |
| F17.5 | **Livré** | [#714](https://github.com/RachEma-ux/Fadi/pull/714) [`1b00a816`](https://github.com/RachEma-ux/Fadi/commit/1b00a816f347413c6cd9e081f7019ab8aa3a3ac4) ; `ombre-voisins.test.ts`; `planche-ombre-voisins.mjs` | Ombres avant/après projet sur le voisinage. |
| F17.6 | **Livré** | [#717](https://github.com/RachEma-ux/Fadi/pull/717) [`6e982d34`](https://github.com/RachEma-ux/Fadi/commit/6e982d34c2c02b8c108a4f3f59a3de0292275329) ; `irradiation.test.ts`; `planche-irradiation.mjs` | Irradiation depuis une source EPW ; ne pas inventer de source non qualifiée. |
| F17.7 | **Livré** | [#725](https://github.com/RachEma-ux/Fadi/pull/725) [`cc8066bf`](https://github.com/RachEma-ux/Fadi/commit/cc8066bf6c3bcb30291664b0b0e1af9850091a77) ; `zones-thermiques.test.ts`; `planche-zones-thermiques.mjs` | Zones, parois et gbXML ; ne pas annoncer un export IFC thermique au-delà des limites déclarées. |
| F17.R | **Livré** | [#701](https://github.com/RachEma-ux/Fadi/pull/701) [`e44c6087`](https://github.com/RachEma-ux/Fadi/commit/e44c60872cc9dcd8d2f1eb8be32cf3ecc7454889) ; [#747](https://github.com/RachEma-ux/Fadi/pull/747) [`6931a7eb`](https://github.com/RachEma-ux/Fadi/commit/6931a7eb55f1456cc0c5a353e187a06523e6d588) ; `planche-emplacement-soleil.mjs`; `moteur3d-soleil-casablanca.mjs` | Le contrat navigateur sur le réemploi Studio ne clôt pas à lui seul le pilote F17.0. |
## F18 — Parametrique

| Lot | État | PR / SHA de fusion et code ou test | Reste ou limite |
|---|---|---|---|
| F18.0 | **Livré** | [#646](https://github.com/RachEma-ux/Fadi/pull/646) [`412c4353`](https://github.com/RachEma-ux/Fadi/commit/412c4353ddb3595b23ee65b48f915f9c06602fb8) ; `variation.test.ts` | Graine et lois testées dans le noyau. |
| F18.1 | **Livré** | [#646](https://github.com/RachEma-ux/Fadi/pull/646) [`412c4353`](https://github.com/RachEma-ux/Fadi/commit/412c4353ddb3595b23ee65b48f915f9c06602fb8) ; `composants-dynamiques.test.ts`; `planche-f18-dynamiques.mjs` | Dynamiques et édition du périmètre fusionné. |
| F18.2 | **Partiel** | [#646](https://github.com/RachEma-ux/Fadi/pull/646) [`412c4353`](https://github.com/RachEma-ux/Fadi/commit/412c4353ddb3595b23ee65b48f915f9c06602fb8) ; `variation.ts`; `variation.test.ts` | Le tirage pur existe ; une dispersion Site F09 n’est pas la commande F18 complète, comparaison des variantes à reprendre au visa. |
| F18.3 | **Partiel** | [#646](https://github.com/RachEma-ux/Fadi/pull/646) [`412c4353`](https://github.com/RachEma-ux/Fadi/commit/412c4353ddb3595b23ee65b48f915f9c06602fb8) ; `variation.test.ts` | Les trois lois pures existent ; manque la preuve du parcours utilisateur d’application par loi. |
| F18.4 | **Absent** | `composants-dynamiques.ts` | Ajustement à une ou deux faces avec options curseur non attesté sur main. |
| F18.5 | **Partiel** | [#646](https://github.com/RachEma-ux/Fadi/pull/646) [`412c4353`](https://github.com/RachEma-ux/Fadi/commit/412c4353ddb3595b23ee65b48f915f9c06602fb8) ; `composants-dynamiques.test.ts` | Calcul/validations disponibles ; complétion et graphe utilisateur non attestés. |
| F18.6a | **Absent** | `scripts.ts`; `composants-dynamiques.ts` | Un moteur de scripts n’est pas un format de schéma compilable. |
| F18.6b | **Absent** | `panneau-dynamique.tsx`; `panneau-scripts.tsx` | Pas d’éditeur visuel de schéma avec aperçu attesté. |
## F19 — Collaboration

| Lot | État | PR / SHA de fusion et code ou test | Reste ou limite |
|---|---|---|---|
| F19.1 | **Livré** | [#630](https://github.com/RachEma-ux/Fadi/pull/630) [`9bb27673`](https://github.com/RachEma-ux/Fadi/commit/9bb276731a8161a69e7ae84ee93fe753235b7ab0) ; parcours Mes Planches; `planche-a-plusieurs.mjs` | Synchro compte déjà livrée. |
| F19.2 | **Livré** | [#638](https://github.com/RachEma-ux/Fadi/pull/638) [`baacea70`](https://github.com/RachEma-ux/Fadi/commit/baacea70931023289abd10db29b7b491fbf80d93) ; `planche-historique-objet.mjs` | Rétablissement isolé testé. |
| F19.3 | **Livré** | [#638](https://github.com/RachEma-ux/Fadi/pull/638) [`baacea70`](https://github.com/RachEma-ux/Fadi/commit/baacea70931023289abd10db29b7b491fbf80d93) ; `planche-liens.mjs` | Référence liée et extraction à partir d’une sélection. |
| F19.4 | **Livré** | [#638](https://github.com/RachEma-ux/Fadi/pull/638) [`baacea70`](https://github.com/RachEma-ux/Fadi/commit/baacea70931023289abd10db29b7b491fbf80d93) ; `planche-a-plusieurs.mjs` | Réservations d’objets livrées ; ne pas redévelopper. |
| F19.R | **Livré** | [#638](https://github.com/RachEma-ux/Fadi/pull/638) [`baacea70`](https://github.com/RachEma-ux/Fadi/commit/baacea70931023289abd10db29b7b491fbf80d93) ; `planche-jalons-compte.mjs`; `planche-points-de-sauvegarde.mjs` | Recette des jalons, points de sauvegarde et variantes. |
## F20 — Interface

| Lot | État | PR / SHA de fusion et code ou test | Reste ou limite |
|---|---|---|---|
| F20.0 | **Livré** | [#650](https://github.com/RachEma-ux/Fadi/pull/650) [`74689294`](https://github.com/RachEma-ux/Fadi/commit/74689294f3552f2a4ed53f2ebe80c5fe0c0017bb) ; `planche-recentes.mjs` | Récentes et répétition de la dernière commande déjà servies. |
| F20.1 | **Partiel** | [#650](https://github.com/RachEma-ux/Fadi/pull/650) [`74689294`](https://github.com/RachEma-ux/Fadi/commit/74689294f3552f2a4ed53f2ebe80c5fe0c0017bb) ; `planche-recentes.mjs`; `scripts.ts` | La répétition ne prouve pas un descripteur stable et rejouable pour chacune des opérations. |
| F20.2 | **Partiel** | `scripts.ts`; `scripts-execution.ts` | Le Worker et l’objet planche existent ; les méthodes peindre/changer de balise/mettre à l’échelle ne sont pas attestées dans l’API de script examinée. |
| F20.3 | **Absent** | `panneau-scripts.tsx`; `scripts-edites.ts` | Gérer des scripts ne prouve pas un enregistrement natif de commandes avec témoin et script résultant. |
| F20.4 | **Absent** | `planche-recentes.mjs`; `registre-commandes.ts` | Répéter la dernière commande ne constitue ni la bibliothèque de 9 macros ni leur rejeu sur sélection. |
## F22 — Fabrication

| Lot | État | PR / SHA de fusion et code ou test | Reste ou limite |
|---|---|---|---|
| F22.0 | **Livré** | [#652](https://github.com/RachEma-ux/Fadi/pull/652) [`927dfd9a`](https://github.com/RachEma-ux/Fadi/commit/927dfd9a2a6d58787efdb489ff0e02f978679311) ; `fabrication-planche.tsx`; `planche-fabrication.mjs` | Extension activable et porte Échanges. |
| F22.1 | **Livré** | [#652](https://github.com/RachEma-ux/Fadi/pull/652) [`927dfd9a`](https://github.com/RachEma-ux/Fadi/commit/927dfd9a2a6d58787efdb489ff0e02f978679311) ; `fabrication.test.ts`; `planche-fabrication.mjs` | Gabarit, découpes, SVG et DXF 1:1. |
| F22.2 | **Absent** | `fabrication-planche.tsx`; `fabrication.test.ts` | Dialogue exact limité au gabarit SVG/DXF ; impression STL et contrôles dédiés non attestés, ancien patch hors main. |
| F22.3 | **Absent** | `fabrication.ts`; `fabrication.test.ts` | Déplier un volume en îlots sans recouvrement n’est pas la mise à plat d’une plaque. |
| F22.4 | **Absent** | `fabrication.ts`; `fabrication.test.ts` | Patron interactif, pli, numéros et languettes non attestés sur main ; branche qualifiée ≠ fusion. |
## F23 — IA et assistants

| Lot | État | PR / SHA de fusion et code ou test | Reste ou limite |
|---|---|---|---|
| F23.0 | **Livré** | [#588](https://github.com/RachEma-ux/Fadi/pull/588) [`c4dd5427`](https://github.com/RachEma-ux/Fadi/commit/c4dd5427faaa8131f2dfc378e91654481f71ad8f) ; `agents-planche.test.ts` | Catalogue fermé et exécution à blanc. |
| F23.1 | **Livré** | [#598](https://github.com/RachEma-ux/Fadi/pull/598) [`14628b16`](https://github.com/RachEma-ux/Fadi/commit/14628b16383280bd81a1d19345181928540f3341) ; [#600](https://github.com/RachEma-ux/Fadi/pull/600) [`0311c71d`](https://github.com/RachEma-ux/Fadi/commit/0311c71dee4aea28d8a8881db345e9ceeebe3b44) ; `agents-mcp.test.ts`; `planche-agents.mjs` | Serveur en lecture et autorisation de portée ; ne pas élargir aux actions dans le serveur. |
| F23.2 | **Livré** (mis à jour le 21.12) | [#798](https://github.com/RachEma-ux/Fadi/pull/798) [`6e5437c4`](https://github.com/RachEma-ux/Fadi/commit/6e5437c4289f22ea76d5ea88136ac70d2787d429) ; `agents-mcp.ts` (`planche_selection`, `planche_quantites`, `planche_capture`) ; `docs/sandbox/lecture-agents.md` ; recette `planche-agents-lecture.mjs` en CI | Relevé du 7.12 : Partiel (contrat étendu sélection/quantités/capture à vérifier) ; ce contrat est fusionné par #798. Sélection et capture : accord explicite, usage unique, 90 s, pont en mémoire (limite déclarée). |
| F23.3 | **Livré** (mis à jour le 21.12) | [#798](https://github.com/RachEma-ux/Fadi/pull/798) [`6e5437c4`](https://github.com/RachEma-ux/Fadi/commit/6e5437c4289f22ea76d5ea88136ac70d2787d429) ; `docs/sandbox/propositions-agents.md` ; recette `planche-agents-propositions.mjs` en CI | Relevé du 7.12 : Partiel (bilan structuré, provenance, rejeu) ; #798 livre l'état relu par le jeton, la provenance « Agent » enregistrée dans la transaction, le journal avec l'empreinte SHA-256 du lot et la revérification à l'accord. Aucun report automatique sur une version collaborative différente (limite déclarée). |
| F23.3bis | **Livré** (mis à jour le 21.12) | [#798](https://github.com/RachEma-ux/Fadi/pull/798) [`6e5437c4`](https://github.com/RachEma-ux/Fadi/commit/6e5437c4289f22ea76d5ea88136ac70d2787d429) ; `docs/sandbox/compagnon-blender.md` ; `outils/blender-planche` ; recette `planche-blender.mjs` en CI | Relevé du 7.12 : Absent ; le compagnon Blender est fusionné par #798 (rendu non contractuel). |
| F23.4 | **Livré** (mis à jour le 21.12) | [#798](https://github.com/RachEma-ux/Fadi/pull/798) [`6e5437c4`](https://github.com/RachEma-ux/Fadi/commit/6e5437c4289f22ea76d5ea88136ac70d2787d429) ; `planche_proposer_script` ; `docs/sandbox/scripts-proposes-agents.md` ; recettes `planche-agents-script.mjs` en CI et `planche-script-agent-worker.mjs` | Relevé du 7.12 : Partiel (branchement natif non prouvé) ; #798 branche la proposition de script relue sur le Worker Scripts, accord avant tout calcul, lot reconstruit par le serveur. |
| F23.5 | **Livré** (mis à jour le 21.12) | [#798](https://github.com/RachEma-ux/Fadi/pull/798) [`6e5437c4`](https://github.com/RachEma-ux/Fadi/commit/6e5437c4289f22ea76d5ea88136ac70d2787d429) ; `docs/sandbox/catalogue-propositions-metier.md` ; `agents-actions-natives.test.ts` ; recette `planche-agents-catalogue.mjs` en CI | Relevé du 7.12 : Partiel ; #798 livre six propositions métier natives et leur preuve d'intégration. Booléens, scènes, débit et exports restent non exposés aux propositions (limite déclarée). |
| F23.6 | **Hors engagement** | roadmap | Conditionnel, attendre décision de Roch. |
| F23.7 | **Hors engagement** | roadmap | Différé, coût/architecture hors de ce relevé. |

## Priorisation proposée, sans visa de code

1. **Éviter les doubles travaux.** Reconfirmer avec Claude les intégrations déjà annoncées, notamment F04.2/4, F17 fuseau, F18 et F22. #749 a été fusionnée depuis le relevé (`9755fa75`) : ne pas la rouvrir ; #760, #761 et #767 étaient encore ouvertes au relevé. F19, F02.0–6 et F03.0–3 ne forment pas de nouvelles séries.
2. **Proposer après visa des unités de 2 ou 3 lots.** F20.1–2 avant F20.3–4 ; F11.2–3 avant F11.4, puis F11.6 ; F14.2–3 puis F14.4/R ; F07.8a précède F07.8b. F11.5 et F11.7 sont examinables séparément. Regrouper F07.7 avec un lot compatible seulement après contrôle des fichiers partagés.
3. **Clore les écarts partiels d’abord sur des témoins.** Distinguer SVG/PNG du DXF de F10.5, valider deux/ trois niveaux pour F14.R et ne décider le complément DXF par niveau de F07.R qu’après validation du besoin. Les fondations de Cas 4 et des moteurs restent propriété de leurs fils.

## Contrôles de ce relevé

- 18 suites, **238 tests unitaires verts** en copie locale. SHA Git des 18 fichiers de tests identiques à la référence distante ; exécution sur la copie, pas reconstruction intégrale de main ni vérification CI. Suites : courbes, congés, rampes, menuiseries, toitures, façades, métrés, scènes, solaire, irradiation, thermique, dynamiques, variations, fabrication et agents.
- Chromium non joué : aucune recette ajoutée ni revendiquée par le patch documentaire. Les scripts cités sont des preuves de présence, distinctes d’une exécution réussie.
- Le patch ajoute uniquement ce document ; aucun code, test, migration ou workflow modifié. Les résultats du garde de continuité et du contrôle de frontières sont transmis avec le patch.
