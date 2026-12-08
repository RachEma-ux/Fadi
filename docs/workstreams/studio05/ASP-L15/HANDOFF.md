# Rejouer la recette de sortie

Sur un candidat assemblé, lancer le serveur web puis exécuter le scénario depuis la racine :

```sh
CHROMIUM_PATH=/usr/bin/chromium BASE_URL=http://127.0.0.1:5516 node apps/web/e2e/studio05-release.mjs
```

Le scénario ouvre une session Chromium propre par format, en DPR 1 et mouvement réduit. Il monte et démonte le module vingt fois via la Console, mesure le délai entre le clic sur la carte et l’accès au bouton du globe, puis mesure 90 intervalles de trames pendant un glissement. Les compteurs CDP sont prélevés sur la Console après collecte forcée. Le seuil temporel est de 2 s pour les contrôles, 33 ms puis 50 ms pour le p95 des trames. Le garde sur les ressources repère une progression stricte continue ; examiner aussi les séries brutes pour les croissances intermittentes.

Pour la validation finale, conserver versions du navigateur, SHA applicatif, appareil et profil réseau, faire tourner la même recette sur le build servi et compléter les lignes ouvertes de STATUS.md. Les réponses HTTP synthétiques et le catalogue vide isolent la mesure du shell. Le contrôle du titre bilingue échantillonne Cadrer. La preuve de parité visuelle et la CI intégrée restent des critères séparés.
