# Écarts Fadi : télémètre laser (cas 4, lot C1, étape 3 : D1-F19-028)

Maquettes validées le 28.11.2026 : `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-3a-telemetre-appairage.png` et
`c1-etape-3b-telemetre-mesure.png` (fichiers du projet).

## 1. Commande et association

- « Télémètre laser » : Ctrl+Maj+Espace, Maj+I, T (famille Échanges), aussi dans la recherche de l'encadré.
- Elle ouvre la fenêtre d'association du navigateur (accord explicite de la personne), filtrée sur les profils lus en
  base, puis le panneau Télémètre (état, appareil, dernier tir). La même commande déconnecte.
- Navigateur sans Bluetooth (Safari, Firefox) : la Planche le dit ; la saisie manuelle de Mesures reste entière.

## 2. Profils d'appareils (Interface ≠ base de données)

- Table `sandbox_telemetres_profils`, lue par `GET /sandbox/telemetres/profils` : fabricant, modèle, début du nom
  annoncé, service et caractéristique Bluetooth, format de la trame (`texte` ou `float32-le`, décalage), unité, source.
- Livrée **vide** : un profil n'y entre que depuis la documentation publiée par le fabricant (colonne `source`, exigée).
  Aucun profil n'est codé dans l'application. Section 4 : un appareil sans profil apprend son format (toute marque).

## 3. Tir et provenance

- Chaque tir remplit Mesures en mètres, au millimètre (« 3,482 m »), marqué « télémètre » ; un nouveau tir remplace le
  précédent tant qu'il n'est pas validé ; Entrée ou un toucher sur Mesures valide.
- Les arêtes créées par cette validation, longues de la valeur relevée, gardent cette longueur (`Arete.mesureeTelemetre`) :
  l'Info entité dit « Provenance : mesurée au télémètre », puis « saisie » dès que l'arête a été retouchée.
- La CI simule l'appareil (Bluetooth injecté dans la page, profil d'essai) ; l'essai sur un vrai télémètre revient au
  maître d'ouvrage, une fois un profil sourcé rangé en base.

## 4. Toute marque (étapes 3c et 3d, exigence du 28.11.2026, maquettes validées 23 h 27)

Ce qui change par rapport aux sections 1 et 2 :
- La fenêtre d'association du navigateur n'est plus filtrée : elle propose tous les appareils Bluetooth Low Energy à
  portée. Le navigateur n'ouvre que les services passés par la Planche : ceux de la nouvelle table
  `sandbox_telemetres_services` (`GET` / `POST /sandbox/telemetres/services`), plus ceux des profils.
- Un appareil sans profil n'est plus refusé : parcours en 4 étapes (1 Canal, 2 Premier tir, 3 Confirmation, 4 Profil).
  Le profil appris est rangé en base (`POST /sandbox/telemetres/profils`, colonne `origine` = `appris`). Sa source est
  écrite par le serveur (« appris sur l'appareil, le JJ.MM.AAAA », heure suisse). Formats ajoutés : `float32-be`,
  `uint16-le/be` et `uint32-le/be`.
- « Saisir le format » (service, caractéristique, lecture et boutisme, octet de départ, unité) : le format est vérifié
  sur un tir avant d'être rangé (`origine` = `saisi`). Un service saisi qui n'est pas encore ouvert rejoint la liste en
  base ; il faut ensuite reconnecter l'appareil.
- « Oublier ce profil » (`DELETE /sandbox/telemetres/profils/:id`) : profil appris ou saisi seulement. Un profil du
  fabricant est gardé (403). L'appareil est déconnecté ; il réapprend à la connexion suivante.

Écarts assumés par rapport aux maquettes :
1. La table des services est livrée **vide**. Aucun identifiant de service n'est codé (D-GD-29). Pour le premier
   appareil d'une marque, la Planche ne voit donc aucune caractéristique : elle le dit, et la saisie du service depuis
   la notice ouvre le parcours après reconnexion.
2. Plusieurs lectures restent possibles après deux tirs, par exemple un entier 16 bits et un entier 32 bits sur les
   mêmes octets. La Planche retient la plus large (elle couvre les grandes distances), puis le premier format de la
   liste, puis l'octet le plus bas. Le tableau montre les deux lectures, chacune sur sa ligne.
3. Dans le tableau des lectures, une ligne non retenue montre la lecture à l'octet 0, en m (texte, flottant) ou en mm
   (entiers). « non plausible » désigne une valeur nulle au millimètre ou invalide. Aucun seuil de distance n'est inventé.
4. La validation d'une valeur tapée se fait par Entrée ou par un bouton « Valider » placé à côté du champ, pour les
   écrans tactiles sans touche Entrée (revue de #563). La maquette ne montre pas ce bouton.
5. Au premier passage, l'étape 1 « Canal » est affichée jusqu'à l'arrivée du premier tir.
6. L'étape 4 garde la ligne « Dernier tir » de la maquette 3b, sous Profil et Lecture.
7. Un appareil qui n'annonce pas de nom ne peut pas être reconnu ensuite. Son profil appris sert à la connexion en
   cours seulement et n'est pas rangé en base ; le panneau le dit.
8. Le parcours d'apprentissage reprend à son début si le panneau est fermé pendant l'apprentissage.

Limite acceptée le 28.11.2026 : un appareil sans Bluetooth Low Energy n'est pas lisible par une application web. La
saisie manuelle dans Mesures reste toujours possible.
