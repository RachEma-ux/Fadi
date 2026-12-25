import { lireDroits, lireQualification, qualificationAdmise, verifierUsage } from "@parcours/geodata-model";
import type { Executeur } from "./acces.js";
import { motifArchivesPublication } from "./archives-publication.js";
import { sourcesProvisoiresAdmises } from "./provisoires.js";

/** Ce qui empêche une publication : code stable pour l'interface, message complet pour la réponse et le journal. */
export type CodeBlocage =
  | "droit-consultation" | "droit-tuiles" | "qualification" | "archives"
  | "controle-absent" | "controle-empreinte" | "controle-contenu" | "controle-codes" | "controle-annexe" | "controle-autre";
export interface Blocage { readonly code: CodeBlocage; readonly message: string }

const objet = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null);
const ANNEXES = ["douars", "concepts", "tableauDeBord", "tableau", "prixPublies"];

/** Contrôles manquants ou non réussis, relus du rapport écrit à la préparation ; rien n'est recalculé ni supposé. */
export function controlesManquants(controles: unknown): CodeBlocage[] {
  const c = objet(controles);
  if (!c || typeof c["ok"] !== "boolean") return ["controle-absent"];
  if (c["ok"]) return [];
  const codes: CodeBlocage[] = [];
  if (objet(c["empreinte"])?.["conforme"] !== true) codes.push("controle-empreinte");
  const validation = objet(c["validation"]);
  if (Array.isArray(validation?.["diagnostics"]) && validation["diagnostics"].some((d) => objet(d)?.["niveau"] === "erreur")
    || objet(c["raster"])?.["cellulesValides"] === 0) codes.push("controle-contenu");
  const code = objet(c["codes"]);
  if (code && ((Array.isArray(code["doublons"]) && code["doublons"].length > 0) || Number(code["manquants"]) > 0)) codes.push("controle-codes");
  if (ANNEXES.some((a) => { const x = objet(c[a]); return !!x && (x["conforme"] !== true || (Array.isArray(x["erreurs"]) && x["erreurs"].length > 0) || x["retenues"] === 0); })) codes.push("controle-annexe");
  return codes.length ? codes : ["controle-autre"];
}

export interface VersionAPublier { droits?: unknown; controles?: unknown; qualification?: unknown; qualification_motif?: unknown; qualification_decision?: unknown }

/** Seul verdict de publication : l'écran le montre avant le geste, la publication le relit sous verrou. */
export async function blocagesPublication(ex: Executeur, v: VersionAPublier): Promise<Blocage[]> {
  const blocages: Blocage[] = [];
  const droits = lireDroits(v.droits);
  for (const u of ["consultation", "tuiles"] as const) {
    const d = verifierUsage(droits, u);
    if (!d.ok) blocages.push({ code: `droit-${u}`, message: d.motif });
  }
  for (const code of controlesManquants(v.controles)) blocages.push({ code, message: "Contrôles de qualité non réussis." });
  // Source provisoire (D-GD-54) : publiée seulement sur un environnement qui admet les sources provisoires.
  const q = qualificationAdmise(lireQualification(v.qualification, v.qualification_motif, v.qualification_decision), sourcesProvisoiresAdmises());
  if (!q.ok) blocages.push({ code: "qualification", message: q.motif });
  if (!blocages.length) {
    const message = await motifArchivesPublication(ex, v.controles);
    if (message) blocages.push({ code: "archives", message });
  }
  return blocages;
}
