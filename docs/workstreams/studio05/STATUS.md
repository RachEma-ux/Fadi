# Studio 05 — STATUS

Mis à jour : 2027-01-02 (UTC).

## Écarts entre la maquette et l'application (02.01.2027)

- **Document ajouté, en PR, non fusionné** : [relevé des écarts](RECETTE/ECARTS-MAQUETTE.md) ; il constate et recommande, aucun écran n'est changé par lui.

## Troisième tête « 3D Engine » · 2026-12-25 (heure suisse 22:40)

`TASKS.md` : ajout en « À venir » de la lecture du fuseau des trajectoires solaires dans les tables du serveur (`fuseau-solaire/1`, décision F17 du 22.12.2026). Rien n'est encore codé pour Studio 05 dans cette tête.

## État

Les sous-parties 1 et 2 d’ASP-L06 / J2 et le raccord Présenter sont intégrés sur `84af4652`. La sous-partie 3 couvre le repli de légende dans Présenter et sa recette. [État ASP-L06](ASP-L06/STATUS.md) · [Visa du découpage](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7879158082)

## Faits vérifiés

Chromium a joué la recette Studio 05 avec le nouveau contour Situation, les 36 capacités GDE et la stabilité de la mesure L05 lors d’un changement d’affichage. Les bilans de L00 et L01 conservent les preuves des quarante-deux écrans et de la navigation au clavier.

ASP-L10/J3 et ASP-L10-R (21.12) : profil documentaire GeoData des familles P20 et P21 et lecture API bornée, fin de validité masquée rendue indéterminée. Tests sans base verts ; recette PostGIS portée en suite DB-3 `geodata-contraintes-site-postgis.test.ts`, verte sur base locale migrée, rouge sans le correctif R. Voir ASP-L10/STATUS.md.

ASP-L07 (trajectoires solaires et masques) livré sur la base 9b04bffb : familles 09 et 10, site retenu ou saisie libre, exposition et irradiation non évaluées. Voir ASP-L07/STATUS.md.

ASP-L08 (mobilité et services) livré sur ASP-L07 : familles 07 et 08, route GeoData sans migration, capacité et isochrones non évaluées. Voir ASP-L08/STATUS.md.

ASP-L11 (scénarios Sandbox et Dessin) livré sur la base 9b04bffb : migration 0125, reçus figés par révision d’étude, section pliée par défaut. Voir ASP-L11/STATUS.md.

Lot E48 (25.12) : quatre recettes nouvelles. `studio05-droits-export` (QA-28 : dossier et impression relus en PDF, refus après retrait, aucune copie gardée), `studio05-ratios-base` (QA-16 : dénominateurs, zone redessinée pendant le calcul), `studio05-anglais` (QA-33 : sept onglets, seize familles, trois états), `tablette-cibles` (FA-095). Deux corrections : une publication que le serveur ne sert plus quitte l’écran, les droits sur le projet se lisent en anglais. Écarts avec la maquette et recommandations : [ECARTS-MAQUETTE](RECETTE/ECARTS-MAQUETTE.md).

## Points ouverts

Le témoin positif de légende attend une révision persistée du résultat L05 et un fournisseur autorisé pour cette portée. La comparaison pixel à pixel et les validations sur matériel mobile restent ouvertes. Le correctif du témoin Terrain L04a est vérifié à part sur la base L05 et remis à l’intégration. [Suite légende](ASP-L06/STATUS.md#sous-partie-3--repli-de-légende) · [Correctif](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878262620)

## Liens de suivi

Issue #692 pour le plan d’exécution et les visas du lot L06. Issue #788 pour la première paire, #786 pour le plan et #787 pour ses références. [Visa L06](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877827823)

## Préconditions de clôture

Revoir les écarts visuels et la CI du dernier SHA avant de transmettre à la préproduction.

## GDE-L12 b à d (22.12.2026), groupe A

Diagramme GeoData publié dans Présenter › Vues (L12b), transmis au Portfolio sans recalcul (L12c) et ouvert par une adresse directe (L12d) : [L12b](GDE-L12/GDE-L12b.md), [L12c](GDE-L12/GDE-L12c.md), [L12d](GDE-L12/GDE-L12d.md). Intégrés avec T12 et GDE-L11/L13 dans la branche du groupe A (`claude/project-thread-1sgn9b-suite-911`). Vérifié localement : types et tests web Studio, GeoData et i18n. Non vérifié : CI complète et suites DB-3 (CI seulement).

## ASP-L14 (21.12.2026), tranches a à e

- a : rattachement immuable d'une étude à un projet (migration 0116), purge avec le projet. Confirmé avant le geste, dit définitif (25.12.2026).
- b : publication figée `studio05.rapport-site/1` depuis la révision scellée, droits courants relus (0117).
- b4 (STU-274) : le rapport publié est produit en PDF puis relu par `studio05-rapport-pdf.mjs` (lecteur sans dépendance
  `lib-pdf-texte.mjs`), par « Imprimer » et par l'export HTML imprimé : chaque texte présent en entier, rien de coupé, rien
  de réduit, pages A4. Défaut corrigé : un long identifiant sans espace faisait réduire tout le rapport d'environ 30 %.
- c : proposition K5 et décision de l'administrateur de Fadi, quatre yeux (0118).
- d : autorité Portfolio de Studio 05, écrite et testée, non montée (montage composite avec Studio 06 après L08c).
- Tests DB-3 écrits dans `analyse-sites-publications.test.ts`, à confirmer en CI DB-3.
- b2 : le rapport cite les cartes de récit L13a à référence enregistrée, relues avant le gel (diagramme par la
  relecture GeoData, zone Situation à sa révision) ; une carte qui ne se relit pas (dont tout résultat, non enregistré)
  refuse la publication (422 `recit_reference_unavailable`). Une étude dont une remise est approuvée ne s'archive pas
  (422 `transmission_approved`), comme Studio 06. Aucune migration.
- e : onglet Livrer d'après la maquette visée (projet, publier, publications avec voir / imprimer / export HTML,
  destinataires), sans raccourci propre ; autorité Portfolio composite (`composerAutoritesPortfolio`, 05 préfixé
  `s05-`, 06 numérique), montée à l'intégration des piles 05 et 06.
- b3 : une carte « résultat » (ASP-L15) est citée après la relecture forte de L15c (propriété, zone à sa révision,
  version et droits de la couche, recalcul PostGIS qui reproduit les valeurs), hors transaction, puis confirmée sous
  verrou partagé (résultat, zone, couche) dans la transaction qui fige. `resultat_non_enregistre` ne reste que pour un
  résultat absent ou qui ne se relit plus ; zone changée, version changée et preuve altérée gardent leur motif. La
  limite obligatoire devient « Résultats analytiques non cités » (`resultats-non-cites`) et tombe quand le récit cite
  un résultat. Livrer affiche un titre vide par le libellé par défaut du genre (ASP-L13c), sans l'enregistrer.
  Aucune migration. Test DB-3 dans `geodata.test.ts`, à confirmer en CI.
- Ouverts : montage composite dans `portfolio.ts` à l'intégration avec la pile Studio 06, index de `projet_id`
  (0119 prise par ASP-L15a).
Correctif commun L07+L08 du 22.12.2026 : sections pliées par défaut (maquette validée), course solaire interactive, fuseau sans défaut, G15 rétabli, nœud de départ contrôlé par le serveur, témoin PostGIS DB-3. Voir ASP-L07/STATUS.md et ASP-L08/STATUS.md.

## ASP-L12 (22.12.2026)

Comparaison de scénarios portée sur la pile, sections pliées par défaut. Preuves : [ASP-L12/STATUS.md](ASP-L12/STATUS.md).

## ASP-L16, lots 2 et 3 : globe (22.12.2026)

- L16-2 : l'étude garde caméra, pays, lieu, catégorie, pays du catalogue, notice et version du catalogue (`globe`, format
  inchangé). Un globe seulement regardé n'écrit rien : l'étude reste identique. « Globe indisponible » est retiré : une
  étude qui a épinglé un catalogue relit cette version (`/studio05/api/catalogues/:id/versions/:revision`, route du lot
  L16-1) ; si elle n'existe plus, l'écran le dit, sans modifier l'étude, et propose le catalogue actuel.
- L16-3 : `apps/web/e2e/studio05-globe.mjs` (QA-04, 05, 07, 08, 09, 30, 31) et `etat-globe.test.ts`. Sans Canvas, un
  message renvoie à la liste des territoires.
- Limites : territoires et catalogue fictifs dans la recette (le vrai serveur relève de L16-6) ; la recherche ne porte que
  sur les pays.
- Vitesse (O55, 25.12.2026) : même recette, vingt ouvertures depuis la Console en 2 s au plus, image en 33 ms au plus à
  1 280 px et 50 ms à 390 px, sur 95 % des mesures, meilleure de trois passes toutes journalisées. Processeur de la machine
  d'essai, aucun téléphone réel. La première ouverture dépend du réseau et n'est pas mesurée ici.

## ASP-L16, lot 4 côté écran : accessibilité et planches (22.12.2026)

- `apps/web/e2e/studio05-accessibilite.mjs` (QA-02, QA-30) : sept onglets, globe et seize familles d'Analyser, 1 280 px
  en français et 390 px en anglais. axe-core (WCAG 2.2 A et AA, déjà au dépôt), contour de focus mesuré à chaque arrêt
  de Tab (2 px, contraste 3, ni coupé ni recouvert), page agrandie à 200 % sans défilement en largeur, texte coupé ni
  commande perdue.
- Corrigé : contour coupé dans la barre des onglets et dans la colonne du globe, onglet à demi caché au clavier, petits
  textes à 3,57 de contraste, contour perdu sur le bouton du calendrier, résumés de sections tronqués à l'étroit.
- `planches.test.ts` (QA-03) : sept écrans, 16 familles, 10 modes et 9 vues égaux au manifeste ; 34 planches uniques,
  même destination dans le manifeste et dans le plan, aucune pour Globe-Map. Les 36 références GDE restent à
  `registre-gde.test.ts`.
- Limites : le 200 % est joué par une fenêtre deux fois plus étroite (320 px au moins), sur une étude neuve, avec un
  catalogue et des territoires fictifs. Aucun lecteur d'écran réel n'a été essayé. Ces essais ne disent pas quelles
  planches sont réalisées : ils comptent leur nombre et leur destination.

## ASP-L16-5 : calculs annulables, et finitions du globe (22.12.2026)

- Ratios spatiaux, mobilité, contraintes et profil du terrain : une demande chasse la précédente, une réponse tardive est
  ignorée, « Annuler le calcul » retire toute valeur et le dit. Relecture : une réponse illisible met fin au calcul avec son
  motif, la palette suit la révision rouverte, le focus passe au message d'annulation.
- `apps/web/e2e/studio05-calculs-annules.mjs` : quatre calculs, FR et EN, 1 280 et 390 px. L'interruption des requêtes y
  est neutralisée pour que la réponse tardive arrive vraiment.
- Globe : titre français « Données du monde entier », ligne technique retirée (repères de recette remontés de 21 px). Les
  repères à 360, 390 et 1 920 px sont mesurés avec la police de la CI (sans Inter).
- Contrat du catalogue (L16-1) : `globe.categorie` devient facultative dans l'étude ; sans elle, toutes les notices se lisent.
- Retouches de la visite : « Non évalué : calcul annulé, aucune valeur n’est retenue. » partout, « Annuler le calcul » sous le
  texte. À l'écran, la zone, le site et la couche se lisent par leur nom et leur version ; l'identifiant reste au détail d'une
  source et dans le dossier exporté. Le champ d'environnement n'a que des identifiants dans la donnée : il les montre encore.
- Anglais : l'étape « Cadrer » se lit « Frame » (clé « Cadrer [étape] », attribut `data-contexte`), l'autre « Cadrer » reste
  « Fit ». Une référence longue se coupe ; une réponse de mobilité illisible donne son motif.

## Zone d'étude publiée (22.12.2026, branche claude/project-thread-jhk8tw-zone-etude)
- Une étude se publie avec sa zone d'étude GeoData : nom figé et surface arrondie au m², ni forme ni position
  (détail : `ZONE-ETUDE/STATUS.md`). Migration 0183 (`revision_geometrie`) : seul un changement de contour retire une
  référence citée. Diagrammes cités : « un diagramme réservé à l'auteur » pour tout autre lecteur.
- Preuves locales : essai sur base locale A, B, C ; recettes `studio05-zone-etude.mjs` (application réelle, FR et EN,
  1280 et 390, en CI) et `parcours-portfolio.mjs` (ligne de zone, diagrammes réservés) vertes. DB-3 : CI seulement.

## Règles gardées (coordinateur, 25.12.2026)

- Export d'un contexte (G1-023) : seule une zone d'étude se publie, par son nom et sa surface. Une zone de contexte ou de
  comparaison est refusée, dans l'API (`studio05-contexte.ts`) et dans Livrer, où le motif se lit avant l'envoi.
- Comparer (LIV-001) : une source doit renseigner toute la zone d'étude. Une couverture partielle laisse la mesure « Non
  évaluée », motif `couverture_insuffisante` ; il n'y a pas de seuil plus bas.

## QA-29 : envoyer les mesures à Studio 06 (22.12.2026)

- Livrer envoie les mesures d'une publication à une étude économique du même compte et du même projet. Contrat
  `studio05.resultat-publie/1` (`studio05-envoi.ts`), migration 0142 (reçus), routes `…/publications/:pid/envois`. Le
  navigateur n'envoie que des références ; un renvoi rend le même reçu.
- Liste blanche : rang, clé, méthode, date, valeurs, unités et limites de la méthode. Ni couche, ni zone, ni titre, ni
  période, ni coordonnée. Une mesure se nomme par son rang. Un champ ajouté fait échouer `studio05-envoi.test.ts`.
- Règle des couches personnelles : « export autorisé, partage refusé » se transmet, parce que l'auteur l'envoie lui-même et
  que seules des mesures partent, jamais la couche. L'écran d'envoi le dit avant le geste. « Export refusé » ou droit
  illisible est un refus partout, relu à l'envoi, à chaque lecture et à chaque reprise.
- Envoyer demande le droit d'export sur le projet. L'étude d'un collègue ne reçoit rien : les études des deux Studios ne sont
  visibles que de leur auteur (suite hors lot). Studio 04 : « Pas encore disponible ». 00 et 01 : voir « Remises pour consultation ».
- Écran (lot 2) : Livrer, section « Destinataires », pliée sauf refus ou révision non envoyée après une première remise. Le
  bouton nomme la révision ; ce qui part et ce qui reste privé se lit au-dessus de lui. Un export refusé rend le bouton
  inactif, avec le motif et quoi faire.
- Révisions différentes : quand les études économiques actives du projet n'ont pas la même révision reçue, « Destinataires »
  s'ouvre, nomme chaque étude avec sa révision et propose celle en retard. Chaque nom ouvre son étude. La lecture des envois porte ce champ, `revisions`.
- Le droit d'export se vérifie à l'envoi. Un membre qui le perd ensuite relit encore, dans sa propre étude, les mesures qu'il
  a déjà envoyées.
- Preuves : `studio05-vers-06.mjs` et `studio05-vers-06-ecran.mjs` (vrai serveur, en CI). DB-3 : `analyse-sites-envois.test.ts`, CI seulement.

## Catalogue du globe : mise à jour

Un catalogue se met à jour par le dépôt : modifier `docs/geodata/sources/registre/studio05-catalogue-globe.json` et lui donner
une révision nouvelle. L'API l'importe à son démarrage ; un contenu changé sous la même révision est refusé et signalé. Aucun
écran ni aucune route ne modifie un catalogue.

## Travail gardé (STU-435, 25.12.2026)

- Quitter Studio 05 sans enregistrer garde toute l'étude en mémoire (`travail-garde.ts`, sur `lib/saisie-gardee.ts`) ; elle
  revient au retour. Une étude enregistrée et intacte se rouvre par « Mes études », comme avant.
- Recharger ou changer de langue garde les cinq textes de « Cadrer » : une copie sur l'appareil
  (`lib/saisie-sur-appareil.ts`), liée au compte et effacée avec lui. Pour une étude enregistrée, l'écran revient sur
  « Cadrer » et rouvre l'étude avec ces textes. Le reste (sources, récit, couleurs, critères) n'a pas de copie : le
  navigateur prévient avant de le perdre. Un texte repris d'un fichier et une révision passée n'ont pas de copie non plus.
- Deux onglets : une copie n'est remplacée que par l'onglet qui l'a lue ou écrite en dernier ; l'autre prévient.
- Une copie par étude : écrire dans une autre étude, ou en ouvrir une autre, garde le texte de la première jusqu'à sa
  réouverture. Une étude devenue illisible garde aussi le sien, et l'écran le dit.
- Recette : `apps/web/e2e/studio05-travail-garde.mjs`.

## Limite d'emprise au sol (X-229, 25.12.2026)

- L'auteur la déclare dans Analyser (famille « Règles et contraintes ») : surface, fichier des sources du projet, page ou
  article, date facultative. Fadi ne propose aucune valeur. Déclarer et attester demandent le droit d'export sur le projet.
- Le document se reconnaît à son empreinte SHA-256 : le même contenu, redéposé, est le même document.
- L'approbation K5 atteste si le compte qui approuve peut lire la limite et son document dans la même demande ; la base garde
  l'empreinte lue (`studio05_decisions_k5.limite_document_lue`, migration 0167). Une approbation antérieure n'atteste rien.
- L'attestation tombe si la limite, le document ou l'approbation change. Elle se calcule à la lecture, avec sa raison.
- Projet : la dernière limite attestée. Une étude plus récente sans limite ne l'efface pas. Si son approbation est retirée ou
  son étude archivée, le projet n'en retient aucune : celle qu'elle avait remplacée est nommée, et ne revient que si
  l'administrateur l'approuve de nouveau (`POST /studio05/api/decisions/:did/limite`, `limite_attestee_le`).
- Une copie, un duplicata ou une étude neuve ne reprend pas la limite.
- Preuves : `studio05-limite-emprise.test.ts` (règles), `studio05-limite-emprise.mjs` (vrai serveur). DB-3 :
  `analyse-sites-publications.test.ts`, CI seulement.

## Remises pour consultation (00, 01 et 04, 25.12.2026)

- Depuis Livrer, l'auteur remet sa dernière publication à une de ses Planches (00) ou à un dessin du même projet qu'il peut
  modifier (01). Partent le nom, la question, la révision, la date et le lien : aucune mesure, forme ni position. Le dessin
  ne change pas. Remettre demande le droit d'export sur le projet.
- Une remise ne copie rien (`studio05_remises`, migration 0159) : nom et question sont relus dans la publication figée, avec
  les droits courants. Un reçu est immuable ; il disparaît avec sa publication ou son destinataire.
- Qui lit : sur la page du dessin, les membres qui peuvent exporter ; les autres lisent « Une étude de site a été reçue ». Le
  filtre est dans la requête. Dans une Planche, son propriétaire, tant qu'il a accès au projet de l'étude. Le lien ne
  s'ouvre que pour l'auteur, et se ferme si une source n'autorise plus la consultation ou l'export.
- Vers 04 (STU-277, migration 0180) : un dossier de conception du même projet, avec les règles du dessin. Le reçu se lit dans
  « Feuilles et dossier » et sur la page de l'étude ; le dossier, ses feuilles, ses fichiers et son empreinte ne changent pas.
- L'auteur peut retirer une remise vers un dessin ou un dossier : le reçu garde alors la révision, les dates et « Retirée par l'auteur » ;
  lui seul relit encore le nom et la question. Il peut la renvoyer : un second reçu s'ajoute.
- Preuves : `remises.test.ts`, `studio05-remises.mjs` (vrai serveur). DB-3 : `analyse-sites-remises.test.ts`, CI seulement.

## Forme de la zone d'étude publiée (E90, 1.01.2027)

- À chaque publication, l'auteur peut cocher « Montrer aussi la forme de la zone d'étude ». La case est décochée par défaut,
  et le choix ne passe pas à la publication suivante. Il voit le dessin avant de publier.
- Ce qui est montré : le contour, une échelle et le nord, en mètres depuis le centre du contour. Ni longitude ni latitude ne
  sont enregistrées avec la publication, servies ou exportées. L'écran dit qu'un contour reconnaissable peut faire retrouver
  le lieu. Les détails plus fins qu'un deux millième de l'étendue sont omis.
- Rangement : table `studio05_publications_formes` (migration 0199), à part du rapport figé, dont l'empreinte ne change pas.
- Qui le voit : les comptes qui peuvent exporter le projet, droit relu à chaque lecture, dans Livrer et dans le Portfolio.
  Jamais dans les remises, les envois vers Studio 06, les notifications ni les journaux.
- Retrait par l'auteur seul, définitif : le contour est effacé de la base, les dates restent. Un document déjà exporté le garde.
- Preuves : `studio05-forme.test.ts`, `studio05-contexte.test.ts`, `livrer-client.test.ts`, `studio05-zone-etude.mjs` et
  `parcours-portfolio.mjs`. DB-3 : `analyse-sites-publications.test.ts`, CI seulement.

## Recherche d'une ville ou d'un lieu sur le globe (25.12.2026)

- `GET /geodata/api/territoires/recherche?q=` cherche par le nom dans ce qui est en base : unités de tous les niveaux et
  lieux nommés des couches communes publiées. Aucune couche privée, aucun service extérieur, aucun nom dans le code. La
  saisie commence un mot ; accents, casse et tirets ne comptent pas. Un lieu qui porte le code d'une unité n'est pas répété.
- Le territoire de chaque résultat distingue les homonymes. Un nom absent est dit, avec la liste des pays chargés.
- Clavier : flèches entre le champ et les résultats, Entrée prend le premier, Échap referme.
- Preuves : `apps/web/e2e/studio05-globe.mjs` (fonction `recherche`), `apps/api/src/routes/geodata.test.ts` (suite de base,
  en CI).

### Lecture de la zone d'étude selon le lecteur (1.01.2027)

- Décidé par le serveur (`lectureZoneSite`, `publicationSitePourLecteur`) pour le Portfolio et la demande d'approbation : nom et surface pour qui peut
  exporter, forme si l'auteur la montre, identifiants et révisions de zone pour l'auteur seul ; les autres membres lisent « Zone d'étude non montrée ».
- Une publication qui désigne une zone sans figer son nom ni sa surface reste « non montrée » pour tout autre que son auteur, même avec l'export.
- Le nom du document d'une limite d'emprise suit le même droit dans chaque lecture (`limiteServie`).
- Essais : `studio05-publication.test.ts`, `transmission-studio-parcours.test.ts`, suite DB-3 des publications ; recettes `parcours-portfolio`,
  `studio05-zone-etude`, `studio05-limite-emprise`.

### Réunion avec les Diagrammes (1.01.2027)

Réuni avec la tête de la PR des Diagrammes. Un diagramme cité est « réservé à l'auteur » pour tout autre lecteur ; l'écran
Livrer dit qui lit quoi avant la publication. Les écritures locales des mises de côté passent par la file des écritures
(`file-ecritures.ts`), et la reprise d'une Planche du compte s'arrête avec ce compte. Recettes `studio05-rapport-pdf` et
`lib-gde-chaine` adaptées aux sections pliées et à la confirmation du rattachement. DB-3 : en CI seulement.

## Contours des variantes insérés dans une Planche (STU-213, 25.12.2026)

- Dans les informations d'une Planche qui a reçu une étude, « Insérer les contours » montre un aperçu puis, après accord, pose un
  seul groupe verrouillé (étude, révision, date dans le nom), avec un groupe par variante : deux variantes d'une même parcelle
  se touchent sans que leurs traits se coupent. Rien d'existant ne bouge ; une annulation le retire. Aucune migration.
- `GET /sandbox/planches/:id/etudes-recues/:remise/contours?version=N` : pour l'auteur de l'étude, propriétaire de la Planche, lien
  vivant. Rend des mètres du dessin, jamais une coordonnée. L'emplacement est lu dans la Planche enregistrée à cette version.
- Placement : à sa place si la Planche a un emplacement et un nord au statut choisi ; sinon au centre de l'étude, nord en haut,
  « sans calage ». Emplacement plus loin du centre que l'étude n'est grande : distance en mètres et confirmation.
- Contours de la révision remise : la zone encore à cette révision, sinon la copie gardée avec la comparaison ; sinon la variante
  est « Non évaluée », avec son motif. La zone d'étude révisée depuis : rien ne se place, comme dans l'aperçu de l'étude.
- Une révision déjà posée est annoncée, une nouvelle insertion s'ajoute à côté. L'ancien groupe garde sa révision dans son nom.
- Ces contours portent la marque du site (`estMarqueSite`) : ils ne partent pas avec un dessin montré sans son site.
- Retour : la lecture d'une Planche par l'étude (`studio05-contours-scenarios.ts`, source 00) lit aussi les traits placés dans un
  groupe, transformations comprises, sans rien déverrouiller ; chaque groupe se lit seul. Un contour inséré revient au même lieu,
  au millimètre. Un contour masqué ou sur un calque caché n'est pas proposé et son motif est dit, ni ce que la variante active de la Planche ne montre pas. Un groupe inséré « sans calage » est refusé, même si la Planche se situe ensuite, et deux contours qui se touchent en un seul point aussi ; le terrain et le voisinage du
  site ne se lisent pas ; au-delà de 200 000 traits, les groupes suivants sont annoncés non lus. À l'écran : la racine d'abord, puis
  les groupes du plus grand contour au plus petit, 50 au plus. Le rattachement d'un segment (reçu) ne lit toujours que la racine.
- Preuves : `contours-etude.test.ts`, `contours-etude-placement.test.ts`, `studio05-contours-planche.mjs` (vrai serveur). DB-3 :
  `analyse-sites-remises.test.ts`, CI seulement.
