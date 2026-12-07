# Écarts Fadi — murs depuis un plan scanné (cas 4 du catalogue des extensions, lot C1, suite point 5b)

Référence du panneau « Murs depuis un plan scanné » (fiche D4-F23-036 du catalogue des extensions ; maquette
`c1-suite-5b-scan.png`, accordée par le maître d'ouvrage le 29 novembre 2026 avec le point 20 : 20e, l'épaisseur d'un
mur accepté est celle relevée sur le scan, arrondie au cm).

## § 1 — Ce qui est livré

- **Commande** : Ctrl+Maj+Espace, Maj+B, Q (famille Bâtiment du menu par familles ; icône et entrée dans Outils, panneau
  du même nom). Elle travaille sur le fond choisi dans Fonds ; un fond non calé, ou redressé à la verticale, est refusé et
  le refus est dit.
- **Détection** (hors du fil principal, arrêtée au-delà de 5 s avec un refus dit) sur l'image du fond en niveaux de gris :
  seuil entre trait et papier calculé sur l'image (méthode d'Otsu) ; traits horizontaux et verticaux de l'image ; un mur
  est une paire de traits fins parallèles d'épaisseur hors tout dans la plage cherchée, ou un trait plein (poché) de cette
  épaisseur ; deux tronçons alignés de même épaisseur sont un seul mur, sans baie quand un de leurs traits continue (T),
  avec une baie quand rien ne traverse l'interruption (fenêtre si des traits fins la traversent, porte sinon) ; chaque
  bout va jusqu'à l'axe du mur perpendiculaire qu'il touche. Réglages : épaisseur des murs cherchés (0,08 à 0,50 m au
  départ), longueur au moins (0,50 m) — valeurs de réglage, jamais des données du projet.
- **Propositions une par une** : tableau (épaisseur au cm, longueur, écart au trait au mm, état), dessin sur le fond
  (acceptées en vert, en cours en orange avec ses baies en pointillé, à venir en gris pointillé) ; Entrée accepte, Suppr
  rejette, Tab passe à la suivante. Le mode historique conserve la pose immédiate mur par mur.
- **Accepter** : un pas d'historique ; un mur de la Planche dans l'axe relevé, à l'altitude du fond, épaisseur relevée au
  cm (20e), hauteur de la barre Mur, rattaché au niveau de travail s'il y en a un ; ses baies posées dans le mur.

- **Lot d’étage (facultatif)** : sélectionner le niveau au calage correspondant et saisir la hauteur de mur.
  Relire puis accepter/rejeter les propositions sans créer d’objet ; confirmer une seule fois pour l’étage. Le niveau
  voisin, le fond et les groupes de calque restent intacts. Annuler/Rétablir agit sur tous les murs et ouvertures posés
  pour l’étage. Une source ou une saisie périmée empêche la pose de l’ensemble.
- **Ouvertures DXF (facultatives)** : importer avec l’outil natif, puis assigner explicitement les groupes des deux calques.
  Un trait droit qualifié en donne la largeur, pas la hauteur. Saisir la hauteur de porte, la hauteur et l’allège de
  fenêtre. La porte démarre au sol. Un mur compatible unique est requis après application du calage ; une baie déjà
  relevée au même endroit n’est pas dupliquée. Traits non qualifiés, ambiguïtés et rejets volontaires ont des états
  distincts dans le rapport. Les petites traces ignorées par la détection ne deviennent pas de faux objets.

## § 2 — Écarts à la maquette

| # | Maquette | Livré | Raison |
|---|---|---|---|
| 1 | Raccourci Ctrl+Maj+Espace, Maj+B, P. | Ctrl+Maj+Espace, Maj+B, Q. | P est déjà pris par l'extension « Coordination et structure » (Descente des porteurs). |
| 2 | Murs dans toutes les directions. | Murs tracés dans les axes de l'image seulement (un léger biais du scan est admis). | Un mur oblique demande une détection de droites dans toutes les directions : à faire si le besoin est confirmé. La rotation du calage est appliquée aux murs acceptés. |
| 3 | Hauteur des baies non montrée. | Fenêtre : hauteur et allège de la barre Baie ; porte : du sol au même linteau (allège + hauteur de la barre Baie), un vantail. | Un plan ne donne que la largeur d'une baie ; aucune hauteur n'est inventée, elle vient des réglages en cours. |
| 4 | « … 3 autres propositions (cloisons 0,10 m, fenêtre 1,60 m) ». | « … n autres propositions », sans le détail. | Le détail répète les lignes ; il est visible en faisant défiler les propositions (Tab). |
| 5 | Niveau de la barre Mur. | Niveau de travail (Plan) s'il y en a un, sinon aucun. | La barre Mur n'a pas de réglage de niveau. |
