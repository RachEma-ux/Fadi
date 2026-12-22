-- ASP, Comparer, étape 1 : emprise que la source couvre réellement, déclarée par l'administrateur GeoData à la
-- publication d'une version, avec ce qui la fonde. NULL : non déclarée, donc couverture « non évaluée » ; aucune valeur
-- par défaut n'est déduite de l'étendue des objets. Une fois la version publiée, le déclencheur
-- geodata_version_immuable fige ces deux colonnes comme les autres.
ALTER TABLE geodata_versions ADD COLUMN emprise_couverte geometry(MultiPolygon, 4326);
ALTER TABLE geodata_versions ADD COLUMN emprise_couverte_base text;
-- NOT VALID : les lignes existantes ont deux NULL ; la migration suivante valide la contrainte.
ALTER TABLE geodata_versions ADD CONSTRAINT geodata_versions_emprise_couverte_ck CHECK (
  (emprise_couverte IS NULL AND emprise_couverte_base IS NULL)
  OR (emprise_couverte IS NOT NULL AND emprise_couverte_base IS NOT NULL
    AND NOT ST_IsEmpty(emprise_couverte) AND ST_IsValid(emprise_couverte)
    AND length(btrim(emprise_couverte_base)) BETWEEN 3 AND 500)
) NOT VALID;
