-- C5 groupe 3b (F23) : décisions de revue des propositions d’agents. La demande d'origine est conservée, même si la première décision est un refus.
CREATE TABLE sandbox_agents_fractionnements (
  id uuid PRIMARY KEY,
  proprietaire_id text NOT NULL,
  planche_id text NOT NULL,
  incarnation uuid NOT NULL,
  jeton_id text REFERENCES sandbox_agents_jetons(id) ON DELETE SET NULL,
  empreinte text NOT NULL,
  demande jsonb NOT NULL,
  expiration timestamptz NOT NULL,
  version integer NOT NULL,
  base text NOT NULL,
  restants integer[] NOT NULL,
  FOREIGN KEY (proprietaire_id,planche_id) REFERENCES sandbox_planches(proprietaire_id,id) ON DELETE CASCADE
);
CREATE INDEX sandbox_agents_fractionnements_planche ON sandbox_agents_fractionnements(proprietaire_id,planche_id);
CREATE TABLE sandbox_agents_decisions (
  proposition uuid NOT NULL REFERENCES sandbox_agents_fractionnements(id) ON DELETE CASCADE,
  decision uuid NOT NULL,
  choix text NOT NULL CHECK (choix IN ('accepter','refuser')),
  avant integer NOT NULL,
  apres integer NOT NULL,
  entree text NOT NULL,
  sortie text NOT NULL,
  restants integer[] NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (proposition,decision)
);
CREATE TABLE sandbox_agents_actions_decidees (
  proposition uuid NOT NULL,
  decision uuid NOT NULL,
  indice integer NOT NULL CHECK (indice >= 0),
  PRIMARY KEY (proposition,indice),
  FOREIGN KEY (proposition,decision) REFERENCES sandbox_agents_decisions(proposition,decision) ON DELETE CASCADE
);
