# GDE-L06 · Vue 3D préparée depuis l'écran

22.12.2026, au-dessus de [GDE-L13](GDE-L13-FIN-P118.md). Aucune migration, aucune route nouvelle.

**État : codé, joué sur base jetable locale** : 15 lots vérifiés, 2 partiels (L08, L09), 0 échec. La CI fait foi.

## Ce que fait l'écran

Axonométrie demandée sans découpage enregistré : un encadré « Vue 3D à préparer » dit ce qui manque et ce que le geste
enregistrera. « Préparer la vue 3D » demande le découpage au serveur, enregistre un nouveau brouillon, puis ouvre
l'axonométrie. Une publication reste figée.

- **Une seule carte par diagramme.** Le calcul se rattache à une carte « <diagramme>, vue 3D », annoncée avant le geste.
  Elle est reprise à chaque essai et révisée seulement si les calques ont changé. Une carte de travail de la personne n'est
  jamais révisée. La carte d'un essai interrompu est retenue par le navigateur, zone par zone.
- **« Rien n'a été enregistré »** ne s'affiche que si c'est vrai. Quand la carte existe déjà au moment de l'échec, l'écran le
  dit et la nomme. Quand sa création reste sans réponse, il dit qu'elle existe peut-être, et l'essai suivant la cherche par
  son nom avant d'en créer une.
- **Un calque qui ne se découpe pas est nommé avec son motif** (image, filtre, qualification, droits, repère, vide, sans objet dans la
  zone). Il n'est jamais retiré en silence : « Ouvrir Calques » mène à « Retirer la couche ». Sous deux calques, minimum de la mise en page
  Superposition, le geste reste fermé et l'écran le dit.
- **Récit gardé.** Si le retrait d'un calque touche un chapitre, l'écran le nomme avant le geste et permet de garder la couche.

## Retouches des relectures, dans des commits voisins

- Titre de chapitre limité à 120 caractères ; seul le changement de chapitre est annoncé pendant la lecture.
- Légende : nombre d'objets de la source en plus du nombre d'entrées, quand il est plus grand.
- Sources d'un brouillon nommées par le titre des calques ; identifiants sous « Références techniques », pliées.
- Relief : « libellé (code) » admis pour le système vertical ; les lacunes d'une version choisie sont dites telles ;
  30 calculs de visibilité par minute et par compte, avec un message propre.

## Limites

- Un seul calcul à la fois, sans annulation : le délai du serveur s'applique.
- La mémoire de la carte d'un essai interrompu ne suit pas la personne sur un autre appareil : une carte numérotée peut y
  être créée.
- Vraie carte graphique : non évaluée.
