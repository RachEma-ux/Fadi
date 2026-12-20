-- 0073 · C5 groupe 4 (D11-S-002, D11-F18-059) : émissions de jalon figées et décisions, immuables. Aucun changement des tables F19.
CREATE TABLE sandbox_emissions (
  id uuid PRIMARY KEY,
  projet_id text NOT NULL,
  proprietaire_id text NOT NULL,
  planche_id text NOT NULL,
  incarnation uuid NOT NULL,
  jalon_id text NOT NULL,
  nom text NOT NULL,
  indice text NOT NULL CHECK (btrim(indice) <> ''),
  contenu_sha text NOT NULL CHECK (contenu_sha ~ '^[0-9a-f]{64}$'),
  manifeste_sha text NOT NULL CHECK (manifeste_sha ~ '^[0-9a-f]{64}$'),
  archive_sha text NOT NULL CHECK (archive_sha ~ '^[0-9a-f]{64}$'),
  archive bytea NOT NULL CHECK (octet_length(archive) BETWEEN 1 AND 5242880),
  partage_le timestamptz NOT NULL,
  UNIQUE (projet_id, proprietaire_id, planche_id, incarnation, jalon_id, archive_sha)
);
CREATE INDEX sandbox_emissions_projet ON sandbox_emissions (projet_id, partage_le DESC);

-- Une décision ne peut pas être transférée à une autre archive.
CREATE TABLE sandbox_emissions_decisions (
  emission uuid NOT NULL REFERENCES sandbox_emissions(id),
  etape text NOT NULL CHECK (etape IN ('verifier','approuver','publier')),
  accord boolean NOT NULL,
  auteur text NOT NULL,
  decide_le timestamptz NOT NULL,
  PRIMARY KEY (emission, etape),
  CHECK (etape <> 'publier' OR accord)
);
CREATE FUNCTION sandbox_emission_immuable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Une émission ou sa décision ne peut être modifiée ni supprimée';
END;
$$;
CREATE TRIGGER sandbox_emissions_no_update BEFORE UPDATE OR DELETE ON sandbox_emissions
  FOR EACH ROW EXECUTE FUNCTION sandbox_emission_immuable();
CREATE TRIGGER sandbox_emissions_decisions_no_update BEFORE UPDATE OR DELETE ON sandbox_emissions_decisions
  FOR EACH ROW EXECUTE FUNCTION sandbox_emission_immuable();
