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
  extérieur), épaisseur des dalles, nom et altitude du premier niveau (départ : 2,80 m, 0,20 m à l'intérieur, 0,20 m, « R »
  au pied du volume ; valeurs de réglage, jamais des données du projet). Noms suivants : « R » ou « RDC » donnent R+1,
  R+2… ; « R+n » continue ; un autre nom reçoit « +1 », « +2 »…
- **Aperçu** : tableau par niveau (altitude, murs, surface brute), total et note « surface brute indicative (emprise ×
  étages), jamais une surface de plancher réglementaire » ; rien n'est modifié.
- **Créer** : un seul pas d'historique ; par étage un niveau, une dalle « plancher » sur l'emprise (dessus à l'altitude du
  niveau plus son épaisseur), un mur par côté du contour posé sur la dalle jusqu'au niveau suivant, murs et dalle rattachés
  au niveau ; le volume est gardé, masqué (20a).
- **Refus dits** : objet absent ou verrouillé, objet qui n'est pas un volume d'esquisse, emprise percée, réglage illisible,
  étage plus bas que sa dalle, niveau de même nom déjà présent (sans tenir compte des majuscules), construction impossible
  (rien n'est créé).

## § 2 — Écarts à la maquette

| # | Maquette | Livré | Raison |
|---|---|---|---|
| 1 | Raccourci Ctrl+Maj+Espace, Maj+B, U. | Ctrl+Maj+Espace, Maj+B, W. | U est déjà pris par l'extension « Sécurité et accessibilité » (son test de règle d'or l'a relevé) ; W est libre. Le plan scanné (5b) passe de même de P (pris par « Coordination et structure ») à Q. |
| 2 | Aperçu en bleu (dalles et murs) dessiné dans la vue. | Aperçu chiffré dans le panneau seulement ; le dessin apparaît à « Créer » (Annuler revient). | Le dessin d'objets fantômes demande un calque d'aperçu dans la vue, absent aujourd'hui (même écart que « Réduire le maillage »). |
| 3 | Emprise quelconque. | Emprise percée (cour intérieure) refusée, dite. | Murs et dalles d'une cour demandent une trémie et des murs tournés vers la cour : à faire si le besoin est confirmé. |
| 4 | Volume dans un contexte ouvert. | Volume à la racine du dessin seulement. | Les niveaux sont ceux du dessin entier ; des murs créés dans un groupe ouvert ne seraient plus des murs de la Planche. |
