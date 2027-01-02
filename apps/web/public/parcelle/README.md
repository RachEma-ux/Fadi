# Outil Parcelle — extrait tel quel du prototype

Source : `EMB.parcel` de `Parcours_V8_19_Escalier_B_Mezzanine.html` (SHA-256 `e91492a0b382dd4ca11c20abe70f11ebe44d3bb48d2951b0b9eba9451171f0b9`),
document « Parcelle — Atelier satellite » (978941 octets après adaptation). Généré par
`apps/web/scripts/extract-parcelle.mjs` — ne pas modifier `index.html` à la main.

Modules du document (attribut `data-source`) : vendor/leaflet.js, vendor/proj4.js, geometry.js,
satellite.js, vendor/jszip.min.js, google-earth.js, design-parcel.js, file-data.js, project-files.js,
map-format.js, parcel-annotations.js, earth-layer.js, vendor/roads-mvt.js, roads.js, roads-view.js,
road-width.js, frontage.js, dossier-panels.js, parcel-list.js, panel-folds.js, design-panel.js,
atelier-export.js, app.js — plus `parcelle-bridge.js` (Fadi) à la place de `local-files.js`.

Adaptation T11-5 (`scripts/parcelle-cle-fournie.mjs`) : le fond satellite se connecte d'abord avec la clé MapTiler
restreinte fournie par la plateforme (`GET /geodata/api/cle-maptiler?usage=parcelle`), gardée en mémoire seulement ;
la clé personnelle mémorisée sur l'appareil reste le repli, relue au moment même. À la déconnexion du compte, la
connexion satellite est coupée et une lecture en vol ne se rebranche jamais.
Le compte est comparé à celui de la session au moment de chaque géocodage et de chaque collecte.

Adaptation 4 (`scripts/parcelle-resumes.mjs`) : un résumé d'une ligne sous le titre de chaque section pliable, lu dans
l'état réel de la parcelle ouverte ; « Non évalué » quand la donnée manque.

Adaptation 5 (`scripts/parcelle-affichage.mjs`) : la carte garde son centre quand son cadre change de taille ; les champs
de « Informations du site » sont sous leur libellé.

Adaptation 6 (`scripts/parcelle-depart-vide.mjs`) : un projet sans parcelle s'ouvre vide et l'ouverture n'écrit rien ;
l'exemple s'affiche à la demande, marqué, et n'entre dans le projet que par « Enregistrer dans le projet ».

Adaptation 7 (`scripts/parcelle-exemple-fictif.mjs`) : l'exemple est « Parcelle d’exemple (fictive) », quatre bornes rondes en
mer. Le document ne porte plus la position de la parcelle 118 ; ses anciens contours se reconnaissent à leur forme. Les
parcelles déjà enregistrées avec la source `s01` s'ouvrent comme avant.

Adaptation 8 (`scripts/parcelle-anglais.mjs`) : en anglais, l'affichage est traduit par la page hôte (dictionnaire
`src/lib/i18n/parcelle-en.json`) ; les noms saisis ne le sont jamais ; les fichiers exportés suivent la même langue.
Envois (X-355) : `parcelle-bridge.js` passe par `parent.fadiEnvoisDuCompte`, le `fetch` que la page lie au compte affiché à
l'ouverture de l'outil (`src/lib/envois-du-compte.ts`). Une saisie ne part jamais sous un autre compte ; un refus s'affiche avec
la phrase du serveur. Ouvert seul, hors d'un projet, l'outil n'enregistre rien.

Contrat serveur attendu par `project-files.js`, servi par `apps/api/src/routes/parcels.ts` :
`GET /projects/:id/parcels`, `GET|PUT|DELETE /projects/:id/parcels/:parcelId` (révision par fichier, 409 en cas d'écriture périmée).
