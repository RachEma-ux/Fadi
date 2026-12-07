# F10.C2.2 — Habillage papier de la feuille

**Feuilles → Annoter la feuille** ; raccourci **Ctrl+Maj+Espace, Maj+S, H**. Il faut choisir une feuille ; aucun dessin n’est ouvert en lecture seule.

- **Texte** : saisir la note, choisir une hauteur ISO 3098 et poser l’ancre par clic sur l’aperçu, ou saisir X/Y en millimètres papier. Le point est la ligne de base du texte, à partir du coin supérieur gauche.
- **Segment** : poser deux points ; la deuxième extrémité confirme le trait. **Polyligne** : poser au moins trois points puis **Terminer la polyligne**. La plume est choisie en millimètres papier, pas en unités de la scène.
- Les points d’un tracé en cours ne modifient pas le document. **Annuler le tracé** (ou Échap dans la section) l’abandonne. Le tracé complet est enregistré en un pas. Choisir un élément dans la liste pour le repérer, **Retirer l’annotation** pour le supprimer, ou Annuler pour restaurer l’élément.
- La feuille garde les annotations si une fenêtre bouge, change d’échelle ou est supprimée. Un changement de format qui couperait une annotation est refusé. La prévisualisation et le choix en bleu ne sont pas exportés : le calque Habillage contient uniquement les éléments définitifs, avec leurs hauteurs et épaisseurs papier.
- SVG et PDF utilisent la composition existante ; aucune préférence de scène ni géométrie 3D n’est modifiée. La marque de révision de la feuille détecte un changement de ce graphisme. Les copies D6 déjà figées demeurent indépendantes du brouillon.

Recette navigateur sur compte/base jetables : `BASE_URL=http://localhost:3001 node apps/web/e2e/planche-habillage-feuille.mjs`. Tester clavier, absence d’écriture avant validation, trois outils, maintien du texte à 3,5 mm, changement 1:50→1:100, suppression de fenêtre et annulation de la suppression d’une annotation. Les tests du modèle relisent le SVG/PDF sans service.
