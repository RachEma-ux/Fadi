# LOD-1.09 et LOD-1.10 · Qualification des escaliers F07.4

Base de qualification `5a3e154762975662c5cc9d722dabb882ed19dd33`. Les comptes et dessins sont synthétiques. Les cotes et la déclaration du témoin IFC viennent des jeux de recette. Elles ne définissent aucune valeur produit.

## Rejouer

Utiliser le serveur de recette local, Chromium, une base jetable et le paquet officiel Escaliers. Le lanceur du droit contrôle les conditions de son éventuelle installation temporaire. La CI lance chacun des deux programmes une seule fois sur le segment p2. La fonction `e2e_defaut` les extrait de ces mêmes commandes.

```sh
OUT=atelier-captures/planche-escalier node apps/web/e2e/planche-escalier.mjs
OUT=atelier-captures/planche-ifc-globalid node apps/web/e2e/planche-ifc-globalid.mjs
```

## Parcours dans la Planche

Le premier programme conserve les contrôles nommés du raccord, de la carte BIM et de la réouverture. Après les annulations F07.4, il rétablit la pose et la modification du L. La trémie reste annulée. Le contrôle attend la fin de la synchronisation puis compare le GET authentifié, le dessin avant rechargement et le dessin rouvert. Il réédite le droit et le L par la carte et répète cette comparaison à une version supérieure. Le retrait de la définition du L dans une copie soumise à l’API doit produire un refus 400 sur le modèle et laisser le document serveur inchangé.

Sur cette dernière version, une coupe auxiliaire en mémoire permet de contrôler les deux projections F10. La carte ne fournit pas de déclaration de volées pour le L. Sa décomposition doit donc rester non évaluée. L’identité d’une volée ne se déduit jamais d’une position ou d’un libellé.

## Témoin avec liaison explicite

Le second programme utilise les fonctions natives du modèle et l’API du compte pour poser puis modifier deux fois un droit et un L. La déclaration du L reprend celle de `escaliers-ifc.test.ts`. À chaque réédition, le programme relit la version acquittée, compare le modèle, les rôles et les liens, puis contrôle le plan, la coupe et l’export spécialisé IFC4 et IFC2X3. Les tracés et le contenu IFC doivent évoluer, les identités du parent et des parties rester stables. L’appui déclaré reste hors des volées et du palier.

Chromium ouvre ensuite ce même dessin depuis le compte. À 1 280 et 390 px en français et anglais, il vérifie la révision, télécharge le fichier IFC4 et l’archive IFC2X3, relit leurs identités et leurs emprises, puis provoque un doublon de GlobalId dans le navigateur. Le refus doit être traduit et ne produire aucun téléchargement supplémentaire. Le dessin serveur est comparé à nouveau après restauration.

## Limite du panneau général

Sur cette base, le panneau général produit un IfcStair pour le droit et un IfcBuildingElementProxy pour le L, sans IfcStairFlight. Le journal affiche la classe et le nombre de volées effectivement lus. Ce constat reste ouvert. Seul l’export spécialisé du témoin déclaré atteste deux volées et un palier pour le L. La recette ne vaut ni raccord du panneau à cet export ni validation en préproduction.
