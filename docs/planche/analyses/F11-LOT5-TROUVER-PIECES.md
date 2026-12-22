# F11.5 — Trouver les pièces

Série 19 B, exclusivement Planche. Dans le panneau **Locaux**, ouvrir **Trouver les pièces**, choisir un niveau et afficher l’aperçu. Les contours fermés et leur surface nette sont indiqués. Les extrémités sans raccord sont indiquées à leur position dans le plan et en coordonnées X/Y ; elles ne sont pas automatiquement reliées. Cocher les seuls contours à créer puis choisir **Créer les locaux sélectionnés**. Un pas **Annuler** restaure le modèle précédent. Aucun réglage du mur ni dessin supplémentaire pendant la recherche.

## Contrat

- Uniquement les occurrences de murs natives rattachées à l’identifiant exact du niveau. Deux étages en superposition XY sont indépendants ; deux niveaux trop proches en Z pour être distingués dans l’annotation native sont refusés, sans attribution arbitraire.
- Empreintes des nus et raccords natifs (angles, T, croix) par `empreinteMur` ; union plane via Manifold déjà présent, chargé à la demande. Une cavité bornée de l’union est un candidat ; un îlot de mur libre à l’intérieur est retranché. Pas de fermeture ajoutée, ni de conversion d’une extrémité libre en contour. Une géométrie modifiée hors procédure native, un nœud non résolu ou un calcul indisponible sont signalés.
- La recherche ne prend ni une ligne de dessin libre, ni un mur non rattaché comme frontière. Les réservations de baies n’effacent pas le mur à partir de son empreinte nominale. Il ne s’agit pas d’un calcul de conformité ou d’occupation.
- Ne pas recréer de local qui recouvre un local déjà déclaré à cette altitude. Les locaux créés sont de simples annotations sur les nouvelles faces horizontales de la racine, avec numéro natif et libellé générique. Aucun usage ni plafond déclaré inventé.
- Aperçu non persistant ; toute modification rend sa validation caduque. La transaction compose toutes les faces et annotations sélectionnées avant de publier un seul modèle, par le circuit natif de l’historique.
- Recherche bornée à 4 096 sommets d’axes sur le niveau sélectionné ; au-delà le panneau affiche un refus explicite.

## Recette

`node apps/web/e2e/planche-trouver-pieces.mjs`, avec `BASE_URL` sur application de test et `CHROMIUM_PATH` si nécessaire. Le fichier natif synthétique contient deux pièces au RDC réunies par un mur de refend correctement raccordé, et un tracé ouvert à ce même étage. Au R+1, un contour fermé recouvre exactement la zone de ce tracé ouvert. Attendus : une pièce à l’étage haut, deux en bas, brèche au RDC affichée à X = 11 / 11,08 m, aperçu sans mutation, une seule pièce de 15,21 m² après validation d’une seule case, un pas d’annulation et retour exact au modèle précédent. Le témoin unitaire inclut un îlot occupé, le refus d’altitudes ambiguës et les validations périmées.

**Recette fonctionnelle locale :** Chromium 141.0.7390.37, vraie application et API sur base PostgreSQL 17 / PostGIS jetable. L’aperçu remonte un contour R+1, deux au RDC et deux extrémités ouvertes ; le local coché fait 15,21 m² et un seul Annuler rend le modèle initial. Le module Manifold installé de l’application a été servi en application/wasm par le banc Vite local. Ni CI distante ni préproduction.
