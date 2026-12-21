# GDE-d · L07-R — Reprise de l’espacement après le plan

Base du lot `2b28ce38`. La recette d’éclatement attend que le réglage survive à la fermeture du canevas lorsque l’aperçu revient au plan. Dans le lot isolé, l’aperçu montait le lecteur sans lui transmettre le réglage contrôlé. Le canevas détruit sa propre pose à son démontage, et le champ réapparaissait à zéro.

Le panneau mémorise le réglage de présentation pour l’identifiant et la révision consultés, et le transmet au lecteur à chaque montage. Ce réglage est celui de la présentation. Les maillages et leurs altitudes restent ceux de la révision autorisée.

Périmètre du correctif isolé : `DiagrammeEtude.tsx`, la recette `gde-eclate.mjs` et cette fiche. Le raccord d’aperçu déjà validé dans la pile d’intégration fournit la même propriété. Sur cette pile, seule la recette renforcée et la fiche sont à reporter.

La recette vérifie le retour sur une pose rassemblée et une pose écartée, la valeur saisie, le bouton de pose, les translations du premier dessin rétabli et la sélection. Les assertions précédentes pour les tampons, les données, le retrait des droits et les profils FR et EN restent actives.
