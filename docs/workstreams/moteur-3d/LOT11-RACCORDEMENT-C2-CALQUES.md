# Lot 11 — calques et éclairages dans le lecteur C2 natif

Le producteur natif de scènes accepte une description facultative de chapitres, quelques identifiants de calques et les associations explicites aux occurrences et aux locaux natifs. Il identifie chaque occurrence par son ID, jamais par son nom, et n'ajoute l'annotation au GLB que si elle est résolue. Les versions complète et allégée utilisent les mêmes clés. Les présentations historiques et les préparations sans animation ne changent pas leurs octets.

Au chargement, le lecteur refuse les nœuds manquants/dupliqués, les références inventées et les calques imbriqués. La pose de chaque chapitre agit sur la visibilité et le décalage vertical d'affichage des objets, **de leurs éclairages locaux natifs** et de leurs étiquettes. La lampe d'un autre local, l'éclairage global et la direction du soleil ne sont pas déplacés. La pose réutilise la progression C2 ; masquer un calque masque sa lampe, quitter un chapitre restaure l'état neutre pour les calques sans surcharge. Le mode mouvement réduit garde les états fixes. Les axes des parents GLB sont pris en compte ; on ne décale pas les coordonnées sources du BIM, de GeoData ou les résultats d'analyse.

Le branchement est dans le lecteur partagé (aperçu, page publiée, fichier hors ligne). Le producteur expose une option typée à l'adaptateur qui connaît les groupes et les chapitres. **Aucun nouvel éditeur d'éclatés ni aucune attribution automatique de calques** : les scènes non préparées avec ces références ne sont pas modifiées. Le raccordement au futur écran GeoData 8.5 n'est pas une condition pour exercer ici le moteur de lecture, et reste distinct.

## Preuves

Le test Three.js charge le vrai GLB natif (complet/allégé) et vérifie le déplacement vertical attendu ; il contrôle éclairage voisin intact, visibilité, retour arrière, mouvement réduit, orientation de parent et restauration exacte. Il vérifie aussi le retour aux octets historiques quand la référence n'est pas résolue. Pas de rendu WebGL ou recette visuelle constatés.
