-- F23.3 : propositions d’agents acceptées (sortie du patch de Dot, numérotée à l’intégration ; 0034-0036 réservées par F22.2 et F15.5).
-- Pas de modification des journaux historiques. Le compte humain reste auteur_id pour l'annulation F19.
CREATE TABLE IF NOT EXISTS sandbox_agents_propositions_acceptees (
    id uuid PRIMARY KEY,
    proprietaire_id text NOT NULL,
    planche_id text NOT NULL,
    jeton_id text,
    empreinte text NOT NULL CHECK (empreinte ~ '^[0-9a-f]{64}$'),
    demande jsonb NOT NULL,
    cree_le timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (proprietaire_id, planche_id) REFERENCES sandbox_planches(proprietaire_id,id) ON DELETE CASCADE,
    FOREIGN KEY (jeton_id) REFERENCES sandbox_agents_jetons(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS sandbox_agents_propositions_acceptees_compte_idx
    ON sandbox_agents_propositions_acceptees (proprietaire_id, planche_id, cree_le DESC);

ALTER TABLE sandbox_sessions_dessin_operations
    ADD COLUMN IF NOT EXISTS proposition_agent_id uuid
    REFERENCES sandbox_agents_propositions_acceptees(id) ON DELETE SET NULL;
