# Contenus du projet

Page d'un projet, section « Contenus du projet » : ouvrir la Planche, la carte GeoData, le site de projet, la
présentation et l'étude économique rattachés au projet, et en montrer une partie aux membres.

## Règles

- **Rattacher n'est pas montrer.** Un contenu rattaché reste privé. Les autres membres n'en lisent que le nombre, par genre.
- **Détacher ne supprime rien.** Le contenu reste chez son auteur.
- **La position ne sort jamais.** Une Planche montrée est une copie composée de ce qui est permis
  (`copieSansPosition`) : ni Emplacement, ni point de base, ni terrain, parcelle, photos ou références. Si une position ne
  sait pas être retirée, la lecture est refusée avec un motif qui ne répète pas la donnée. L'auteur voit quel objet corriger, ses nombres masqués. Une carte montrée n'est que
  l'adresse de ses couches publiques, sans cadrage. Le site et l'étude ne sont jamais montrés.
- **Présentation montrée : même règle.** Le terrain, la parcelle et les objets du site sont marqués à la publication, puis
  retirés avec leurs octets à chaque lecture (`presentationSansPosition`), ainsi que la direction du soleil. Une présentation
  publiée avant cette marque n'est pas montrée : son auteur la publie de nouveau.
- **Sons d'une présentation montrée : le flux audio seul.** Étiquettes, pochette et tout autre bloc partent sans être lus
  (`sonSansMetadonnees` : WAV, MP3, Ogg Vorbis ou Opus). Un son dont le format n'est pas reconnu de bout en bout n'est pas montré,
  et l'auteur lit son nom avant d'accepter.
- **Tout nom servi à un membre est contrôlé à la lecture**, pas seulement au moment de montrer : un nom qui contient des
  coordonnées n'est pas servi, et la lecture est refusée.
- **Le propriétaire du projet peut détacher un contenu qu'un membre montre.** Le contenu reste à son auteur, qui lit
  « Détaché par le propriétaire le … ». Le propriétaire ne voit toujours pas les contenus privés d'un membre.
- **Un auteur dont l'accès a été retiré** ne montre plus rien. Invité de nouveau, il retrouve ses contenus privés.
- **Une couche publique peut révéler un lieu.** Celle dont l'emprise fait moins de 25 km est nommée à l'auteur avant qu'il
  accepte ; Fadi ne la retire pas de lui-même.
- **Partager une carte avec des membres choisis du projet**, en lecture seule : menu ☰ de GeoData, « Partager », ou la ligne de la
  carte dans le projet. L'auteur voit la liste des accès et retire chacun. Table `projets_contenus_acces` (migration 0185).
  GeoData reçoit ce volet de l'application et ne connaît toujours aucun projet. Recette : `apps/web/e2e/partager-carte.mjs`.
- **Partager un jeu de contexte ou une collection de cartes** suit la même règle (GEO-480, GEO-619, migration 0179) : par
  personne, en lecture seule, jamais pour tous les membres. Du jeu, la personne lit le nom, le côté du carré (ou « Zone dessinée, non montrée »), les couches
  publiques, leurs plafonds et leurs filtres ; ni centre, ni couche privée, et une valeur de filtre seulement si c'est une
  balise d'OpenStreetMap. De la collection, elle lit le titre et les cartes qui lui sont déjà ouvertes dans ce projet, chacune par
  son propre accès ; les autres sont comptées. Une carte s'ajoute ou se retire de la collection sans changer aucun accès.
  Recette : `apps/web/e2e/partager-jeu-collection.mjs`.
- **« Ne plus montrer » et « Détacher »** valent dès la lecture suivante au serveur : une Planche ou une présentation
  ouverte vérifie toutes les 20 s et au retour dans l'onglet. Rien n'est gardé dans le navigateur du membre.

Code : `apps/api/src/routes/projet-contenus.ts`, `apps/api/src/lib/projet-contenus/`,
`packages/sandbox-planche-model/src/copie-sans-position.ts` et `presentation-sans-position.ts`, `apps/web/src/modules/projet-contenus/`. Table
`projets_contenus` (migration 0128), et `planches_projets_traces` (0145), qui garde les projets auxquels une Planche a été
rattachée ; GeoData n'en sait rien. Recette : `apps/web/e2e/projet-contenus.mjs`.

## Limites connues

- Une carte déjà ouverte par un membre dans GeoData y reste, et l’auteur en est averti : elle ne contient que des couches publiques. Seule sa
  réouverture depuis le projet est refusée.
- Une texture trop lourde pour être rangée dans la Planche s'affiche au membre dans la couleur unie de sa matière.
- Une adresse postale écrite à la main dans un texte n'est pas reconnue : l'auteur en est averti avant de montrer.

- La marque des objets situés et les bornes de chaque maillage sont écrites par le navigateur de l'auteur à la publication ;
  le serveur ne décode pas la géométrie compressée pour les recalculer. Seul l'auteur peut donc les fausser, sur son contenu.
- Un dessin tracé en degrés n'est reconnu que s'il tient dans un dixième de degré, sans autre objet près de l'origine.
- Un membre suspendu puis réactivé retrouve ce qu'il montrait. Retiré puis invité de nouveau, il doit le montrer encore,
  même s'il devient ensuite propriétaire du projet. Un accès au projet expiré puis prolongé suit la règle de la suspension.
  Un partage nommé suit la même règle, pour l'auteur comme pour la personne choisie.

## À faire

- Montrer aux membres une **publication figée** d'une étude Studio 06 (décision du 22 décembre 2026 : lot suivant).
