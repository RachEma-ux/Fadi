import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { Executeur, SourceConnexions } from "./archive-fichiers.js";
import { CHEMIN_REGISTRE_SOURCES, VERROU_REGISTRE_SOURCES } from "./registre-sources.js";

const CHEMINS = {
  natures: "registre/natures.json",
  metier: "registre/matrice-metier.json",
  referentiels: "registre/referentiels-logiques.json",
} as const;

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

const schemaMetier = z.object({
  schema: z.literal("fadi-proposition/vue-metier/1"),
  statut: z.literal("proposition_soumise_validation"),
  blob_registre: z.string().regex(/^[0-9a-f]{40}$/),
  domaines: z.array(z.object({ id: codeDomaine, nom: texte })).min(1),
  rattachements: z.array(z.object({
    code: codeSousFamille,
    domaines_metier: z.array(codeDomaine).min(1),
    regle: z.enum(["héritage famille à valider", "exception explicite à valider"]),
  })).min(1),
});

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
      sous_famille: ligne.code, domaine, regle: ligne.regle, etat: "à valider",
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
