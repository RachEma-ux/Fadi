# Mission Dot 10 — Terrain, maquette et désignation native

3D de référence, sans changer le renderer, les outils, les identifiants natifs ni le format IFC. Ce candidat fournit deux garde-fous appelables ; il n'ajoute aucune commande aux hôtes et ne déplace aucun objet du projet.

- Planche : après un impact natif, un objet terrain est identifié par l'occurrence racine, la version d'affichage et les versions des sources, non par son nom. Au retour d'une interaction tardive, si l'un change, la sélection est caduque et un nouvel impact est nécessaire. Recharger ce terrain ne change ni la désignation de la maquette ni son GlobalId IFC. Le SIG est lu dans le repère du lot 05, en mètres et avec contrôle du datum avant de comparer z.
- Atelier : le semis Delaunay natif extrapole **à l'intérieur** des lacunes du semis (une lacune n'est pas l'extérieur de l'enveloppe). Le banc montre une altitude reconstituée au centre là où la Planche garde une lacune. Ne pas créer le terrain paramétrique dans ce cas. Le contrôle de l'import pilote n'admet que des facettes exactement équivalentes (indices identiques, ordre et orientation indifférents), sans modifier la méthode native. Il refuse aussi une diagonale différente pour éviter des z différents. Limite de l'échantillon qualifié : 1 000 points. Un résultat refusé reste une référence non convertie ; ne pas interpoler ni le supprimer.

## Recette reproductible (APRÈS le lot 05)

    node --import tsx --test docs/workstreams/moteur-3d/recette-10-terrain-superposition.mts

Jeu synthétique local : vrai nord 30°, source A→B, sélection native de la maquette et export IFC4 relu, SVG/WebGL non requis. Sont testés l'accord d'altitude, la stabilité du GlobalId, le rejet d'un impact ancien, d'un datum différent, d'une lacune, d'une autre triangulation et d'entrées hors périmètre. Les modules natifs comparés à main sont terrain-site.ts, batiment-p2.ts et outils/selection.ts. Le contrôle n'atteste ni une maquette P.118, ni le parcours navigateur, ni le transfert Atelier/Planche de fichiers de projet.
