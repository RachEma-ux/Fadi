/**
 * Contenus du projet, montés sous `/projects/:projectId/contenus` : ouvrir depuis le projet la Planche, la carte, le site,
 * la présentation et l'étude économique qu'on y a rattachés.
 *
 *   GET    /                     → { role, membres, contenus, prives } : les contenus du compte et ceux que d'autres
 *                                  montrent ; des autres, seulement le **nombre** par genre (ni nom, ni identifiant)
 *   GET    /candidats?genre=     → { candidats } : contenus du compte pas encore rattachés à ce projet
 *   POST   /  { genre, cible }   → 204 : rattache un contenu du compte, privé tant qu'il n'est pas montré
 *   DELETE /:id                  → 204 : détache ; le contenu reste chez son auteur
 *
 * Droits : rattacher demande de pouvoir écrire dans le projet ; détacher, d'être l'auteur. L'accès support ne lit que des
 * nombres. Tout est relu à chaque appel et jamais mis en cache.
 */
import { Router, type Response } from "express";
import { projectOr404 } from "../lib/owned-project.js";
import {
  detacher, detacherSite, etudesDuProjet, GENRES_RATTACHABLES, lireFiches,
  listerLiens, nombreDeMembres, rattacher, sitesDuProjet, type FicheContenu, type GenreContenu, type GenreRattachable, type LienContenu,
} from "../lib/projet-contenus/depot.js";
import { lierSeul, lireSite, listerSites, transaction } from "../lib/sites/depot.js";

export const projetContenusRouter = Router({ mergeParams: true });
projetContenusRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

const introuvable = (res: Response) => void res.status(404).json({ error: "not_found", message: "Ce contenu n’est plus montré aux membres du projet." });
const invalide = (res: Response, champ: string) => void res.status(400).json({ error: "invalid_input", message: "Contenu à rattacher invalide.", champs: [champ] });

export interface ContenuVu {
  id: string;
  genre: GenreContenu;
  cible: string | null;
  nom: string;
  date: string | null;
  nombre: number | null;
  mien: boolean;
  montre: boolean;
  present: boolean;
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
  const [liens, sites, etudes, membres] = await Promise.all([listerLiens(projet.id), sitesDuProjet(projet.id), etudesDuProjet(projet.id), nombreDeMembres(projet.id)]);
  const fiches = await fichesDes(liens);
  const contenus: ContenuVu[] = [];
  const prives: Record<GenreContenu, number> = { planche: 0, carte: 0, site: 0, presentation: 0, etude: 0 };
  for (const l of liens) {
    const f = fiches.get(l.id);
    const mien = l.auteur === moi && !support;
    if (mien) contenus.push({ id: l.id, genre: l.genre, cible: l.cible, nom: f?.nom ?? "", date: f?.date ?? null, nombre: f?.nombre ?? null, mien, montre: l.montre, present: f?.present === true });
    else if (!f?.present) continue;
    else if (l.montre && !support) contenus.push({ id: l.id, genre: l.genre, cible: null, nom: f.nom, date: f.date, nombre: null, mien, montre: true, present: true });
    else prives[l.genre] += 1;
  }
  for (const s of sites) {
    if (s.auteur === moi && !support) contenus.push({ id: s.id, genre: "site", cible: s.id, nom: s.nom, date: null, nombre: s.altitude ? 1 : 0, mien: true, montre: false, present: true });
    else prives.site += 1;
  }
  for (const e of etudes) {
    if (e.auteur === moi && !support) contenus.push({ id: e.id, genre: "etude", cible: e.id, nom: e.nom, date: null, nombre: e.revision, mien: true, montre: false, present: true });
    else prives.etude += 1;
  }
  res.json({ role: projet.role, membres, contenus, prives });
});

const genreDe = (v: unknown): GenreRattachable | "site" | null => (v === "site" || GENRES_RATTACHABLES.includes(v as GenreRattachable) ? (v as GenreRattachable | "site") : null);

projetContenusRouter.get("/candidats", async (req, res) => {
  const projet = await projectOr404(req, res, "write");
  if (!projet) return;
  const genre = genreDe(req.query["genre"]);
  if (!genre) return invalide(res, "genre");
  const moi = req.user!.id;
  if (genre === "site") {
    const lies = new Set((await sitesDuProjet(projet.id)).filter((s) => s.auteur === moi).map((s) => s.id));
    const sites = await listerSites(moi, null);
    return void res.json({ candidats: sites.filter((s) => !lies.has(s.id)).map((s) => ({ cible: s.id, nom: s.nom, date: s.modifieLe, nombre: null })) });
  }
  const lies = new Set((await listerLiens(projet.id)).filter((l) => l.auteur === moi && l.genre === genre).map((l) => l.cible));
  const fiches = await lireFiches(genre, moi, null);
  res.json({ candidats: fiches.filter((f) => !lies.has(f.cible)).map(({ cible, nom, date, nombre }) => ({ cible, nom, date, nombre })) });
});

projetContenusRouter.post("/", async (req, res) => {
  const projet = await projectOr404(req, res, "write");
  if (!projet) return;
  const { genre: g, cible } = (req.body ?? {}) as Record<string, unknown>;
  const genre = genreDe(g);
  if (!genre) return invalide(res, "genre");
  if (typeof cible !== "string" || !cible || cible.length > 200) return invalide(res, "cible");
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
  if (!(await detacher(projet.id, req.user!.id, id)) && !(await detacherSite(projet.id, req.user!.id, id))) return introuvable(res);
  res.status(204).end();
});
