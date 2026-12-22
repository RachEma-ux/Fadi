-- P.118 bis (revue de B, P3) : validation du contrôle posé NOT VALID par 0143, dans sa propre transaction.
-- VALIDATE CONSTRAINT ne prend qu'un verrou SHARE UPDATE EXCLUSIVE : lectures et écritures continuent pendant le parcours.
ALTER TABLE sandbox_presentations
  VALIDATE CONSTRAINT sandbox_presentations_planche_id_ck;
