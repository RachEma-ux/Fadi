# GDE-L12d · Adresse directe vers un diagramme de GeoData

Base : GDE-L12c-r1 (`e94e3bee0`). Aucun nouvel écran : un avis et un bouton de retour dans le volet « Études » de
GeoData, un lien par ligne dans la section du Portfolio. Pas de maquette (consigne : seulement si un écran apparaît).

## Ce que fait le lot

- Adresse : `/geodata#z=<zone>&d=<diagramme>~<révision>~<révision de zone>&retour=etude|portfolio`
  (`adresseDiagrammeGeoData`, domain-model). Identifiants seulement : aucune position (ni `v`, ni `c`, ni `carte`).
  Même fonction pour Studio 05 › Présenter › Vues (« Ouvrir dans GeoData », retour à l'étude) et pour chaque ligne
  « Diagrammes GeoData cités » du Portfolio (retour au Portfolio).
- Lecture (`lireAdresseVue`, geodata-model) : `d` n'est retenu qu'avec une zone valide et sans caméra ; identifiant et
  numéros contrôlés (entiers positifs). `d` et `retour` ne sont jamais réécrits dans l'adresse de la vue : une fois
  ouverte, l'adresse redevient celle de la zone.
- GeoData (web) : la page ouvre le volet « Études » ; `situerDiagrammeAdresse` attend la liste des zones du lecteur
  (ses droits : une zone d'un autre espace n'est pas listée), puis :
  - zone absente ou non lisible : « Diagramme indisponible : il n’existe plus, ou vos droits ne permettent pas de le lire. » ;
  - zone modifiée depuis la publication : « Diagramme indisponible : la zone a changé depuis sa publication. » ;
    rien n'est substitué ;
  - sinon le diagramme de la zone s'ouvre et la révision de l'adresse est relue une fois par sa route
    (`/geodata/api/diagrammes/:id/:revision`, droits du lecteur), comme « Rouvrir » ; un refus est dit par le dialogue.
- Retour : bouton « Retour à l’étude » ou « Retour au Portfolio » (icône Tabler `arrow-left`) ; retour par l'historique,
  sinon vers Présenter (étude) ou l'accueil (Portfolio, propre à chaque projet).
- Portfolio : `ElementPortfolio.diagrammes` porte en plus `id` et `zoneId` (hors empreinte, inchangée). Une citation
  relue sans identifiant reste une ligne sans lien.
- Icône `external-link` ajoutée au jeu Tabler de `components/Icon.tsx`. Traductions dans `en.json`. Étapes 01 à 21
  inchangées. Indépendance de GeoData tenue (aucun import projet, studio ou parcours).

## Preuves

- `packages/geodata-model/src/adresse-vue.test.ts` : lecture, refus sans zone, avec position, mal formé ; non réécrit.
- `apps/web/src/modules/geodata/etat/diagramme-adresse.test.ts` : lecture, ouverture, accès, zone changée, messages.
- `diagramme-etude-client.test.ts` : lien de Vues relu par `lireAdresseVue` ; `portfolio-projet.test.ts` : liens du
  Portfolio, aucune position, ancienne citation sans lien ; `transmission-studio-parcours.test.ts` : identifiants.
- Recette `studio-gde.mjs` : adresse du lien « Ouvrir dans GeoData ».
- Recette `geodata-diagramme-adresse.mjs` (complément, API réelle, base jetable, 1 280 et 390 px tactile) : lien
  ouvert sur la révision relue par sa route, adresse nettoyée, « Retour à l’étude » par l'historique ; lecteur sans
  droit (message, aucun dialogue, diagramme jamais demandé, « Retour au Portfolio » vers l'accueil) ; zone changée
  depuis la publication (message, aucune relecture) ; diagramme absent (« Diagramme indisponible. » dans le dialogue).
  Écrite sans être jouée ici (aucun navigateur sur ce poste) : « Intégrer » la joue.
- Ouverture robuste : une révision d'adresse reçue après le montage du diagramme ouvre aussi le dialogue.
- Non joué ici : DB-3 (`analyse-sites-publications.test.ts`, identifiants attendus au Portfolio) et recettes, en CI.

## r1 (22.12.2026, défauts relevés par la recette jouée par « Intégrer » et visa des captures)

- Retour : par l'historique seulement si Fadi a posé l'état à la navigation (`etatNavigationDiagramme`, posé par les
  liens de Vues et du Portfolio dans `history.state.usr` ; lu par `retourParHistorique`, geodata-model) ; sinon
  l'adresse par défaut. Un onglet neuf (about:blank avant la page), une arrivée depuis un autre site ou un lien collé
  ne ressortent plus de Fadi.
- Page rechargée : tant que le diagramme de l'adresse est ouvert sur sa zone, l'adresse écrite reste
  `z`, `d`, `retour` (jamais de position) ; il se rouvre au rechargement, avec son retour.
- Retour aussi dans l'en-tête du dialogue, sous le titre, à 390 comme à 1 280 px. Échap dans un dialogue ne ferme plus
  le volet de la page : à 390 px, le volet Études reste ouvert, son avis et son retour restent atteignables.
- Diagramme absent ou hors droits dans une zone lisible : il est relu par sa route avant tout dialogue ; refusé, aucun
  dialogue, le même avis que les droits (« il n’existe plus, ou vos droits ne permettent pas de le lire »), sans dire
  lequel. Une panne de lecture est dite à part (« Diagramme non ouvert : la lecture a échoué. Réessayez plus tard. »).
- Recette adaptée : onglet neuf, arrivée depuis un autre site, depuis l'étude (navigation interne avec l'état), page
  rechargée, Échap à 390 px, diagramme absent sans dialogue.
