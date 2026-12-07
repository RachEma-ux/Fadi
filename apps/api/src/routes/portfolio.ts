import { Router, type Request, type Response } from "express";
import { z } from "zod";
import type { VuePortfolio } from "@parcours/domain-model";
import { db } from "../db/client.js";
import { accessAllows, estReferenceProtegee, loadProjectAccess, projectAccessRefusal, type AccessibleProject, type ProjectNeed } from "../lib/owned-project.js";
import { enregistrerVersionPortfolio, lireVersionPortfolio, MAX_ENTREES_PORTFOLIO, stockagePortfolioDisponible, validationsPortfolio, versionsPortfolio } from "../lib/portfolio-projet.js";
import { lockProject, type Tx } from "../lib/step-rows.js";
import { autoritePortfolioNonQualifiee, type AutoritePortfolio } from "../lib/transmission-studio-parcours.js";
import { requireAuth } from "../middleware/require-auth.js";

const identifiant = z.string().min(1).max(240).regex(/^[a-zA-Z0-9_.:-]+$/);
const numero = z.number().int().min(1).max(2147483647);
const proposition = z.strictObject({
  demande: z.string().uuid(), parent: numero.nullable(),
  sources: z.array(z.strictObject({ famille: z.enum(["k4", "k5"]), decision: identifiant, sha256: z.string().regex(/^[a-f0-9]{64}$/) })).min(1).max(MAX_ENTREES_PORTFOLIO),
});
function contexte(projet: AccessibleProject, req: Request) {
  return { dossier: projet.id, projetStudio: projet.id, utilisateur: req.user!.id };
}
type Reponse = { statut: number; corps: unknown };
const ok = (corps: unknown): Reponse => ({ statut: 200, corps });
const erreur = (statut: number, code: string): Reponse => ({ statut, corps: { error: code } });
const urlNumero = (s: unknown) => typeof s === "string" && /^[1-9][0-9]{0,9}$/.test(s) ? numero.safeParse(Number(s)) : { success: false as const };
function repondre(res: Response, r: Reponse) { res.status(r.statut).json(r.corps); }

async function sousDroits(tx: Tx, req: Request, besoin: ProjectNeed): Promise<AccessibleProject | Reponse> {
  const dossier = req.params["projectId"] as string;
  const id = req.user!.id;
  const acces = await loadProjectAccess(dossier, id, tx);
  if (!acces || acces.role === "support") return erreur(404, "not_found");
  const refus = projectAccessRefusal(acces, id, besoin);
  return refus ? { statut: refus.status, corps: { error: refus.body["error"] } } : acces;
}
const lecture = (req: Request, f: (tx: Tx, projet: AccessibleProject) => Promise<Reponse>) => db.transaction(async (tx) => {
  const droits = await sousDroits(tx, req, "read");
  return "statut" in droits ? droits : f(tx, droits);
}, { isolationLevel: "repeatable read", accessMode: "read only" });
function retryPossible(e: unknown): boolean {
  for (let err = e; err && typeof err === "object"; err = (err as { cause?: unknown }).cause) {
    if ("code" in err && err.code === "40001") return true;
    if ("code" in err && err.code === "23505" && "constraint" in err &&
        (err.constraint === "portfolio_projet_versions_dossier_version_uq" || err.constraint === "portfolio_projet_versions_dossier_demande_uq")) return true;
  }
  return false;
}

/** Pas de montage public. L'adaptateur qualifié (non fourni par le navigateur) peut être absent. */
export function creerPortfolioRouter(autorite: AutoritePortfolio | null) {
  const router = Router({ mergeParams: true });
  router.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    res.vary("Cookie");
    next();
  }, requireAuth);
  router.get("/", async (req, res) => repondre(res, await lecture(req, async (tx, projet) => {
    const stockage = !estReferenceProtegee(projet) && await stockagePortfolioDisponible(tx);
    const versions = stockage ? await versionsPortfolio(tx, projet.id) : [];
    const qualifie = stockage && !!autorite?.familles.length;
    return ok({
      etat: qualifie ? "disponible" : "non-evalue", versions, tete: versions[0]?.version ?? null,
      peutEnregistrer: qualifie && accessAllows(projet, "modify") && projectAccessRefusal(projet, req.user!.id, "modify") === null,
    } satisfies VuePortfolio);
  })));
  router.get("/validations", async (req, res) => repondre(res, await lecture(req, async (tx, projet) => {
    if (!autorite?.familles.length || estReferenceProtegee(projet) || !await stockagePortfolioDisponible(tx)) return ok({ etat: "non-evalue", elements: [] });
    return ok({ etat: "disponible", elements: await validationsPortfolio(tx, autorite, contexte(projet, req)) });
  })));
  router.get("/versions/:numero", async (req, res) => repondre(res, await lecture(req, async (tx, projet) => {
    const n = urlNumero(req.params["numero"]);
    if (!n.success || estReferenceProtegee(projet) || !await stockagePortfolioDisponible(tx)) return erreur(404, "not_found");
    const version = await lireVersionPortfolio(tx, autorite, contexte(projet, req), n.data);
    return version ? ok(version) : erreur(404, "not_found");
  })));
  router.post("/versions", async (req, res) => {
    const p = proposition.safeParse(req.body);
    if (!p.success) return repondre(res, erreur(400, "invalid_input"));
    // Pas de réponse envoyée dans la transaction ; rejouer une sérialisation sans perdre l'identité de demande.
    for (let n = 0; n < 3; n++) {
      try {
        const r = await db.transaction(async (tx): Promise<Reponse> => {
          // Ne pas verrouiller un dossier qu'un appelant ne peut voir. Puis relire les droits sous le verrou.
          const avant = await sousDroits(tx, req, "modify");
          if ("statut" in avant) return avant;
          if (!autorite?.familles.length || !await stockagePortfolioDisponible(tx)) return erreur(409, "autorite_non_qualifiee");
          await lockProject(tx, avant.id);
          const courant = await sousDroits(tx, req, "modify");
          if ("statut" in courant) return courant;
          const resultat = await enregistrerVersionPortfolio(tx, autorite, contexte(courant, req), p.data);
          if ("version" in resultat) return { statut: resultat.etat === "cree" ? 201 : 200, corps: resultat.version };
          return erreur(409, resultat.etat === "conflit" ? "version_concurrente" : "source_indisponible");
        }, { isolationLevel: "serializable" });
        return repondre(res, r);
      } catch (e) {
        if (!retryPossible(e)) throw e;
      }
    }
    repondre(res, erreur(409, "version_concurrente"));
  });
  return router;
}

export const portfolioRouter = creerPortfolioRouter(autoritePortfolioNonQualifiee);
