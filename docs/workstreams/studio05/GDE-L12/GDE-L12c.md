# GDE-L12c · Du diagramme publié au Portfolio, sans recalcul

Base : GDE-L12b-r1 (`968aeb097`). Maquette visée le 22.12.2026 (trois écrans) ; écart accepté avec l'inventaire :
le contrat K5 (`contenuK5De`, `ContenuK5`) reste inchangé. Il désigne la publication figée par son empreinte, et le
rapport de cette publication porte déjà les cartes du récit citant un diagramme, relues avant le gel (ASP-L14b2).

## Ce que fait le lot

- Relecture QA-28 : `droitsK5Studio05` exige en plus que chaque diagramme cité par le récit figé se relise encore
  pour l'auteur (`diagrammesCitesLisibles`). Vérification légère, sans calcul ni verrou, à chaque lecture du contenu K5
  et du Portfolio : révision publiée de l'auteur, même empreinte, même zone à la même révision, et couches du
  diagramme (visibles ou masquées) à la même version, publiée, consultable par l'espace, hors registre des prix,
  provenance et licence renseignées, droits du plan accordés (consultation, stockage, tuiles). Sinon la publication
  n'est plus reçue : « Source indisponible », comme pour une source retirée. La même vérification de couches s'ajoute
  à la confirmation sous verrou du gel.
- Ce qui n'est pas relu au Portfolio : la preuve L02 et la feuille, qui demandent un calcul ; elles le sont à la
  publication (relecture complète). L'écran le dit : « Révision, zone et droits des couches vérifiés à chaque
  ouverture du Portfolio. »
- `ElementPortfolio.diagrammes` (facultatif) : diagrammes cités par une publication Studio 05, dans l'ordre de
  l'auteur, sans doublon (`diagrammesCitesSite`). Ils n'entrent pas dans l'empreinte de l'élément (r1) :
  l'empreinte de la publication figée couvre déjà le récit, et tout élément garde l'empreinte d'avant GDE-L12c
  (témoin qui recopie l'ancienne formule, avec et sans diagramme).
- Portfolio (web) : section pliée par défaut « Diagrammes GeoData cités », nombre en résumé, une ligne par diagramme
  (révision et révision de zone), sans image ni lien. Étapes 01 à 21 inchangées.

## Preuves

- `transmission-studio-parcours.test.ts` (empreinte inchangée sans diagramme, liste et empreinte avec diagrammes),
  `portfolio-projet.test.ts` (section pliée, singulier, rien sans diagramme), `src/lib/i18n/presenter-vues.test.ts`.
- DB-3 : scénario « GDE-L12c » de `geodata-diagrammes.scenarios.ts` (auteur, empreinte, zone, révision, version
  retirée). Les suites DB-3 tournent en CI.

## Correctif r1 (22.12.2026, trois P2 de la relecture)

- Empreinte : `diagrammes` sort de l'empreinte de l'élément ; un Portfolio enregistré avant L12c dont la publication
  cite un diagramme garde la sienne (témoin).
- Un seul contrôle, `droitsCourantsPublication05` (sources autorisées, puis diagrammes cités relisibles), à la
  proposition (422 `recit_reference_unavailable`), à l'approbation (même refus) et à chaque lecture de la décision :
  contenu K5 et Portfolio par `droitsK5Studio05`, fiche de l'administrateur par le champ `referencesCourantes`
  (`lisibles` ou le code du refus). Une passe par requête.
- DB-3 `analyse-sites-publications.test.ts` : diagramme publié réel cité par une publication ; zone changée, couche
  d'une source suspendue, version de la couche retirée, à la proposition, à l'approbation, au K5 et au Portfolio.

## Zone du diagramme et zone de l'étude (22.12.2026)

- À la publication, un diagramme cité dont la zone n'est pas la zone d'étude retenue est refusé (422
  `recit_reference_unavailable`, motif `zone_divergente` : « Ce diagramme couvre une autre zone que l’étude. »). Seul
  l'identifiant est comparé, pas la révision. Contrôle fait après la relecture, puis dans la transaction.
- Sans zone d'étude retenue (aucune, ou contour estimé du site), rien n'est comparé.
- `studio05-recit-relecture.test.ts` (sans base), `livrer-client.test.ts`, et DB-3 `analyse-sites-publications.test.ts`.

## Reste (backlog GDE)

- Adresse directe vers un diagramme dans GeoData (« Ouvrir dans GeoData » mène à /geodata).
- Recette studio-gde partie 2 (publication, remise K5, décision de l'administrateur, Portfolio, retrait du droit) :
  demande la base et l'administrateur à double authentification ; à écrire sur le modèle de la recette K5 existante.
