# Congés Planche — recette F02.R et F03.R
Base : `3b6d7799e6f660d4df93ac9fb885ab4821a3c173`. Visa de recette : commentaire GitHub #7463663017. Aucun code produit, catalogue ou workflow changé.

« Couvert » signifie qu'un témoin positif existe au niveau indiqué, non que Chromium est vert. « Partiel » signale une branche d'application non vérifiée ou une propriété distincte non satisfaite. Un scénario refusé ne prouve pas à lui seul l'intégrité du modèle : la recette compare aussi l'état et l'historique.

| Témoin décidé | Couverture | Preuve et limites |
|---|---|---|
| 1. Arête et chaîne ; rayon, distances et segments | Couvert | Congé 3D, bande sur arête simple, chaîne de quatre arêtes, distance dissymétrique, segments, volume et état fermé ; recettes dédiées modèle + vue. |
| 2. Sommet à trois arêtes | Couvert | Deux raccords natifs : onglet et triangle sphérique, nombre de faces et fermeture. |
| 3. Arête rentrante, face trouée | Partiel | Deux tests modèle : gain de matière sur arête rentrante, et maintien des quatre coordonnées d’un trou sur la face extrudée après congé d’une arête extérieure. Aucune exécution navigateur sur ces témoins. |
| 4. Lissage, matière, balise, niveau | Partiel | Un pas natif avec 8 facettes, 9 arêtes adoucies, un même niveau et bois sur 14 faces. Les six faces d’origine gardent leur balise. Les 8 facettes neuves ne l’héritent pas ; la recette ne présente pas cet héritage comme couvert. |
| 5. Aperçu, validation, Undo unique | Couvert par scénario | Le navigateur doit comparer le modèle complet avant/après aperçu et après l’unique Undo ; le test est écrit, pas lancé dans cet environnement. |
| 6. Rayon impossible | Couvert | Moteur 3D : `refuse/ne-tient-pas`. Recette native : rouge, motif, bouton inactif, modèle et historique identiques au témoin. |
| 7. Deux arêtes concourantes, face 2D | Partiel | Deux arêtes concourantes : unité modèle avec positions exactes des 3 segments. Face 2D : recette Chromium existante couvre 4 arcs et cas partiellement refusé. Pas de scénario navigateur pour les deux segments isolés. |
| 8. Bézier fermé, congé et contrôle de la maquette | Partiel, défaut reproduit | Une face à l’entrée ; après quatre angles annoncés et quatre arcs générés, **zéro face**. La planéité et l’absence de « face gauche » ne sont donc pas validées. Le compteur global sans défaut ne pourrait pas innocenter une face disparue. Aucun correctif produit. |

## Rejeu
- Tests modèle : `vitest run conges-2d conges-3d conges-recette-r courbes-libres modification-f02 registre-sandbox` (64 réussis).
- Registres Web Planche et Interface Sandbox : 15 réussis. Le diff ne touche ni registres ni frontière d'import de production ; le nouveau script diagnostique reste sous e2e. Contrôle global des frontières sur copie intégrée non attesté localement.
- Témoin F03.R (congé sur une Bézier fermée) : rouge avant le correctif F03.R-c (`{"anglesAppliques":4,"facesAvant":1,"facesApres":0,"arcs":4}`) ; devenu le test vitest `packages/sandbox-planche-model/src/f03r-conge-bezier-contre-epreuve.test.ts`, joué par `npm test` (1 face avant, 1 face après).
- Chromium : rejouer `planche-conge.mjs` et `planche-courbes-libres.mjs` dans leurs tranches Planche existantes, sans modification de `E2E_DEFAUT`. Pour reproduire dans l’application, lancer la seconde recette séparément avec `FADI_RECETTE_F03_R=1` ; le mode diagnostic n'est pas activé dans la CI. Conserver les deux captures et la sortie même si le parcours ne produit pas exactement la même géométrie que le témoin modèle. Les deux scripts ont passé `node --check`, pas Chromium ici.
