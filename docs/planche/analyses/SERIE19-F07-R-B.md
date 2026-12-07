# F07.R-b — organiser la pose par étage dans la Planche (5a, 5b)

Périmètre : deux commandes Bâtiment existantes du cas 4 lot C1. Aucun nouveau raccourci, lecteur DXF, moteur ou module. Le suivi remplace la recette 5a historique par sa version avec annulation par étage ; il ajoute une recette 5b distincte et laisse le script historique 5b intact. Les fonctions couvrent le traitement de géométries qualifiées, pas une lecture universelle des plans ni un dimensionnement de structure.

## 5a — Volume vers bâtiment

Sélectionner le volume natif seul à la racine. Saisir la hauteur d'étage et l'épaisseur de dalle ; le dernier niveau prend le reliquat. Pour les poteaux, choisir explicitement un groupe de contours par étage (un groupe natif créé à l'import DXF peut être réutilisé). Prévisualiser l'emprise, les murs, la dalle et les contours de poteaux avant de créer. Un contour impossible ne donne pas une section supposée : il est indiqué séparément dans le rapport. Un rattachement ambigu ou périmé empêche toute pose. Une empreinte admissible est extrudée entre la dalle et la sous-face supérieure et reçoit la classe native IfcColumn. Les groupes de départ restent intacts. Les identifiants prévalidés sont réservés avant l'écriture dans l'historique pour conserver le suivi des variantes et des niveaux. Annuler retire l'étage supérieur, pas le voisin ; le volume de départ réapparaît avec ce premier Annuler.

## 5b — Murs depuis un plan scanné

Le parcours par mur reste le défaut. Pour le lot : choisir un fond horizontal calé, choisir explicitement son niveau, saisir la hauteur de mur, et accepter ou rejeter chaque proposition sans modifier la Planche. Les calques DXF sont importés dans la commande native puis affectés explicitement, jamais devinés par nom : un trait droit isolé, dans le repère et au niveau du fond, donne une largeur ; saisir hauteurs et allège. Une porte ouvre au sol fini. Les ouvertures reportées doivent se rattacher à un mur compatible unique, sans doubler une baie raster ou existante. Le rapport distingue défaut de reconnaissance, cas ambigu, doublon et rejet volontaire. Le lot est préparé sur une copie, puis posé d'un seul pas pour le niveau. Annuler/Rétablir affecte le lot entier, sans déplacer le fond ni retoucher les groupes DXF.

## Témoins

- Modèle : calque natif transformé, distinction porte/fenêtre, double reconnaissance, refus d'un calque invalide, rapport et annulation sans mutation des sources ; contours de poteaux ouverts/hors emprise, géométrie et classe natives, niveaux et épaisseurs saisis.
- Navigateur : `planche-volume-batiment.mjs`, `planche-murs-scan.mjs` (ancien flux), `planche-murs-scan-lot.mjs` (PNG réel + DXF réel et PostGIS, lot et historique, signal explicite `FADI_RECETTE_DB_JETABLE=1` pour charger le paquet DXF du dépôt dans la base de test). Aucun fichier P.118 ni donnée privée requis. Voir le reçu de livraison pour les contrôles effectivement exécutés.
