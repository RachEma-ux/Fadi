# Écarts Fadi — contrôle de la maquette bâtiment (cas 4 du catalogue des extensions, suite du lot C1, point 1)

Référence de la section « Maquette bâtiment » du panneau « Contrôle et nettoyage » (fiche D4-F5-039 du catalogue des
extensions ; maquettes `c1-suite-1a-controle-batiment.png` et `c1-suite-1b-parcours.png`, accordées par le maître
d'ouvrage le 29 novembre 2026 avec les deux propositions : escaliers contrôlés contre les hauteurs des niveaux à
**0,02 m**, tolérance des murs non raccordés **0,10 m** réglable). Modèle : `packages/sandbox-planche-model/src/controle-batiment.ts`.

## § 1 — Ce qui est livré comme maquetté

- Section « Maquette bâtiment » en tête du relevé (Maj+F8), cinq rubriques dans l'ordre de la maquette, chacune avec son
  compte et « Sélectionner » (grisé à 0) ; tolérances saisies dans le texte des rubriques, gardées avec la Planche
  (`reglages.controle.raccord`, `reglages.controle.escalier`), changement en un pas.
- Marques numérotées sur le dessin, comme dans le panneau : rouge pour ce qui casse la maquette (raccord, baie), orange
  pour un rattachement manquant (niveau) ; motif au survol.
- Parcours un à un (Précédent / Suivant / Sélectionner), « Corriger » grisé avec la phrase de la maquette : rien n'est
  corrigé. Ligne d'état « Contrôle : n points du bâtiment, m défauts de dessin » à l'ouverture par Maj+F8, puis « Point
  i / n sélectionné : … » à chaque point.
- Section masquée sans mur, baie, dalle, escalier ni niveau. Aucune nouvelle commande, aucun nouveau raccourci.

## § 2 — Écarts déclarés

1. **Baies sans mur hôte** : dans la Planche une baie vit toujours dans un mur ; la rubrique relève donc la baie que son
   mur ne porte plus (mur modifié à la main, baie hors de l'axe, trop haute, en chevauchement ou de dimension invalide),
   pas une baie « hors de l'épaisseur de tout mur ».
2. **Description d'un point** : le motif traduit puis le nom de l'objet (« Baie F1 : hors de l'axe de son mur · Mur »),
   pas la phrase de la maquette (« Fenêtre F.04 (1,20 × 0,90) : à 0,40 m du nu du mur le plus proche »).
3. **Murs non raccordés** : l'écart est mesuré de l'extrémité libre à l'**axe** de l'autre mur (le raccord des murs joint
   sur les axes), à la même altitude d'axe ; une extrémité posée sur un axe est jointe.
4. **Niveaux** : dalles, objets et escaliers ne sont contrôlés que si la Planche a au moins un niveau (sinon aucun
   rattachement n'est attendu). Un groupe sans géométrie n'a pas de lieu : il n'est pas relevé.
5. **Escaliers** : départ et arrivée comparés aux niveaux finis de leurs niveaux de départ et d'arrivée ; niveau supprimé
   ou sol fini non saisi : point relevé avec ce motif.
6. **Clavier** : Précédent / Suivant de la section sont des boutons du panneau ; les commandes clavier « Défaut
   précédent / suivant » parcourent toujours les défauts de dessin.
7. **Ajout** : la marque du point courant est soulignée en bleu.
8. Le relevé du dessin reste affiché sous la section, inchangé (la maquette le résumait en une ligne).
