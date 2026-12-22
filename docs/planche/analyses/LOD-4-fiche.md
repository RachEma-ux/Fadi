# LOD-4 · Trous de dalle dans les métrés Atelier

Visas : [projection](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7482024972), [contours invalides](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7482362069), [sorties : option B](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7484332926).

**Détail visible dans le rapport HTML ; écran Tableaux et feuilles inchangés (LOD-4c).** Le tableau de synthèse produit la sous-section « Trous de dalle » ; seul le rapport existant l'affiche. Le traitement n'ajoute ni route, ni commande, ni géométrie, ni écriture. Les deux CSV et l'empreinte historique du tableau restent inchangés afin de préserver les feuilles. Seule l'empreinte du rapport intègre le détail. Les documents produits restent en français selon D-163.

- La ligne parent donne le brut, les vides et le net lorsqu'ils sont évaluables, avec niveau et identité de la dalle. Chaque contour reçoit une ligne avec sa référence à la révision, son aire en plan et sa fonction. Rang et empreinte sont des références de lecture, pas une identité persistante. Pas de second total ni d'extrapolation en 3D.
- La fonction reste « non évaluée » sauf déclaration persistée (LOD-4b, ci-dessous). Le journal ne prouve pas la filiation d'un trou : rien n'est déduit pour les trous existants, ni pour un trou de même contour ajouté à la main.
- Si l'inclusion ou le non-recouvrement ne sont pas établis, le détail signale le contour ; son aire et la décomposition de la dalle ne sont pas chiffrées. Le brut peut rester disponible si l'hôte est fiable. L'écart brut–net historique est un constat du modèle, non un défaut de LOD-4.
- « Objets par phase » compte les dalles sans lire leurs trous ; « Perçages » lit les opérations des solides exacts. Le débit, les assemblages, les autres sources de métrés et l'IFC restent hors périmètre.

## Témoins

1. Dalle de 20 m² bruts avec un vide de 2 m² : net historique de 18 m². Deux trous, remplacement à aire égale, retrait, annulation native et relecture JSON.
2. Un trou hors dalle et deux recouvrants : 16 m² bruts, net historique 10 m², trois signalements et aucune décomposition des vides. Un trou peut sortir d'un hôte concave même si ses sommets sont tous à l'intérieur.
3. P.118, blob Git `5dddff454cef4ff079aa4cc4c6c26c4a4da8e7c5` : six dalles dont cinq trouées, 20 contours et 25 lignes de détail. Toiture et son trou hors lot. Les 20 fonctions restent non évaluées ; sur une dalle au contour non fiable, quatre aires le restent aussi. Agrégats historiques identiques.
4. À aire constante, un déplacement modifie l'empreinte du rapport mais ni l'empreinte historique exploitable par les feuilles ni les deux CSV.

## LOD-4b · Fonction des trémies d'escalier

Seule la commande `escalier.tremie` déclare une fonction. Elle ajoute sur la dalle `fonctionsTrous` : l'empreinte du contour percé, la nature « tremie-escalier » et l'escalier. Le détail lit cette déclaration quand l'empreinte désigne un seul trou de la dalle et une seule déclaration ; la cellule « Fonction » affiche alors « Trémie d'escalier » suivi de l'identifiant de l'escalier. Tout autre trou reste « non évalué ».

- `objet.modifier`, `objet.creer` et `dalle.creer` refusent `fonctionsTrous`. La relecture d'archive revalide la déclaration : elle ne garde que les entrées dont le contour est un trou de la dalle et dont l'escalier existe.
- Copier la dalle avec son escalier reporte la fonction vers l'escalier copié ; copier la dalle sans lui laisse le trou copié non évalué. Supprimer l'escalier copié ou l'original ne touche que sa propre dalle. Le presse-papiers ne reprend pas la fonction au collage, et le dit dans ses remarques.
- Modifier ou retirer le trou fait tomber sa déclaration ; l'annulation la rend. Modifier un autre paramètre de la dalle la garde. Déplacer, tourner, mettre en miroir ou mettre à l'échelle la dalle entière reporte la déclaration sur le contour transformé. Supprimer l'escalier retire sa déclaration dans la même opération, et l'annulation la rend ; à la lecture, une déclaration vers un escalier absent ne qualifie jamais le trou.
- L'empreinte historique du tableau, les deux CSV, l'IFC, Planche et Studio restent inchangés. Seuls le rapport HTML et son empreinte montrent la fonction.

Témoins : `quantites-tremies-escalier.test.ts` (déclaration, trou ordinaire non évalué, inverse exact, relecture JSON, même contour ajouté à la main sans fonction et sorties historiques identiques, retrait et modification, transformations, suppression de l'escalier et annulation, copies et collage, refus et relecture d'archive).
