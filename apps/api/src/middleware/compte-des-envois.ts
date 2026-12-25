import type { NextFunction, Request, Response } from "express";
import { sha256Hex } from "../lib/security/tokens.js";

/** Compte pour lequel la page dit écrire (empreinte, « aucun », ou « inconnu » avant d'en afficher un) ; en réponse, « autre » quand la session n'est pas la sienne. */
export const EN_TETE_COMPTE = "X-Fadi-Compte";
/** Connexion, inscription, invitation : le compte change justement. */
const CHANGE_DE_COMPTE = /^\/auth\/(?!me(\/|$))/i;
/** Ici l'envoi part tout seul et sans geste : la page doit dire quel compte elle affiche, « inconnu » ne suffit pas. */
const COMPTE_EXIGE = /^\/sandbox\/planches(\/|$)/i;
/** Page à jour qui n'a pas encore de compte à dire. */
const INCONNU = "inconnu";

/**
 * Le cookie de session est commun aux onglets d'un navigateur : une écriture commencée sous un compte peut arriver avec la
 * session d'un autre. Le compte vient toujours de la session ; l'empreinte envoyée par la page sert seulement à comparer.
 * Différente : 409, avant toute écriture. Absente (page ouverte avant cette règle) : refusée partout, avec l'invitation à
 * recharger. Hors de la Planche le refus est un 428, pas un 409 : les pages déjà ouvertes lisent un 409 comme un conflit, et
 * l'Atelier mettrait ses modifications en attente de côté ; sur un 428 il les garde et les renvoie après rechargement. Un client qui n'est pas une page (jeton d'agent, sans
 * session ; script, sans `Sec-Fetch-Site`) n'a pas d'onglet à confondre. `/auth/` reste dehors : on y change de compte ;
 * sauf `/auth/me…`, les réglages du compte connecté.
 */
export function refuserEnvoiAutreCompte(req: Request, res: Response, next: NextFunction): void {
  if (!req.user || ["GET", "HEAD", "OPTIONS"].includes(req.method) || CHANGE_DE_COMPTE.test(req.path)) return next();
  const dit = req.get(EN_TETE_COMPTE);
  if (dit === undefined || dit === INCONNU) {
    const planche = COMPTE_EXIGE.test(req.path);
    if (!req.get("Sec-Fetch-Site") || (dit === INCONNU && !planche)) return next();
    if (planche) res.status(409).json({ error: "page_ancienne", message: "Cette page est ancienne. Rechargez la page pour enregistrer." });
    else res.status(428).json({ error: "page_ancienne", message: "Cette page est ancienne : rien n'a été enregistré. Copiez votre saisie en cours, puis rechargez la page." });
    return;
  }
  if (dit === sha256Hex(req.user.id)) return next();
  res.set(EN_TETE_COMPTE, "autre").status(409).json({ error: "compte_change", message: "Un autre compte est connecté dans ce navigateur. Rien n'a été enregistré." });
}
