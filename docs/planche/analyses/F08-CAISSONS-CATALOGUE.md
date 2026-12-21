# F08.3 / F08.4 — Caissons et catalogue bois

## Géométrie et provenance

- La Planche modélise chaque caisson en panneaux natifs. Prévisualiser n’écrit rien ; la confirmation écrit un seul pas dans l’historique.
- Fond rainuré : enlèvement sur les quatre chants-supports, métadonnées de débit conservées. Application dans le repère de la boîte ; pas de conversion des boîtes déformées ni de choix d’une orientation à partir de sa taille.
- La définition enregistre les réglages et la référence de matière exacte : source, version et identifiant catalogue. Les finitions appliquées restent des matières de la Planche. L’édition de la définition s’applique à ses instances ; « Rendre unique » les détache.

## Catalogue et variantes

Dans ce lot, dimensions CSV en mètres. En-tête commun : `identifiant;version;nom;source`. Pour le catalogue, ajouter `genre;reference` puis les colonnes nécessaires parmi `longueur;largeur;epaisseur;profondeur`. Genres : format de panneau, matière de panneau, chant, largeur de caisson, quincaillerie, profil de façade. Pas de prix ni de source embarquée.

Un fichier de variantes distinct mappe chaque genre choisi à `identifiant@version`. L’aperçu retourne les motifs par ligne. Une ligne invalide ou un conflit de version refuse le lot entier ; le stockage conserve les octets reçus. Les formats historiques restent référencés sans réécriture.

## Vérification

- Mesures, conversion de boîte à repère orienté, mise à jour d’une définition partagée, unicité, conservation du débit et retrait de volume : tests dédiés modèle.
- Barre d’outil et frontière : tests Web de saisie et d’indépendance.
- Recette `apps/web/e2e/planche-caissons-bois.mjs` sur application et base jetables en loopback : accès admin, aperçu, lot refusé, version et variante, source lue, placement en un pas. Vérifier sur Chromium avant intégration.
