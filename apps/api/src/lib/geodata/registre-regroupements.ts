import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReferenceSelectionSource } from "@parcours/geodata-model";
import { z } from "zod";
import type { Executeur, SourceConnexions } from "./archive-fichiers.js";
import { CHEMIN_REGISTRE_SOURCES, VERROU_REGISTRE_SOURCES } from "./registre-sources.js";

const CHEMINS = {
  natures: "registre/natures.json",
  metier: "registre/matrice-metier.json",
  referentiels: "registre/referentiels-logiques.json",
} as const;

export const CHEMIN_MATRICE_METIER = CHEMINS.metier;
export const MOTIF_MATRICE_NON_DISPONIBLE = "matrice_metier_non_disponible";

export type FichiersRegroupements = Record<keyof typeof CHEMINS, Buffer>;

const texte = z.string().min(1).max(1000).refine((valeur) => valeur.trim() !== "", "texte vide");
const sourceId = z.string().min(1).max(120).refine((valeur) => valeur.trim() === valeur, "identifiant non canonique");
const codeNature = z.string().regex(/^N[0-9]{2}$/);
const codeDomaine = z.string().regex(/^M[0-9]{2}$/);
const codeSousFamille = z.string().regex(/^[A-Z][0-9]{2}\.[0-9]{2}$/);

const schemaNatures = z.object({
  schema: z.literal("fadi/registre-natures/1"),
  definitions: z.array(z.object({ code: codeNature, libelle: texte, qualification: texte })).min(1),
  references: z.array(z.object({
    source_id: sourceId,
    nature: z.union([codeNature, z.literal("inconnue")]),
    origine: texte,
    natures_supplementaires: z.array(codeNature).default([]),
    natures_supplementaires_origine: texte.optional(),
  })).min(1),
});

const baseMetier = z.object({
  blob_registre: z.string().regex(/^[0-9a-f]{40}$/),
  domaines: z.array(z.object({ id: codeDomaine, nom: texte })).min(1),
});
const rattachement = z.object({
  code: codeSousFamille,
  domaines_metier: z.array(codeDomaine).min(1),
});
const schemaMetier = z.discriminatedUnion("statut", [
  baseMetier.extend({
    schema: z.literal("fadi-proposition/vue-metier/1"),
    statut: z.literal("proposition_soumise_validation"),
    rattachements: z.array(rattachement.extend({
      regle: z.enum(["héritage famille à valider", "exception explicite à valider"]),
    })).min(1),
  }),
  baseMetier.extend({
    schema: z.literal("fadi/vue-metier/1"),
    statut: z.literal("validee"),
    validation: z.object({ date: z.iso.date(), origine: texte, blob_proposition: z.string().regex(/^[0-9a-f]{40}$/) }),
    rattachements: z.array(rattachement.extend({
      regle: z.enum(["héritage famille", "exception explicite"]),
    })).min(1),
  }),
]);

const schemaReferentiels = z.object({
  referentiels: z.array(z.object({
    nom: texte,
    referentiel: texte,
    sous_familles: z.array(codeSousFamille).min(1),
    pistes: z.array(z.object({ rang: z.int().positive(), source_id: sourceId, libelle: texte })),
  })).min(1),
});

function lireJson<T>(octets: Buffer, schema: z.ZodType<T>, chemin: string): T {
  let valeur: unknown;
  try {
    valeur = JSON.parse(octets.toString("utf8"));
  } catch {
    throw new Error(`${chemin} : JSON illisible.`);
  }
  const lecture = schema.safeParse(valeur);
  if (!lecture.success) {
    const erreur = lecture.error.issues[0];
    throw new Error(`${chemin} : ${erreur?.path.join(".") || "document"} : ${erreur?.message ?? "format invalide"}.`);
  }
  return lecture.data;
}

function ensembleUnique(valeurs: readonly string[], libelle: string): Set<string> {
  const ensemble = new Set(valeurs);
  if (ensemble.size !== valeurs.length) throw new Error(`${libelle} : doublon.`);
  return ensemble;
}

function verifierCodes(valeurs: readonly string[], autorises: ReadonlySet<string>, libelle: string): void {
  ensembleUnique(valeurs, libelle);
  for (const valeur of valeurs) {
    if (!autorises.has(valeur)) throw new Error(`${libelle} : code inconnu (${valeur}).`);
  }
}

function verifierCouverture(valeurs: readonly string[], attendus: ReadonlySet<string>, libelle: string): void {
  verifierCodes(valeurs, attendus, libelle);
  if (valeurs.length !== attendus.size) throw new Error(`${libelle} : registre incomplet.`);
}

function lireDocuments(fichiers: FichiersRegroupements) {
  const natures = lireJson(fichiers.natures, schemaNatures, CHEMINS.natures);
  const metier = lireJson(fichiers.metier, schemaMetier, CHEMINS.metier);
  const { referentiels } = lireJson(fichiers.referentiels, schemaReferentiels, CHEMINS.referentiels);
  const codesNature = ensembleUnique(natures.definitions.map((ligne) => ligne.code), "Natures");
  const domaines = ensembleUnique(metier.domaines.map((ligne) => ligne.id), "Domaines métier");
  ensembleUnique(referentiels.map((ligne) => ligne.nom), "Référentiels logiques");

  const naturesParSource = natures.references.flatMap((ligne) => {
    const nature = ligne.nature === "inconnue" ? null : ligne.nature;
    const codes = nature === null ? ligne.natures_supplementaires : [nature, ...ligne.natures_supplementaires];
    verifierCodes(codes, codesNature, `Natures de ${ligne.source_id}`);
    const provenance = ligne.natures_supplementaires_origine;
    if (ligne.natures_supplementaires.length > 0 && !provenance) {
      throw new Error(`Natures de ${ligne.source_id} : provenance supplémentaire absente.`);
    }
    return [
      { source_id: ligne.source_id, nature, provenance: ligne.origine, rang: 1 },
      ...ligne.natures_supplementaires.map((code, i) => ({
        source_id: ligne.source_id, nature: code, provenance, rang: i + 2,
      })),
    ];
  });

  const projection = metier.rattachements.flatMap((ligne) => {
    verifierCodes(ligne.domaines_metier, domaines, `Projection de ${ligne.code}`);
    return ligne.domaines_metier.map((domaine) => ({
      sous_famille: ligne.code, domaine, regle: ligne.regle, etat: metier.statut === "validee" ? "validé" : "à valider",
    }));
  });

  for (const ligne of referentiels) {
    ensembleUnique(ligne.pistes.map((piste) => piste.source_id), `Pistes de ${ligne.nom}`);
    if (ligne.pistes.some((piste, i) => piste.rang !== i + 1)) {
      throw new Error(`Référentiel ${ligne.nom} : rangs de pistes discontinus.`);
    }
  }
  return { natures, metier, referentiels, naturesParSource, projection };
}

function empreinte(octets: Buffer): string {
  return createHash("sha256").update(octets).digest("hex");
}

function blobGit(octets: Buffer): string {
  return createHash("sha1").update(`blob ${octets.length}\0`).update(octets).digest("hex");
}

/** Le registre SU-1 est muté en place. Vérifier ses lignes plutôt que supposer son en-tête courant. */
async function lignesRegistreCoherentes(ex: Executeur, revision: string): Promise<boolean> {
  const [controle] = (await ex.query<{ coherent: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM geodata_registre_sources WHERE retire_le IS NULL AND empreinte_registre = $1)
        AND NOT EXISTS (
          SELECT 1 FROM geodata_registre_sources WHERE retire_le IS NULL AND empreinte_registre <> $1
          UNION ALL SELECT 1 FROM geodata_registre_liens WHERE retire_le IS NULL AND empreinte_registre <> $1
          UNION ALL SELECT 1 FROM geodata_registre_sous_familles WHERE retire_le IS NULL AND empreinte_registre <> $1
        ) AS coherent`,
    [revision],
  )).rows;
  return controle?.coherent === true;
}

async function verifierRegistre(ex: Executeur, donnees: ReturnType<typeof lireDocuments>) {
  const [registre] = (await ex.query<{ empreinte: string; contenu: Buffer | null }>(
    `SELECT c.empreinte, f.contenu
       FROM geodata_registre_chargements c
       LEFT JOIN geodata_fichiers f ON f.chemin = c.fichier_chemin AND f.empreinte = c.empreinte
      ORDER BY c.charge_le DESC, c.empreinte LIMIT 1`,
  )).rows;
  if (!registre) throw new Error("Charger le registre des sources avant ses regroupements.");
  if (!registre.contenu || empreinte(registre.contenu) !== registre.empreinte || blobGit(registre.contenu) !== donnees.metier.blob_registre) {
    throw new Error("La matrice métier ne cite pas le registre courant archivé.");
  }
  if (!await lignesRegistreCoherentes(ex, registre.empreinte)) {
    throw new Error("Les lignes du registre courant ne correspondent pas à sa génération archivée.");
  }
  const sources = (await ex.query<{ id: string }>(
    "SELECT id FROM geodata_registre_sources WHERE retire_le IS NULL",
  )).rows;
  const taxonomie = (await ex.query<{ code: string }>(
    "SELECT code FROM geodata_registre_sous_familles WHERE retire_le IS NULL",
  )).rows;
  const idsSources = new Set(sources.map((ligne) => ligne.id));
  const sousFamilles = new Set(taxonomie.map((ligne) => ligne.code));
  verifierCouverture(donnees.natures.references.map((ligne) => ligne.source_id), idsSources, "Natures par référence");
  verifierCouverture(donnees.metier.rattachements.map((ligne) => ligne.code), sousFamilles, "Projection métier");
  for (const ligne of donnees.referentiels) {
    verifierCodes(ligne.sous_familles, sousFamilles, `Sous-familles de ${ligne.nom}`);
    verifierCodes(ligne.pistes.map((piste) => piste.source_id), idsSources, `Pistes de ${ligne.nom}`);
  }
  return { empreinte: registre.empreinte, contenu: registre.contenu };
}

async function archiver(ex: Executeur, cheminLivre: string, octets: Buffer): Promise<string> {
  const sha = empreinte(octets);
  const chemin = `registre/archives-regroupements/${sha}/${cheminLivre.split("/").at(-1)}`;
  // Une preuve d'archive n'est pas une livraison courante à cette adresse. L'inventaire générique ne la réécrit pas.
  const resultat = await ex.query(
    `INSERT INTO geodata_fichiers (chemin, role, source_cle, type_media, taille, empreinte, contenu, archive_le, retire_le)
     VALUES ($1, 'registre', NULL, 'application/json', $2, $3, $4, now(), now())
     ON CONFLICT (chemin) DO NOTHING`,
    [chemin, octets.length, sha, octets],
  );
  if (resultat.rowCount === 0) {
    const [identique] = (await ex.query(
      "SELECT 1 FROM geodata_fichiers WHERE chemin = $1 AND role = 'registre' AND empreinte = $2 AND contenu = $3",
      [chemin, sha, octets],
    )).rows;
    if (!identique) throw new Error(`${cheminLivre} : archive incompatible à la même adresse.`);
  }
  return chemin;
}

async function ranger(ex: Executeur, id: string, donnees: ReturnType<typeof lireDocuments>): Promise<void> {
  await ex.query(
    `INSERT INTO geodata_registre_natures (chargement_id, code, libelle, qualification, rang)
     SELECT $1, code, libelle, qualification, rang
       FROM jsonb_to_recordset($2::jsonb) AS x(code text, libelle text, qualification text, rang int)`,
    [id, JSON.stringify(donnees.natures.definitions.map((ligne, i) => ({ ...ligne, rang: i + 1 })))],
  );
  await ex.query(
    `INSERT INTO geodata_registre_sources_natures (chargement_id, source_id, nature, rang, provenance)
     SELECT $1, source_id, nature, rang, provenance
       FROM jsonb_to_recordset($2::jsonb) AS x(source_id text, nature text, rang int, provenance text)`,
    [id, JSON.stringify(donnees.naturesParSource)],
  );
  await ex.query(
    `INSERT INTO geodata_registre_domaines_metier (chargement_id, code, nom, rang)
     SELECT $1, code, nom, rang FROM jsonb_to_recordset($2::jsonb) AS x(code text, nom text, rang int)`,
    [id, JSON.stringify(donnees.metier.domaines.map((ligne, i) => ({ code: ligne.id, nom: ligne.nom, rang: i + 1 })))],
  );
  await ex.query(
    `INSERT INTO geodata_registre_projection_metier (chargement_id, sous_famille, domaine, regle, etat)
     SELECT $1, sous_famille, domaine, regle, etat
       FROM jsonb_to_recordset($2::jsonb) AS x(sous_famille text, domaine text, regle text, etat text)`,
    [id, JSON.stringify(donnees.projection)],
  );
  await ex.query(
    `INSERT INTO geodata_registre_referentiels (chargement_id, nom, referentiel, rang)
     SELECT $1, nom, referentiel, rang FROM jsonb_to_recordset($2::jsonb) AS x(nom text, referentiel text, rang int)`,
    [id, JSON.stringify(donnees.referentiels.map((ligne, i) => ({ nom: ligne.nom, referentiel: ligne.referentiel, rang: i + 1 })))],
  );
  await ex.query(
    `INSERT INTO geodata_registre_referentiels_sous_familles (chargement_id, nom, sous_famille, rang)
     SELECT $1, nom, sous_famille, rang FROM jsonb_to_recordset($2::jsonb) AS x(nom text, sous_famille text, rang int)`,
    [id, JSON.stringify(donnees.referentiels.flatMap((ligne) => ligne.sous_familles.map((code, i) => ({
      nom: ligne.nom, sous_famille: code, rang: i + 1,
    }))))],
  );
  await ex.query(
    `INSERT INTO geodata_registre_referentiels_pistes (chargement_id, nom, source_id, libelle, rang)
     SELECT $1, nom, source_id, libelle, rang FROM jsonb_to_recordset($2::jsonb) AS x(nom text, source_id text, libelle text, rang int)`,
    [id, JSON.stringify(donnees.referentiels.flatMap((ligne) => ligne.pistes.map((piste) => ({ nom: ligne.nom, ...piste }))))],
  );
}

export interface BilanRegroupements {
  readonly etat: "charge" | "inchange";
  readonly empreinte: string;
  readonly references: number;
  readonly affectationsNature: number;
  readonly liensMetier: number;
  readonly referentiels: number;
}

export const ligneBilanRegroupements = (bilan: BilanRegroupements): string =>
  `Regroupements Source : ${bilan.etat === "charge" ? "chargés" : "inchangés"} (${bilan.references} références, ${bilan.liensMetier} liens métier, ${bilan.referentiels} référentiels).`;

/** L'appelant fournit une transaction. Le verrou est partagé avec l'import du registre SU-1. */
export async function chargerRegroupementsDans(ex: Executeur, fichiers: FichiersRegroupements): Promise<BilanRegroupements> {
  const donnees = lireDocuments(fichiers);
  const sha = createHash("sha256").update([
    empreinte(fichiers.natures), empreinte(fichiers.metier), empreinte(fichiers.referentiels),
  ].join(":")).digest("hex");
  await ex.query("SELECT pg_advisory_xact_lock(hashtext($1))", [VERROU_REGISTRE_SOURCES]);
  const registre = await verifierRegistre(ex, donnees);
  const bilan = {
    empreinte: sha,
    references: donnees.natures.references.length,
    affectationsNature: donnees.naturesParSource.length,
    liensMetier: donnees.projection.length,
    referentiels: donnees.referentiels.length,
  };
  const [precedent] = (await ex.query<{ empreinte: string }>(
    "SELECT empreinte FROM geodata_registre_regroupements_chargements WHERE registre_empreinte = $1 ORDER BY id DESC LIMIT 1",
    [registre.empreinte],
  )).rows;
  if (precedent?.empreinte === sha) return { etat: "inchange", ...bilan };

  const natures = await archiver(ex, CHEMINS.natures, fichiers.natures);
  const metier = await archiver(ex, CHEMINS.metier, fichiers.metier);
  const referentiels = await archiver(ex, CHEMINS.referentiels, fichiers.referentiels);
  const archiveRegistre = await archiver(ex, CHEMIN_REGISTRE_SOURCES, registre.contenu);
  const [chargement] = (await ex.query<{ id: string }>(
    `INSERT INTO geodata_registre_regroupements_chargements
       (empreinte, registre_empreinte, fichier_registre, fichier_natures, fichier_metier, fichier_referentiels, statut_metier)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [sha, registre.empreinte, archiveRegistre, natures, metier, referentiels, donnees.metier.statut],
  )).rows;
  if (!chargement) throw new Error("Génération de regroupements absente après écriture.");
  await ranger(ex, chargement.id, donnees);
  await ex.query(
    "INSERT INTO geodata_journal (acteur_id, action, ressource, resultat, details) VALUES (NULL, 'registre.regroupements.charge', $1, 'succes', $2)",
    [sha, JSON.stringify(bilan)],
  );
  return { etat: "charge", ...bilan };
}

async function lireFichier(dossier: string, chemin: string): Promise<Buffer | null> {
  try {
    return await readFile(join(dossier, chemin));
  } catch (erreur) {
    if ((erreur as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw erreur;
  }
}

export async function chargerRegroupements(source: SourceConnexions, dossier: string): Promise<BilanRegroupements | null> {
  const [natures, metier, referentiels] = await Promise.all([
    lireFichier(dossier, CHEMINS.natures), lireFichier(dossier, CHEMINS.metier), lireFichier(dossier, CHEMINS.referentiels),
  ]);
  if (!natures && !metier && !referentiels) return null;
  if (!natures || !metier || !referentiels) throw new Error("Jeu des regroupements Source incomplet.");
  const client = await source.connect();
  try {
    await client.query("BEGIN");
    const bilan = await chargerRegroupementsDans(client, { natures, metier, referentiels });
    await client.query("COMMIT");
    return bilan;
  } catch (erreur) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw erreur;
  } finally {
    client.release();
  }
}

export interface GenerationRegroupements {
  readonly id: string;
  readonly empreinte: string;
  readonly registreEmpreinte: string;
  readonly statutMetier: string;
  readonly chargeLe: Date;
  readonly metierDisponible: boolean;
}

/** Ne sert jamais un regroupement calculé sur une génération différente du registre courant. */
export async function lireGenerationRegroupements(ex: Executeur): Promise<GenerationRegroupements | null> {
  const [generation] = (await ex.query<GenerationRegroupements>(
    `SELECT g.id, g.empreinte, g.registre_empreinte AS "registreEmpreinte", g.statut_metier AS "statutMetier",
            g.charge_le AS "chargeLe", EXISTS (
              SELECT 1 FROM geodata_fichiers livre
              JOIN geodata_fichiers archive ON archive.chemin = g.fichier_metier AND archive.empreinte = livre.empreinte
              WHERE livre.chemin = $1 AND livre.role = 'registre' AND livre.retire_le IS NULL
            ) AS "metierDisponible"
       FROM geodata_registre_regroupements_chargements g
      WHERE g.registre_empreinte = (
        SELECT empreinte FROM geodata_registre_chargements ORDER BY charge_le DESC, empreinte LIMIT 1
      )
      ORDER BY g.id DESC LIMIT 1`,
    [CHEMIN_MATRICE_METIER],
  )).rows;
  return generation && await lignesRegistreCoherentes(ex, generation.registreEmpreinte) ? generation : null;
}

export async function lireNaturesRegroupements(ex: Executeur, generation: GenerationRegroupements) {
  const { rows } = await ex.query<{
    code: string | null; libelle: string | null; qualification: string | null; rang: number | null;
    references: number; principales: number;
  }>(
    `WITH comptes AS (
       SELECT nature, count(DISTINCT source_id)::int AS "references",
              (count(DISTINCT source_id) FILTER (WHERE rang = 1))::int AS principales
         FROM geodata_registre_sources_natures
        WHERE chargement_id = $1
        GROUP BY nature
     )
     SELECT n.code, n.libelle, n.qualification, n.rang,
            coalesce(c."references", 0) AS "references", coalesce(c.principales, 0) AS principales
       FROM geodata_registre_natures n LEFT JOIN comptes c ON c.nature = n.code
      WHERE n.chargement_id = $1
     UNION ALL
     SELECT NULL, NULL, NULL, NULL, c."references", c.principales FROM comptes c WHERE c.nature IS NULL
     ORDER BY rang NULLS LAST, code`,
    [generation.id],
  );
  return rows;
}

export async function lireMetierRegroupements(ex: Executeur, generation: GenerationRegroupements) {
  if (!generation.metierDisponible) {
    return { statut: null, domaines: [], motif: MOTIF_MATRICE_NON_DISPONIBLE };
  }
  const { rows } = await ex.query<{ code: string; nom: string; rang: number; rattachements: unknown[] }>(
    `SELECT d.code, d.nom, d.rang, COALESCE((
       SELECT jsonb_agg(jsonb_build_object(
         'sousFamille', p.sous_famille, 'famille', sf.famille, 'regle', p.regle, 'etat', p.etat
       ) ORDER BY p.sous_famille)
         FROM geodata_registre_projection_metier p
         JOIN geodata_registre_sous_familles sf ON sf.code = p.sous_famille
        WHERE p.chargement_id = d.chargement_id AND p.domaine = d.code
     ), '[]'::jsonb) AS rattachements
       FROM geodata_registre_domaines_metier d
      WHERE d.chargement_id = $1
      ORDER BY d.rang`,
    [generation.id],
  );
  return { statut: generation.statutMetier, domaines: rows };
}

export async function lireReferentielsRegroupements(ex: Executeur, generation: GenerationRegroupements) {
  const { rows } = await ex.query<{ nom: string; referentiel: string; rang: number; sousFamilles: string[]; pistes: unknown[] }>(
    `SELECT r.nom, r.referentiel, r.rang, ARRAY(
       SELECT sf.sous_famille FROM geodata_registre_referentiels_sous_familles sf
        WHERE sf.chargement_id = r.chargement_id AND sf.nom = r.nom ORDER BY sf.rang
     ) AS "sousFamilles", COALESCE((
       SELECT jsonb_agg(jsonb_build_object('sourceId', rp.source_id, 'rang', rp.rang, 'libelle', rp.libelle) ORDER BY rp.rang)
         FROM geodata_registre_referentiels_pistes rp
        WHERE rp.chargement_id = r.chargement_id AND rp.nom = r.nom
     ), '[]'::jsonb) AS pistes
       FROM geodata_registre_referentiels r
      WHERE r.chargement_id = $1
      ORDER BY r.rang`,
    [generation.id],
  );
  return rows;
}

interface LienMetierReference {
  readonly sousFamille: string;
  readonly domaine: string;
  readonly statut: string;
  readonly regle: string;
  readonly etat: string;
}

export async function lireReferencesRegroupements(ex: Executeur, generation: GenerationRegroupements) {
  const { rows } = await ex.query<Omit<ReferenceSelectionSource, "domainesMetier"> & {
    jeuOuService: string; niveauPreuve: string; liensMetier: LienMetierReference[];
  }>(
    `SELECT s.id, s.producteur, s.jeu_ou_service AS "jeuOuService", s.niveau_preuve AS "niveauPreuve",
            s.territoire_declare AS "territoireDeclare", NULL::text AS "produitId",
            COALESCE((
              SELECT jsonb_agg(jsonb_build_object('code', sn.nature, 'rang', sn.rang, 'provenance', sn.provenance) ORDER BY sn.rang)
                FROM geodata_registre_sources_natures sn
               WHERE sn.chargement_id = $1 AND sn.source_id = s.id
            ), '[]'::jsonb) AS natures,
            ARRAY(SELECT l.sous_famille FROM geodata_registre_liens l
                   WHERE l.source_id = s.id AND l.retire_le IS NULL ORDER BY l.sous_famille) AS "sousFamilles",
            COALESCE((
              SELECT jsonb_agg(jsonb_build_object(
                'sousFamille', p.sous_famille, 'domaine', p.domaine, 'statut', $3::text, 'regle', p.regle, 'etat', p.etat
              ) ORDER BY p.sous_famille, p.domaine)
                FROM geodata_registre_liens l
                JOIN geodata_registre_projection_metier p ON p.sous_famille = l.sous_famille AND p.chargement_id = $1
               WHERE $2::boolean AND l.source_id = s.id AND l.retire_le IS NULL
            ), '[]'::jsonb) AS "liensMetier"
       FROM geodata_registre_sources s
      WHERE s.retire_le IS NULL
      ORDER BY s.ordre, s.id`,
    [generation.id, generation.metierDisponible, generation.statutMetier],
  );
  return rows.map((reference) => ({
    ...reference,
    domainesMetier: [...new Set(reference.liensMetier.map((lien) => lien.domaine))].sort(),
  }));
}

/** Une paire de références est comptée une fois, même si elle partage plusieurs sous-familles. */
export async function compterRecouvrementsRegistre(ex: Executeur): Promise<number> {
  const [compte] = (await ex.query<{ paires: number }>(
    `SELECT count(*)::int AS paires FROM (
       SELECT DISTINCT a.source_id, b.source_id
         FROM geodata_registre_liens a
         JOIN geodata_registre_liens b ON b.sous_famille = a.sous_famille AND a.source_id < b.source_id
         JOIN geodata_registre_sources s ON s.id = a.source_id AND s.retire_le IS NULL
         JOIN geodata_registre_sources t ON t.id = b.source_id AND t.retire_le IS NULL
        WHERE a.retire_le IS NULL AND b.retire_le IS NULL
     ) AS paires`,
  )).rows;
  if (!compte) throw new Error("Comptage des recouvrements absent.");
  return compte.paires;
}
