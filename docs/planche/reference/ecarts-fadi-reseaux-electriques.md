# Écarts Fadi — réseaux électriques (famille F21, lots 0 à 4)

Référence des commandes, de l'outil et du panneau « Réseaux électriques » (famille F21 « Réseaux techniques », maquettes
`analyses/familles/F21-Reseaux/maquettes/f21-lot0*.png`, `f21-lot1*.png`, `f21-lot2*.png`, `f21-lot3*.png` et `f21-lot4*.png`, point 42 validé par le maître
d'ouvrage le 29 novembre 2026, lots 2, 3 et 4 validés le 5 décembre 2026, n° 102, 109 et 112). SketchUp n'a pas d'outil d'appareillage électrique : l'outil est **déclaré** au catalogue avec le
statut `fadi`. Fadi ne fournit **aucune** hauteur de pose, aucun entraxe, aucune section ni aucune norme : tout est
saisi, lu au clic, ou lu sur un élément de bibliothèque sourcé (dimensions de la plaque seulement).

## § 0 — Circuits (lot 0)

- Commande « Nomenclature électrique » : Ctrl+Maj+Espace, Maj+B, Maj+O. Panneau à trois onglets : Circuits, Appareils,
  Nomenclature. Un circuit porte un nom, un tableau et un câble **saisis** ; longueur « non évaluée » tant qu'aucun câble
  n'est tracé (lot 2).

## § 1 — Poser un appareil électrique (lot 1a)

- **Raccourci** : Ctrl+Maj+Espace, Maj+B, Maj+E (famille Bâtiment, règle des portes 21a). L'outil ouvre le panneau sur
  l'onglet Appareils : appareil (genre seul, symbole conventionnel, ou élément de la bibliothèque, genre « appareil »),
  circuit, repère (numéroté seul par genre : P, S, PL, L, T, B ; modifiable).
- **Survol** : l'appareil suit le curseur sur la face du mur visée ; cotes en aperçu : hauteur depuis le **sol fini** du
  niveau du mur (sinon depuis la dalle brute, au pied du mur, dit) et distance à l'**angle** de référence (bout de la face, nu du mur,
  raccords compris). **Clic** : fixe la place. **Mesures** : « hauteur ; distance à l'angle ». **Tab** : angle gauche ou
  droit (vu de face). **Poser** (panneau) ou Entrée sur un champ Mesures vide : un pas d'historique.
- Refus motivés : hors de la face ou à cheval sur l'angle, hors de la hauteur du mur, repère déjà pris, circuit absent.
- **Suivi** : la place est relue sur le mur (abscisse le long de l'axe, face, hauteur) ; un mur déplacé l'emporte ; un mur
  scindé, joint, prolongé ou raccourci la reporte sur le mur qui porte le même point de face. Un support disparu est
  signalé dans le panneau, jamais deviné.
- **Symbole** : plaque ou rond aux dimensions de l'élément de bibliothèque ; sans élément, symbole conventionnel à une
  taille de dessin fixe (0,12 m, constante d'affichage, jamais une dimension de projet), repère affiché à côté. Un
  appareil dont la balise Électricité est masquée n'est pas dessiné.

## § 2 — Trame de luminaires (lot 1b)

- **Commande** : Ctrl+Maj+Espace, Maj+B, Maj+G. Clic sur le sol d'un local ; trame « nx × ny » ou entraxe (m),
  centrée ou depuis un bord avec un recul saisi ; hauteur sous le plafond (hauteur du local déclarée ou mesurée, sinon
  hauteur d'étage, dite) moins une retombée saisie. La grille est tracée dans la boîte du local puis **bornée par son
  contour** : les points hors du local (local en L, trémie) sont retirés et comptés. Sans plafond ni hauteur d'étage, la
  pose est refusée. Le champ Mesures prend « 3x2 » ou un entraxe « 1,70 ». Aperçu bleu dans la vue ; « Poser » pose toute la trame en un pas (repères L1, L2…).
- Bornes de forme (choix Fadi, pas une règle d'éclairage) : 50 luminaires par direction, 400 au total.

## § 3 — Tracer les câbles (lot 2)

- **Raccourci** : Ctrl+Maj+Espace, Maj+B, Maj+J (famille Bâtiment, lettre convenue au lot 0). L'outil ouvre le panneau
  sur l'onglet Circuits, en mode câble : circuit (celui choisi dans la liste, sinon le premier), départ, arrivée, passage,
  chemin, longueur tracée, réserve, longueur totale.
- **Clics** : un appareil posé (au mur ou au plafond) comme départ, un autre comme arrivée. **Chemin calculé** : montée
  verticale depuis le centre du départ jusqu'au **passage** (plafond moins une retombée saisie, 0 par défaut : au
  plafond), passage horizontal en L dont le premier tronçon suit le mur du départ (l'axe x hors mur), descente jusqu'au
  centre de l'arrivée. **Poignées** : les coins du passage, glissés dans le plan horizontal du passage ; « Rendre le coin
  calculé » revient au tracé en L. **Mesures** : « passage ; réserve ». **Poser** (panneau) ou Entrée : un pas.
- **Plafond** : celui du local du départ (hauteur déclarée ou mesurée, sinon hauteur d'étage du local), sinon celui du
  local de l'arrivée, sinon la hauteur de l'étage du départ ; l'origine est dite. Sans aucun des trois : tracé **refusé**,
  motif dit. Refus aussi : circuit non choisi, même appareil, appareil sans place, passage plus bas que le sol.
- **Longueurs** : tracé = longueur du chemin ; total = tracé + réserve **saisie** ; réserve vide = « non saisie », jamais
  supposée. La longueur d'un circuit est la somme des totaux de ses câbles, « non évaluée » sans câble.
- **Suivi** : après chaque opération, chaque câble refait son chemin depuis ses appareils (mur déplacé, scindé, joint ;
  plafond changé) en gardant ses coins glissés. Un câble dont un appareil a disparu ou perdu sa place garde son dernier
  chemin et est signalé dans la liste.
- **Liste par circuit** (onglet Circuits) : câble « départ à arrivée », tracé, réserve, total ; le câble choisi est dessiné
  en bleu, les autres en gris (balise Électricité masquée : cachés). « Modifier le chemin » rouvre l'outil sur le câble
  (enregistré en place, un pas) ; « Supprimer » le retire en un pas.
- Borne de forme (choix Fadi, pas une règle) : 50 coins glissés par câble.

## § 4 — Nomenclature électrique et export CSV (lot 3)

- **Onglet Nomenclature** du panneau Réseaux électriques (Ctrl+Maj+Espace, Maj+B, Maj+O) : comptage seul de ce qui est
  posé. Appareils par local (ordre des numéros de local, « hors local » en dernier) puis par appareil (élément de
  bibliothèque cité avec sa version, sinon genre), repères regroupés (« P1 à P3 » dès trois consécutifs) et total ;
  câbles par circuit : désignation **saisie** au circuit (sinon « non saisi »), nombre de câbles, longueur réserves
  saisies comprises, « non évaluée » sans câble.
- **Exporter le CSV** : fichier `nomenclature-electrique.csv`, point-virgule, UTF-8 avec BOM, même présentation que le
  débit. Colonnes Section, Local / circuit, Désignation, Repère(s), Nombre (u), Longueur (m, trois décimales, virgule),
  Source (« bibliothèque vN, fichier sourcé », « symbole conventionnel », « tracé » ou « tracé + réserve saisie ») ; une
  ligne par local et appareil, une par circuit, puis le total (appareils et câbles comptés séparément). Document produit :
  non traduit. Aucun prix, aucune section, aucune norme.

## § 5 — Panneaux solaires (lot 4)

- **Outil « Panneaux solaires »** (Ctrl+Maj+Espace, Maj+B, Maj+P ; pictogramme `solar-panel`) : un clic sur le dessus d'une
  toiture choisit le pan visé ; le panneau Réseaux électriques passe en mode solaire. Champs **vides** au départ : format
  du panneau (largeur x longueur, aussi au champ Mesures « largeur ; longueur »), orientation (Tab passe portrait /
  paysage), marge de rive, joints, recul des obstacles, fixations par panneau et, sur une toiture plate, inclinaison des
  rangées. Un champ vide grise « Poser » ; aucune valeur n'est proposée.
- **Pan en pente** (monopente, deux pans) : calepinage dans le plan du pan, longueurs vraies, depuis l'égout et le bord
  gauche, à la marge de rive du contour (tolérance de 10 microns pour un contour tracé à la souris). Portrait : la
  longueur suit la pente ; paysage : la largeur la suit. Seuls les pans plans des toitures de la Planche sont traités ;
  une toiture modifiée à la main est refusée.
- **Toiture plate** : rangées inclinées de l'angle saisi, tournées vers l'équateur d'après le nord vrai de l'Emplacement,
  entraxe = d·cos(i) + d·sin(i) / tan(h), `d` côté incliné, `h` hauteur du soleil de midi au solstice d'hiver (21 décembre
  au nord de l'équateur, 21 juin au sud ; formule de déclinaison de la Planche, `emplacement.ts`). Sans Emplacement :
  entraxe « non évalué », refus nommé. Production d'énergie et heures d'ensoleillement restent au cas 4 (C3).
- **Obstacles** : un objet de la racine (visible, hors la toiture et les panneaux balisés « Solaire ») dont la boîte
  traverse le dessus du pan retire les panneaux que touche sa boîte élargie du recul saisi ; ils sont comptés et dessinés
  en pointillé dans l'aperçu.
- **Poser** (bouton, Entrée) : un pas pour tout le calepinage. Une définition « Panneau solaire L x l » (rectangle du
  panneau) et une occurrence par panneau, balisées « Solaire » (balise reprise par son nom, sinon créée) et rattachées au
  niveau de la toiture. Fixations = nombre de panneaux x fixations saisies par panneau. Aucun prix, aucune puissance.
- Écart à l'extension source : pas de chiffrage (lot Chiffrage), pas de panneaux en façade ni au sol (hors périmètre de
  la mission M4).
