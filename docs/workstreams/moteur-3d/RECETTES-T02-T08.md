# Essais T02 et T08 du Geospatial Diagram Engine

Deux essais écrits le 6 décembre 2026 pour #682, restés hors de main, repris et joués le 22 décembre 2026. Les deux sont dans la
CI (tranche `complements`), avec des données synthétiques seulement.

## T02 — zone trouée et en deux îlots, contre PostGIS

`apps/web/e2e/geodata-decoupage-trous-http.mjs`, API locale et base jetable. Une source posée dans le trou ne couvre rien. Une
source en deux îlots pleins couvre toute la zone, sans surface superposée, et la part retenue est l'aire exacte de la zone : le
trou n'y entre pas. Le diagramme garde le trou ; un cadre d'affichage ne change ni la géométrie ni la révision ; un contour mal
formé est refusé.

La couverture sans double compte (lot 08) a sa propre recette, `geodata-couverture-analyse.mjs`.

## T08 — le Worker du Studio dans un vrai fil

`apps/web/e2e/geodata-worker-reel-t08.mjs`, sans base ni navigateur. Le point d'entrée `studio.worker.ts`, ses traitements, son
protocole, `HoteWorker` et l'ordonnanceur sont ceux de l'application ; seul le transport des messages est adapté à Node.

- Le premier fil est arrêté exprès : une seule reprise.
- Le contour calculé hors fil est égal au calcul direct.
- Une révision plus récente écarte la précédente ; un droit retiré ou une annulation ne rendent aucune valeur.

Cet essai a montré un défaut : le calcul du diagramme rendait aussi deux fonctions, qui ne passent pas d'un fil à l'autre. Le
traitement échouait donc à chaque appel. Il ne rend plus que des données. Aucun écran n'appelle encore ce traitement.

Ce que l'essai ne prouve pas : le Worker d'un navigateur, la mesure GPU, un cache persistant, la révocation par le serveur.
