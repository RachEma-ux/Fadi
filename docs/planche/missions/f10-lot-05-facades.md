# F10.5 · façades à échelle commune et sorties image

Source : décision F10 du 29 novembre 2026 à 19 h 17, feuille de route F10 dans `analyses/capitalisation/hq/00-Pilotage/{DECISIONS,TACHES}.md`. Le raccourci **Mise en page → F** et le bouton du **Plan vectoriel** produisent la même archive à l'échelle du panneau.

Les quatre SVG utilisent la même échelle et les mêmes dimensions papier (mm), avec la même emprise verticale. Le nord vrai est utilisé s'il est déclaré, sinon les vues sont nommées par axes sans prétendre invoquer un repère géographique. Les façades n'utilisent pas un plan de coupe actif. Le manifeste `facades.json` indique les unités, directions et références. Aucun ajout de scène ou de géométrie.

L'option image utilise uniquement la scène et les styles natifs de Planche. L'implémentation actuelle propose les styles natifs ombré, monochrome, filaire et lignes cachées, chacun capturé hors écran au même cadrage orthographique ; c'est le jeu de styles disponible dans le moteur, en attendant la confirmation de la liste métier spécifique dans la maquette F10.5. Aucune caméra de l'éditeur n'est modifiée. Une capture impossible ou un changement de modèle pendant l'émission arrête l'archive d'images ; l'export vectoriel indépendant reste disponible.

Recette : sur un volume 4 × 3 × 2 m, contrôler quatre orientations, dimensions papier et échelle 1:100 (rapport 10 mm/m), commandes par le panneau et raccourci, axes en l'absence d'emplacement, rotation du nord lorsqu'il est déclaré. Vérifier l'archive d'images, le fond transparent, la stabilité du cadrage et de la caméra, le refus sur dessin vide. Script `apps/web/e2e/planche-facades-communes.mjs`.
