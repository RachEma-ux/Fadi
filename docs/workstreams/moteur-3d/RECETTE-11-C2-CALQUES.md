# Mission Dot 11 — Rejouer la progression C2 / F14

Le lecteur C2 de la Planche reste l'unique lecteur. L'aperçu, la page publiée et le lecteur hors ligne utilisent le même composant. La progression en lecture et la pose de la caméra proviennent du plan de vol natif ; aucune duplication du lecteur et aucun changement du format de publication, des droits ou des scènes F14.

## Mouvement réduit

Quand le navigateur demande une réduction de mouvement, le lecteur montre la station du chapitre actif sans glissement intermédiaire. La molette, le toucher, les chapitres et le clavier restent disponibles ; les coupes correspondent toujours à la station. Le grain animé devient fixe. Le mode normal maintient l'amortissement d'origine. Un changement de préférence est pris en compte pendant la lecture sans recharger le fichier.

Report sur main (20.12.2026) : le lecteur garde le branchement A6b déjà fusionné (`cameraLecteurSansTransition`, item 104 de Dot). `progressionAfficheeLecteur` reste dans le modèle, testée, sans être branchée.

## Calques de diagramme : candidat de branchement

Le contrôleur pur prend les clés de chapitres C2 et une liste d'identifiants de calques fournie par l'hôte déjà autorisé. La position du défilement seule fixe la visibilité et le décalage d'affichage. À progression égale, avancer, reculer ou accéder directement donne la même pose. Aucun recalcul de la géométrie, de l'altimétrie ou de la mesure. Le mode réduit rend la pose finale du chapitre, fixe.

La pose émise remplace entièrement la précédente ; liste vide = retrait des surcharges d'affichage. Pas de recherche par nom, pas de remplacement d'un identifiant manquant, pas de nouvelles autorisations de publication. Le contrôleur est testé avec le vrai modèle du lecteur ; son branchement au rendu des éclatés dépend du résultat 8.5 et ne figure pas dans ce diff.

## Contrôles

    npm test -w @parcours/sandbox-planche-model -- src/lecteur-presentation.test.ts src/plan-de-vol.test.ts src/scene-presentation.test.ts src/scenes-liste.test.ts

À la recette visuelle, activer le réglage système pendant une présentation. Avancer et revenir par défilement, par boutons et par clavier. Vérifier une coupe d'étage, une scène sans coupe et la page hors ligne. Aucun parcours visuel ni déploiement n'est attesté par les seuls tests du modèle.
