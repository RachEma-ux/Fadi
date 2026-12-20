# F22.4 — Patron complet dans la Planche

Le profil Fabrication est inchangé. Dans « Découpe » de l’Info entité d’un patron F22.4, choisir une paire. Séparer conserve ses deux numéros et affiche les plis restants. Réunir refait une liaison sans en changer une autre ; un recouvrement ou un cycle conserve le patron précédent. Les numéros sont attachés aux arêtes de la pièce source, pas à la disposition du patron. Un patron issu d’un ancien lot reste exportable et ne reçoit pas de commandes paramétriques rétroactivement.

Pour une paire coupée, choisir un seul côté, puis un triangle ou un trapèze, saisir sa largeur perpendiculaire en millimètres et appliquer. Le trait qui sépare la languette de la face reste un pli et n’est pas coupé. Rien ne change si la largeur est invalide ou si la languette recouvre une face ou une autre languette. Les opérations s’annulent une à une. La réédition du groupe natif ne déplace pas l’objet d’origine et conserve le placement de son patron. Un patron partagé, classé à la main ou dont la géométrie a été retouchée n’est pas remplacé par l’éditeur paramétrique.

L’aperçu affiche les coupes, plis et repères distinctement. À l’export, les languettes font partie du contour réel de coupe et leur base est un pli. Les numéros ne font pas partie de la coupe : ils sont dans le groupe SVG `repere-collage` et le calque DXF `REPERE_COLLAGE`, à l’échelle 1:1, désactivables côté machine. Les numéros sont réduits si nécessaire. La fenêtre d’export indique combien de paires sont omises faute de place. Le SVG simple et le DXF n’écrivent qu’une fois les portions de coupe communes aux contours extérieurs. Le SVG défonceuse refuse les plis, les fentes et les contacts de contours. Les anciens patrons se relisent sans nouvelle migration.

## Recette
- Noyau : paire de la boîte séparée puis réunie sans renumérotation ; éventail de sept facettes qui refuse une réunion recouvrante ; triangle/trapèze et double pose refusée ; sur la Planche, relecture sérialisée, un pli pour la languette et deux textes hors découpe, refus après retouche manuelle.
- Panneau : un SVG existant, lecture seule sans commandes d’édition.
- Navigateur : `planche-patron-complet.mjs` (fixture équerre synthétique). Faire exécuter sur la même suite que `planche-deplier.mjs`, immédiatement après celle-ci. La ligne en `planche-suite` est reprise par `E2E_DEFAUT` :
  `OUT=atelier-captures/planche-patron-complet node apps/web/e2e/planche-patron-complet.mjs 2>&1 | tee -a e2e.log`
