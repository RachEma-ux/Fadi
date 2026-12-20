-- Fragment à numéroter par l’intégration, après sandbox_emissions.
-- Les octets et les signatures restent dans le registre des émissions.
CREATE TABLE sandbox_diffusions_c5 (
  id uuid PRIMARY KEY,
  emission uuid NOT NULL REFERENCES sandbox_emissions(id),
  diffuseur text NOT NULL REFERENCES users(id),
  destinataire text NOT NULL REFERENCES users(id),
  accorde_le timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoque_le timestamptz,
  revoque_par text REFERENCES users(id),
  CHECK (diffuseur <> destinataire),
  CHECK ((revoque_le IS NULL) = (revoque_par IS NULL))
);
CREATE UNIQUE INDEX sandbox_diffusion_active_c5 ON sandbox_diffusions_c5(emission,destinataire)
  WHERE revoque_le IS NULL;
CREATE TABLE sandbox_lectures_c5 (
  acces uuid NOT NULL REFERENCES sandbox_diffusions_c5(id),
  servi_le timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX sandbox_lectures_acces_c5 ON sandbox_lectures_c5(acces,servi_le);
