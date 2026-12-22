# Libellés des locaux visibles avec leur composant (22 décembre 2026)

Demande du maître d'ouvrage : un libellé s'affiche seulement quand son composant est affiché.

- L'étiquette d'un local paraît si son sol est affiché (ni masqué, ni hors de l'étage isolé, de l'isolement ou de la
  variante, ni coupé) **et** si le centre de ce sol se voit depuis la caméra. Un seul point est jugé : un local à moitié
  visible dont le centre est caché n'a pas d'étiquette.
- Une matière d'opacité 50 % ou plus cache ; un vitrage plus clair laisse voir. En rayons X et en filaire, rien ne cache.
- Un local choisi (tableau des locaux, ou sol sélectionné) garde son étiquette derrière une face, pas si son sol est masqué.
- Chevauchement : le plus grand local garde son texte, le voisin passe au numéro seul, puis s'efface jusqu'au zoom.
- Les triangles qui cachent sont rangés une fois après un changement du modèle, vue au repos, jamais pendant un geste.
- Même règle dans le lecteur de présentation (texte entier ou effacé).

Calcul pur : `packages/sandbox-planche-model/src/visibilite-etiquettes.ts`. Vue : `VuePlanche.placerEtiquettesLocaux`.
Recette : `apps/web/e2e/planche-locaux.mjs`. Hors de ce lot : cotes et textes à repère.
