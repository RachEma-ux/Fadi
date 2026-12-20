-- SRC-6c. Élargissement atomique pour les prochaines éditions, sans réécriture.
-- La validation des anciennes lignes appartient à une migration ultérieure.
ALTER TABLE geodata_valeurs
  DROP CONSTRAINT geodata_valeurs_motif_absence_check,
  ADD CONSTRAINT geodata_valeurs_motif_absence_check CHECK (motif_absence IN (
    'non-publiee', 'secret-statistique', 'hors-couverture', 'non-appariee',
    'non-comparable', 'non-evaluee', 'sans-objet', 'indisponible'
  )) NOT VALID;
