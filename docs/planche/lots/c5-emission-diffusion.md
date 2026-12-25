# Émission et diffusion d'un paquet (cas 4, C5)

## Qui signe quoi

| Geste | Qui | Droit du projet |
|---|---|---|
| Déposer le paquet | Toute personne qui peut modifier le projet | écriture |
| Vérifier | Toute personne qui peut approuver le projet | approbation |
| Approuver | Toute personne qui peut approuver le projet | approbation |
| Publier | Toute personne qui peut publier le projet | publication |

- Vérifier, approuver et publier sont **trois gestes distincts**. Aucun bouton n'en fait deux à la fois, même quand la même
  personne a tous les droits.
- **Le déposant peut vérifier son propre paquet** s'il peut approuver le projet. Cela se voit alors en clair partout où la
  signature paraît : l'écran d'émission, le journal des décisions et l'écran de diffusion affichent « Vérifié par la
  personne qui a déposé le paquet ».
- **Une vérification tombe si le paquet change.** Une signature vise une pièce, donc son empreinte SHA-256 et celle de son
  manifeste. Un paquet modifié est une nouvelle pièce, sans signature.
- Une signature reste dans l'historique. Elle ne compte plus si son auteur perd le droit correspondant ; les étapes
  suivantes tombent avec elle.

La mention du déposant accompagne le paquet à l'écran, elle n'est pas écrite dans l'archive : les octets de l'archive sont
ce que les trois personnes signent, les modifier après la vérification annulerait cette vérification.

## Attestation de surfaces

- Sortie « Attestation de surfaces » du lot : un PDF par émission, pour **une catégorie** choisie. Il suit le paquet :
  même jalon, mêmes empreintes, mêmes signatures, même diffusion. Aucune seconde archive.
- Un local non évalué garde sa ligne avec son motif (contour ouvert, face non horizontale, local supprimé). Le total est
  alors celui des locaux évalués, **dit « partiel »** ; sans local évalué, il est « Non évalué ».
- Le total additionne les surfaces exactes. S'il diffère de la somme des lignes arrondies, une ligne sous le total le dit.
- La règle, sa source et le texte cité sont saisis dans la Planche. Sans texte saisi, la ligne « Texte cité » n'existe pas.
  Le cadre de signature reste vide : l'attestation se signe hors de Fadi.
- Un caractère que le PDF ne sait pas écrire arrête l'émission avec son motif, jamais un « ? » à sa place.

## Qui reçoit l'archive

- Le déposant et le propriétaire du projet gardent toujours l'accès à leur paquet.
- Une personne qui peut approuver ou publier lit le paquet qu'elle doit signer. Sans droit d'export, elle en lit la
  composition à l'écran (fichiers, contenu, taille, empreinte) et ne télécharge ni l'archive ni ses fichiers ; l'écran le
  lui dit. Un nom ou un indice qui peut porter une position n'est pas montré (« Fichier 2 (DXF) »).
- Tout autre membre ne le reçoit que par une **diffusion active à son nom**. Chaque remise est comptée.
- Révoquer une diffusion ferme aussi l'adresse de l'archive : le serveur répond 410. **Toute fin de participation**
  referme les diffusions du membre, dans la même transaction et par une seule fonction (`fermerDiffusions`) : retrait ou
  départ, fin par statut, retrait du partage. Invité de nouveau, il lui faut une nouvelle diffusion. Accepter une
  invitation de plus, en restant membre, ne ferme rien.
- **Une suspension** (du membre dans le projet, ou de son compte) et **un droit de recevoir retiré** les referment
  aussi : rôle d'attribution retiré, export retiré, éditeur devenu lecteur. Une réactivation ou un droit rendu ne les
  rouvre pas : une personne qui peut publier diffuse de nouveau.
- **Une échéance d'accès interrompt sans refermer** : passée, elle ferme l'accès ; la prolonger est un geste du
  propriétaire, et la diffusion reprend. De même, une diffusion est interrompue tant que son auteur n'a plus le droit de
  publier.
- **Révoquer demande seulement le droit de publier**, sans le droit d'export : fermer un accès doit rester possible à qui
  répond de la publication, même s'il ne peut pas diffuser lui-même.
- Ce qui est déjà téléchargé ne se reprend pas, et un membre qui a le droit d'export garde la Planche elle-même. L'écran le
  dit.

## Copie hors réseau d'une consultation

La personne qui crée le lien déclare une durée, 30 jours au plus. L'échéance du lien passe avant cette durée. La copie ne
contient ni la position du site ni les rubriques autres que les surfaces. Hors réseau, une révocation ne peut pas
l'atteindre : elle l'efface au retour du réseau.

Un lien créé avant le plafond de 30 jours garde son échéance. La liste des liens le dit à son propriétaire, avec la date de
fin et le moyen de l'arrêter.

## Fichiers BCF reçus

Lecture dans le navigateur, sans envoi au serveur. Cinq entrées exactement, 4 Mio au plus décompressées, aucun chemin
relatif ni absolu, aucune déclaration de type XML, 10 000 caractères par texte et 500 commentaires au plus. Tout écart
refuse le fichier entier ; rien n'est coupé ni corrigé.
