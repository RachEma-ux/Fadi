/** Côté noyau de `noyau-exact.ts` : charge OpenCascade une fois, puis fait un calcul à la fois, dans l'ordre reçu. */
import { memoireMoteur } from "./memoire-moteur.js";
import { ErreurExacte, MoteurExact } from "@parcours/geometry-exact";
import { emballer } from "./listes-a-part.js";
import type { DemandeNoyau, EnvoiNoyau, IssueNoyau } from "./noyau-exact.js";

// L'API s'est arrêtée : plus personne n'attend.
process.once("disconnect", () => process.exit());
const envoyer = (m: EnvoiNoyau) => process.send?.(m);

const avant = process.memoryUsage();
const moteur = await MoteurExact.charger();

function faire(d: DemandeNoyau): IssueNoyau {
  try {
    switch (d.tache) {
      case "executer": return { ok: true, resultat: moteur.executer(d.entrees) };
      case "step": return { ok: true, resultat: moteur.exporterStep(d.brep, d.pose) };
      case "step-pieces": return { ok: true, resultat: moteur.exporterStepPieces(d.pieces, d.options) };
    }
  } catch (e) {
    if (memoireMoteur.atteinte) return { ok: false, genre: "limite" };
    // `ErreurExacte` écrit elle-même son chemin devant son message : il ne se répète pas.
    if (e instanceof ErreurExacte) return { ok: false, genre: "entree", chemin: e.chemin, message: e.message.slice(e.chemin.length + 3) };
    return { ok: false, genre: "noyau", message: e instanceof Error ? e.message : String(e) };
  }
}

process.on("message", (d) => {
  const { reponse, suites } = emballer(faire(d as DemandeNoyau));
  envoyer({ reponse, suites: suites.length });
  for (const suite of suites) envoyer({ suite });
});
envoyer({ pret: { avant, apres: process.memoryUsage() } });
