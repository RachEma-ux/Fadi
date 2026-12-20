-- F11.4 métré classé (Dot, #825 7882964280) : quatrième portée des estimatifs, numérotée 0100 à l'intégration.
-- Extension de contrôle seulement : pas de DEFAULT, réécriture ou modification des déclencheurs 0065.
ALTER TABLE sandbox_chiffrage_estimatifs
  ADD CONSTRAINT sandbox_chiffrage_estimatifs_portee_classe_ck
  CHECK (portee IN ('debit', 'locaux', 'metres', 'metre-classe')) NOT VALID;

ALTER TABLE sandbox_chiffrage_estimatifs
  VALIDATE CONSTRAINT sandbox_chiffrage_estimatifs_portee_classe_ck;

ALTER TABLE sandbox_chiffrage_estimatifs
  DROP CONSTRAINT sandbox_chiffrage_estimatifs_portee_check;
