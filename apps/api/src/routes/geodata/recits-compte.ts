/**
 * Récits enregistrés par compte (GWS-521, SU-6b #687), sous `/geodata/api/mes-recits`. Un récit appartient à l'espace de
 * l'identité vérifiée : pour un autre compte il est introuvable, son existence n'est jamais dite. Chaque enregistrement
 * ajoute une révision figée ; la révision attendue est obligatoire pour modifier (409 si périmée). La première révision et
 * les plus récentes sont gardées (`REVISIONS_PAR_RECIT`) ; les autres partent avec l'enregistrement qui les dépasse.
 *
 * Un récit ne porte aucune valeur : ses étapes citent des couches de champ par identifiant et révision. Une couche
 * nouvellement citée doit être servie maintenant ; une référence déjà enregistrée et devenue périmée est gardée et
 * signalée à la lecture, jamais corrigée. Le journal ne garde ni titre, ni texte, ni vue.
 */
import { Router, type Request } from "express";
import { evaluerRecit, octetsRecit, RECIT_OCTETS_MAX, REVISIONS_PAR_RECIT, type CoucheChamp, type RecitAnalytique } from "@parcours/geodata-model";
import type { PoolClient } from "pg";
import { demandeReprise, erreur, espacePersonnel, introuvable, journal, requete, transaction } from "../../lib/geodata/acces.js";
import { empreinteContenu, lireRecit } from "../../lib/geodata/champs.js";
import { newUuidV7 } from "../../lib/ids.js";
import { couchesCourantes } from "./champs.js";

export const recitsCompteRouter = Router();

/** Récits d'un compte : la liste est rendue d'un bloc, avec le niveau de chacun. */
export const RECITS_PAR_COMPTE = 200;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const CLE_DEMANDE = /^[A-Za-z0-9_-]{8,100}$/;
const espaceDe = async (req: Request) => (await espacePersonnel(req.user!.id)).id;

interface Ligne { id: string; revision: number; courante: number; recit: RecitAnalytique; empreinte: string; cree_le: string; modifie_le: string }
const LIRE = `SELECT c.id, r.revision, c.revision AS courante, r.recit, r.empreinte, c.cree_le, c.modifie_le
  FROM geodata_recits_compte c JOIN geodata_recits_compte_revisions r ON r.recit_id = c.id`;

const evaluer = (recit: RecitAnalytique, champs: readonly CoucheChamp[]) => evaluerRecit(recit, { champs, resultats: [] });
const vue = (l: Ligne, champs: readonly CoucheChamp[]) => ({
  recit: l.recit, revision: l.revision, revisionCourante: l.courante, courant: l.revision === l.courante,
  creeLe: l.cree_le, modifieLe: l.modifie_le, evaluation: evaluer(l.recit, champs),
});
const lire = async (id: string, espaceId: string, revision?: number, client?: PoolClient) =>
  (await requete<Ligne & Record<string, unknown>>(`${LIRE} AND r.revision = COALESCE($3::int, c.revision) WHERE c.id = $1 AND c.espace_id = $2`, [id, espaceId, revision ?? null], client))[0];

const cleReference = (r: { sorte: string; id: string; revision: string }) => JSON.stringify([r.sorte, r.id, r.revision]);

type Lecture = { ok: true; recit: RecitAnalytique } | { ok: false; champ: string; message: string };
/** Corps reçu → récit reconstruit ; identifiant et révision sont ceux du serveur, jamais ceux du corps. */
function lireCorps(corps: unknown, id: string, revision: number, champs: readonly CoucheChamp[], precedent: RecitAnalytique | null): Lecture {
  const { titre, etapes } = (corps ?? {}) as Record<string, unknown>;
  const r = lireRecit({ id, revision: String(revision), titre: typeof titre === "string" ? titre.trim() : titre, etapes });
  if (!r.ok) return { ok: false, champ: r.champ, message: `Récit invalide : ${r.detail}.` };
  // PostgreSQL n'enregistre pas le caractère nul : refusé ici plutôt qu'en erreur de la base.
  if ([r.valeur.titre, ...r.valeur.etapes.flatMap((e) => [e.id, e.titre, e.texte])].some((x) => x.includes("\0"))) return { ok: false, champ: "titre", message: "Le récit contient un caractère qui ne peut pas être enregistré." };
  if (octetsRecit(r.valeur) > RECIT_OCTETS_MAX) return { ok: false, champ: "etapes", message: `Récit trop long : ${RECIT_OCTETS_MAX / 1000} ko au plus en tout. Raccourcissez des textes ou faites-en deux récits.` };
  const deja = new Set(precedent?.etapes.flatMap((e) => e.references.map(cleReference)) ?? []);
  const servies = new Set(champs.map((c) => cleReference({ sorte: "champ", id: c.id, revision: c.revision })));
  const evaluation = evaluer(r.valeur, champs);
  for (const [i, e] of r.valeur.etapes.entries()) {
    const motifs = evaluation.etapes[i]!.motifs;
    if (motifs.includes("etape")) return { ok: false, champ: `etapes[${i}]`, message: "Étape incomplète ou en double." };
    if (motifs.includes("instant")) return { ok: false, champ: `etapes[${i}].instant`, message: "Instant invalide ou hors de la période de la couche." };
    if (motifs.includes("vue")) return { ok: false, champ: `etapes[${i}].vue`, message: "Vue de la carte invalide." };
    if (e.references.some((x) => !servies.has(cleReference(x)) && !deja.has(cleReference(x)))) {
      return { ok: false, champ: `etapes[${i}].references`, message: "Une couche citée n'est pas servie dans cette révision." };
    }
  }
  return { ok: true, recit: r.valeur };
}

const ajouterRevision = (client: PoolClient, id: string, revision: number, recit: RecitAnalytique) => client.query(
  "INSERT INTO geodata_recits_compte_revisions (recit_id, revision, recit, empreinte) VALUES ($1, $2, $3, $4)",
  [id, revision, JSON.stringify(recit), empreinteContenu(recit)]);

recitsCompteRouter.get("/mes-recits", async (req, res) => {
  const espaceId = await espaceDe(req);
  const lignes = await requete<Ligne & Record<string, unknown>>(`${LIRE} AND r.revision = c.revision WHERE c.espace_id = $1 ORDER BY c.modifie_le DESC, c.id`, [espaceId]);
  const champs = lignes.length ? await couchesCourantes() : [];
  res.json({ recits: lignes.map((l) => ({ id: l.id, revision: l.revision, titre: l.recit.titre, etapes: l.recit.etapes.length, niveau: evaluer(l.recit, champs).niveau, modifieLe: l.modifie_le })) });
});

/** Récit courant, ou l'une de ses révisions figées (`?revision=n`). */
recitsCompteRouter.get("/mes-recits/:id", async (req, res) => {
  const espaceId = await espaceDe(req);
  const demandee = req.query["revision"];
  if (demandee !== undefined && (typeof demandee !== "string" || !/^[1-9]\d{0,8}$/.test(demandee))) return erreur(res, 400, "invalid_input", "Révision invalide.", { champs: ["revision"] });
  const l = UUID.test(req.params.id) ? await lire(req.params.id, espaceId, demandee === undefined ? undefined : Number(demandee)) : undefined;
  if (!l) return introuvable(res);
  res.json(vue(l, await couchesCourantes()));
});

recitsCompteRouter.post("/mes-recits", async (req, res) => {
  const espaceId = await espaceDe(req);
  const entete = req.get("idempotency-key");
  const demande = entete && CLE_DEMANDE.test(entete) ? entete : null;
  const champs = await couchesCourantes();
  const id = newUuidV7();
  const r = await transaction(async (client) => {
    // Une création à la fois par espace : la limite et la demande renvoyée se jugent sur un état stable.
    await client.query("SELECT 1 FROM geodata_espaces WHERE id = $1 FOR UPDATE", [espaceId]);
    if (demande) {
      const [deja] = await requete<{ id: string }>("SELECT id FROM geodata_recits_compte WHERE espace_id = $1 AND demande = $2", [espaceId, demande], client);
      if (deja) {
        // Même demande, autre contenu : rien n'est créé et l'ancien récit n'est pas rendu à sa place. Seule la création se compare.
        const premiere = (await lire(deja.id, espaceId, 1, client))!;
        const renvoi = lireCorps(req.body, deja.id, 1, champs, premiere.recit);
        if (!renvoi.ok || empreinteContenu(renvoi.recit) !== premiere.empreinte) return { statut: "reprise" as const };
        return { statut: 200 as const, ligne: (await lire(deja.id, espaceId, undefined, client))! };
      }
    }
    const lu = lireCorps(req.body, id, 1, champs, null);
    if (!lu.ok) return { statut: 400 as const, lu };
    const [n] = await requete<{ n: number }>("SELECT count(*)::int AS n FROM geodata_recits_compte WHERE espace_id = $1", [espaceId], client);
    if (n!.n >= RECITS_PAR_COMPTE) return { statut: 409 as const, motif: "limite" as const };
    await client.query("INSERT INTO geodata_recits_compte (id, espace_id, demande) VALUES ($1, $2, $3)", [id, espaceId, demande]);
    await ajouterRevision(client, id, 1, lu.recit);
    await journal(req.user!.id, "recit.cree", id, "succes", {}, client);
    return { statut: 201 as const, ligne: (await lire(id, espaceId, undefined, client))! };
  });
  if (r.statut === "reprise") return demandeReprise(res);
  if (r.statut === 400) return erreur(res, 400, "invalid_input", r.lu.message, { champs: [r.lu.champ] });
  if (r.statut === 409) return erreur(res, 409, "limite_atteinte", `${RECITS_PAR_COMPTE} récits au plus par compte : supprimez-en un avant d'en créer un autre.`);
  res.status(r.statut).json(vue(r.ligne, champs));
});

recitsCompteRouter.put("/mes-recits/:id", async (req, res) => {
  const espaceId = await espaceDe(req);
  const { id } = req.params;
  const { revisionAttendue } = (req.body ?? {}) as Record<string, unknown>;
  if (!Number.isInteger(revisionAttendue)) return erreur(res, 400, "invalid_input", "Révision attendue obligatoire.", { champs: ["revisionAttendue"] });
  if (!UUID.test(id)) return introuvable(res);
  const champs = await couchesCourantes();
  const r = await transaction(async (client) => {
    const [verrou] = await requete<{ revision: number }>("SELECT revision FROM geodata_recits_compte WHERE id = $1 AND espace_id = $2 FOR UPDATE", [id, espaceId], client);
    if (!verrou) return { statut: 404 as const };
    const actuel = (await lire(id, espaceId, undefined, client))!;
    const suivante = verrou.revision + 1;
    const lu = lireCorps(req.body, id, suivante, champs, actuel.recit);
    // Contenu identique : aucune révision de plus, même renvoyé avec la révision d'avant (réponse perdue en route).
    if (lu.ok && empreinteContenu({ ...lu.recit, revision: actuel.recit.revision }) === actuel.empreinte) return { statut: 200 as const, ligne: actuel };
    if (verrou.revision !== revisionAttendue) return { statut: 409 as const, courante: verrou.revision };
    if (!lu.ok) return { statut: 400 as const, lu };
    await ajouterRevision(client, id, suivante, lu.recit);
    await client.query("UPDATE geodata_recits_compte SET revision = $2, modifie_le = now() WHERE id = $1", [id, suivante]);
    // La première révision reste (elle répond de la demande de création), puis les plus récentes.
    await client.query("DELETE FROM geodata_recits_compte_revisions WHERE recit_id = $1 AND revision > 1 AND revision <= $2", [id, suivante - (REVISIONS_PAR_RECIT - 1)]);
    await journal(req.user!.id, "recit.revise", id, "succes", { revision: suivante }, client);
    return { statut: 200 as const, ligne: (await lire(id, espaceId, undefined, client))! };
  });
  if (r.statut === 404) return introuvable(res);
  if (r.statut === 409) return erreur(res, 409, "revision_conflict", "Le récit a été modifié ailleurs : rechargez-le.", { revisionCourante: r.courante });
  if (r.statut === 400) return erreur(res, 400, "invalid_input", r.lu.message, { champs: [r.lu.champ] });
  res.json(vue(r.ligne, champs));
});

/** Supprime le récit et toutes ses révisions. */
recitsCompteRouter.delete("/mes-recits/:id", async (req, res) => {
  const espaceId = await espaceDe(req);
  const { id } = req.params;
  const supprime = UUID.test(id) && await transaction(async (client) => {
    const lignes = await requete("DELETE FROM geodata_recits_compte WHERE id = $1 AND espace_id = $2 RETURNING id", [id, espaceId], client);
    if (lignes.length) await journal(req.user!.id, "recit.supprime", id, "succes", {}, client);
    return lignes.length > 0;
  });
  if (!supprime) return introuvable(res);
  res.status(204).end();
});
