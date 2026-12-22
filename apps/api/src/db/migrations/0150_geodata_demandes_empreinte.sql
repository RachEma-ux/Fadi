-- Demandes de création renvoyées (X-282) : empreinte du contenu demandé, gardée avec l'objet créé. La même clé avec le
-- même contenu rend l'objet déjà créé ; avec un autre contenu, elle est refusée au lieu de rendre l'ancien objet.
-- L'empreinte est liée à la clé de la demande, qui n'est rangée nulle part : elle ne permet de retrouver aucun contenu.
-- Colonnes facultatives : vides pour les objets d'avant et pour une création sans clé. L'ancien code les ignore.
ALTER TABLE geodata_zones ADD COLUMN IF NOT EXISTS demande_empreinte text;
ALTER TABLE geodata_collections ADD COLUMN IF NOT EXISTS demande_empreinte text;
ALTER TABLE geodata_cartes ADD COLUMN IF NOT EXISTS demande_empreinte text;
ALTER TABLE geodata_emplacements ADD COLUMN IF NOT EXISTS demande_empreinte text;
