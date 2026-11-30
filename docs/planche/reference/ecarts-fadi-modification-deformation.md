# Écarts Fadi — modification et déformation (famille F02, lots 0 à 2)

Référence des outils de la famille F02 « Modification et déformation » de l'analyse des extensions (dossier
`analyses/familles/F02-Modification/` du projet : `Mission.md`, feuille de route, maquettes `f02-lot0-porte-modification.png`,
`f02-lot1a-pente.png`, `f02-lot1b-ligne-pente.png`, `f02-lot1c-coplanaire.png`, validées par le maître d'ouvrage le
29 novembre 2026, point 23). SketchUp n'a ni « Lire la pente » ni « Rendre coplanaire » : les deux outils sont **déclarés**
au catalogue avec le statut `fadi`. Aucune valeur n'est fournie par Fadi : la pente vient de la géométrie, le plan visé de
la géométrie ou de l'altitude saisie.

## § 0 — Porte « Modification » du menu par familles (lot 0)

- **Porte** : Maj+Q dans l'encadré Ctrl+Maj+Espace (règle 21a du 29 novembre : aucune nouvelle porte, F02 garde Maj+Q,
  Maj+Y reste en réserve). Lettres de la famille : P Lire la pente, R Rendre coplanaire ; E, C, S, D et L sont réservées aux
  lots 2 à 6 et n'apparaissent qu'avec le lot qui les livre (registre `analyses/familles/portes-lettres.md`).
- **Socle « déplacer des sommets »** (`deplacerSommets`, `geometrie-libre.ts`) : déplace des sommets du contexte d'édition
  en un pas ; une face qui reste plane garde sa face (normale recalculée, refus si elle se retourne), une face qui ne l'est
  plus est pliée par le pliage de Déplacer (L20) ; une courbe suit si tous ses sommets suivent la même translation, sinon
  elle devient des arêtes simples. Il sert aux lots 2, 5 et 6. Un composant posé plusieurs fois change partout.

## § 1 — Lire la pente (lot 1a, D1-F2-012)

- **Raccourci** : Ctrl+Maj+Espace, Maj+Q, P ; icône et entrée dans la liste Outils, famille Modification (barres Surfaces et Volumes, Mesurer).
- **Survol** : la face ou l'arête survolée est surlignée ; une bulle donne « Pente 70,0 % · 35,0° · face plane », une flèche
  dessine le sens de la descente. Arrondi affiché : 0,1 % et 0,1°.
- **Genres** : face plane ; arête (la pente d'une arête est celle de la droite qui la porte) ; face verticale (« — »,
  « 90,0° (verticale) ») ; face gauche : facettes reliées par des arêtes adoucies dont les pentes diffèrent de plus de
  0,05 %, lue « de 12,0 % à 18,5 % », de la plus faible à la plus forte pente de ses facettes.
- **Panneau** : « Lire la pente » avec son raccourci, la lecture courante (survolé, pente, angle), l'encart orange d'une face
  gauche et la note d'arrondi.
- **Clic** : épingle la lecture jusqu'à Échap (un clic dans le vide la relâche) ; Échap sans épingle quitte l'outil.
- **Rien n'est modifié** : aucun pas d'historique.

## § 2 — Rendre coplanaire (lot 1c, D1-F2-066)

- **Raccourci** : Ctrl+Maj+Espace, Maj+Q, R ; icône et entrée dans la liste Outils, famille Modification (barres Surfaces et Volumes, Modifier).
- **Sommets visés** : ceux de la sélection (faces, arêtes, sommets du contexte d'édition), au moins trois. Sans sélection
  utilisable, un clic choisit la face visée.
- **Plan visé** (panneau) : plan moyen des sommets (par défaut, moindres carrés, refus si les sommets sont alignés), plan
  d'une face désignée d'un clic (de n'importe quel contexte), ou plan horizontal à une altitude saisie (mètres, signe permis).
- **Aperçu** : plan visé en pointillé bleu, flèche et écart signé en millimètres pour chaque sommet ; le panneau donne les
  sommets déplacés, le plus grand déplacement et le nombre de faces voisines pliées.
- **Appliquer** : Entrée ou le bouton « Rendre coplanaire », en un pas d'historique « Rendre coplanaire » ; les faces
  voisines qui ne restent pas planes sont pliées. « Annuler » (ou Échap) abandonne l'aperçu ; Échap ensuite quitte l'outil.
- **Composant posé plusieurs fois** : toutes ses occurrences changent ensemble (une seule définition, décision du
  29 novembre) ; le panneau le rappelle.
- **Écart déclaré** : la maquette annonce que « les sommets alignés en trop sur une arête sont retirés » ; ce nettoyage
  n'est pas livré dans ce lot (aucun sommet n'est retiré).

## § 3 — Ligne à pente imposée (lot 1b)

- La saisie « pente ; hauteur » de l'outil Ligne (cas 2, lot 2) ne change pas. **Tab** fait passer le second champ à
  « longueur », et retour : « 5 % ; 3 m » trace 3 m **le long de la ligne**, à 5 %, dans la direction horizontale du
  curseur ; « -2 % ; 4 m » descend ; « 1:20 ; 3 m » ou « 2,9° ; 3 m » sont d'autres écritures de la pente.
- Le champ Mesures se nomme alors « Pente ; longueur », avec l'aide « Tab : hauteur » ; une bulle donne « 5,0 % · 2,9° ·
  3,00 m » au bout de la ligne ; la barre d'état : « Ligne : pente 5 % sur 3,00 m (montée 0,15 m). Tab : saisir une hauteur au
  lieu d'une longueur. »
- Un pas d'historique par ligne ; une saisie retapée avant tout mouvement du curseur corrige la ligne (même départ, même
  direction). La ligne s'enchaîne comme toute ligne.
- En mode hauteur, une pente négative est refusée avec son motif (une hauteur négative fait descendre).

## § 4 — Étirer (lot 2, D2-F1-003 et D2-F1-155)

Maquettes `f02-lot2a-etirer-deux-plans.png`, `f02-lot2b-etirer-fenetre.png`, `f02-lot2c-etirer-cible.png`, validées le
30 novembre 2026 (point 71, sous délégation du maître d'ouvrage) : mode choisi dans le panneau, cible par deux coins
opposés, mur pris dans la fenêtre étiré par son axe et régénéré. SketchUp n'a pas d'« Étirer » : l'outil est **déclaré** au
catalogue avec le statut `fadi`.

- **Raccourci** : Ctrl+Maj+Espace, Maj+Q, E ; icône et entrée dans la liste Outils, famille Modification (barres Surfaces et
  Volumes, Modifier). Les trois modes se choisissent dans le panneau, sans raccourci (règle des réglages).
- **Entre deux plans** (par défaut) : deux clics posent deux plans perpendiculaires à l'axe (rouge par défaut ; →, ← et ↑
  donnent rouge, vert et bleu). Les sommets entre les plans sont étirés proportionnellement ; au-delà du second plan tout
  glisse de l'allongement ; avant le premier, rien ne bouge. L'allongement suit le curseur, se tape dans Mesures ou dans le
  panneau (signe − : raccourcir) ; un raccourcissement qui atteint la zone est refusé avec son motif.
- **Par fenêtre** : une fenêtre tracée dans la vue (glisser, ou deux clics) prend les sommets dont la projection y tombe ;
  puis un point de base et une cible, une longueur (dans la direction du curseur) ou « x;y;z ». Un objet entièrement pris
  est déplacé, à cheval étiré, dehors immobile.
- **Jusqu'à une cible** : deux clics sur deux coins opposés de la cible ; la boîte englobante de la sélection s'y cale, axe
  par axe (p' = coin bas de la cible + facteur × (p − coin bas de la boîte)). Un axe verrouillé (case du panneau) ou dont
  les deux coins sont au même niveau garde sa taille. « 3,6;2;0,8 » donne les dimensions depuis le coin bas de la boîte.
- **Groupes et composants** : l'outil les traverse ; un objet dont tous les sommets bougent de la même façon est déplacé
  (sa transformation change), sinon sa définition est étirée. Un composant posé plusieurs fois change partout ; s'il est
  pris deux fois à des places différentes avec des résultats différents, l'étirement est refusé.
- **Murs** : un mur pris (non uniformément) s'allonge par son axe à mi-hauteur et se régénère (couches, jonctions voisines) ;
  le centre de chaque baie suit la règle ; une baie qui ne tient plus est refusée. Étirer un mur verticalement est refusé
  (sa hauteur se change dans Info entité).
- **Géométrie libre** : les sommets passent par le socle « déplacer des sommets » (§ 0) : faces voisines non planes
  pliées, face qui se recouperait refusée.
- **Aperçu et application** : arêtes qui bougent en pointillé, plans et flèche d'allongement, boîtes en mode cible ; le
  panneau donne les comptes (sommets étirés · déplacés · fixes, objets, murs suivis, baies déplacées · gardées, faces
  pliées) ou les facteurs. Entrée ou le bouton « Étirer » appliquent en un pas d'historique « Étirer » ; « Annuler » ou
  Échap abandonnent l'aperçu, puis Échap quitte l'outil.
