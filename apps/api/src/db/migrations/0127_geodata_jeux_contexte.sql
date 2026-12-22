-- T12 · Jeux de contexte de GeoData (préparés dans l'onglet Cartes, importés par Studio 05) et gabarits de
-- l'administrateur GeoData qui les préremplissent. Aucune donnée n'est écrite ici : gabarits et jeux sont créés par
-- l'API. Les nombres d'objets ne sont pas stockés : ils sont recomptés à chaque lecture. Les limites du serveur (côté et
-- nombre d'objets d'une lecture) vivent dans le modèle (`LIMITES_LECTURE_EMPRISE`) : aucune n'est recopiée ici.
-- Suppression de compte : comme les autres tables GeoData, un jeu suit son espace personnel (cascade) ; un gabarit
-- garde sa trace sans son auteur (SET NULL). Tables neuves : aucun verrou sur une table existante.
CREATE TABLE geodata_gabarits_contexte (
  -- UUIDv7 créé par l'API (identifiant exposé, README des migrations).
  id uuid NOT NULL,
  nom text NOT NULL,
  description text NOT NULL DEFAULT '',
  -- Critères désignant les couches par propriété exposée et géométrie, avec leur plafond : [{ propriete, geometrie, plafond }].
  couches jsonb NOT NULL,
  cote_defaut_m double precision NOT NULL,
  cote_max_m double precision NOT NULL,
  etat text NOT NULL DEFAULT 'actif',
  revision integer NOT NULL DEFAULT 1,
  cree_par text,
  cree_le timestamptz NOT NULL DEFAULT now(),
  modifie_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT geodata_gabarits_contexte_pkey PRIMARY KEY (id),
  CONSTRAINT geodata_gabarits_contexte_cree_par_fk FOREIGN KEY (cree_par) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT geodata_gabarits_contexte_nom_ck CHECK (length(btrim(nom)) BETWEEN 1 AND 120),
  CONSTRAINT geodata_gabarits_contexte_description_ck CHECK (length(description) <= 2000),
  CONSTRAINT geodata_gabarits_contexte_couches_ck CHECK (jsonb_typeof(couches) = 'array' AND jsonb_array_length(couches) BETWEEN 1 AND 20),
  CONSTRAINT geodata_gabarits_contexte_cote_defaut_m_cote_max_m_ck CHECK (cote_defaut_m > 0 AND cote_max_m >= cote_defaut_m),
  CONSTRAINT geodata_gabarits_contexte_etat_ck CHECK (etat IN ('actif', 'archive')),
  CONSTRAINT geodata_gabarits_contexte_revision_ck CHECK (revision >= 1)
);

CREATE TABLE geodata_jeux_contexte (
  -- UUIDv7 créé par l'API (identifiant exposé, README des migrations).
  id uuid NOT NULL,
  espace_id text NOT NULL,
  proprietaire_id text NOT NULL,
  nom text NOT NULL,
  gabarit_id uuid,
  -- Centre du bornage en WGS 84 (repère géographique) ; carré centré de côté `cote_m`. NULL seulement après la
  -- suppression du site dont il venait (`motif_centre` le dit) : l'utilisateur recentre le jeu avant de le réutiliser.
  centre geometry(Point, 4326),
  motif_centre text,
  origine_centre text NOT NULL,
  -- Site dont vient le centre : posé quand le serveur prend le centre du site actif (origine « site »), gardé tant que le
  -- centre ne bouge pas, quelle que soit l'origine envoyée ensuite ; NULL pour un centre de vue ou saisi à la main.
  site_id uuid,
  -- Centre d'origine pris du site (le serveur le calcule) : tant que le lien tient, le centre du jeu lui est égal ; un
  -- petit déplacement n'est jamais écrit, il est comparé à ce centre d'origine et non à la dernière valeur.
  centre_site geometry(Point, 4326),
  cote_m double precision NOT NULL,
  -- Jeu posé alors qu'un site privé était actif : son centre n'est rendu qu'au propriétaire.
  site_prive boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1,
  cree_le timestamptz NOT NULL DEFAULT now(),
  modifie_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT geodata_jeux_contexte_pkey PRIMARY KEY (id),
  CONSTRAINT geodata_jeux_contexte_id_espace_id_uq UNIQUE (id, espace_id),
  CONSTRAINT geodata_jeux_contexte_espace_id_fk FOREIGN KEY (espace_id) REFERENCES geodata_espaces (id) ON DELETE CASCADE,
  CONSTRAINT geodata_jeux_contexte_proprietaire_id_fk FOREIGN KEY (proprietaire_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT geodata_jeux_contexte_gabarit_id_fk FOREIGN KEY (gabarit_id) REFERENCES geodata_gabarits_contexte (id) ON DELETE RESTRICT,
  -- Filet : le déclencheur ci-dessous efface d'abord le centre ; SET NULL ne trouve alors plus de ligne.
  CONSTRAINT geodata_jeux_contexte_site_id_fk FOREIGN KEY (site_id) REFERENCES geodata_sites (id) ON DELETE SET NULL,
  CONSTRAINT geodata_jeux_contexte_centre_motif_centre_ck CHECK ((centre IS NULL) = (motif_centre IS NOT NULL)),
  CONSTRAINT geodata_jeux_contexte_motif_centre_ck CHECK (motif_centre IS NULL OR motif_centre = 'site-supprime'),
  -- Un jeu d'origine « site » qui a encore son centre désigne son site : jamais de centre de site sans site.
  CONSTRAINT geodata_jeux_contexte_origine_centre_site_id_ck CHECK (centre IS NULL OR origine_centre <> 'site' OR site_id IS NOT NULL),
  -- Lien au site ⇔ centre d'origine du site connu, et centre du jeu égal à ce centre d'origine.
  CONSTRAINT geodata_jeux_contexte_site_id_centre_site_ck CHECK ((site_id IS NULL) = (centre_site IS NULL)),
  CONSTRAINT geodata_jeux_contexte_centre_centre_site_ck CHECK (centre_site IS NULL OR (centre IS NOT NULL AND ST_Equals(centre, centre_site))),
  CONSTRAINT geodata_jeux_contexte_nom_ck CHECK (length(btrim(nom)) BETWEEN 1 AND 120),
  CONSTRAINT geodata_jeux_contexte_origine_centre_ck CHECK (origine_centre IN ('site', 'vue')),
  CONSTRAINT geodata_jeux_contexte_cote_m_ck CHECK (cote_m > 0),
  CONSTRAINT geodata_jeux_contexte_revision_ck CHECK (revision >= 1)
);
CREATE INDEX geodata_gabarits_contexte_cree_par_idx ON geodata_gabarits_contexte (cree_par);
-- Clés étrangères des jeux : espace (CASCADE, et liste de l'espace par date), propriétaire (CASCADE), gabarit (RESTRICT).
CREATE INDEX geodata_jeux_contexte_espace_id_modifie_le_idx ON geodata_jeux_contexte (espace_id, modifie_le DESC);
CREATE INDEX geodata_jeux_contexte_proprietaire_id_idx ON geodata_jeux_contexte (proprietaire_id);
CREATE INDEX geodata_jeux_contexte_gabarit_id_idx ON geodata_jeux_contexte (gabarit_id);
CREATE INDEX geodata_jeux_contexte_site_id_idx ON geodata_jeux_contexte (site_id) WHERE site_id IS NOT NULL;

-- Suppression d'un site privé, quelle qu'en soit la cause (route, cascade de l'espace ou du compte) : avant que la ligne
-- parte, le centre des jeux qu'il a posés est effacé en base (motif « site-supprime », révision + 1). Le jeu garde son nom
-- et ses couches. Le déclencheur passe avant l'action SET NULL de la clé : la contrainte
-- `origine_centre_site_id_ck` n'est jamais violée, et la suppression d'un compte ne peut pas échouer à cause d'un jeu.
-- Un centre saisi à la main, ou pris à la vue, n'a pas de site_id et n'est pas concerné ; un centre de site dont seule
-- l'origine a changé (« site » → « vue » sans déplacement) garde son site_id et reste concerné.
CREATE FUNCTION geodata_jeux_contexte_site_supprime() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE geodata_jeux_contexte
     SET centre = NULL, centre_site = NULL, motif_centre = 'site-supprime', site_id = NULL, revision = revision + 1, modifie_le = now()
   WHERE site_id = OLD.id;
  RETURN OLD;
END;
$$;
CREATE TRIGGER geodata_sites_jeux_contexte_bd BEFORE DELETE ON geodata_sites
  FOR EACH ROW EXECUTE FUNCTION geodata_jeux_contexte_site_supprime();

-- Couches d'un jeu, dans l'ordre. `couche_id` désigne une couche du catalogue, y compris une couche OpenStreetMap lue à
-- l'emprise (entrée virtuelle, sans ligne dans geodata_couches) : pas de clé étrangère, la lisibilité est contrôlée par
-- l'API à chaque lecture, avec la même réponse 404 que la lecture par emprise.
CREATE TABLE geodata_jeux_contexte_couches (
  jeu_id uuid NOT NULL,
  espace_id text NOT NULL,
  couche_id text NOT NULL,
  version_id text NOT NULL,
  plafond integer NOT NULL,
  -- Filtre par classe { propriete, valeurs } ; NULL = tous les objets.
  filtre jsonb,
  rang integer NOT NULL,
  -- La clé primaire commence par jeu_id : elle sert d'index à la clé étrangère (jeu_id, espace_id) en CASCADE.
  CONSTRAINT geodata_jeux_contexte_couches_pkey PRIMARY KEY (jeu_id, couche_id),
  CONSTRAINT geodata_jeux_contexte_couches_jeu_id_espace_id_fk FOREIGN KEY (jeu_id, espace_id) REFERENCES geodata_jeux_contexte (id, espace_id) ON DELETE CASCADE,
  CONSTRAINT geodata_jeux_contexte_couches_couche_id_version_id_ck CHECK (couche_id ~ '^[A-Za-z0-9_.-]{1,64}$' AND version_id ~ '^[A-Za-z0-9_.-]{1,64}$'),
  CONSTRAINT geodata_jeux_contexte_couches_plafond_ck CHECK (plafond >= 1),
  CONSTRAINT geodata_jeux_contexte_couches_filtre_ck CHECK (filtre IS NULL OR jsonb_typeof(filtre) = 'object'),
  CONSTRAINT geodata_jeux_contexte_couches_rang_ck CHECK (rang >= 1)
);
