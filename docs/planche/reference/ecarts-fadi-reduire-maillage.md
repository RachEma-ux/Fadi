# Écarts Fadi — réduire le maillage (cas 4 du catalogue des extensions, lot C1, suite point 4)

Référence du panneau « Réduire le maillage » (fiche D3-F15b-001 du catalogue des extensions ; maquettes
`c1-suite-4a-reduire.png` et `c1-suite-4b-refus.png`, accordées par le maître d'ouvrage le 29 novembre 2026 — point 18 —
avec 18a, un composant change dans toutes ses occurrences, et 18c, refus quand l'écart réel dépasse l'écart admis).

## § 1 — Ce qui est livré

- **Commande** : Ctrl+Maj+Espace, Maj+I, R (famille Échanges du menu par familles ; icône et entrée dans Outils, panneau du
  même nom). Un seul groupe ou composant sélectionné, dans le contexte ouvert.
- **Cible** : part des faces gardées (%), écart maximal admis (mm), angle au-delà duquel une arête est vive (°). Départ :
  20 %, 5 mm, 30° (valeurs de réglage, jamais des données du projet).
- **Calcul** : hors du fil principal (travailleur), arrêté au-delà de 5 s avec un refus dit ; la Planche reste utilisable.
  Contraction de demi-arêtes guidée par les quadriques d'erreur ; un sommet n'est fondu que si la surface reste une
  surface et qu'aucun triangle ne se retourne ; les sommets d'une arête vive, d'un bord ou d'une arête partagée par plus de
  deux triangles ne bougent pas.
- **Aperçu** : faces avant et après, écart réel mesuré (dans les deux sens : sommets, milieux d'arêtes et centres des
  triangles de chaque maillage jusqu'à la surface de l'autre), arêtes vives gardées ; rien n'est modifié.
- **Réduire** : un seul pas d'historique ; la définition est remplacée, son nom et ses métadonnées gardés ; un composant
  change dans toutes ses occurrences (18a) ; matière, balise, niveau et nom de l'objet gardés ; matière des faces reprise.
- **Refus dits** : écart réel au-delà de l'écart admis (18c : « Réduire » grisé, écart en rouge, refus aussi dans la barre
  d'état), objet verrouillé, objet qui contient d'autres objets, objet sans face, réglage illisible, rien à retirer.

## § 2 — Écarts à la maquette

| # | Maquette | Livré | Raison |
|---|---|---|---|
| 1 | Aperçu « Avant / Après » dessiné côte à côte dans la vue. | Aperçu chiffré dans le panneau seulement ; le dessin change à « Réduire » (Annuler revient). | Le dessin d'un second objet fantôme demande un calque d'aperçu dans la vue, absent aujourd'hui. |
| 2 | « Aussi dans Contrôle et nettoyage (Maj+F8), sur un objet lourd relevé. » | Non livré ; la note du pied dit « Un seul pas d'historique. » | Un « objet lourd » suppose un seuil de faces ; aucun seuil n'est donné, il n'est pas inventé. À décider avec le maître d'ouvrage. **Repris par F06, lot 4 (point 68, 30.11.2026)** : section « Objets les plus lourds » du Contrôle, classement sans seuil, et « Réduire le maillage » sur la ligne choisie (Ctrl+Maj+Espace, Maj+I, W). |
| 3 | Matières gardées dans tous les cas. | Un objet dont les faces portent des matières différentes (ou une matière au verso) est refusé, dit. | La réduction fond des faces voisines : garder la frontière entre deux matières demande de la traiter comme une arête vive, à faire. **Repris par F06, lot 5 (point 68, 30.11.2026)** : la frontière entre deux matières (recto et verso comptés ensemble) est gardée comme une arête vive ; plus de refus « matières » ; l'aperçu dit les matières et les frontières gardées. |
| 4 | Faces comptées. | « Faces » = faces de la Planche ; un quadrilatère plan devenu deux triangles compte pour deux après réduction. | Les faces planes voisines ne sont regroupées que si elles restent coplanaires. |
| 5 | Les arêtes non vives d'un objet adouci restent adoucies. | Respecté ; un objet sans arête adoucie reste à arêtes dures. | — |
