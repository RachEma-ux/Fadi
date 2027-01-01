/**
 * Liens de consultation de la Planche du Sandbox (cas 4 du catalogue des extensions, étape 7d : D11-F18-018 ; maquette
 * `analyses/catalogue-extensions/cas-4/maquettes/etape-7-hote.png`, quart 7d).
 *
 * Routes du compte, montées sous `/sandbox/consultations` (compte connecté exigé, 401 sinon) :
 *
 *   GET  /                 → { liens: [{ jeton, nom, creeLe, echeance, mesure, revoqueLe }] } — liens du compte, du plus
 *                            récent au plus ancien (sans le dessin) : tous les liens actifs (révocables), et les 200
 *                            derniers liens révoqués ou échus ;
 *   POST /                 { nom, modele, echeance: "AAAA-MM-JJ" | null, mesure: booléen } → 201 { lien, pointsRetenus } — copie figée
 *                            du dessin réduite à ce que l'auteur a coché (`copieDeConsultation`), jeton aléatoire ;
 *                            position cochée sans droit d'export → 403 export-requis { motif } ; dessin qui dit une position que
 *                            Fadi ne sait pas retirer → 422 position { motif, objets } ;
 *                            forme fautive → 400 invalid_input (champ nommé) ; dessin de plus de 16 Mo → 413 ;
 *                            200 liens actifs déjà → 409 limite (la liste reste bornée et chaque lien actif révocable) ;
 *                            visite virtuelle cochée : échéance obligatoire, 90 jours au plus (heure suisse), sinon 400 ;
 *                            aucun local praticable → 422 visite ; bâtiment trop grand pour la page du client → 422 visite-taille ;
 *                            `pointsRetenus` : noms des points de visite montrés qui ne partent pas (objet masqué, lieu dit) ;
 *   POST /:jeton/revoquer  → { lien } — révoque (définitif) ; lien d'un autre compte ou inconnu → 404.
 *
 * Route publique, montée sous `/consultation/api` (sans compte) :
 *
 *   GET  /:jeton           → { nom, creeLe, mesure, modele } : le dessin et les rubriques cochées, refaits à chaque
 *                            lecture, liens antérieurs compris ; trop de lectures à la fois → 503 ; révoqué, échu (la veille de l'échéance passée, heure
 *                            suisse), inconnu ou d'un compte qui n'est pas actif → 404 { error: "indisponible" }, sans
 *                            dire lequel.
 *   GET  /:jeton/fuseau-solaire?annee=AAAA         → table des heures légales du lieu, pour la rubrique « Étude d'ombres » ; le
 *                            fuseau est celui de la copie, jamais un paramètre. Sinon 404, sans dire pourquoi ;
 *   GET  /:jeton/textures/:empreinte                → { texture } (F12, lot 5c) : état d'une texture servie par le
 *                            serveur, seulement si une matière du dessin figé l'emploie ;
 *   GET  /:jeton/textures/:empreinte/original       → l'original ; GET /:jeton/textures/:empreinte/derives/:niveau.:format
 *                            → un dérivé prêt. Lien indisponible ou texture absente du dessin → 404, sans dire lequel.
 *
 * Réponses jamais mises en cache ; aucune écriture n'est possible par le lien.
 */
import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { Router, type Response } from "express";
import { finVisiteRecevable, limiteDessin, lireDossierConsultation, ombresDuLien, photoSansMetadonnees, VISITE_JOURS_MAX, webpSansMetadonnees, type Modele, type ObjetSitue } from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
import { degresDuDessin, pointsDuDessin, projetsTraces, tracerProjets } from "../lib/position-projet.js";
import { refusDuDessin, positionAccordee, projetsParPoint, tousOuverts } from "../lib/position-accordee.js";
import { jusquAuBout, lireDessin } from "../lib/dessin-a-part.js";
import { envoyerAvecDessin } from "../lib/dessin-garde.js";
import { corpsPlanche } from "../lib/corps-planche.js";
import { requireAuth } from "../middleware/require-auth.js";
import { lireIsole, type Issue } from "../lib/projet-contenus/lecture-isolee.js";
import { contenuFichier, FichierCorrompu } from "../lib/stockage-objet/index.js";
import { tableFuseauSolaire } from "../lib/fuseau-solaire.js";
import { ligneDerive, ligneOriginal, lireTextureRangee, EMPREINTE_TEXTURE } from "../lib/sandbox-textures.js";
import { DERIVE_TEXTURE } from "./sandbox-textures.js";

const JOUR = /^(\d{4})-(\d{2})-(\d{2})$/;
/** Liens actifs au plus par compte ; liens inactifs listés au plus. */
export const LIENS_ACTIFS_MAX = 200;
const INACTIFS_LISTES = 200;
/** Lien actif : ni révoqué ni échu (heure suisse). */
const ACTIF = "revoque_le IS NULL AND (echeance IS NULL OR echeance >= (now() AT TIME ZONE 'Europe/Zurich')::date)";

const prive = (_req: unknown, res: Response, next: () => void) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
};

interface LigneConsultation {
  jeton: string;
  nom: string;
  cree_le: Date;
  echeance: string | null;
  mesure: boolean;
  revoque_le: Date | null;
}
const lien = (l: LigneConsultation) => ({ jeton: l.jeton, nom: l.nom, creeLe: l.cree_le.toISOString(), echeance: l.echeance, mesure: l.mesure, revoqueLe: l.revoque_le ? l.revoque_le.toISOString() : null });
const COLONNES = "jeton, nom, cree_le, to_char(echeance, 'YYYY-MM-DD') AS echeance, mesure, revoque_le";

/** Date « AAAA-MM-JJ » réelle (pas de 31 février). */
function jourValide(v: string): boolean {
  const m = JOUR.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === v;
}

/** Jour courant en Suisse, comme la condition `ACTIF`. */
const jourSuisse = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

const REFUS_POSITION = {
  planche: "Position non incluse : enregistrez d’abord cette Planche avec son emplacement.",
  repere: "Position non incluse : le point de base du dessin n’est pas dans un système de coordonnées reconnu. Choisissez son code EPSG, ou retirez-le.",
  texte: "Position non incluse : des coordonnées sont écrites ou tracées dans le dessin, et Fadi ne peut pas vérifier leur lieu. Retirez-les.",
  site: "Position non incluse : aucun projet dont vous avez le droit d’export n’a son site déclaré à cet endroit. Déclarez-le à l’étape 01 du projet.",
  projet: "Position non incluse : rattachez d’abord cette Planche à un projet dont vous avez le droit d’export.",
  export: "Position non incluse : il manque le droit d’export sur un projet lié à cette Planche, à une autre du même lieu, ou à un lieu écrit dans le dessin, même s’il a été supprimé par une autre personne.",
} as const;
type Accord = { readonly projets: readonly string[] } | { readonly refus: keyof typeof REFUS_POSITION; readonly objets?: readonly ObjetSitue[] };
/**
 * Droit de montrer la position d'un dessin. Sa Planche est à ce compte et porte ce même emplacement (`planche`) ; elle est
 * rattachée à un projet, ou située sur le site d'un projet que ce compte peut exporter (`projet`) ; et il a le droit d'export
 * sur chacun des projets en cause (`export`) : ceux-là, et tous ceux qu'elle a eus un jour, ou qu'une Planche du même lieu
 * a eus. Le projet d'un autre reste en cause une fois supprimé. Chaque point déclaré doit être sur le site de l'un des projets
 * ouverts (`site`), et le dessin ne dire aucun autre lieu (`repere`, `texte`).
 */
async function accordDePosition(compte: string, planche: string | undefined, nom: string, dessin: Modele): Promise<Accord> {
  const { emplacement, pointDeBase } = dessin.annotations?.reglages ?? {}, points = pointsDuDessin(dessin);
  if (!planche || !points.length) return { refus: "planche" };
  const r = await pool.query<{ emplacement: unknown; point: unknown; presents: string[] }>(
    `SELECT s.modele -> 'annotations' -> 'reglages' -> 'emplacement' AS emplacement, s.modele -> 'annotations' -> 'reglages' -> 'pointDeBase' AS point,
            ARRAY(SELECT c.projet_id FROM projets_contenus c WHERE c.auteur_id = $1 AND c.genre = 'planche' AND c.cible = $2 AND c.detache_le IS NULL) AS presents
       FROM sandbox_planches s WHERE s.proprietaire_id = $1 AND s.id = $2`, [compte, planche]);
  const l = r.rows[0];
  if (!l || !isDeepStrictEqual([l.emplacement ?? null, l.point ?? null], JSON.parse(JSON.stringify([emplacement ?? null, pointDeBase ?? null])))) return { refus: "planche" };
  const parPoint = await projetsParPoint(compte, points), presents = [...new Set([...l.presents, ...parPoint.flat()])];
  if (!presents.length) return { refus: "projet" };
  // Un projet reconnu par son seul site est gardé comme un projet où la Planche est rattachée.
  await tracerProjets(compte, planche, dessin, presents);
  const projets = [...new Set([...presents, ...await projetsTraces(compte, planche, points)])];
  if (!await tousOuverts(compte, projets)) return { refus: "export" };
  const refus = await refusDuDessin(compte, nom, dessin, true);
  if (refus) return { refus: refus.motif, ...("objets" in refus ? { objets: refus.objets } : {}) };
  return parPoint.every((p) => p.length) ? { projets } : { refus: "site" };
}

interface LigneLien { readonly jeton: string; readonly nom: string; readonly modele: unknown; readonly modele_sans_position: unknown; readonly proprietaire_id: string }
/** Un lien sans relevé de ses projets ne montre pas la position. */
function positionServie(l: LigneLien): Promise<boolean> {
  const modele = l.modele as Modele, d = lireDossierConsultation(modele);
  return positionAccordee(l.proprietaire_id, d?.position === true && d.planche ? { planche: d.planche, nom: l.nom, projets: d.projets ?? [], dessin: modele } : null);
}

/**
 * Copie d'un lien, composée hors du fil des requêtes. `cle` : une file par compte à la création, par lien à la lecture.
 * `modele` : le dessin, ou son texte JSON. `situe` : le dessin qui dit le lieu, quand `modele` est un texte ou ne le dit plus.
 */
const composer = async (cle: string, nom: string, modele: Modele | string, droit: { readonly accordee: boolean; readonly depot: boolean; readonly projets?: readonly string[] }, situe = modele as Modele): Promise<Issue | null> =>
  lireIsole(cle, async () => ({ genre: "consultation", nom, modele: typeof modele === "string" ? modele : JSON.stringify(modele), connus: droit.accordee ? [] : await degresDuDessin(situe), ...droit }), true);

/**
 * Copie servie par un lien. Quand la position n'est plus accordée, c'est la seconde copie, tirée du dessin de l'auteur à la
 * création : la première ne dit plus lesquels de ses objets viennent du site. Sans seconde copie, rien n'est servi (`null`).
 */
async function composerServie(l: LigneLien, accordee: boolean): Promise<Issue | null> {
  const modele = l.modele as Modele, droit = { accordee, depot: false } as const;
  if (accordee || lireDossierConsultation(modele)?.position !== true) return composer(`lien:${l.jeton}`, l.nom, modele, droit);
  return l.modele_sans_position ? composer(`lien:${l.jeton}`, l.nom, l.modele_sans_position as Modele, droit, modele) : null;
}

export const sandboxConsultationsRouter = Router();
sandboxConsultationsRouter.use(requireAuth);
sandboxConsultationsRouter.use(prive);
sandboxConsultationsRouter.use(corpsPlanche());

sandboxConsultationsRouter.get("/", async (req, res) => {
  // Tous les liens actifs (bornés à LIENS_ACTIFS_MAX par la création) restent listés, donc révocables ; seuls les plus
  // anciens liens révoqués ou échus sortent de la liste.
  const r = await pool.query<LigneConsultation>(
    `SELECT * FROM (
       (SELECT ${COLONNES} FROM sandbox_consultations WHERE proprietaire_id = $1 AND ${ACTIF})
       UNION ALL
       (SELECT ${COLONNES} FROM sandbox_consultations WHERE proprietaire_id = $1 AND NOT (${ACTIF}) ORDER BY cree_le DESC LIMIT ${INACTIFS_LISTES})
     ) l ORDER BY cree_le DESC`,
    [req.user!.id],
  );
  res.json({ liens: r.rows.map(lien) });
});

sandboxConsultationsRouter.post("/", jusquAuBout(async (req, res) => {
  const { reste: b, dessin: recu } = await lireDessin(req, { genre: "consultation" });
  const invalide = (champ: string, message: string) => void res.status(400).json({ error: "invalid_input", message, champs: [champ] });
  const nom = typeof b["nom"] === "string" ? b["nom"].trim() : "";
  if (nom.length < 1 || nom.length > 120) return invalide("nom", "Nom : 1 à 120 caractères.");
  if (typeof b["mesure"] !== "boolean") return invalide("mesure", "Mesure : permise ou non.");
  const echeance = b["echeance"] ?? null;
  if (echeance !== null && (typeof echeance !== "string" || !jourValide(echeance))) return invalide("echeance", "Échéance : une date AAAA-MM-JJ, ou aucune.");
  if (recu && recu.octets > limiteDessin()) return void res.status(413).json({ error: "payload_too_large", message: "Ce dessin est trop lourd pour être partagé." });
  if (!recu) return invalide("modele", "Dessin illisible.");
  const dessin = JSON.parse(recu.texte) as Modele;
  const dossier = lireDossierConsultation(dessin), position = dossier?.position === true;
  if (dossier?.rubriques.includes("visite") && !finVisiteRecevable(echeance, jourSuisse())) return invalide("echeance", `Échéance : obligatoire avec la visite virtuelle, ${VISITE_JOURS_MAX} jours au plus.`);
  const accord = position ? await accordDePosition(req.user!.id, dossier.planche, nom, dessin) : { projets: [] };
  if ("refus" in accord) return void res.status(403).json({ error: "export-requis", motif: accord.refus, objets: accord.objets ?? [], message: REFUS_POSITION[accord.refus] });
  const actifs = await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM sandbox_consultations WHERE proprietaire_id = $1 AND ${ACTIF}`, [req.user!.id]);
  if ((actifs.rows[0]?.n ?? 0) >= LIENS_ACTIFS_MAX) return void res.status(409).json({ error: "limite", message: `${LIENS_ACTIFS_MAX} liens actifs au plus : révoquez-en un.` });
  const issue = await composer(req.user!.id, nom, recu.texte, { accordee: position, depot: true, projets: accord.projets }, dessin);
  if (issue?.etat !== "lu") return void res.status(503).json({ error: "occupe", message: "La copie n’a pas pu être préparée. Réessayez." });
  // Position incluse : une seconde copie, sans elle, est rangée pour le jour où le droit d'export manquera.
  const seconde = position && issue.reponse.ok ? await composer(req.user!.id, nom, recu.texte, { accordee: false, depot: true }, dessin) : issue;
  if (seconde?.etat !== "lu") return void res.status(503).json({ error: "occupe", message: "La copie n’a pas pu être préparée. Réessayez." });
  const lue = seconde.reponse.ok ? issue.reponse : seconde.reponse;
  if (!lue.ok && lue.motif === "illisible") return invalide("modele", "Dessin illisible.");
  if (!lue.ok && lue.motif === "visite-indisponible") return void res.status(422).json({ error: "visite", message: "Aucun local de ce dessin ne peut être visité." });
  if (!lue.ok && lue.motif === "visite-trop-grande") return void res.status(422).json({ error: "visite-taille", message: "Ce bâtiment est trop grand pour la visite virtuelle." });
  if (!lue.ok) return void res.status(422).json({ error: "position", motif: lue.motif, objets: lue.objets ?? [], message: "Ce dessin dit une position que Fadi ne sait pas retirer." });
  const jeton = randomBytes(24).toString("base64url");
  const r = await pool.query<LigneConsultation>(
    `INSERT INTO sandbox_consultations (jeton, proprietaire_id, nom, modele, mesure, echeance, modele_sans_position) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${COLONNES}`,
    [jeton, req.user!.id, nom, lue.copie, b["mesure"], echeance, position && seconde.reponse.ok ? seconde.reponse.copie : null],
  );
  res.status(201).json({ lien: lien(r.rows[0]!), pointsRetenus: lue.pointsRetenus ?? [] });
}));

sandboxConsultationsRouter.post("/:jeton/revoquer", async (req, res) => {
  const r = await pool.query<LigneConsultation>(
    `UPDATE sandbox_consultations SET revoque_le = COALESCE(revoque_le, now()) WHERE jeton = $1 AND proprietaire_id = $2 RETURNING ${COLONNES}`,
    [String(req.params["jeton"]), req.user!.id],
  );
  if (!r.rows[0]) return void res.status(404).json({ error: "not_found", message: "Lien introuvable." });
  res.json({ lien: lien(r.rows[0]) });
});

/** Route publique : un lien révoqué, échu ou inconnu répond de la même façon. */
export const consultationPubliqueRouter = Router();
consultationPubliqueRouter.use(prive);
consultationPubliqueRouter.get("/:jeton", async (req, res) => {
  const jeton = String(req.params["jeton"]);
  const indisponible = () => void res.status(404).json({ error: "indisponible", message: "Lien indisponible." });
  if (!/^[A-Za-z0-9_-]{32}$/.test(jeton)) return indisponible();
  const r = await pool.query<LigneLien & { cree_le: Date; mesure: boolean }>(
    `SELECT jeton, proprietaire_id, nom, cree_le, mesure, modele, modele_sans_position FROM sandbox_consultations
      WHERE jeton = $1 AND ${ACTIF}
        AND EXISTS (SELECT 1 FROM users u WHERE u.id = proprietaire_id AND u.status = 'active' AND u.deletion_requested_at IS NULL)`,
    [jeton],
  );
  const l = r.rows[0];
  if (!l) return indisponible();
  // Refaite à chaque lecture : un lien antérieur suit la règle du jour, et le droit d'export est relu.
  const accordee = await positionServie(l);
  const issue = await composerServie(l, accordee);
  if (issue?.etat === "indisponible") return void res.status(503).json({ error: "occupe", message: "Réessayez dans un instant." });
  if (issue?.etat !== "lu" || !issue.reponse.ok) return indisponible();
  retenirTextures(jeton, accordee, issue.reponse.copie);
  res.setHeader("X-Robots-Tag", "noindex");
  // Un relais qui comprime la réponse retire `Content-Length` : la taille est annoncée à part, pour l'écran d'attente.
  envoyerAvecDessin(res, { nom: l.nom, creeLe: l.cree_le.toISOString(), mesure: l.mesure }, "modele", Buffer.from(issue.reponse.copie), "X-Taille-Copie");
});

/** Heures légales du lieu d'une copie (EXT-287) : mêmes conditions que la rubrique « Étude d'ombres », relues à chaque appel. */
consultationPubliqueRouter.get("/:jeton/fuseau-solaire", async (req, res) => {
  const jeton = String(req.params["jeton"]), annee = req.query["annee"];
  const indisponible = () => void res.status(404).json({ error: "indisponible", message: "Lien indisponible." });
  if (!/^[A-Za-z0-9_-]{32}$/.test(jeton) || typeof annee !== "string" || !/^\d{4}$/.test(annee)) return indisponible();
  const r = await pool.query<LigneLien>(
    `SELECT jeton, proprietaire_id, nom, modele, modele_sans_position FROM sandbox_consultations
      WHERE jeton = $1
        AND revoque_le IS NULL AND (echeance IS NULL OR echeance >= (now() AT TIME ZONE 'Europe/Zurich')::date)
        AND EXISTS (SELECT 1 FROM users u WHERE u.id = proprietaire_id AND u.status = 'active' AND u.deletion_requested_at IS NULL)`,
    [jeton],
  );
  const l = r.rows[0];
  const ombres = l && ombresDuLien(l.modele as Modele), fuseau = ombres?.etat === "pret" ? ombres.emplacement.fuseau : undefined;
  if (!l || !fuseau || !(await positionServie(l))) return indisponible();
  res.setHeader("X-Robots-Tag", "noindex");
  res.json(tableFuseauSolaire(fuseau, Number(annee)));
});

/**
 * (F12, lot 5c) Une texture trop grande pour voyager dans la Planche est servie par le serveur, derrière un compte. Par
 * un lien de consultation, la personne sans compte la reçoit aussi, mais seulement si une matière du dessin figé de ce
 * lien actif l'emploie : le jeton n'ouvre aucune autre image.
 */
async function textureDuLien(jeton: string, empreinte: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(jeton) || !EMPREINTE_TEXTURE.test(empreinte)) return false;
  const r = await pool.query<LigneLien>(
    `SELECT jeton, proprietaire_id, nom, modele, modele_sans_position FROM sandbox_consultations
      WHERE jeton = $1
        AND revoque_le IS NULL AND (echeance IS NULL OR echeance >= (now() AT TIME ZONE 'Europe/Zurich')::date)
        -- même condition que ACTIF, écrite en clair (garde BD-2.5 : aucune nouvelle interpolation SQL)
        AND EXISTS (SELECT 1 FROM users u WHERE u.id = proprietaire_id AND u.status = 'active' AND u.deletion_requested_at IS NULL)
        AND jsonb_typeof(modele->'annotations'->'materiaux') = 'object'
        AND EXISTS (SELECT 1 FROM jsonb_each(modele->'annotations'->'materiaux') m WHERE m.value->'texture'->>'empreinte' = $2)`,
    [jeton, empreinte],
  );
  return !!r.rows[0] && (await texturesServies(r.rows[0])).has(empreinte);
}

/** Textures de la copie servie, gardées le temps qu'une page les demande : le dessin rangé peut en porter d'autres. */
const servies = new Map<string, Promise<ReadonlySet<string>>>();
const SERVIES_MAX = 200;
const cleServie = (jeton: string, accordee: boolean) => `${jeton}:${accordee}`;
function garderTextures(cle: string, lues: Promise<ReadonlySet<string>>): Promise<ReadonlySet<string>> {
  if (servies.size >= SERVIES_MAX) servies.delete(servies.keys().next().value!);
  servies.set(cle, lues);
  return lues;
}
const empreintesDe = (copie: string): ReadonlySet<string> =>
  new Set(Object.values((JSON.parse(copie) as Modele).annotations?.materiaux ?? {}).flatMap((m) => (m.texture ? [m.texture.empreinte] : [])));
const retenirTextures = (jeton: string, accordee: boolean, copie: string): void => {
  if (!servies.has(cleServie(jeton, accordee))) void garderTextures(cleServie(jeton, accordee), Promise.resolve(empreintesDe(copie)));
};
async function texturesServies(l: LigneLien): Promise<ReadonlySet<string>> {
  const accordee = await positionServie(l), cle = cleServie(l.jeton, accordee);
  return servies.get(cle) ?? garderTextures(cle, composerServie(l, accordee).then((i) => {
    if (i?.etat === "lu" && i.reponse.ok) return empreintesDe(i.reponse.copie);
    servies.delete(cle);
    return new Set<string>();
  }));
}

/** Le fichier sans ses métadonnées (un appareil photo y écrit la position) ; un format qui ne sait pas être nettoyé n'est pas servi. */
async function servirImage(res: Response, ligne: Awaited<ReturnType<typeof ligneOriginal>>): Promise<void> {
  if (!ligne) return textureIndisponible(res);
  let octets: Buffer;
  try {
    octets = await contenuFichier(ligne, { sha256: ligne.sha256, taille: ligne.taille });
  } catch (e) {
    if (!(e instanceof FichierCorrompu)) throw e;
    return void res.status(500).json({ error: "fichier_corrompu" });
  }
  const webp = ligne.mime === "image/webp" ? webpSansMetadonnees(octets) : null;
  const net = webp ? { mime: ligne.mime, octets: webp } : photoSansMetadonnees(octets);
  if (!net) return textureIndisponible(res);
  res.setHeader("Content-Type", net.mime);
  res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
  res.setHeader("X-Robots-Tag", "noindex");
  res.end(net.octets);
}

const textureIndisponible = (res: Response) => void res.status(404).json({ error: "indisponible", message: "Lien indisponible." });

consultationPubliqueRouter.get("/:jeton/textures/:empreinte", async (req, res) => {
  const empreinte = String(req.params["empreinte"]);
  if (!(await textureDuLien(String(req.params["jeton"]), empreinte))) return textureIndisponible(res);
  const t = await lireTextureRangee(empreinte);
  if (!t) return textureIndisponible(res);
  res.setHeader("X-Robots-Tag", "noindex");
  // Le nom du fichier déposé peut dire un lieu, et sa taille ou sa date le faire reconnaître : ils restent chez son auteur.
  const { empreinte: id, type, pixels, derives } = t;
  res.json({ texture: { empreinte: id, nom: "Texture", type, taille: null, pixels, deposeLe: null, derives } });
});

consultationPubliqueRouter.get("/:jeton/textures/:empreinte/original", async (req, res) => {
  const empreinte = String(req.params["empreinte"]);
  if (!(await textureDuLien(String(req.params["jeton"]), empreinte))) return textureIndisponible(res);
  await servirImage(res, await ligneOriginal(empreinte));
});

consultationPubliqueRouter.get("/:jeton/textures/:empreinte/derives/:fichier", async (req, res) => {
  const empreinte = String(req.params["empreinte"]);
  const m = DERIVE_TEXTURE.exec(String(req.params["fichier"]));
  if (!m || !(await textureDuLien(String(req.params["jeton"]), empreinte))) return textureIndisponible(res);
  await servirImage(res, await ligneDerive(empreinte, m[1]!, m[2]!));
});
