/**
 * Contenus du projet, montés sous `/projects/:projectId/contenus` : ouvrir depuis le projet la Planche, la carte, le site,
 * la présentation et l'étude économique qu'on y a rattachés.
 *
 *   GET    /                     → { role, membres, contenus, prives } : les contenus du compte et ceux que d'autres
 *                                  montrent ; des autres, seulement le **nombre** par genre (ni nom, ni identifiant)
 *   GET    /candidats?genre=     → { candidats } : contenus du compte pas encore rattachés à ce projet
 *   POST   /  { genre, cible }   → 204 : rattache un contenu du compte, privé tant qu'il n'est pas montré
 *   DELETE /:id                  → 204 : détache ; le contenu reste chez son auteur. Le propriétaire du projet détache aussi
 *                                  un contenu qu'un membre montre : l'auteur en lit la date (`detacheLe`)
 *   GET    /:id/apercu           → ce que les membres verraient, et ce qui empêche de montrer (auteur seulement)
 *   PUT    /:id/montre { montre } → 204 : montre aux membres, ou ne montre plus (auteur seulement)
 *   GET    /partage?carte= (ou jeu=, collection=) → { membres, tous, ailleurs, empechement, situees, privees, cartes } : à qui
 *                                  l'auteur partage sa carte, son jeu de contexte ou sa collection
 *   PUT    /partage/:compte { carte } → 204 : la partage, en lecture, avec un compte qui a déjà accès au projet (elle est
 *                                  rattachée au besoin). Ni invitation, ni courriel, ni lien public
 *   DELETE /partage/:compte?carte= → 204 : retire l'accès, valable dès la lecture suivante
 *
 * Lecture d'un contenu montré (tout membre du projet, ou le compte avec qui il est partagé) ; plus montré, détaché ou supprimé → 404, sans dire lequel :
 *
 *   GET    /:id/etat             → 204 tant que le contenu est montré : un onglet ouvert s'y réfère
 *   GET    /:id/planche          → { nom, version, modifieLe, modele } : copie composée sans aucune position
 *                                  (`copieSansPosition`) ; 409 `position_presente` si une position ne sait pas être retirée
 *   GET    /:id/carte            → { nom, fragment } : couches publiques et leurs versions, sans cadrage
 *   GET    /:id/jeu              → { nom, coteM, couches, privees, fragment } : couches publiques d'un jeu de contexte, sans centre
 *   GET    /:id/collection       → { nom, cartes, autres }, sans la description : seules les cartes ouvertes à ce compte dans ce
 *                                  projet sont nommées, chacune avec son propre accès ; les autres sont comptées
 *   GET    /:id/presentation     → { nom, creeLe, publication } : copie sans position (`presentationSansPosition`) ; 409 idem
 *
 * Tout nom ou texte servi à un membre est contrôlé au moment de la lecture, jamais seulement au moment de montrer.
 *
 * Droits : rattacher et montrer demandent de pouvoir écrire dans le projet ; cacher, d'être l'auteur. L'accès
 * support ne lit que des nombres. Tout est relu à chaque appel et jamais mis en cache : « Ne plus montrer » et
 * « Détacher » valent dès la lecture suivante.
 */
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { masquer, texteSitue, type CopieRefusee, type LieuConnu, type MotifPosition, type ObjetSitue } from "@parcours/sandbox-planche-model";
import { degresDuLieuMontre } from "../lib/position-projet.js";
import { projectOr404, type AccessibleProject } from "../lib/owned-project.js";
import { composerCarteMembre, couchesCitees } from "../lib/projet-contenus/carte-membre.js";
import {
  couchesPubliques, GENRES_NOMMES, lireCollectionDe, lireJeuDe, detacher, detacherParProprietaire, detacherSite, etudesDuProjet, GENRES_RATTACHABLES, lireComposition, lireFiches, lireLien, lirePlanche,
  lireMonLien, listerLiens, membresDuPartage, montrer, nombreDeMembres, partagerAvec, partagesAilleurs, rattacher, retirerAcces, sitesDuProjet, type FicheContenu, type GenreContenu, type GenreLie, type LienContenu,
} from "../lib/projet-contenus/depot.js";
import { composerJeuMembre } from "../lib/projet-contenus/jeu-membre.js";
import { lireIsole, type ContenuALire, type Issue } from "../lib/projet-contenus/lecture-isolee.js";
import { lierSeul, lireSite, listerSites, transaction } from "../lib/sites/depot.js";
import { lirePublicationActive } from "./sandbox-presentations.js";

export const projetContenusRouter = Router({ mergeParams: true });
projetContenusRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

/** Ouvert au compte qui lit : montré à tous les membres, ou partagé avec lui. */
const ouvertA = (l: LienContenu) => l.montre || l.partage;
const introuvable = (res: Response) => void res.status(404).json({ error: "not_found", message: "Ce contenu n’est plus montré aux membres du projet." });
const nomme = (g: GenreLie) => (GENRES_NOMMES as readonly string[]).includes(g);
const invalide = (res: Response, champ: string) => void res.status(400).json({ error: "invalid_input", message: "Contenu à rattacher invalide.", champs: [champ] });

/** `en-cours` : pas encore vérifié ; `trop-long` : vérification arrêtée. Le contenu n'est pas servi, et la liste le redemande. */
type Motif = MotifPosition | "en-cours" | "trop-long";
const MESSAGES_POSITION: Record<Motif, string> = {
  "trop-long": "La vérification de ce contenu a pris trop de temps. Réessayez plus tard.",
  "en-cours": "Vérification en cours. Réessayez dans un instant.",
  illisible: "Ce contenu ne peut pas être relu.",
  "a-republier": "Cette présentation a été publiée avant que Fadi sache en retirer le terrain et la parcelle. Publiez-la de nouveau pour la montrer.",
  "geometrie-projetee": "Le dessin est tracé en coordonnées géographiques ou projetées : sa position ne peut pas être retirée.",
  "texte-coordonnees": "Un nom ou un texte contient des coordonnées, un système de repérage, ou deux nombres à virgule sans unité qui pourraient situer le terrain.",
  "visite-indisponible": "Aucun local de ce dessin ne peut être visité.",
  "visite-trop-grande": "Ce bâtiment est trop grand pour la visite virtuelle.",
  "image-illisible": "Une image du dessin ne peut pas être débarrassée de ses métadonnées.",
};
const refusPosition = (motif: Motif) => ({ motif, message: MESSAGES_POSITION[motif] });
/** Objets nommés à l'auteur ; au-delà, seul leur nombre est donné. */
const OBJETS_NOMMES = 5;
const objetsACorriger = (objets: readonly ObjetSitue[] = []) => ({ objets: objets.slice(0, OBJETS_NOMMES), autres: Math.max(0, objets.length - OBJETS_NOMMES) });

/** `objets` et `autres` : ce que l'auteur doit corriger ; absents pour un autre membre. */
interface Refus { motif: Motif; message: string; objets?: readonly ObjetSitue[]; autres?: number }

/** Refus servi à un membre : le motif seul, jamais l'objet en cause. */
const refuser = (res: Response, motif: Motif) => void res.status(409).json({ error: "position_presente", ...refusPosition(motif) });

export interface ContenuVu {
  id: string;
  genre: GenreContenu;
  cible: string | null;
  nom: string;
  date: string | null;
  nombre: number | null;
  mien: boolean;
  /** Nom affiché de l'auteur d'un contenu montré par un autre ; vide s'il n'en a pas déclaré. */
  auteur: string;
  montre: boolean;
  /** Personnes avec qui l'auteur le partage nommément ; 0 pour un contenu d'un autre. */
  partages: number;
  present: boolean;
  /** Détaché par le propriétaire du projet, à cette date ; dit à l'auteur seulement. */
  detacheLe: string | null;
  /** Montré mais non ouvrable : une position ne sait pas être retirée. Le motif ne répète pas la donnée. */
  refus: Refus | null;
}

/**
 * Verdicts déjà rendus : le contenu entier n'est relu que s'il a changé (sa date fait partie de la clé). Une lecture
 * interrompue vaut refus, retenu dix minutes : la machine était peut-être chargée.
 */
interface Verdict { readonly refus: Omit<CopieRefusee, "motif"> & { readonly motif: Motif } | null; readonly sonsRetires: readonly string[]; readonly facesRetirees: number }
const verdicts = new Map<string, { readonly verdict: Verdict; readonly jusqua: number }>();
const enCours = new Map<string, Promise<Verdict>>();
const MONTRABLE: Verdict = { refus: null, sonsRetires: [], facesRetirees: 0 };
const MOTIFS_ARRET = { interrompue: "trop-long", indisponible: "en-cours" } as const;
const EN_COURS: Verdict = { refus: { ok: false, motif: "en-cours" }, sonsRetires: [], facesRetirees: 0 };
const VERDICTS_GARDES = 500, OUBLI_MS = 10 * 60_000;
/** Temps qu'une liste donne à l'ensemble de ses contenus pas encore vérifiés ; ce qui reste se vérifie sans elle. */
const BUDGET_LISTE_MS = 3_000;
/** Temps donné à l'auteur ou au lecteur d'un seul contenu : une lecture entière, et son tour d'attente. */
const BUDGET_CONTENU_MS = 20_000;

/** Contenu d'un auteur dans un projet, lié ou seulement à examiner. */
type ContenuVise = Pick<LienContenu, "projet" | "auteur" | "genre" | "cible">;
/** Une Planche est relue avec le lieu du projet où elle est montrée : le verdict suit l'un et l'autre. */
const lieuDe = (l: ContenuVise): Promise<LieuConnu> => (l.genre === "planche" ? degresDuLieuMontre(l.auteur, l.projet, l.cible) : Promise.resolve(null));
const cleDe = (l: ContenuVise, f: Pick<FicheContenu, "date" | "nom">, connus: LieuConnu) => [l.genre, l.auteur, l.cible, f.date, f.nom, JSON.stringify(connus)].join("|");
function retenir(cle: string, issue: Issue | null): Verdict {
  if (!issue) return MONTRABLE;
  if (issue.etat === "indisponible") return EN_COURS;
  const verdict: Verdict = issue.etat !== "lu" ? { ...MONTRABLE, refus: { ok: false, motif: "trop-long" } }
    : issue.reponse.ok ? { refus: null, sonsRetires: issue.reponse.sonsRetires, facesRetirees: issue.reponse.facesRetirees } : { ...MONTRABLE, refus: issue.reponse };
  if (verdicts.size >= VERDICTS_GARDES) verdicts.delete(verdicts.keys().next().value!);
  verdicts.set(cle, { verdict, jusqua: issue.etat === "lu" ? Infinity : Date.now() + OUBLI_MS });
  return verdict;
}
function verdictConnu(cle: string): Verdict | null {
  const v = verdicts.get(cle);
  if (!v || v.jusqua > Date.now()) return v?.verdict ?? null;
  verdicts.delete(cle);
  return null;
}
async function contenuDe(l: ContenuVise, connus: LieuConnu): Promise<ContenuALire | null> {
  if (l.genre === "planche") {
    const p = await lirePlanche(l.auteur, l.cible);
    return p && { genre: "planche", nom: p.nom, modele: p.modele, connus };
  }
  const publication = await lirePublicationActive(l.auteur, l.cible);
  return publication && { genre: "presentation", publication };
}
/** `p`, ou `defaut` au bout de `ms` ; `p` continue. */
async function auPlus<T>(p: Promise<T>, ms: number, defaut: T): Promise<T> {
  let minuterie: NodeJS.Timeout | undefined;
  const fin = new Promise<T>((r) => { minuterie = setTimeout(() => r(defaut), Math.max(0, ms)); });
  try {
    return await Promise.race([p, fin]);
  } finally {
    clearTimeout(minuterie);
  }
}

/** Ce qui empêche de servir un contenu aux membres, ou ce qui en est laissé de côté, relu sur sa version actuelle. */
async function verdictDe(compte: string, l: ContenuVise, f: FicheContenu, budget: number): Promise<Verdict> {
  if (l.genre === "carte") return texteSitue(f.nom) ? { ...MONTRABLE, refus: { ok: false, motif: "texte-coordonnees", objets: [{ genre: "carte", texte: masquer(f.nom) }] } } : MONTRABLE;
  if (l.genre === "jeu" || l.genre === "collection") {
    return texteSitue(f.nom) ? { ...MONTRABLE, refus: { ok: false, motif: "texte-coordonnees", objets: [{ genre: "texte", texte: masquer(f.nom) }] } } : MONTRABLE;
  }
  const connus = await lieuDe(l), cle = cleDe(l, f, connus), connu = verdictConnu(cle);
  if (connu) return connu;
  // Une lecture par compte : l'attente d'un membre ne dépend jamais de celle d'un autre.
  const demande = `${compte}|${cle}`;
  let lecture = enCours.get(demande);
  if (!lecture) {
    lecture = lireIsole(compte, () => contenuDe(l, connus), false).then((i) => retenir(cle, i)).finally(() => enCours.delete(demande));
    enCours.set(demande, lecture);
  }
  return auPlus(lecture, budget, EN_COURS);
}

interface Ouverture { readonly issue: Issue | null; readonly nom: string; readonly date: string; readonly version?: number }
const ouvertures = new Map<string, Promise<Ouverture>>();
/** Copie montrable d'un contenu : chargé à son tour seulement, et une seule lecture à la fois par compte et par contenu. */
function ouvrir(compte: string, l: LienContenu): Promise<Ouverture> {
  const cle = `${compte}|${l.id}`, deja = ouvertures.get(cle);
  if (deja) return deja;
  let fiche: Omit<Ouverture, "issue"> = { nom: "", date: "" }, connus: LieuConnu = null;
  const charger = async (): Promise<ContenuALire | null> => {
    if (l.genre === "planche") {
      const p = await lirePlanche(l.auteur, l.cible);
      if (!p) return null;
      fiche = { nom: p.nom, date: p.modifieLe.toISOString(), version: p.version };
      connus = await lieuDe(l);
      return { genre: "planche", nom: p.nom, modele: p.modele, connus };
    }
    const publication = await lirePublicationActive(l.auteur, l.cible);
    if (!publication) return null;
    fiche = { nom: publication.nom, date: publication.creeLe };
    return { genre: "presentation", publication };
  };
  const lecture = lireIsole(compte, charger, true).then((issue) => {
    if (fiche.date) retenir(cleDe(l, fiche, connus), issue);
    return { issue, ...fiche };
  }).finally(() => ouvertures.delete(cle));
  ouvertures.set(cle, lecture);
  return lecture;
}
/** Répond la copie, écrite telle que le travailleur l'a composée sous `champ`, ou le refus. */
async function servirCopie(req: Request, res: Response, l: LienContenu, champ: string, entete: (o: Ouverture) => Record<string, unknown>): Promise<void> {
  const [f] = await lireFiches(l.genre, l.auteur, [l.cible]);
  if (!f?.present) return introuvable(res);
  const connu = verdictConnu(cleDe(l, f, await lieuDe(l)))?.refus;
  if (connu) return refuser(res, connu.motif);
  const o = await auPlus(ouvrir(req.user!.id, l), BUDGET_CONTENU_MS, { issue: { etat: "indisponible" }, nom: "", date: "" });
  if (!o.issue) return introuvable(res);
  if (o.issue.etat !== "lu") return refuser(res, MOTIFS_ARRET[o.issue.etat]);
  if (!o.issue.reponse.ok) return refuser(res, o.issue.reponse.motif);
  res.type("json").send(`${JSON.stringify(entete(o)).slice(0, -1)},"${champ}":${o.issue.reponse.copie}}`);
}

async function refusDe(compte: string, l: LienContenu, f: FicheContenu | undefined, mien: boolean, echeance: number): Promise<Refus | null> {
  const v = (ouvertA(l) || l.partages > 0) && f?.present ? (await verdictDe(compte, l, f, echeance - Date.now())).refus : null;
  return v && { ...refusPosition(v.motif), ...(mien ? objetsACorriger(v.objets) : {}) };
}

/** Fiches des contenus liés, lues chez leur auteur ; une requête par auteur et par genre. */
async function fichesDes(liens: readonly LienContenu[]): Promise<Map<string, FicheContenu>> {
  const groupes = new Map<string, LienContenu[]>();
  for (const l of liens) groupes.set(`${l.genre}|${l.auteur}`, [...(groupes.get(`${l.genre}|${l.auteur}`) ?? []), l]);
  const fiches = new Map<string, FicheContenu>();
  for (const g of groupes.values()) {
    const lues = new Map((await lireFiches(g[0]!.genre, g[0]!.auteur, g.map((l) => l.cible))).map((f) => [f.cible, f]));
    for (const l of g) {
      const f = lues.get(l.cible);
      if (f) fiches.set(l.id, f);
    }
  }
  return fiches;
}

projetContenusRouter.get("/", async (req, res) => {
  const projet = await projectOr404(req, res, "read");
  if (!projet) return;
  const moi = req.user!.id;
  const support = projet.role === "support";
  const [liens, sites, etudes, membres] = await Promise.all([listerLiens(projet.id, req.user!.id), sitesDuProjet(projet.id), etudesDuProjet(projet.id), nombreDeMembres(projet.id)]);
  const fiches = await fichesDes(liens);
  const contenus: ContenuVu[] = [];
  // Toutes les vérifications partent ensemble et partagent une échéance : un contenu lent ne retarde ni ne cache les autres.
  const echeance = Date.now() + BUDGET_LISTE_MS;
  const refus = new Map(await Promise.all(liens.map(async (l) => [l.id, support || (l.detacheLe && l.auteur !== moi) ? null : await refusDe(moi, l, fiches.get(l.id), l.auteur === moi, echeance)] as const)));
  const prives: Record<GenreContenu, number> = { planche: 0, carte: 0, site: 0, presentation: 0, etude: 0, jeu: 0, collection: 0 };
  for (const l of liens) {
    const f = fiches.get(l.id);
    const mien = l.auteur === moi && !support;
    if (l.detacheLe && !mien) continue;
    if (mien) contenus.push({ id: l.id, genre: l.genre, cible: l.cible, nom: f?.nom ?? "", date: f?.date ?? null, nombre: f?.nombre ?? null, mien, auteur: "", montre: l.montre, partages: l.partages, present: f?.present === true, detacheLe: l.detacheLe?.toISOString() ?? null, refus: refus.get(l.id) ?? null });
    else if (!f?.present) continue;
    else if (ouvertA(l) && !support) contenus.push({ id: l.id, genre: l.genre, cible: null, nom: texteSitue(f.nom) ? "" : f.nom, date: f.date, nombre: null, mien, auteur: texteSitue(l.auteurNom) ? "" : l.auteurNom, montre: true, partages: 0, present: true, detacheLe: null, refus: refus.get(l.id) ?? null });
    else prives[l.genre] += 1;
  }
  for (const s of sites) {
    if (s.auteur === moi && !support) contenus.push({ id: s.id, genre: "site", cible: s.id, nom: s.nom, date: null, nombre: s.altitude ? 1 : 0, mien: true, auteur: "", montre: false, partages: 0, present: true, detacheLe: null, refus: null });
    else prives.site += 1;
  }
  for (const e of etudes) {
    if (e.auteur === moi && !support) contenus.push({ id: e.id, genre: "etude", cible: e.id, nom: e.nom, date: null, nombre: e.revision, mien: true, auteur: "", montre: false, partages: 0, present: true, detacheLe: null, refus: null });
    else prives.etude += 1;
  }
  res.json({ role: projet.role, membres, contenus, prives });
});

const genre = z.enum([...GENRES_RATTACHABLES, "site"]);
const candidatsDemandes = z.strictObject({ genre });
const aRattacher = z.strictObject({ genre, cible: z.string().min(1).max(200) });
const aMontrer = z.strictObject({ montre: z.boolean() });

projetContenusRouter.get("/candidats", async (req, res) => {
  const projet = await projectOr404(req, res, "write");
  if (!projet) return;
  const demande = candidatsDemandes.safeParse(req.query);
  if (!demande.success) return invalide(res, "genre");
  const { genre } = demande.data;
  const moi = req.user!.id;
  if (genre === "site") {
    const lies = new Set((await sitesDuProjet(projet.id)).filter((s) => s.auteur === moi).map((s) => s.id));
    const sites = await listerSites(moi, null);
    return void res.json({ candidats: sites.filter((s) => !lies.has(s.id)).map((s) => ({ cible: s.id, nom: s.nom, date: s.modifieLe, nombre: null })) });
  }
  const lies = new Set((await listerLiens(projet.id, req.user!.id)).filter((l) => l.auteur === moi && l.genre === genre && !l.detacheLe).map((l) => l.cible));
  const fiches = await lireFiches(genre, moi, null);
  res.json({ candidats: fiches.filter((f) => !lies.has(f.cible)).map(({ cible, nom, date, nombre }) => ({ cible, nom, date, nombre })) });
});

projetContenusRouter.post("/", async (req, res) => {
  const projet = await projectOr404(req, res, "write");
  if (!projet) return;
  const demande = aRattacher.safeParse(req.body);
  if (!demande.success) return invalide(res, String(demande.error.issues[0]?.path[0] ?? "genre"));
  const { genre, cible } = demande.data;
  const moi = req.user!.id;
  if (genre === "site") {
    if (!(await lireSite(moi, cible))) return invalide(res, "cible");
    await transaction((tx) => lierSeul(moi, cible, { genre: "projet", cible: projet.id }, tx));
  } else {
    if (!(await lireFiches(genre, moi, [cible]))[0]?.present) return invalide(res, "cible");
    await rattacher(projet.id, moi, genre, cible);
  }
  res.status(204).end();
});

projetContenusRouter.delete("/:id", async (req, res) => {
  const projet = await projectOr404(req, res, "read");
  if (!projet) return;
  const id = req.params["id"]!;
  const moi = req.user!.id;
  const l = await lireLien(projet.id, id, moi);
  // Un contenu privé d'un membre reste introuvable, pour le propriétaire du projet aussi.
  if (l && l.auteur !== moi && ouvertA(l) && projet.role === "proprietaire") await detacherParProprietaire(projet.id, id);
  else if (l?.detacheLe && l.auteur !== moi && projet.role === "proprietaire") return void res.status(204).end();
  else if (!(await detacher(projet.id, moi, id)) && !(await detacherSite(projet.id, moi, id))) return introuvable(res);
  res.status(204).end();
});

/** Le lien, s'il est au compte ; 404 sinon : l'existence d'un contenu d'un autre n'est pas révélée. */
async function monLien(req: Request, res: Response, projet: AccessibleProject): Promise<LienContenu | null> {
  const l = await lireLien(projet.id, (req.params as Record<string, string>)["id"]!, req.user!.id);
  if (l && l.auteur === req.user!.id && !l.detacheLe && projet.role !== "support") return l;
  introuvable(res);
  return null;
}

async function carteMembre(l: Pick<LienContenu, "auteur" | "cible">) {
  const c = await lireComposition(l.auteur, l.cible);
  if (!c) return null;
  const carte = composerCarteMembre(c.composition, await couchesPubliques(couchesCitees(c.composition)));
  return carte && { nom: c.nom, ...carte };
}

type Empechement = { code: "absent" | "position" | "sans-couche"; message: string; objets?: readonly ObjetSitue[]; autres?: number };
/** Ce qui empêche l'auteur de montrer, et ce que la copie laisse de côté : des sons, des faces mêlées au terrain. */
async function examiner(l: ContenuVise): Promise<{ empechement: Empechement | null; sonsRetires: readonly string[]; facesRetirees: number }> {
  const [f] = await lireFiches(l.genre, l.auteur, [l.cible]);
  if (!f?.present) return { empechement: { code: "absent", message: "Ce contenu n’est plus disponible." }, sonsRetires: [], facesRetirees: 0 };
  const { refus: v, sonsRetires, facesRetirees } = await verdictDe(l.auteur, l, f, BUDGET_CONTENU_MS);
  const empechement = (e: Empechement | null) => ({ empechement: e, sonsRetires, facesRetirees });
  if (v) return empechement({ code: "position", message: MESSAGES_POSITION[v.motif], ...objetsACorriger(v.objets) });
  if (l.genre === "carte" && !(await carteMembre(l))?.fragment) return empechement({ code: "sans-couche", message: "Cette carte n’a aucune couche publique : les membres n’y verraient rien." });
  if (l.genre === "jeu" && !(await jeuMembre(l))?.couches.length) return empechement({ code: "sans-couche", message: "Ce jeu n’a aucune couche publique : la personne n’y verrait rien." });
  return empechement(null);
}

async function jeuMembre(l: Pick<LienContenu, "auteur" | "cible">) {
  const j = await lireJeuDe(l.auteur, l.cible);
  return j && { nom: j.nom, coteM: j.coteM, ...composerJeuMembre(j.couches, await couchesPubliques(j.couches.map((c) => c.couche))) };
}

const identifiant = z.string().min(1).max(200);
const contenuDemande = z.union([z.strictObject({ carte: identifiant }), z.strictObject({ jeu: identifiant }), z.strictObject({ collection: identifiant })]);
type Partageable = "carte" | "jeu" | "collection";
const PAS_AU_COMPTE: Record<Partageable, string> = {
  carte: "Cette carte n’est pas enregistrée dans vos cartes.", jeu: "Ce jeu de contexte n’est pas enregistré dans vos jeux.", collection: "Cette collection n’est pas enregistrée dans vos collections.",
};
/** Le contenu à partager, s'il est au compte ; 404 sinon, sans dire s'il existe chez un autre. */
async function monContenu(req: Request, res: Response, projet: AccessibleProject, source: unknown): Promise<{ readonly projet: string; readonly auteur: string; readonly genre: Partageable; readonly cible: string } | null> {
  const demande = contenuDemande.safeParse(source);
  if (!demande.success) return void invalide(res, "carte"), null;
  const [genre, cible] = Object.entries(demande.data)[0] as [Partageable, string];
  const auteur = req.user!.id;
  if (projet.role !== "support" && (await lireFiches(genre, auteur, [cible])).length) return { projet: projet.id, auteur, genre, cible };
  return void res.status(404).json({ error: "not_found", message: PAS_AU_COMPTE[genre] }), null;
}

/** Cartes d'une collection, chacune avec son lien dans ce projet ; `null` : pas rattachée à ce projet. */
async function cartesLiees(projet: string, lecteur: string, l: Pick<LienContenu, "auteur" | "cible">) {
  const [c, liens] = await Promise.all([lireCollectionDe(l.auteur, l.cible), listerLiens(projet, lecteur)]);
  const parCarte = new Map(liens.filter((x) => x.genre === "carte" && x.auteur === l.auteur && !x.detacheLe).map((x) => [x.cible, x]));
  return c && { ...c, cartes: c.cartes.map((k) => ({ ...k, lien: parCarte.get(k.cible) ?? null })) };
}

projetContenusRouter.get("/partage", async (req, res) => {
  const projet = await projectOr404(req, res, "read");
  const c = projet && (await monContenu(req, res, projet, req.query));
  if (!c) return;
  const lien = await lireMonLien(projet.id, c.auteur, c.genre, c.cible);
  const [membres, ailleurs, compose, { empechement }] = await Promise.all([
    membresDuPartage(projet.id, c.auteur, lien?.id ?? null), partagesAilleurs(projet.id, c.auteur, c.genre, c.cible), c.genre === "carte" ? carteMembre(c) : c.genre === "jeu" ? jeuMembre(c) : null, examiner(c)]);
  res.json({
    membres: membres.map((m) => ({ compte: m.compte, nom: m.nom, role: m.role, accordeLe: m.accordeLe?.toISOString() ?? null })),
    tous: lien?.montre === true, ailleurs, empechement, situees: compose?.situees ?? [], privees: compose?.privees ?? 0,
    // Une collection n'ouvre aucune carte : l'auteur lit lesquelles sont déjà partagées dans ce projet.
    ...(c.genre === "collection" ? { cartes: (await cartesLiees(projet.id, c.auteur, c))?.cartes.map((k) => ({ nom: k.nom, tous: k.lien?.montre === true, partages: k.lien?.partages ?? 0 })) ?? [] } : {}),
  });
});

projetContenusRouter.put("/partage/:compte", async (req, res) => {
  const projet = await projectOr404(req, res, "write");
  const c = projet && (await monContenu(req, res, projet, req.body));
  if (!c) return;
  const { empechement } = await examiner(c);
  if (empechement) return void res.status(409).json({ error: "non_montrable", ...empechement });
  if (!(await partagerAvec(projet.id, c.auteur, c.genre, c.cible, req.params["compte"]!))) {
    return void res.status(409).json({ error: "hors_projet", message: "Cette personne n’a pas accès au projet : un contenu ne se partage qu’avec ses membres." });
  }
  res.status(204).end();
});

// Retirer reste possible à qui a perdu le droit d'écrire, ou pendant une édition réservée par un autre.
projetContenusRouter.delete("/partage/:compte", async (req, res) => {
  const projet = await projectOr404(req, res, "read");
  const c = projet && (await monContenu(req, res, projet, req.query));
  if (!c) return;
  await retirerAcces(projet.id, c.auteur, c.genre, c.cible, req.params["compte"]!);
  res.status(204).end();
});

projetContenusRouter.get("/:id/apercu", async (req, res) => {
  const projet = await projectOr404(req, res, "write");
  const l = projet && (await monLien(req, res, projet));
  if (!l) return;
  const carte = l.genre === "carte" ? await carteMembre(l) : null;
  res.json({ ...(await examiner(l)), situees: carte?.situees ?? [], privees: carte?.privees ?? 0 });
});

projetContenusRouter.put("/:id/montre", async (req, res) => {
  const demande = aMontrer.safeParse(req.body);
  if (!demande.success) return void res.status(400).json({ error: "invalid_input", message: "Montrer : oui ou non.", champs: ["montre"] });
  const oui = demande.data.montre;
  // Cacher reste possible à qui a perdu le droit d'écrire, ou pendant une édition réservée par un autre.
  const projet = await projectOr404(req, res, oui ? "write" : "read");
  const l = projet && (await monLien(req, res, projet));
  if (!l) return;
  if (oui && nomme(l.genre)) return void res.status(409).json({ error: "non_montrable", code: "nomme", message: "Ce contenu se partage avec des membres choisis, depuis GeoData." });
  const refus = oui ? (await examiner(l)).empechement : null;
  if (refus) return void res.status(409).json({ error: "non_montrable", ...refus });
  await montrer(projet.id, l.auteur, l.id, oui);
  res.status(204).end();
});

/** Contenu montré à tous, ou partagé avec ce compte, et pour son auteur ; jamais pour l'accès support. */
async function lienMontre(req: Request, res: Response, genre?: GenreLie): Promise<LienContenu | null> {
  const projet = await projectOr404(req, res, "read");
  if (!projet) return null;
  const l = await lireLien(projet.id, (req.params as Record<string, string>)["id"]!, req.user!.id);
  // Un jeu ou une collection s'ouvre aussi à son auteur, comme une carte partagée à des personnes choisies : il y lit ce qu'elles lisent.
  if (l && (ouvertA(l) || ((nomme(l.genre) || (l.genre === "carte" && l.partages > 0)) && l.auteur === req.user!.id && !l.detacheLe)) && projet.role !== "support" && (!genre || l.genre === genre)) return l;
  introuvable(res);
  return null;
}

projetContenusRouter.get("/:id/etat", async (req, res) => {
  const l = await lienMontre(req, res);
  if (!l) return;
  if (!(await lireFiches(l.genre, l.auteur, [l.cible]))[0]?.present) return introuvable(res);
  res.status(204).end();
});

projetContenusRouter.get("/:id/planche", async (req, res) => {
  const l = await lienMontre(req, res, "planche");
  if (!l) return;
  await servirCopie(req, res, l, "modele", (o) => ({ nom: o.nom, version: o.version, modifieLe: o.date }));
});

projetContenusRouter.get("/:id/carte", async (req, res) => {
  const l = await lienMontre(req, res, "carte");
  if (!l) return;
  const c = await carteMembre(l);
  if (!c || c.fragment === null) return introuvable(res);
  if (texteSitue(c.nom)) return refuser(res, "texte-coordonnees");
  res.json({ nom: c.nom, fragment: c.fragment });
});

projetContenusRouter.get("/:id/jeu", async (req, res) => {
  const l = await lienMontre(req, res, "jeu");
  if (!l) return;
  const j = await jeuMembre(l);
  if (!j) return introuvable(res);
  if (texteSitue(j.nom)) return refuser(res, "texte-coordonnees");
  res.json({ nom: j.nom, coteM: j.coteM, couches: j.couches, privees: j.privees, fragment: j.fragment });
});

projetContenusRouter.get("/:id/collection", async (req, res) => {
  const l = await lienMontre(req, res, "collection");
  if (!l) return;
  const c = await cartesLiees(l.projet, req.user!.id, l);
  if (!c) return introuvable(res);
  if (texteSitue(c.nom)) return refuser(res, "texte-coordonnees");
  const mien = l.auteur === req.user!.id;
  // Pour l'auteur, une carte est « ouverte » si quelqu'un la lit dans ce projet ; pour un membre, s'il la lit lui-même.
  const ouvertes = c.cartes.filter((k) => k.lien && (mien ? k.lien.montre || k.lien.partages > 0 : ouvertA(k.lien)) && !texteSitue(k.nom));
  res.json({ nom: c.nom, cartes: ouvertes.map((k) => ({ id: k.lien!.id, nom: k.nom })), autres: c.cartes.length - ouvertes.length });
});

projetContenusRouter.get("/:id/presentation", async (req, res) => {
  const l = await lienMontre(req, res, "presentation");
  if (!l) return;
  await servirCopie(req, res, l, "publication", (o) => ({ nom: o.nom, creeLe: o.date }));
});
