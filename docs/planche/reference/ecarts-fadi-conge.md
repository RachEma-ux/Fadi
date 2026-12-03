# Écarts Fadi — congé et chanfrein (cas 4 du catalogue des extensions, lot C1, suite point 6)

Référence du panneau « Congé et chanfrein » (fiches D2-F1-001 et D1-F2-035 du catalogue des extensions ; maquettes
`c1-suite-6a-conge.png` et `c1-suite-6b-conge-2d.png`, accordées par le maître d'ouvrage le 29 novembre 2026 avec le
point 43 : coins à trois arêtes arrondis au départ, refus d'ensemble sur un volume, en 2D les autres angles traités et
l'angle fautif refusé et dit). Exigences reprises du fil F02 (`analyses/familles/F02-Modification/Mission.md`, mission M1).

## § 1 — Ce qui est livré

- **Commande** : Ctrl+Maj+Espace, Maj+Q, W (famille Modification du menu par familles ; icône et entrée dans Outils,
  panneau du même nom). Le panneau suit le choix : arêtes d'un volume (3D), une face plane ou deux arêtes concourantes
  hors volume (2D).
- **3D** (`conges-3d.ts`) : chaque arête choisie borde deux faces planes ; les faces reculent (congé : t = r / tan(α/2) ;
  chanfrein : deux distances) et une bande les relie (segments adoucis tangents, ou une facette). Aux sommets de trois
  arêtes : une arête choisie, la bande s'arrête sur la troisième face qui reçoit le profil ; deux arêtes, onglet sur le plan
  de la troisième arête ; trois arêtes, triangle sphérique (arrondi) ou onglets. Arêtes rentrantes traitées (matière
  ajoutée). Contrôle : la forme reste fermée là où elle l'était. Matières et balises des faces gardées, un pas.
- **2D** (`conges-2d.ts`) : arc tangent (ou segment) sur chaque angle d'une face (saillant ou rentrant), ou entre deux arêtes
  concourantes raccourcies jusqu'à l'arc ; l'arc est une courbe « arc » ; la face garde sa matière ; un pas.
- **Réglages par interactivité** : genre, rayon, distances du chanfrein, coins dans le panneau ; segments dans la vue
  (+ / −, Ctrl + molette) ; Entrée applique, Échap annule. Aperçu bleu des nouvelles arêtes, refus en rouge ; rien n'est
  modifié avant « Appliquer ». Aucune valeur n'est inventée : rayon, distances et segments sont ceux saisis (rayon
  0,12 m et 6 segments au départ, valeurs de réglage).

## § 2 — Écarts à la maquette

| # | Maquette | Livré | Raison |
|---|---|---|---|
| 1 | Socle et 4 arêtes du dessus : « Coins à trois arêtes : 4, raccord arrondi » ; « 28 (4 bandes de 6 + 4 coins) ». | « 0, raccord arrondi · 4 à deux arêtes, en onglet » ; « 24 (4 bandes de 6) ». | À un coin où deux arêtes seulement sont choisies (l'arête verticale reste vive), les deux bandes se coupent naturellement en onglet, sans face de coin. Le réglage arrondi / onglet vaut pour les coins où les trois arêtes sont choisies. |
| 2 | Lettres A à F posées dans la vue à côté des angles (2D). | Lettres dans le tableau seulement (ordre de la boucle) ; l'angle refusé est entouré de rouge dans la vue. | Étiquettes de la vue : à ajouter si le besoin est confirmé. |
| 3 | 2D : message « décochez E ou réduisez le rayon ». | « Réduisez le rayon ». | Le tableau n'a pas de case à cocher par angle (la maquette n'en montre pas). |
| 4 | Coin à deux arêtes d'angles inégaux. | Refusé, dit (« coin non pris en charge »), rien n'est modifié. | L'onglet exact entre deux bandes d'ouvertures différentes n'est pas plan ; refus plutôt qu'une forme ouverte. |
