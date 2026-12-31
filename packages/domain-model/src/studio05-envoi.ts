/**
 * QA-29 : ce qu'une publication d'étude de site (Studio 05) envoie à une étude économique (Studio 06).
 *
 * Contrat `studio05.resultat-publie/1`, pur. Seules des mesures partent : leur rang, leur méthode, leur date, leurs
 * valeurs et les limites de la méthode. La liste blanche est `CHAMPS_ENVOYES` ; un essai échoue si un champ s'y ajoute.
 * Ni couche, ni zone, ni titre, ni période déclarée, ni coordonnée : un nom peut situer un terrain. Une mesure s'appelle
 * donc par son rang (« Mesure 1 »), et `cle` la retrouve d'une révision à l'autre sans rien dire de la carte qui la cite.
 */
import { z } from "zod";
import { identifiant } from "./studio06-valeur.js";
import { METHODE_RATIO_SPATIAL } from "./studio05-resultat.js";
import { GRANDEURS_RATIO, type PublicationSite } from "./studio05-publication.js";

export const FORMAT_RESULTAT_PUBLIE = "studio05.resultat-publie/1" as const;

export const GRANDEURS_ENVOYEES = GRANDEURS_RATIO.map((g) => g.grandeur) as ["pourcentage", "numerateur", "denominateur", "non-classe"];
export type GrandeurEnvoyee = (typeof GRANDEURS_ENVOYEES)[number];

export interface MesureEnvoyee {
  readonly cle: string;
  readonly rang: number;
  /** `null` : méthode que cette version de Fadi ne connaît pas ; la mesure est alors « non évaluée ». */
  readonly methode: { readonly id: string; readonly revision: string } | null;
  readonly mesureLe: string;
  /** `null` : mesure non évaluée ; elle reste nommée et ne se reprend pas. */
  readonly valeurs: readonly { readonly grandeur: GrandeurEnvoyee; readonly valeur: number; readonly unite: string }[] | null;
  readonly limites: readonly string[];
  /** Limites écrites par une autre version de la méthode : comptées, leur texte ne part pas. */
  readonly limitesNonReprises: number;
}

export interface ResultatPublie {
  readonly format: typeof FORMAT_RESULTAT_PUBLIE;
  readonly publication: { readonly etude: string; readonly id: string; readonly revision: number; readonly empreinte: string };
  readonly mesures: readonly MesureEnvoyee[];
}

/** Tous les champs qui partent, et eux seuls. */
export const CHAMPS_ENVOYES = [
  "format", "publication", "publication.etude", "publication.id", "publication.revision", "publication.empreinte",
  "mesures", "mesures.cle", "mesures.rang", "mesures.methode", "mesures.methode.id", "mesures.methode.revision", "mesures.mesureLe",
  "mesures.valeurs", "mesures.valeurs.grandeur", "mesures.valeurs.valeur", "mesures.valeurs.unite",
  "mesures.limites", "mesures.limitesNonReprises",
] as const;

/**
 * Compose l'envoi depuis la publication figée, champ par champ. `limitesConnues` : textes de la méthode, écrits dans le
 * code ; `empreinteDe` : SHA-256 en hexadécimal, fourni par l'appelant.
 */
export function resultatPublie(id: string, p: PublicationSite, limitesConnues: readonly string[], empreinteDe: (texte: string) => string): ResultatPublie {
  return {
    format: FORMAT_RESULTAT_PUBLIE,
    publication: { etude: p.etude, id, revision: p.etudeRevision, empreinte: p.empreinte },
    mesures: (p.rapport.resultats ?? []).map((r, i): MesureEnvoyee => {
      const connue = r.methode.id === METHODE_RATIO_SPATIAL.id && r.methode.revision === METHODE_RATIO_SPATIAL.revision;
      const lues = GRANDEURS_RATIO.map(({ grandeur, unite }) => ({
        grandeur, unite, valeur: r.valeurs?.find((v) => v.grandeur === grandeur && v.unite === unite)?.valeur,
      }));
      const valeurs = connue && lues.every((v): v is typeof v & { valeur: number } => v.valeur !== undefined) ? lues : null;
      const limites = limitesConnues.filter((l) => r.limites.includes(l));
      return {
        cle: empreinteDe(`${p.etude}\u0000${r.carte}`).slice(0, 32), rang: i + 1,
        methode: connue ? { ...METHODE_RATIO_SPATIAL } : null, mesureLe: new Date(r.mesureLe).toISOString(), valeurs,
        limites, limitesNonReprises: r.limites.filter((l) => !limitesConnues.includes(l)).length,
      };
    }),
  };
}

/** Origine d'une quantité reprise d'une mesure reçue : la publication exacte, la mesure et la grandeur. */
export const LienMesureSchema = z.strictObject({
  origine: z.literal("studio05.publication"),
  publication: z.strictObject({
    etude: identifiant, id: identifiant, revision: z.number().int().positive(), empreinte: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  mesure: z.strictObject({ cle: z.string().regex(/^[a-f0-9]{32}$/), rang: z.number().int().positive() }),
  grandeur: z.enum(GRANDEURS_ENVOYEES),
});
export type LienMesure = z.infer<typeof LienMesureSchema>;
