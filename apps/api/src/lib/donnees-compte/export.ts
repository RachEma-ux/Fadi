/**
 * Export personnel complet (D-5) : une archive ZIP de tout ce que le registre déclare « exporté » pour un compte, avec ses
 * fichiers et la sauvegarde de chacun de ses projets.
 *
 * L'archive est écrite dans un fichier temporaire, puis envoyée : une seule vue de la base (lecture seule, instantané), la
 * connexion rendue avant l'envoi, et une panne qui répond par une erreur au lieu d'un fichier tronqué.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asc, eq } from "drizzle-orm";
import type { PoolClient } from "pg";
import { db, pool } from "../../db/client.js";
import { projects } from "../../db/schema.js";
import { exportProjectArchive } from "../project-archive.js";
import { contenuFichier } from "../stockage-objet/index.js";
import { ArchiveZip } from "./archive-zip.js";
import { lisezMoi, nomDansArchive, sansAcces, type BilanExport, type BilanExtrait } from "./contenu.js";
import { EXTRAITS_COMPTE, type Extrait } from "./registre.js";

const LOT = 50;
type LigneExtrait = Record<string, unknown> & {
  ligne: Record<string, unknown>;
  fichier_nom?: string | null;
  fichier_contenu?: Buffer | null;
  fichier_cle?: string | null;
  fichier_empreinte?: string | null;
};

export class ExportAbandonne extends Error {}

/** Lignes d'un extrait, par lots, sur un curseur de la transaction ouverte. */
async function* lignes(client: PoolClient, e: Extrait, compte: string): AsyncGenerator<LigneExtrait> {
  const declaration = "DECLARE extrait_compte NO SCROLL CURSOR FOR " + e.sql;
  await client.query(declaration, [compte]);
  const lire = "FETCH FORWARD " + String(e.lot ?? LOT) + " FROM extrait_compte";
  for (;;) {
    const { rows } = await client.query<LigneExtrait>(lire);
    yield* rows;
    if (rows.length < (e.lot ?? LOT)) break;
  }
  await client.query("CLOSE extrait_compte");
}

async function ecrireExtrait(client: PoolClient, zip: ArchiveZip, e: Extrait, compte: string, abandon: () => boolean): Promise<BilanExtrait> {
  let n = 0;
  let fichiers = 0;
  let manquants = 0;
  const avecFichier = e.sql.includes(" AS fichier_contenu");
  if (avecFichier) {
    // Une archive ZIP n'écrit qu'une entrée à la fois : les fichiers d'abord, puis la liste qui les cite.
    const liste: Record<string, unknown>[] = [];
    for await (const l of lignes(client, e, compte)) {
      if (abandon()) throw new ExportAbandonne();
      n++;
      const nom = nomDansArchive(e.chemin, n, l.fichier_nom);
      let contenu: Buffer | null = null;
      try {
        contenu = await contenuFichier({ content: l.fichier_contenu ?? null, objetCle: l.fichier_cle ?? null }, { sha256: l.fichier_empreinte ?? null });
      } catch (err) {
        manquants++;
        // eslint-disable-next-line no-console
        console.error(JSON.stringify({ level: "error", message: "Export personnel : fichier illisible.", extrait: e.chemin, detail: (err as Error).name }));
      }
      if (contenu) {
        await zip.ajouter(nom, [contenu]);
        fichiers++;
      }
      liste.push({ ...sansAcces(l.ligne), fichier: contenu ? nom : null });
    }
    if (n) await zip.ajouter(`donnees/${e.chemin}.json`, [JSON.stringify(liste, null, 2)]);
  } else {
    const source = lignes(client, e, compte);
    const premiere = await source.next();
    if (!premiere.done) {
      await zip.ajouter(`donnees/${e.chemin}.json`, (async function* () {
        n = 1;
        yield "[\n" + JSON.stringify(sansAcces(premiere.value.ligne));
        for await (const l of source) {
          if (abandon()) throw new ExportAbandonne();
          n++;
          yield ",\n" + JSON.stringify(sansAcces(l.ligne));
        }
        yield "\n]\n";
      })());
    }
  }
  return { chemin: e.chemin, titre: e.titre, lignes: n, fichiers, manquants };
}

async function ecrireProjets(zip: ArchiveZip, compte: string, date: Date, abandon: () => boolean): Promise<BilanExport["projets"]> {
  const siens = await db.select({ id: projects.id }).from(projects).where(eq(projects.ownerId, compte)).orderBy(asc(projects.createdAt));
  const bilan: { code: string; nom: string; fichier: string | null }[] = [];
  for (const { id } of siens) {
    if (abandon()) throw new ExportAbandonne();
    const fait = await db.transaction(async (tx) => {
      const [p] = await tx.select().from(projects).where(eq(projects.id, id)).limit(1);
      // Transféré ou supprimé depuis la liste : il n'est plus au compte.
      if (!p || p.ownerId !== compte) return null;
      try {
        return { p, texte: JSON.stringify(await exportProjectArchive(tx, p, date.toISOString(), { teamThreads: true })) };
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error(JSON.stringify({ level: "error", message: "Export personnel : sauvegarde de projet impossible.", detail: (err as Error).name }));
        return { p, texte: null };
      }
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
    if (!fait) continue;
    const fichier = nomDansArchive("projets", bilan.length + 1, `${fait.p.code} ${fait.p.name}`.replaceAll(".", "_") + ".json").replace(/^fichiers\//, "");
    if (fait.texte !== null) await zip.ajouter(fichier, [fait.texte]);
    bilan.push({ code: fait.p.code, nom: fait.p.name, fichier: fait.texte === null ? null : fichier });
  }
  return bilan;
}

/** Écrit l'archive complète du compte à `chemin` ; rend sa taille et son bilan. */
export async function ecrireExportCompte(compte: string, chemin: string, date: Date, abandon: () => boolean = () => false): Promise<{ taille: number; bilan: BilanExport }> {
  const zip = await ArchiveZip.creer(chemin, date);
  try {
    const extraits: BilanExtrait[] = [];
    const client = await pool.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      await client.query("SET LOCAL statement_timeout = '10min'");
      for (const e of EXTRAITS_COMPTE) {
        if (abandon()) throw new ExportAbandonne();
        extraits.push(await ecrireExtrait(client, zip, e, compte, abandon));
      }
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw e;
    } finally {
      client.release();
    }
    const projets = await ecrireProjets(zip, compte, date, abandon);
    const bilan: BilanExport = { extraits, projets };
    await zip.ajouter("LISEZMOI.txt", ["\ufeff" + lisezMoi(bilan, date)]);
    return { taille: await zip.terminer(), bilan };
  } catch (e) {
    await zip.fermer();
    throw e;
  }
}

/** Exports préparés en même temps par ce processus, tous comptes confondus ; un seul par compte. */
const EN_COURS_MAX = 2;
const enCours = new Set<string>();

/** Prépare l'archive, la confie à `envoyer`, puis l'efface du disque ; `false` si la place est prise. */
export async function avecExportCompte(compte: string, date: Date, abandon: () => boolean, envoyer: (chemin: string, taille: number, bilan: BilanExport) => Promise<void>): Promise<boolean> {
  if (enCours.has(compte) || enCours.size >= EN_COURS_MAX) return false;
  enCours.add(compte);
  let dossier: string | null = null;
  try {
    dossier = await mkdtemp(join(tmpdir(), "fadi-export-"));
    const chemin = join(dossier, "export.zip");
    const { taille, bilan } = await ecrireExportCompte(compte, chemin, date, abandon);
    await envoyer(chemin, taille, bilan);
    return true;
  } finally {
    enCours.delete(compte);
    if (dossier) await rm(dossier, { recursive: true, force: true });
  }
}
