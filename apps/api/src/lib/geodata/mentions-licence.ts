/**
 * Mentions exigées par une licence sur des données adaptées (F7R-004). Leur texte vient des fiches
 * `docs/geodata/sources/licences/*.json` (embarquées sous `dist/geodata-sources/licences/`), jamais du code.
 * Une version publiée est immuable en base : son crédit abrégé est donc complété à la LECTURE, au moment où la version
 * sort de la base, pour que tous les écrans et tous les fichiers produits portent le même texte.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { dossierFichesQualifiees } from "./acquisitions/fiches.js";

const SCHEMA = "geodata-mentions-licence/1";
const texte = (x: unknown): x is string => typeof x === "string" && x.trim().length > 0;

/** Crédit enregistré → texte complet : mention des données adaptées, puis avis de non-responsabilité et complément si la licence les exige. */
export function lireMentionsLicence(dossier: string | null = dossierFichesQualifiees()): ReadonlyMap<string, string> {
  const mentions = new Map<string, string>();
  const racine = dossier && join(dossier, "licences");
  if (!racine || !existsSync(racine)) return mentions;
  for (const nom of readdirSync(racine).filter((n) => n.endsWith(".json")).sort()) {
    const fiche = JSON.parse(readFileSync(join(racine, nom), "utf8")) as { schema?: unknown; mentions?: unknown };
    if (fiche.schema !== SCHEMA || !Array.isArray(fiche.mentions)) throw new Error(`licences/${nom} : schéma ${SCHEMA} attendu.`);
    for (const m of fiche.mentions as Record<string, unknown>[]) {
      const couvertes = m["attributionsCouvertes"];
      if (!texte(m["mentionAdaptee"]) || !(m["avis"] === null || texte(m["avis"])) || !(m["complement"] === null || texte(m["complement"])) ||
          !Array.isArray(couvertes) || !couvertes.length || !couvertes.every(texte)) throw new Error(`licences/${nom} : mention incomplète.`);
      const complet = [`${m["mentionAdaptee"]}.`, m["avis"] && `${m["avis"]}.`, m["complement"]].filter(texte).join(" ");
      for (const c of couvertes) mentions.set(c, complet);
    }
  }
  return mentions;
}

let mentionsLues: ReadonlyMap<string, string> | null = null;

/** Crédit à montrer ou à écrire dans un fichier : celui de la version, ou le texte exigé par sa licence. */
export function attributionAvecMentions<T>(attribution: T): T | string {
  if (typeof attribution !== "string") return attribution;
  return (mentionsLues ??= lireMentionsLicence()).get(attribution) ?? attribution;
}
