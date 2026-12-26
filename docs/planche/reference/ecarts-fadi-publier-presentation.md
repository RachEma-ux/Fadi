# Écarts Fadi — publication de la présentation (cas 4 du catalogue des extensions, lot C2, volet P, étape 5)

Référence de la commande « Publier la présentation » (Ctrl+Maj+Espace, Maj+M, U) : « C2 Note 1 » du 29 novembre 2026,
volet P, étape 5 ; maquettes `C2-Presentation/maquettes/p5/` (panneau, page du lien sur téléphone), point 61 validé le
30 novembre 2026 sous délégation du maître d'ouvrage, avec la règle du point 57 (lien réservé aux membres du compte, aucune
page publique). Propre à Fadi, hors catalogue.

## § 1 — Publication

- **Copie figée** (`publication-presentation.ts`, pur) : les deux scènes de l'étape 2 compressées (meshopt), les cinq
  interrupteurs de l'étape 4, les sons par plan (seulement si l'interrupteur Son est allumé), le soleil de la vue
  (seulement si l'éclairage d'environnement est allumé). Rien n'est recalculé à l'ouverture ; rien n'est écrit dans la
  Planche. Le même contrôle (`controlerPublication`) sert au navigateur et au serveur.
- **Lien** (`/sandbox/presentations`, `/presentation/api`, table `sandbox_presentations`) : jeton aléatoire de 32 signes ;
  lu seulement par un compte connecté, propriétaire ou membre actif d'une organisation active dont le propriétaire est
  aussi membre actif ; sinon « indisponible », sans dire pourquoi. Sans session, la page `/presentation/:jeton` demande la
  connexion sans rien montrer du projet, puis y revient. Un autre compte que l'auteur la lit sans la position du site
  (terrain, parcelle, soleil), par le même contrôle que le lien de consultation (`position-accordee.ts`) ; une présentation
  publiée avant que Fadi marque ses objets situés est à publier de nouveau pour lui. Révocable, échéance facultative (heure suisse). 40 Mo au plus,
  50 publications actives par compte.
- **Fichier hors ligne** : une page .html unique, sans aucune ressource extérieure : le lecteur de l'étape 3 construit à
  part (`apps/web/scripts/construire-lecteur-hors-ligne.mjs`, servi sous `/hors-ligne/`), sa feuille (bloc « Lecteur de
  présentation » de `sandbox.css`) et la publication figée. Lisible sans réseau ni compte : c'est l'usage « remettre en
  main propre ».
- **Commandes** : Publier la présentation (Maj+M, U), Publier (Maj+M, Maj+U), Copier le lien (Maj+M, Maj+L ; Maj+K va à la cote de contrôle de D4a, validée au point 70), Révoquer
  (Maj+M, Maj+X) ; sortie, nom et échéance sont des réglages du panneau, sans raccourci.

## § 2 — Écarts déclarés

1. **Taille estimée.** Elle s'affiche quand la scène a été préparée (panneau Scène de présentation) ; sinon la scène est
   préparée et compressée au moment de publier et la taille reste « — » dans le panneau.
2. **Poids du lecteur hors ligne.** Le lecteur embarqué pèse environ 2 Mo (Three.js, React, les textes de l'interface) ;
   il s'ajoute à la scène et aux sons dans le fichier .html.
3. **Police du fichier hors ligne.** Sans réseau, la police de l'application n'est pas embarquée : le fichier prend la
   police de l'appareil.
4. **Nom affiché.** La maquette montre « Maison exemple, esquisse » révoquée ; la liste garde toutes les publications
   actives et les 200 dernières révoquées ou échues, grisées, sans bouton.
5. **Organisation commune.** Un compte sans organisation reçoit un lien qui ne s'ouvre que pour lui ; le panneau le dit
   avant la publication.
