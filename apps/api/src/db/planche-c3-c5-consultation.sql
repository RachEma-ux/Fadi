-- Migration à numéroter par l’intégration. Les anciens liens ne permettent aucune copie.
ALTER TABLE sandbox_consultations ADD COLUMN IF NOT EXISTS copie_jusqua timestamptz;
