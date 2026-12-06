# F10.3 · créer et actualiser les faces de coupe

Source : décision de Roch du 29 novembre 2026 à 19 h 17 et feuille de route F10 dans `analyses/capitalisation/hq/00-Pilotage/{DECISIONS,TACHES}.md`. La maquette métier n'a pas été retrouvée ; les commandes réutilisent la section Info entité du plan de coupe, sans écran ni dialogue supplémentaire. La porte « Mise en page » ouvre **C** pour créer, **A** pour actualiser. **N** et **F** restent réservés aux lots suivants.

Sélectionner un plan de coupe à la racine. **Créer** matérialise ses sections fermées en faces natives, avec la matière de leur contour extérieur et les vides conservés. Le groupe protégé est lié à l'identité du plan, pas au titre. **Actualiser** relit le sécant dans sa position courante et remplace les faces, en conservant l'identité du groupe. Un refus laisse l'édition précédente intacte. Pas d'actualisation silencieuse ; déplacer le plan ou modifier le dessin puis utiliser **Actualiser**. Pour créer une coupe partielle dans un dessin ayant des contours ouverts, isoler d'abord les objets à couper.

Le poché F10.2 et le plan vectoriel/C2 continuent de calculer la coupe depuis le modèle source : les groupes dérivés ne s'y réinjectent pas. Les faces matérialisées sont protégées et exclues de l'accrochage pour ne pas masquer la géométrie source. Une sélection et un examen du groupe restent possibles. Ni grille de cotes de niveau, ni export de façades dans ce lot.

## Recette

1. Dessiner une boîte 4 × 3 × 3 m avec une matière. Poser une coupe horizontale à 1 m. Sélectionner le plan et vérifier que seul **Créer** est disponible.
2. Invoquer **Créer** par Info entité ou la porte Mise en page → C. Un groupe verrouillé apparaît, avec une face à 1 m. Le solide source et le plan vectoriel restent identiques.
3. Avancer le plan à 2 m. **Actualiser** par Info entité ou la porte → A. Le groupe conserve son identité, sans duplicata ; ses sommets sont à 2 m. Annuler doit restaurer le premier groupe en un pas ; rétablir puis enregistrer et rouvrir.
4. Refaire avec un anneau de parois : le vide central reste un trou. Sur une paroi seule, une coupe ouverte est explicitement refusée. Un plan hors du modèle refuse l'actualisation sans effacer le groupe.
5. Sans plan, en lecture seule ou dans un composant en édition, les deux commandes sont indisponibles. Revoir également le poché et la feuille sur la coupe d'origine.
