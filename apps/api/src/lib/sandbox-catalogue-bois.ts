import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { lireCsvCatalogueBois, lireCsvVariantesBois, lotBoisAtomique, type EntreeCatalogueBois, type VarianteCatalogueBois, type LectureCatalogueBois } from "@parcours/sandbox-planche-model";
import { db } from "../db/client.js";
import { audit } from "./audit.js";
import { newId } from "./ids.js";

type Entree = EntreeCatalogueBois | VarianteCatalogueBois;
type GenreFichierBois = "catalogue" | "variantes";
type Ligne<T> = { contenu: T };

function lire(kind: GenreFichierBois, s: string, entrees: readonly EntreeCatalogueBois[]): LectureCatalogueBois<Entree> {
  return kind === "catalogue" ? lireCsvCatalogueBois(s) : lireCsvVariantesBois(s, entrees);
}

export async function lireBibliothequeBois() {
  const [catalogue, variantes] = await Promise.all([
    db.execute<Ligne<EntreeCatalogueBois>>(sql`SELECT contenu FROM sandbox_catalogue_bois ORDER BY id, version DESC`),
    db.execute<Ligne<VarianteCatalogueBois>>(sql`SELECT contenu FROM sandbox_variantes_bois ORDER BY id, version DESC`),
  ]);
  return { catalogue: catalogue.rows.map(r => r.contenu), variantes: variantes.rows.map(r => r.contenu) };
}

/** Aperçu et import utilisent exactement le même lecteur ; l'import repose la décision sous verrou. */
export async function traiterFichierBois(args: { kind: GenreFichierBois; octets: Buffer; nom: string; compte: string; ip: string | null; apercu: boolean }) {
  const { kind, octets, nom, compte, ip, apercu } = args;
  let texte: string;
  try { texte = new TextDecoder("utf-8", { fatal: true }).decode(octets); }
  catch { return { ok:false as const, motif:"encodage" }; }
  return db.transaction(async tx => {
    if (!apercu) {
      // Les deux types partagent le référentiel. Ordre fixe pour toutes les écritures.
      await tx.execute(sql`LOCK TABLE sandbox_catalogue_bois, sandbox_variantes_bois IN SHARE ROW EXCLUSIVE MODE`);
    }
    const entrees = kind === "variantes"
      ? (await tx.execute<Ligne<EntreeCatalogueBois>>(sql`SELECT contenu FROM sandbox_catalogue_bois`)).rows.map(x => x.contenu) : [];
    const lecture = lire(kind, texte, entrees);
    const valides = lotBoisAtomique(lecture);
    if (!valides) return { ok:false as const, motif:"lecture", lecture };
    const paquet = (liste: readonly Entree[]): string => JSON.stringify(liste.map(e => ({ id:e.id, version:e.version, contenu:e })));
    const compare = paquet(valides);
    type Compare = { id:string; version:number; identique:boolean };
    const anciens = kind === "catalogue"
      ? await tx.execute<Compare>(sql`SELECT b.id, b.version, b.contenu = j.contenu AS identique FROM sandbox_catalogue_bois b
            JOIN jsonb_to_recordset(${compare}::jsonb) AS j(id text, version int, contenu jsonb) USING (id, version)`)
      : await tx.execute<Compare>(sql`SELECT b.id, b.version, b.contenu = j.contenu AS identique FROM sandbox_variantes_bois b
            JOIN jsonb_to_recordset(${compare}::jsonb) AS j(id text, version int, contenu jsonb) USING (id, version)`);
    const trouve = new Set(anciens.rows.map(e => `${e.id}@${e.version}`));
    const conflits = anciens.rows.filter(e => !e.identique).map(({ id, version }) => ({ id, version }));
    const nouveaux = valides.filter(e => !trouve.has(`${e.id}@${e.version}`));
    if (conflits.length) return { ok:false as const, motif:"versions", lecture, conflits };
    if (apercu || !nouveaux.length) return { ok:true as const, lecture, ajoutes:0, deja:valides.length - nouveaux.length, aAjouter:nouveaux.length };
    const empreinte = createHash("sha256").update(octets).digest("hex");
    const insertion = await tx.execute<{ id:string }>(sql`
      INSERT INTO sandbox_bibliotheque_fichiers (id, nom, taille, empreinte, contenu, importe_par)
      VALUES (${newId("sbxbois")}, ${nom}, ${octets.length}, ${empreinte}, ${octets}, ${compte})
      ON CONFLICT (empreinte) DO NOTHING RETURNING id
    `);
    const id = insertion.rows[0]?.id ?? (await tx.execute<{ id:string }>(sql`SELECT id FROM sandbox_bibliotheque_fichiers WHERE empreinte = ${empreinte}`)).rows[0]?.id;
    if (!id) throw new Error("Archive catalogue bois indisponible.");
    const insertionLot = paquet(nouveaux);
    await tx.execute(kind === "catalogue"
      ? sql`INSERT INTO sandbox_catalogue_bois (id, version, contenu, fichier_id)
            SELECT j.id, j.version, j.contenu, ${id} FROM jsonb_to_recordset(${insertionLot}::jsonb) AS j(id text, version int, contenu jsonb)`
      : sql`INSERT INTO sandbox_variantes_bois (id, version, contenu, fichier_id)
            SELECT j.id, j.version, j.contenu, ${id} FROM jsonb_to_recordset(${insertionLot}::jsonb) AS j(id text, version int, contenu jsonb)`);
    await audit(tx, { actorId:compte, action:"admin.bibliotheque.bois_imported", target:{ type:"bibliotheque_fichier", id }, metadata:{ kind, empreinte, ajoutes:nouveaux.length }, ip });
    return { ok:true as const, lecture, ajoutes:nouveaux.length, deja:valides.length - nouveaux.length, fichierId:id };
  });
}
