# Écarts Fadi — volume vers bâtiment (cas 4 du catalogue des extensions, lot C1, suite point 5a)

Référence du panneau « Volume vers bâtiment » (fiche D4-F5-023 du catalogue des extensions ; maquette
`c1-suite-5a-volume.png`). Maquette et choix accordés par le maître d'ouvrage le 29 novembre 2026 (point 20 de la liste consolidée) : 20a, le volume est gardé et masqué ; 20c, le dernier étage prend le reste quand
la hauteur du volume n'est pas un multiple de la hauteur d'étage.

## § 1 — Ce qui est livré

- **Commande** : Ctrl+Maj+Espace, Maj+B, W (famille Bâtiment du menu par familles ; icône et entrée dans Outils, panneau du
  même nom). Un seul groupe ou composant sélectionné à la racine du dessin (les niveaux sont ceux du dessin entier).
- **Volume lu** : prisme droit vertical — une face plane en bas, la même emprise en haut, des faces verticales ; emprise
  sans trou ; position et rotation de l'objet prises en compte.
- **Réglages** : hauteur d'étage, épaisseur des murs et leur côté (intérieur : le contour est leur face extérieure ; axe ;
  extérieur), épaisseur des dalles, nom et altitude du premier niveau. La hauteur d’étage et l’épaisseur de dalle sont saisies explicitement ;
  l’épaisseur murale proposée reste un réglage, et « R » part au pied du volume. Noms suivants : « R » ou « RDC » donnent R+1,
  R+2… ; « R+n » continue ; un autre nom reçoit « +1 », « +2 »…
- **Aperçu** : tableau avec un plan par niveau (altitude, murs, dalle, contours des poteaux, surface brute), total et note « surface brute indicative (emprise ×
  étages), jamais une surface de plancher réglementaire » ; rien n'est modifié.
- **Créer** : un pas d’historique par étage, du bas vers le haut ; par étage un niveau, une dalle « plancher » sur l'emprise (dessus à l'altitude du
  niveau plus son épaisseur), un mur par côté du contour posé sur la dalle jusqu'au niveau suivant, murs et dalle rattachés
  au niveau. Les poteaux qualifiés deviennent des volumes natifs IfcColumn, de la dalle à la sous-face supérieure.
  Le volume source est gardé et masqué uniquement au dernier étage (20a) ; Annuler ce dernier étage le rend visible.
- **Refus dits** : objet absent ou verrouillé, objet qui n'est pas un volume d'esquisse, emprise percée, réglage illisible,
  étage plus bas que sa dalle, niveau de même nom déjà présent (sans tenir compte des majuscules), construction impossible
  (rien n'est créé).

- **Poteaux et rapport** : attribuer explicitement un groupe (y compris un groupe de calque DXF natif) à un étage proposé.
  L’import existant et les noms de calques restent inchangés. Les empreintes fermées, horizontales et à l’intérieur de
  l’emprise utile sont vérifiées sans modifier les sources. Les contours ouverts, ambigus ou en conflit sont décrits,
  avec leur source et leur position si disponible ; une attribution périmée bloque toute la création.

## § 2 — Écarts à la maquette

| # | Maquette | Livré | Raison |
|---|---|---|---|
| 1 | Raccourci Ctrl+Maj+Espace, Maj+B, U. | Ctrl+Maj+Espace, Maj+B, W. | U est déjà pris par l'extension « Sécurité et accessibilité » (son test de règle d'or l'a relevé) ; W est libre. Le plan scanné (5b) passe de même de P (pris par « Coordination et structure ») à Q. |
| 2 | Aperçu en bleu (dalles et murs) dessiné dans la vue. | Plan des dalles, axes des murs et contours des poteaux par étage, dans le panneau ; le dessin natif apparaît à « Créer ». | L’aperçu du panneau ne change ni la scène 3D ni l’historique. |
| 3 | Emprise quelconque. | Emprise percée (cour intérieure) refusée, dite. | Murs et dalles d'une cour demandent une trémie et des murs tournés vers la cour : à faire si le besoin est confirmé. |
| 4 | Volume dans un contexte ouvert. | Volume à la racine du dessin seulement. | Les niveaux sont ceux du dessin entier ; des murs créés dans un groupe ouvert ne seraient plus des murs de la Planche. |
