# Studio 05 — publier une étude qui a une zone d'étude (22.12.2026)

Plan visé par le coordinateur le 22.12.2026 à 12 h 03 (heure de Zurich) : trois commits A, B, C, migration 0136.

## A — motif juste avant l'envoi

Une étude qui retient une zone GeoData était refusée à la publication comme « source non qualifiée ». Elle est
désormais refusée avec `zone_non_publiable` (« Publication impossible pour l'instant… »), motif lu avant l'envoi par
`GET /studio05/api/studies/:id/apercu-publication/:revision` (auteur seul, lecture seule) et montré sous Publier.

## B — seul un changement de contour retire une publication (migration 0136)

- `geodata_zones.revision_contour` : révision de la zone à laquelle son contour a changé pour la dernière fois
  (création, géométrie, réparation, état, repère), tenue par un déclencheur. Une référence à la révision R vaut pour la
  révision courante C si `revision_contour <= R <= C` (`lib/geodata/zone-contour.ts`).
- Aucune copie de contour ni table d'historique : un entier par zone. Comparé au lot « conservation des contours »
  (0133, copie de la géométrie des révisions citées par une comparaison, pour les dessiner) : les deux ne se
  recouvrent pas, 0136 ne garde aucune géométrie et ne dessine rien ; 0133 pourra s'en servir pour savoir si une copie
  est nécessaire.
- Effacement : la colonne vit sur la ligne de la zone ; elle part avec la zone (cascade de l'espace GeoData). Pour le
  compte, même sort que la zone elle-même (défaut connu, relevé dans le plan 0133 : l'anonymisation n'efface pas les
  zones ; à traiter dans un lot propre).
- Reprise de l'existant : `revision_contour = revision`. Une référence à une révision passée reste « zone changée »
  (prudent, rien d'inventé). Les rapports déjà publiés ne changent pas (ils ne portent pas cette colonne).
- Appliquée : relecture légère des diagrammes cités (Portfolio, K5, lecture de la publication), carte « situation »,
  relecture complète d'une référence (`relireReference`, recalcul L02 sur la même géométrie). L'éditeur GeoData, l'export
  et l'enregistrement d'une étude gardent la révision courante.
- Le motif de retrait reste celui d'avant (« zone changée ») : il ne dit pas ce qui a changé dans la zone.

## Contrôles

Essai sur base locale (rôle `fadi_app`, bases jetables, migration complète sur base neuve et sur une copie d'une base
existante : 12 zones reprises). Scénarios GeoData de diagrammes joués par l'application : 9/9 verts, et les deux
témoins de renommage rouges sans le correctif. Suites DB-3 : CI seulement.
