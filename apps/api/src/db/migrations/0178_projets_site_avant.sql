-- F1-012 : état de l'étape 01 juste avant « Ouvrir un site… », pour pouvoir y revenir.
-- Une ligne au plus par projet : la dernière ouverture remplace la précédente, le retour l'efface. Elle contient la
-- position du terrain (contour, données du site) : même droit que la parcelle, jamais servie telle quelle ; l'écran ne
-- reçoit que sa date.
-- Effacement : la ligne part avec le projet (CASCADE) ; le compte qui a ouvert le site devient NULL s'il est supprimé.
-- Retour arrière : l'image précédente ignore cette table, qui peut rester en place.
CREATE TABLE projets_site_avant (
  project_id text PRIMARY KEY,
  observations jsonb,
  parcelle jsonb,
  emprise jsonb,
  transmission jsonb,
  parcelle_changee boolean NOT NULL,
  fichier_ajoute text,
  site_suivi text,
  ouvert_par text,
  ouvert_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT projets_site_avant_project_id_fk FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE,
  CONSTRAINT projets_site_avant_ouvert_par_fk FOREIGN KEY (ouvert_par) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX projets_site_avant_ouvert_par_idx ON projets_site_avant (ouvert_par);
