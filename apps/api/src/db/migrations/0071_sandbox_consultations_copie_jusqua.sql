-- C5 groupe 3 (F19d-020) : durée de copie d’un lien de consultation. Les anciens liens ne permettent aucune copie.
ALTER TABLE sandbox_consultations ADD COLUMN IF NOT EXISTS copie_jusqua timestamptz;
