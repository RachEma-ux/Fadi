# GDE-L04b — Repli SVG du fond 2D du diagramme (sans WebGL)

Mis à jour : 2026-12-21 (UTC). Base : branche GDE L04, tête `ae0d5613` (L04-R3). Option A retenue (lecture serveur).
Aucune migration, aucun changement de `Planche.tsx`.

## Référence visée

La maquette L04 n'a été trouvée ni dans le dépôt ni dans les fichiers du projet. Le lot suit la description de l'écart
accepté (Plan GDE V1, « Écarts acceptés », contre-revue #847 point 4) :

- sans WebGL, le plan avec calques montre un SVG avec titre et description, au lieu de « Rendu cartographique
  indisponible » et Réessayer ;
- les calques vectoriels résolus par le contrat déclaratif y sont dessinés ;
- aucun pixel inventé : un raster est déclaré « non évalué » ;
- le repli de l'axonométrie (L06) n'est pas touché.

Si la maquette existe ailleurs, l'écart éventuel avec ce rendu reste à relever.

## Ce qui est livré

| Tranche | Fichiers | Rôle |
|---|---|---|
| Modèle pur | `packages/geodata-model/src/fond-diagramme-svg.ts` (+ test, 5 cas) | `projectionFond` : même Mercator que `diagrammeZone` (emprise ramenée à 200 unités, centrée dans 220) et fenêtre en degrés du carré entier ; `composerFondSvg` : un groupe `calque-<coucheId>` par calque dessiné, dans l'ordre de la composition, couleurs et filtre fournis par l'interface, raster et volume déclarés. Ni DOM, ni React, ni réseau. |
| API | `apps/api/src/routes/geodata/fond-diagramme.ts`, montée avant `diagrammesRouter` | `GET /diagrammes/fond?zone&revision&couches=coucheId:versionId,…` (24 calques au plus, sans doublon) : zone active de l'espace à la révision demandée (404 sinon, 422 hors domaine du plan), couche consultable et version attendue (404), droit « tuiles » (403 `usage_refuse`), raster jamais servi (`etat: "raster"`), objets découpés à la fenêtre et simplifiés à une demi-unité du plan, au-delà de 5 000 objets aucun objet servi (`etat: "volume"`). `Cache-Control: private, no-store`. Ce n'est pas un export : aucun fichier, aucun droit « export », rien d'enregistré. |
| Interface | `panneaux/FondDiagrammeSvg.tsx` (+ test), `DiagrammeEtude.tsx` › `Dessin`, `client.ts` (`api.fondDiagramme`) | `webglDisponible()` lu une fois par `Dessin` : avec WebGL, MapLibre comme avant ; sans WebGL, le repli SVG, et MapLibre n'est jamais importé. La lecture ne dépend que de la zone et des couples couche:version visibles ; style, filtre et opacité recomposent sans relire. `<svg role="img" aria-labelledby>` avec `<title>` « Plan de la zone {0} » et `<desc>` ; avis visible `role="status"` hors du masque, même texte. Un 401/403 donne le refus habituel, un 404/410 la référence absente, toute autre panne l'échec de vérification. |
| Traductions | `apps/web/src/lib/i18n/en.json` | 6 entrées ; l'avis est composé de segments « · » traduits un à un. |
| Recette | `apps/web/e2e/geodata-gde-sans-webgl.mjs`, ajoutée à `ci.yml` (fragment `complements`) | Chromium `--disable-webgl --disable-3d-apis` (WebGL vérifié absent), FR 1280 et EN 390, hôte G17 et témoins synthétiques ; vérifie la requête unique et ses couples, le groupe dessiné (couleur, opacité, point), le premier sommet confondu avec celui du contour de la zone, aucun groupe pour le raster ni le volume, titre, description et avis exacts, aucun « Rendu cartographique indisponible », aucune requête MapLibre ni tuile, la relecture après masquage d'un calque et le refus 403 sans dessin. Pas de base : hors `E2E_HORS`, reprise par `E2E_DEFAUT`. |
| Scénario DB-3 | `apps/api/src/routes/geodata-diagrammes.scenarios.ts` (suite existante, liste DB-3 inchangée) | 200 avec objet du témoin T03, fenêtre plus large que la zone, 400 (couches manquantes, doublon), 404 (version inconnue, révision périmée, autre compte), 403 pour une version publiée avec tuiles refusées. |

## Écarts au plan GDE-L04b-PLAN

- « Fond non inclus » n'est pas affiché : le fond du diagramme est le fond neutre, sans contenu, avec WebGL comme sans
  WebGL ; rien n'est omis.
- La fenêtre lue est le carré entier du plan (comme MapLibre), pas seulement l'emprise de la zone.
- Le relief n'a pas de repli : s'il est demandé, l'avis dit « Relief non évalué ».
- L'axonométrie n'est pas vérifiée par la nouvelle recette (l'hôte G17 ne la charge pas) ; elle n'est pas modifiée et
  garde sa recette `gde-axonometrie.mjs`.

## Contrôles

Voir la remise du lot (patch, SHA-256, base, tête, arbre). Non joués ici : suites API sur PostgreSQL (DB-3, dont le
nouveau scénario) et la recette Chromium (le navigateur de recette ne démarre pas sur cet hôte, bibliothèques système
absentes) ; ils restent à jouer par l'intégration et la CI.
