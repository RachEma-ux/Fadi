# Écarts Fadi — liens de consultation (cas 4 du catalogue des extensions, étape 7d)

Référence du panneau « Liens de consultation » et de la page publique `/consultation/:jeton` (fiche D11-F18-018 du
catalogue des extensions, lot C0 du cas 4 « Noyau ou hôte » ; maquette
`analyses/catalogue-extensions/cas-4/maquettes/etape-7-hote.png`, quart 7d). Un lien donne une **copie figée** de la
Planche, en lecture seule, ouvrable sans compte (téléphone d'abord). Le dessin d'origine n'est jamais modifié par un lien.

## § 1 — Panneau

- **Partager un lien** (Fichier ▸ Partager un lien, Outils ▾, Ctrl+Alt+7) ouvre le panneau, hors de la colonne.
- Réglages avant de créer : **Échéance** (date, ou aucune) et **Mesure** (permise ou non).
- **Dossier de consultation** : trois rubriques à cocher (surfaces, gabarit et capacité, étude d'ombres) et la case
  **Inclure la position du site**, décochée au départ. Le lien montre toujours le dessin, ses cotes, ses textes et ses
  scènes ; il n'envoie en plus que ce qui est coché.
- La position (emplacement, nord, point de base, terrain, parcelle) demande une Planche enregistrée avec
  cet emplacement, rattachée à un projet (ou située sur le site d'un projet), et le droit d'export sur chacun de ces projets,
  y compris ceux dont la Planche, ou une autre du même compte au même lieu, a été détachée depuis,
  et ceux dont elle a partagé le site. Un projet supprimé par une
  autre personne compte toujours ; le propre projet supprimé de l'auteur ne compte plus.
  Ce que le serveur ne sait pas rapprocher avec certitude est refusé : point de base hors d'un système reconnu, coordonnées
  écrites ou tracées, lieu où aucun projet ouvert à l'auteur n'a son site déclaré.
  Le serveur contrôle ce droit à la création et à chaque lecture ; le panneau dit ce qui manque, sans nommer le projet.
  L'étude d'ombres dépend d'elle.
- **Créer le lien** (Ctrl+Alt+Maj+9) : le dessin courant est envoyé, relu par le serveur, réduit à ce qui est coché
  (`copieDeConsultation`) puis rangé (`sandbox_consultations`), avec un jeton aléatoire de 24 octets (32 caractères). Dessin de 8 Mo au plus.
- Liste « Version figée / Échéance » : sur le lien choisi, **Copier** (Ctrl+Alt+9, presse-papiers, l'adresse est aussi
  écrite dans le panneau) et **Révoquer** (Ctrl+Alt+8, définitif). Un lien révoqué ou échu est marqué « Révoqué » / « Échu ».
- Sans la case, un dessin qui dit une position que Fadi ne sait pas retirer (coordonnées écrites, tracé en coordonnées du
  terrain) ne donne pas de lien : le panneau nomme l'objet en cause.
- Compte connecté exigé pour créer, lister et révoquer ; chaque compte ne voit que ses liens.

## § 2 — Page de consultation (sans compte)

- En-tête toujours visible : nom de la Planche et « Version du jj.mm.aaaa hh h mm · lecture seule ».
- Scènes de la Planche en pastilles (« Vue d'ensemble » cadre tout) ; barre **Orbiter / Mesurer / Cadrer**.
- **Mesurer** (si le lien le permet, sinon grisé) : deux points accrochés (sommets, arêtes, faces) donnent la longueur à
  deux décimales, précédée de « ≈ » quand l'arrondi change la valeur.
- La copie est refaite à chaque lecture : un lien antérieur suit la même règle. Le dossier ne liste que les rubriques
  envoyées et dit si la position est incluse. Un contrôle de gabarit qui changerait faute d'un objet retiré n'est pas envoyé :
  il se lit « Non évaluée ».
- Les images de matières sont servies sans leurs métadonnées ni leur nom de fichier.
- Aucune commande d'édition ; seul appel au serveur : `GET /consultation/api/:jeton`.
- Un lien révoqué, échu (échéance passée, heure suisse) ou inconnu répond « Lien indisponible » — sans dire lequel.

## § 3 — Écarts déclarés à la maquette

- Raccourcis : la maquette donnait Ctrl+Alt+5 (Partager) et Ctrl+Alt+6 (Révoquer), pris par les règles de hauteur de
  l'enveloppe (étape 7c) : Partager un lien = Ctrl+Alt+7, Révoquer = Ctrl+Alt+8. « Créer le lien » et « Copier », sans
  raccourci sur la maquette, reçoivent Ctrl+Alt+Maj+9 et Ctrl+Alt+9 (règle d'or : chaque commande a le sien).
- La longueur mesurée s'affiche dans la vue et en haut de la vue (consigne), au lieu de la seule étiquette.
