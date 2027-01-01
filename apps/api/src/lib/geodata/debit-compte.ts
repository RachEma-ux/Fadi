import rateLimit from "express-rate-limit";
import { erreur } from "./acces.js";

/** Limite réglée par l'environnement ; vide, nulle ou illisible, elle laisse la limite par défaut, jamais l'absence de limite. */
export const limiteReglee = (valeur: string | undefined, parDefaut: number): number => {
  const lue = Number(valeur);
  return Number.isInteger(lue) && lue > 0 ? lue : parDefaut;
};

/** Débit par compte et par minute, en plus de la limite par adresse de l'API ; réglable par l'environnement. */
export const debitParCompte = (nom: string, variable: string, parDefaut: number, message: string) => rateLimit({
  windowMs: 60_000,
  limit: limiteReglee(process.env[variable], parDefaut),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${nom}:${req.user?.id ?? ""}`,
  handler: (_req, res) => erreur(res, 429, "trop_de_demandes", message),
});
