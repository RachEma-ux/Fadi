-- Portée territoriale de la vérification, avec rang car des codes peuvent se répéter entre niveaux.
ALTER TABLE geodata_acquisitions_plans ADD COLUMN unite_fournisseur text;
ALTER TABLE geodata_acquisitions_plans ADD COLUMN rang_fournisseur integer;
