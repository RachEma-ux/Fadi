-- X-360 : deux versions de la scène composées à la publication, avec et sans les abords (terrain, bâtiments voisins).
-- `scene_complete_sans_abords`, `scene_allegee_sans_abords` : version sans abords ni objet situé ; NULL quand la scène
-- n'en porte aucun (marque `aucunSitue` dans `abords`) ou pour une publication d'avant X-360.
-- `abords` : { aucunSitue, credits, accord } ; NULL = publication d'avant X-360, lue par son propriétaire seulement.
-- Colonnes facultatives, sans défaut : aucune réécriture des lignes existantes.
-- Retour arrière : le code précédent ignore ces colonnes ; elles peuvent rester.
ALTER TABLE sandbox_presentations
  ADD COLUMN scene_complete_sans_abords bytea,
  ADD COLUMN scene_allegee_sans_abords bytea,
  ADD COLUMN abords jsonb;
