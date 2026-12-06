# Mission Dot 14 — références validées dans le Portfolio du Parcours

Le catalogue natif des documents du projet expose déjà un groupe de paquets Studio diffusés (ou conservés dans l'historique). Il distingue les dossiers assemblés de nouveau des archives figées. Pour un Portfolio qui ne recalcule pas et ne remplace pas ses sources à l'ouverture, n'utiliser que les fichiers figés du paquet Studio natif. Aucun numéro d'étape, format C2 ou workflow de publication n'est changé.

Une insertion éventuelle exige un paquet courant, diffusé, dans le projet autorisé et un format existant. La référence conserve projet, étude, variante, révision, publication et empreintes du paquet et du fichier ; elle ne recopie ni URL ni octets. À la réouverture, le point d'entrée natif vérifie les droits du projet et l'intégrité. La référence précise se relit en historique après remplacement ; un retrait rend la référence non affichable dans le Portfolio. Afficher un statut explicite et ne jamais autoriser une substitution automatique par un autre paquet, ni confondre révision périmée et fichier altéré.

Le modèle contient des fonctions pures pour préparer et relire ces références depuis le catalogue autorisé. Il ne dispose d'aucun droit propre. Un futur appel d'interface doit être derrière l'autorisation du projet ; pas de promesse de rattachement du paquet C2 Planche avant contrat explicite. GeoData et Studio ne recalculent pas de source dans ce parcours. Le lien IF‑001 GeoData → Studio reste une dépendance du T11 de bout en bout, distincte de ce contrôle de la dernière frontière.

## Rejeu local

Sur API et PostgreSQL/PostGIS **jetables**, transport e-mail console, comptes synthétiques :

    BASE_URL=http://127.0.0.1:3029 API_LOG=/chemin/journal node --import tsx apps/web/e2e/parcours-pieces-studio-figees-http.mts

Vérifier : absence du brouillon du catalogue, soumission et approbation séparées, diffusion, lecture exacte avec empreinte, révision B sans substitution de A, remplacement et retrait, refus depuis un autre compte et préservation stricte des 21 étapes. Aucun résultat P.118, déploiement ou parcours visuel couvert par ce script.
