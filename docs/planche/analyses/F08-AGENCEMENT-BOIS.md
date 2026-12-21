# F08.5–6 — Façades, tiroirs, linéaires et niches

## F08.5 : façades et tiroirs

- Porte Bâtiment, touche 5. Pointer la face avant d’un caisson et vérifier l’aperçu des rangées, colonnes, six jeux et recouvrements par rive. Le profil plat ou à cadre devient une sous-définition de panneaux natifs. Remplacer la façade préserve son occurrence et le corps du caisson ; les réglages de façade sont rejoués après une édition compatible du caisson.
- Le tiroir provient d’une boîte orthogonale et conserve son occurrence. Parois et fond sont débitables ; coulisses et poignée, représentées par leurs cotes explicites, ne sont pas des panneaux de débit. Un entraxe ou un jeu impossible, une référence absente ou une boîte déformée ne déclenchent pas de mutation.
- Les attaches de poignée sont identifiées par leur référence et leurs positions. Le perçage physique appartient à F08.7 ; aucune valeur standard de quincaillerie n’est présumée.

## F08.6 : linéaire et niche

- Porte Bâtiment, touche 6. Deux bornes, puis aperçu, correction possible dans Mesures et confirmation. Le solveur borné retient uniquement des largeurs sourcées. Le seuil de fileur est saisi ; un résultat trop complexe, trop court ou non sourcé est refusé.
- Une niche en biais conserve les caissons orthogonaux. Les fileurs adoptent le biais relevé sur leur épaisseur. Le plan de travail est une pièce continue ; les rectangles de réservation demandent des dimensions explicites et sont creusés dans les deux faces. Les réservations contiguës, superposées ou débordantes sont refusées.
- Plinthe et corniche reprennent la pose native de profilés sur arêtes. Crédence et socle sont des panneaux continus. Il ne s’agit pas d’un assistant automatique d’implantation.

## Vérifications

Recette navigateur `planche-agencement-bois.mjs` sur application et base jetables (loopback et `FADI_BOIS_BASE_JETABLE=1`) : références versionnées, création du caisson, façade après clic et aperçu, implantation avec deux modules et plateau percé, opération en un pas. Témoins locaux modèle et interface : répartition, jeux, remplacements et identités, cinq panneaux par tiroir, coulisses et poignée natives hors débit, volume des reprises d’angle et réservation, tri des largeurs, frontal et catalogue.
