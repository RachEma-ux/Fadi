# C2 D6a : premier indice figé d’une feuille

État : proposition d’architecture et de recette, avant validation de la maquette C2. Aucun changement de l’interface en production.

## Ce qui existe

- La feuille a déjà un champ texte d’indice. L’édition remplace ce champ sur la feuille courante ; elle n’enregistre ni instantané ni historique de publication. Le cartouche et le nom du fichier utilisent l’indice courant.
- Le volet présentation fournit un précédent distinct : copie figée, lien réservé aux membres, révocation et échéance. Réutiliser les règles d’accès et les contrôles déjà éprouvés, pas le format 3D ni sa table de stockage par défaut.
- La composition des sorties de feuille existe. Pour la consultation figée, ne pas recalculer depuis la Planche après émission. L’export, les droits et les métadonnées (feuille, indice, heure, auteur) doivent rester cohérents.

Sources : [modification de la feuille](https://github.com/RachEma-ux/Fadi/blob/6585cab71825b6be9a1111f23646280c49c5564e/packages/sandbox-planche-model/src/feuilles.ts#L305-L330), [règles de publication de la présentation](https://github.com/RachEma-ux/Fadi/blob/6585cab71825b6be9a1111f23646280c49c5564e/docs/planche/reference/ecarts-fadi-publier-presentation.md), [D6 dans la spécification C2](https://github.com/RachEma-ux/Fadi/blob/6585cab71825b6be9a1111f23646280c49c5564e/analyses/specifications/C2%20Note%201.md).

## Tranche proposée

Faire d’abord la distinction entre le brouillon et une édition émise : dans la fenêtre Feuilles existante, « Préparer l’indice » ne publie rien ; « Émettre cet indice » demande une action explicite et prend un instantané. Proposition : refuser de réémettre sous le même indice pour une même feuille ; le brouillon reste modifiable. Ne pas introduire de raccourci global ni toucher le volet présentation. Le parcours de consultation reprend les droits du compte, sans ouvrir de page publique.

Le lien figé et le futur QR « indice en vigueur » n’ont pas la même destination : le premier ne doit jamais pointer vers l’indice le plus récent ; le second pourra indiquer l’indice en vigueur sans rendre de donnée publique. Ne pas livrer l’un en prétendant que l’autre fonctionne.

Ordre de préparation : identités et preuve du document figé, consultation par un membre actif, puis comparaison avec le même jeu de feuilles. Nuages automatiques et indicés, QR, existant/démoli/construit et visa gardent leurs critères propres. Aucun de ces chantiers n’est déclaré livré par cette fiche. Le dessin 2D de D5a ne bloque pas la préparation du contrat ; recetter l’émission sur l’état D5 retenu avant livraison.

## Recette proposée

1. Émettre l’indice A : le PDF et le cartouche portent A. Enregistrer son empreinte, le lien et l’identité de la feuille.
2. Éditer le modèle, déplacer une vue et préparer B ; l’édition A doit conserver la même empreinte. Après émission de B, A et B s’ouvrent séparément, chacun avec le bon indice.
3. Une tentative de collision sur A ne doit ni écraser le PDF ni remplacer le lien déjà partagé. Annuler l’émission ne crée rien.
4. Contrôler avec deux comptes : membre actif autorisé, non-membre refusé ; retirer l’accès du membre puis vérifier que le lien n’ouvre plus la feuille. Ne jamais exposer le titre ou la miniature avant contrôle.
5. Couper la connexion avant validation : aucun indice partiellement émis ; après reprise, état et lien doivent correspondre au document effectivement enregistré.
6. Simuler une émission enregistrée dont la réponse est perdue. Après reconnexion, le même identifiant de tentative doit retrouver le même reçu, le même lien et la même empreinte SHA-256 des octets du PDF. Deux reprises concurrentes, dont une depuis un second appareil autorisé, ne créent qu’une édition. Une nouvelle demande pour la même feuille et le même indice avec un PDF différent est refusée : ni lien ni PDF d’origine ne changent. La consultation de ce reçu reste soumise aux droits actuels.
7. Ouvrir une archive ancienne dont le cartouche contient déjà un indice : aucune publication ni migration de l’ancien indice sans geste explicite.
