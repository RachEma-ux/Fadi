import rateLimit from "express-rate-limit";
import { erreur } from "./acces.js";

/** Débit par compte et par minute, en plus de la limite par adresse de l'API ; réglable par l'environnement. */
export const debitParCompte = (nom: string, variable: string, parDefaut: number, message: string) => rateLimit({
  windowMs: 60_000,
  limit: Number(process.env[variable] ?? parDefaut),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${nom}:${req.user?.id ?? ""}`,
  handler: (_req, res) => erreur(res, 429, "trop_de_demandes", message),
});
