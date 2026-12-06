# Mission Dot 15 — export vectoriel du plan de situation

Candidat à appliquer après le cadre du lot 06 / GDE 8.3. Un seul plan GeoData : SVG autonome et éditable, groupe de contour par couche, tracés avec trous, masque rectangulaire/circulaire/polygonal, nord, échelle locale approximative et attribution visible. Métadonnées : zone, révision, couche, version, projection, licence et source. Le masque ne change ni le contour source ni les mesures. Aucun raster de fournisseur, texture, script, image ou ressource réseau dans cet export.

Le sérialiseur utilise la projection native sur la zone fournie. Il reçoit du gestionnaire un contexte d'export déjà autorisé. Il refuse si zone/révision discordent, droit négatif, décision non renseignée, licence ou attribution absente. L'identifiant de décision n'est pas un jeton et le code ne vaut pas contrôle serveur. Ne pas brancher ce candidat côté client sur une permission déclarée par la requête.

L'API d'export n'est pas modifiée. Avant de brancher ce rendu sur l'export composé, compléter la validation côté serveur des analyses jointes et du droit courant au moment de la remise, déjà signalée dans le suivi. Aucun PDF, DXF, GLB ni SVG multicouche d'un territoire complet n'est couvert par cet incrément. Pas de P.118, de test de production ni de publication.

## Rejeu

    npm test -w @parcours/geodata-model -- src/export-zone-svg.test.ts src/diagramme-zone.test.ts

Validation supplémentaire : ouvrir le fichier généré avec un parseur XML, retrouver le groupe et le tracé, et extraire la provenance Unicode exacte sans balise active. Les trois cadres doivent produire exactement le même contour, seule la représentation change.
