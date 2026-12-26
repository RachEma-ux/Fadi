# LIV-021 · Terrain, maquette et désignation native

[Portage de Dot 10](https://github.com/RachEma-ux/Fadi/commit/5c5f2133f8debcdeb2b6aa11c8f592e3d2387712) sur la base `86129c8e13`. La recette appelle les deux contrôles par les index publics de Planche et de l’Atelier. Le rendu, les outils, les identifiants natifs et le format IFC restent inchangés.

La clé `revisionPlanche` fournie par l’hôte doit inclure l’identité du dessin et sa révision locale. Deux dessins peuvent avoir la même occurrence locale et la même version de source. Le test de changement de dessin emploie donc deux clés de scène distinctes.

- Planche : après un impact natif, un objet terrain est identifié par l'occurrence racine, la version d'affichage et les versions des sources, non par son nom. Au retour d'une interaction tardive, si l'un change, la sélection est caduque et un nouvel impact est nécessaire. Recharger ce terrain ne change ni la désignation de la maquette ni son GlobalId IFC. Le SIG est lu dans le repère du lot 05, en mètres et avec contrôle du datum avant de comparer z.
- Atelier : le semis Delaunay natif extrapole **à l'intérieur** des lacunes du semis (une lacune n'est pas l'extérieur de l'enveloppe). Le banc montre une altitude reconstituée au centre là où la Planche garde une lacune. Ne pas créer le terrain paramétrique dans ce cas. Le contrôle de l'import pilote n'admet que des facettes exactement équivalentes (indices identiques, ordre et orientation indifférents), sans modifier la méthode native. Il refuse aussi une diagonale différente pour éviter des z différents. Limite de l'échantillon qualifié : 1 000 points. Un résultat refusé reste une référence non convertie ; ne pas interpoler ni le supprimer.

Les positions en plan suivent l’arrondi au micromètre de `terrain.creer`. L’admission garde les coordonnées d’origine pour le relief. Le test `terrain-site-topologie.test.ts` compare le refus de deux points distants de 0,4 micromètre sur l’axe X avec celui de la commande native, puis vérifie la création avec les coordonnées exactes au premier arrondi distinct.

## Recette reproductible après le lot 05

    node --import tsx --test docs/workstreams/moteur-3d/recette-10-terrain-superposition.mts

La cinquième épreuve diffère la réponse du premier impact jusqu’après le remplacement du terrain. Seul le second impact est recevable.

Jeu synthétique local : vrai nord 30°, source A→B, sélection native de la maquette et export IFC4 relu, SVG/WebGL non requis. Sont testés l'accord d'altitude, la stabilité du GlobalId, le rejet d'un impact ancien, d'un datum différent, d'une lacune, d'une autre triangulation et d'entrées hors périmètre. Les modules natifs comparés à main sont terrain-site.ts, batiment-p2.ts et outils/selection.ts. Le contrôle n'atteste ni une maquette P.118, ni le parcours navigateur, ni le transfert Atelier/Planche de fichiers de projet.
