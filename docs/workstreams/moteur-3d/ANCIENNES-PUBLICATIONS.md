# Anciennes publications : ce qui reste, ce qui suit

Lot E10 (PLA-442, G5-007, F7R-035, STU-599), 25.12.2026. Règle tranchée par le coordinateur le 25.12.2026 :

> **Un lien suit le lecteur du jour, un fichier hors ligne ne change jamais.**

| | Fichier hors ligne | Lien |
| --- | --- | --- |
| Lecteur | celui du jour de la publication, embarqué | celui du jour de la lecture |
| Plans, textes, dessin, couleurs des matières | figés | figés |
| Caméras | figées | figées, sauf l'arrivée (cadrée hors des textes, même direction de vue) |
| Ciel, lumière, halo, reflets, habillage | figés | suivent le lecteur |
| Audience | celle de qui tient le fichier | jamais élargie (Q19) |

## Écarts voulus d'un ancien lien

Tout autre écart est un défaut.

- **Ciel et lumière selon la hauteur du soleil** : une vue de jour ne montre plus le ciel du soir (`007620c4b`), ciel calculé et reflets (`0403039ea`), plus de halo de jour (`f3d1c9b9f`).
- **Faces sans matière** : blanc mat, au lieu du métal sombre que glTF impose par défaut (`1be883e8a`).
- **Arrivée** : le bâtiment se cadre dans la place que laissent le titre et la colonne des plans (`2763f06e0`).
- **Lisibilité** : voile sous les textes et les boutons (`5d75f1a6d`, `1be883e8a`).
- **Étiquettes** : un local, une porte ou une baie se touche et ouvre sa fiche, avec ce que la publication porte déjà (PLA-366).
- **Liste des plans** : repliée à l'ouverture (D15).
- **Pièces découvertes** : un étage levé ou caché rend l'éclairage du ciel à ce qu'il couvrait, si la publication a des calques animés et la lumière des pièces (X-425).

## Audience

Une publication antérieure au choix de l'audience est « moi seul » depuis la migration 0106 : personne n'avait fait ce choix, son auteur la rouvre en un geste, au même lien (PLA-431). Rien ne l'élargit, pas même une lecture.

## Preuves

- **Portage C2** : la même publication, lue par le lecteur d'avant (`3399f3ea7`) et par le lecteur porté (`2a515ac44`), donne 0 pixel différent sur quatre plans de 960 × 600.
- **En CI** : `apps/web/e2e/planche-publication-ancienne.mjs` rejoue un fichier et un lien produits par le code d'avant (`apps/web/e2e/donnees/publication-avant-portage/`).
- **Images de la visionneuse** : `visionneuse-a9.test.ts` contrôle chaque adresse d'un `srcset`, d'un `imagesrcset` et d'un `image-set()`, pas seulement la première.

Pour comparer deux images du lecteur, fixer l'horloge et le hasard, mais jamais `Math.random` à une seule valeur : les matières prennent alors toutes le même identifiant et la même couleur, et une erreur de matière ne se voit plus.

## Ligne lente

Poser une ligne comparait chaque face du plan à toutes les autres. Les deux recherches passent par un index (`recherche-faces.ts`), avec les mêmes règles, le même ordre et les mêmes identifiants. Sur la tête `babb1b256`, faces séparées dans un même plan, ligne posée dehors, médiane de quatre gestes (un seul à 10 000 avant), même modèle à l'octet :

| Faces | Avant | Après |
| ---: | ---: | ---: |
| 1 000 | 0,14 s | 0,10 s |
| 3 000 | 1,25 s | 0,22 s |
| 10 000 | 14,4 s | 0,94 s |

Le reste croît avec le nombre de faces, plus avec son carré ; à 10 000 faces, une seconde demeure (copie du modèle).
