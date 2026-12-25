# Grandes scènes 3D (PLA-302, lot E03)

Couche commune de la Planche et de la présentation, sans réglage ni changement d'écran.

| Module (`apps/web/src/lib/moteur-3d/`) | Rôle |
|---|---|
| `niveaux-de-detail.ts` | Traits de même style réunis ; objets opaques de même matière regroupés ; grands maillages dessinés par zones ; zones libérées au-delà d'un budget de mémoire |
| `allegement.ts` | Présentation dense : maillage lointain dessiné avec moins de triangles, à moins d'un pixel de sa forme exacte |

## Règles
- **Rien ne lit la version dessinée.** Accrochage, cotes, coupes, exports et images lisent le modèle ; un rayon touche la forme exacte. `objetTouche(impact)` rend le nom et les données de l'objet désigné dans un lot : à utiliser à la place de `impact.object`.
- **L'ordre de dessin ne change pas.** Les zones suivent l'ordre des triangles du maillage (`ordonnerZones`, à appeler une fois sur le moteur de rendu) ; un objet transparent, à matières multiples, animé ou suivi un par un reste seul.
- **Vue éclatée :** la Planche garde ses groupes par étage ; les zones ne s'y ajoutent pas.
- **Contexte perdu :** les tableaux restent en mémoire vive, three.js les renvoie.

## Seuils
| Seuil | Valeur | Pourquoi |
|---|---|---|
| Zone | 4 096 éléments au moins, 24 zones au plus par maillage | Une petite scène reste en un dessin |
| Forme répétée | plus de 2 048 sommets : tampon unique gardé | La copier coûterait plus que ses dessins |
| Lots d'une scène | 96 Mo | Au-delà, objets dessinés un par un |
| Zones chargées | 256 Mo, 64 Mo au téléphone ; 60 images gardées | Un aller-retour de caméra ne renvoie rien |
| Allègement | scène de 20 000 triangles ; alléger sous 0,7 pixel, revenir au-dessus de 1 | Deux seuils : la version n'hésite pas |

## Limites
- L'allègement ne sert que la présentation. Dans la Planche, chaque face porte ses arêtes dessinées : les zones suffisent.
- Un maillage texturé ou à carte de lumière garde sa forme exacte.
- La vue éclatée dessine toujours le modèle entier.

Recette : `apps/web/e2e/planche-grande-scene.mjs`.

## Calques animés

Un nœud que l'hôte déplace ou cache (étage qui se lève, toit retiré) se déclare à `regrouperObjets` et à `zonerEnfants` : ses objets se regroupent entre eux et restent sous lui. L'allégement suit la place du moment, jamais celle de l'ouverture.
