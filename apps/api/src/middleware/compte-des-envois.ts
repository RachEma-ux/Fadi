import type { NextFunction, Request, Response } from "express";
import { sha256Hex } from "../lib/security/tokens.js";

/** Compte pour lequel la page dit écrire (empreinte, ou « aucun ») ; en réponse, « autre » quand la session n'est pas la sienne. */
export const EN_TETE_COMPTE = "X-Fadi-Compte";
/** Connexion, inscription, invitation : le compte change justement. */
const CHANGE_DE_COMPTE = /^\/auth\/(?!me(\/|$))/i;
/** Écritures d'une page qui ne savait pas encore dire son compte : refusées ici, l'envoi part tout seul et sans geste. */
const COMPTE_EXIGE = /^\/sandbox\/planches(\/|$)/i;

/**
 * Le cookie de session est commun aux onglets d'un navigateur : une écriture commencée sous un compte peut arriver avec la
 * session d'un autre. Le compte vient toujours de la session ; l'empreinte envoyée par la page sert seulement à comparer.
 * Différente : 409, avant toute écriture. Absente (page ouverte avant cette règle) : refusée
 * pour la Planche, avec l'invitation à recharger ; tolérée ailleurs. Un client qui n'est pas une page (jeton d'agent, sans
 * session ; script, sans `Sec-Fetch-Site`) n'a pas d'onglet à confondre. `/auth/` reste dehors : on y change de compte ;
 * sauf `/auth/me…`, les réglages du compte connecté.
 */
export function refuserEnvoiAutreCompte(req: Request, res: Response, next: NextFunction): void {
  if (!req.user || ["GET", "HEAD", "OPTIONS"].includes(req.method) || CHANGE_DE_COMPTE.test(req.path)) return next();
  const dit = req.get(EN_TETE_COMPTE);
  if (dit === undefined) {
    if (!req.get("Sec-Fetch-Site") || !COMPTE_EXIGE.test(req.path)) return next();
    res.status(409).json({ error: "page_ancienne", message: "Cette page est ancienne. Rechargez la page pour enregistrer." });
    return;
  }
  if (dit === sha256Hex(req.user.id)) return next();
  res.set(EN_TETE_COMPTE, "autre").status(409).json({ error: "compte_change", message: "Un autre compte est connecté dans ce navigateur. Rien n'a été enregistré." });
}
