# Lot 15 — plan SVG sous le verdict d'export GeoData

Le même POST /geodata/api/exports accepte une demande facultative planSvg contenant zoneId, revision, cadre, coucheId et objetCode. Il exige la révision attendue de la carte comme auparavant. Graphiquement, c'est un **plan de contour**, pas une capture de toute la carte. Le pilote accepte le fond neutre et une seule couche visible, simple, sans filtre, transparence, étiquettes ni groupement. Aucune analyse jointe n'est acceptée au format SVG.

Le gestionnaire garde les décisions de droits existantes (dont l'autorisation d'export du fond et de la couche ainsi que le rôle pour les sources de prix). Le même SELECT résout la zone active de l'espace, sa révision et l'égalité de son contour avec l'objet de la couche à la version exacte. Une couche liée à un autre contour ne peut pas prêter sa licence et attribution au SVG. Le code n'ajoute aucune interpolation SQL au relevé accepté.

En cas de refus le JSON donne planSvg=null et aucune fiche. En cas d'accord, il donne planSvg.contenu (SVG), nomFichier et mediaType, sans cache HTTP ni URL publique, avec la fiche existante privée. Pas de nouvelle route, migration, TTL ni stockage du SVG. Le contrat et le parcours d'export HTML/PNG sans planSvg ne changent pas. Le geste client de téléchargement SVG n'est pas ajouté dans ce patch. Le contrôle des analyses jointes dans les formats historiques n'est pas modifié.

## Recette HTTP

API locale, PostgreSQL/PostGIS jetables (base fadi_gde15_svg), transport e-mail console :

    BASE_URL=http://127.0.0.1:3035 API_LOG=/chemin/journal node --import tsx apps/web/e2e/geodata-export-svg-verdict-http.mts

Le banc vérifie disponibilité et refus de droits, source retirée, tiers, fond fournisseur, révision de zone, objet discordant, absence d'analyse jointe et provenance incluse.
