-- C5 groupe 3b (F23), relecture E-27 : la preuve des parties séparables est faite une fois, au dépôt de la proposition, et
-- gardée avec elle. Une ligne antérieure n'a pas de preuve : son reste se refuse, il ne s'accepte plus par parties.
ALTER TABLE sandbox_agents_fractionnements ADD COLUMN ensembles jsonb NOT NULL DEFAULT '[]'::jsonb;
