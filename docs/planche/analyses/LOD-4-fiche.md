# LOD-4 · Trous de dalle dans les métrés Atelier

Visas : [projection](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7482024972), [contours invalides](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7482362069), [sorties : option B](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7484332926).

**Détail visible dans le rapport HTML ; écran Tableaux et feuilles inchangés (LOD-4c).** Le tableau de synthèse produit la sous-section « Trous de dalle » ; seul le rapport existant l'affiche. Le traitement n'ajoute ni route, ni commande, ni géométrie, ni écriture. Les deux CSV et l'empreinte historique du tableau restent inchangés afin de préserver les feuilles. Seule l'empreinte du rapport intègre le détail. Les documents produits restent en français selon D-163.

- La ligne parent donne le brut, les vides et le net lorsqu'ils sont évaluables, avec niveau et identité de la dalle. Chaque contour reçoit une ligne avec sa référence à la révision, son aire en plan et sa fonction. Rang et empreinte sont des références de lecture, pas une identité persistante. Pas de second total ni d'extrapolation en 3D.
- La fonction reste « non évaluée », y compris après une commande trémie, un remplacement ou une annulation. Le journal ne prouve pas sa filiation. Aucune trace persistante ajoutée (LOD-4b non engagé).
- Si l'inclusion ou le non-recouvrement ne sont pas établis, le détail signale le contour ; son aire et la décomposition de la dalle ne sont pas chiffrées. Le brut peut rester disponible si l'hôte est fiable. L'écart brut–net historique est un constat du modèle, non un défaut de LOD-4.
- « Objets par phase » compte les dalles sans lire leurs trous ; « Perçages » lit les opérations des solides exacts. Le débit, les assemblages, les autres sources de métrés et l'IFC restent hors périmètre.

## Témoins

1. Dalle de 20 m² bruts avec un vide de 2 m² : net historique de 18 m². Deux trous, remplacement à aire égale, retrait, annulation native et relecture JSON.
2. Un trou hors dalle et deux recouvrants : 16 m² bruts, net historique 10 m², trois signalements et aucune décomposition des vides. Un trou peut sortir d'un hôte concave même si ses sommets sont tous à l'intérieur.
3. P.118, blob Git `5dddff454cef4ff079aa4cc4c6c26c4a4da8e7c5` : six dalles dont cinq trouées, 20 contours et 25 lignes de détail. Toiture et son trou hors lot. Les 20 fonctions restent non évaluées ; sur une dalle au contour non fiable, quatre aires le restent aussi. Agrégats historiques identiques.
4. À aire constante, un déplacement modifie l'empreinte du rapport mais ni l'empreinte historique exploitable par les feuilles ni les deux CSV.
