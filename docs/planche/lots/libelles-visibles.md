# Libellés des locaux visibles avec leur composant (22 décembre 2026)

Demande du maître d'ouvrage : un libellé s'affiche seulement quand son composant est affiché.

- L'étiquette d'un local paraît si son sol est affiché (ni masqué, ni hors de l'étage isolé, de l'isolement ou de la
  variante, ni coupé) **et** si le centre de ce sol se voit depuis la caméra. Un seul point est jugé : un local à moitié
  visible dont le centre est caché n'a pas d'étiquette.
- Une matière d'opacité 50 % ou plus cache ; un vitrage plus clair laisse voir. En rayons X et en filaire, rien ne cache.
- Un local choisi seul (tableau des locaux, ou son sol sélectionné) garde son étiquette derrière une face ; jamais si son sol
  est masqué, hors de l'étage ou de l'isolement, ou coupé. Sélection multiple (Tout sélectionner) : la règle générale vaut.
- Chevauchement : le plus grand local garde son texte, le voisin passe au numéro seul, puis s'efface jusqu'au zoom.
- Chaque étiquette est jugée à chaque image, geste compris : elle ne traverse pas un mur pendant que la vue tourne. Les
  triangles qui cachent sont rangés une fois après un changement du modèle, vue au repos, jamais pendant un geste ; jusque-là
  (150 ms, ou la fin du geste), le jugement se fait sur les triangles d'avant.
- Même règle dans le lecteur de présentation (texte entier ou effacé).

Calcul pur : `packages/sandbox-planche-model/src/visibilite-etiquettes.ts`. Vue : `VuePlanche.placerEtiquettesLocaux`.
Recette : `apps/web/e2e/planche-locaux.mjs`.

## Lot 2 : cotes et textes à repère

- Une cote ou un texte dont le composant n'est pas affiché (objet, face ou bords masqués, autre étage, isolement) ne l'est
  pas non plus. Une cote reste si l'un de ses deux sommets est affiché ; une annotation orpheline reste.
- Le texte d'une cote se voit à l'endroit où sa ligne se voit. Un texte à repère est jugé à son ancre et s'efface avec son
  trait ; la pièce qu'il désigne ne le cache pas.
- Une annotation sélectionnée seule reste lisible derrière une face ; jamais si son composant est masqué, hors de l'étage ou de
  l'isolement, ou coupé, ni dans une sélection multiple. Restent toujours affichés : textes libres sans composant,
  textes écran, niveaux, files, réserves de chantier.

## Mesures (P. 118 bis, orbite, conteneur sans carte graphique, médiane et 90e centile par image)

| Dessin | Avant | Après |
|---|---|---|
| 48 locaux, sans cote | 3,8 ms ; 4,5 ms | 3,5 ms ; 4,4 ms |
| 48 locaux et 300 cotes ajoutées pour l'essai | 9,6 ms ; 12,1 ms | 12,1 ms ; 14,7 ms |

Temps de calcul de l'image dans la page, hors affichage. Téléphone non mesuré.
