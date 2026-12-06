# Écarts Fadi — menuiserie générée depuis la baie (famille F07, lot 5)

Référence de l'outil Menuiserie et de son panneau (famille F07 « Éléments d'architecture », lot 5 ; maquettes
`analyses/familles/F07-Architecture/maquettes/f07-lot5a-pose.png` et `f07-lot5b-rouverte.png`, point 99 validé le
5 décembre 2026 sous délégation du maître d'ouvrage). L'outil est **déclaré** au catalogue avec le statut `fadi`. Fadi ne
fournit **aucune** dimension de profil, de vitrage ni de seuil : toutes sont saisies par l'utilisateur ; tout le reste est
**lu** sur la baie et sur son mur.

## § 1 — Outil Menuiserie

- **Raccourci** : Ctrl+Maj+Espace, Maj+B, Maj+F (famille Bâtiment ; M est pris par le tableau des menuiseries). Icône
  sur mesure et entrée dans Outils (barre Volumes, Créer).
- **Barre d'options** : Dormant (largeur × profondeur), Ouvrant (largeur), Vitrage (épaisseur), Seuil (hauteur), Pose
  (tableau ou applique) et sa valeur (retrait depuis le nu intérieur, ou recouvrement du tableau), Petits-bois (colonnes
  × rangées de carreaux par vantail, largeur). Champs vides au départ ; une valeur non valable pour le genre de la baie
  visée bloque la génération, avec son motif.
- **Étapes** : la baie visée sous le curseur est surlignée sur les deux faces du mur ; un clic génère sa menuiserie en un
  pas « Menuiserie » (une baie qui en a déjà une la voit remplacée, même identifiant).
- **Ce qui est lu** : largeur, hauteur, allège, vantaux, main, côté de poussée et genre de la baie ; axe, épaisseur,
  référence et couches du mur ; sol fini de son niveau.
- **Géométrie** (repère de la baie : le long du mur, dans l'épaisseur depuis le nu intérieur = côté de poussée, vertical) :
  - pose en **tableau** : la menuiserie occupe la bande [retrait, retrait + profondeur] ; refusée si elle dépasse
    l'épaisseur du mur ;
  - pose en **applique** : elle est contre le nu intérieur, hors du mur, et son dormant déborde du tableau du
    recouvrement (côtés, haut et, pour une fenêtre, bas) ;
  - **dormant** : deux montants et une traverse haute, plus une traverse basse pour une fenêtre ;
  - **seuil** (portes et portes-fenêtres, hauteur > 0) : sous la menuiserie, sur toute l'épaisseur du mur ;
  - chaque **vantail** : ouvrant en cadre ; **petits-bois** à largeur constante (montants sur toute la hauteur, traverses
    coupées entre eux) ; un **vitrage** par carreau, centré dans la bande. Une **porte** a un ouvrant plein, sans vitrage
    ni petits-bois. Une **ouverture** ne reçoit pas de menuiserie.
  - Un groupe ordinaire « Menuiserie » de la racine, rattaché au niveau du mur ; il porte le repère de la baie.
- **Aucun contrôle réglementaire** dans ce lot.

## § 2 — Suivi de la baie et réouverture

- Le **lien** est porté par la baie : il la suit quand le mur est scindé, joint ou retourné, et quand la baie change de
  genre (son repère change, F1 devient PF1). À chaque opération, dans le même pas d'annulation, la menuiserie est
  **régénérée** si sa baie ou son mur a changé (petits-bois recalculés, jamais étirés), et **retirée** si sa baie a
  disparu, est devenue une ouverture ou ne la contient plus.
- Un **double-clic** sur une menuiserie ouvre son panneau : baie lue (repère, genre, dimensions, vantaux, mur), valeurs
  saisies, **Aligner sur une couche** (nus entre les couches du mur, comptés depuis le nu intérieur), **Régénérer**,
  **Retirer la menuiserie**. Une valeur changée la régénère en un pas.
- Une menuiserie **modifiée à la main** (groupe ouvert) n'est plus suivie ni régénérée : le panneau le dit et ses
  champs sont figés.
- Échange (dessiner à plusieurs) et enregistrement : la table `menuiseriesGenerees` et le lien de la baie sont validés à
  la lecture, jamais crus sur parole.
