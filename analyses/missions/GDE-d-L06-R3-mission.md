# GDE L06-R3 — Profondeur de l’aperçu axonométrique

La correction part de `e5bc0afc`, arbre `bd65d1ea`. Après un recul de la caméra, la pente en coordonnées écran pouvait faire passer la face arrière devant la face touchée par le rayon. Le nombre de calques masqués pouvait aussi amplifier le décalage. [Mandat](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7898853413) · [Contre-revue L06-R2](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7898747441)

Pour plusieurs calques opaques, une passe de profondeur relève la surface la plus proche avec les mêmes triangles que la passe couleur. La seconde passe dessine les calques visibles dans l’ordre déclaré, avec une marge fixe du tampon pour les arrondis des faces coplanaires. Une fois cette marge dépassée, le tampon occulte les faces arrière. La sélection conserve le rayon et le départage de L06-R2.

L’adaptateur expose aussi le rang compact des calques visibles. Le rang de composition reste disponible pour les translations L07. Les deux passes partagent les géométries GPU. Le volet ne monte la passe de profondeur que lorsque deux calques opaques ou plus sont visibles.

## Périmètre et recette

- `apps/web/src/modules/geodata/panneaux/DiagrammeAxonometrie.tsx` pour le rendu et la libération des ressources.
- `apps/web/src/modules/geodata/etat/adaptateur-axonometrie.ts` et son test pour les deux rangs.
- `apps/web/e2e/gde-axonometrie-hote.tsx` et `gde-axonometrie.mjs` pour AB et BA, calques de tailles différentes, écart de 5 mm et trois calques masqués. Lire les pixels après chacun des six reculs, puis choisir au centre à la souris (FR, 1 280 px) et au toucher (EN, 390 px).
- `CHROMIUM_PATH=/usr/bin/chromium node e2e/gde-axonometrie.mjs` depuis `apps/web`. Rejouer ensuite `e2e/gde-eclate.mjs` après report de L07, avec l’ordre des calques, la transition et la révocation.

La marge de rendu est mesurée en unités du tampon, qui dépendent du pilote. Le banc logiciel de profondeur 24 bits compare plusieurs marges fixes sur les témoins, dont des plans rapprochés à 0,1 mm. Les mesures des géométries sources restent dans leur repère certifié.
