/**
 * ECO-L01 : saisie de l'onglet Cadrer et document `studio06.etude-economique/1`. Pur : ni React ni DOM.
 * Une convention laissée vide reste non déclarée (`null`) ; aucune n'est choisie à la place de l'auteur.
 */
import {
  FORMAT_ETUDE_ECONOMIQUE, conventionsManquantes, lireEtudeEconomique,
  type ConventionsEconomiques, type DiagnosticTerritorial, type EtudeEconomique, type ScenarioEconomique, type Sensibilite, type SourceEconomique,
} from "@parcours/domain-model";
import { MESSAGES_CADRE as M } from "./messages";

export interface SaisieCadre {
  readonly question: string;
  readonly perimetre: string;
  readonly usage: string;
  readonly devise: string;
  readonly dateReference: string;
  readonly taxes: "" | "hors-taxes" | "toutes-taxes-comprises";
  readonly montants: "" | "courants" | "date-reference";
  readonly definitionSurface: string;
  readonly pas: "" | "mois" | "annee";
  readonly horizon: string;
  /** ECO-L08d : identifiant du projet de rattachement choisi ; vide : étude autonome. */
  readonly projet: string;
}

export function nouvelleSaisieCadre(): SaisieCadre {
  return { question: "", perimetre: "", usage: "", devise: "", dateReference: "", taxes: "", montants: "", definitionSurface: "", pas: "", horizon: "", projet: "" };
}

const ouNull = (s: string) => (s.trim() === "" ? null : s.trim());

export type LangueDate = "fr" | "en";
/** Format affiché de la date : 20.12.2026 en français, 20/12/2026 en anglais (britannique). */
export function dateAffichee(iso: string, langue: LangueDate): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return langue === "en" ? `${m[3]}/${m[2]}/${m[1]}` : `${m[3]}.${m[2]}.${m[1]}`;
}
/** Date saisie au format de la langue vers ISO ; `undefined` si elle est mal formée ou n'existe pas. */
export function dateIso(texte: string, langue: LangueDate): string | null | undefined {
  const t = texte.trim();
  if (t === "") return null;
  const m = (langue === "en" ? /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/ : /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/).exec(t);
  if (!m) return undefined;
  const [j, mo, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(a, mo - 1, j));
  if (d.getUTCFullYear() !== a || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== j) return undefined;
  return `${a}-${String(mo).padStart(2, "0")}-${String(j).padStart(2, "0")}`;
}

export function conventionsDeSaisie(s: SaisieCadre, langue: LangueDate = "fr"): ConventionsEconomiques {
  const horizon = s.horizon.trim();
  return {
    devise: ouNull(s.devise.toUpperCase()),
    // Une date mal formée n'est pas une date absente : elle reste visible et bloque l'enregistrement.
    dateReference: dateIso(s.dateReference, langue) ?? (s.dateReference.trim() ? s.dateReference.trim() : null),
    taxes: s.taxes || null,
    montants: s.montants || null,
    definitionSurface: ouNull(s.definitionSurface),
    pas: s.pas || null,
    horizon: horizon === "" ? null : /^\d+$/.test(horizon) ? Number(horizon) : Number.NaN,
  };
}

export type DocumentCadre = { ok: true; etude: EtudeEconomique } | { ok: false; motif: string };

/**
 * Document à enregistrer. Le responsable est fixé par le serveur (compte connecté) ; la valeur envoyée
 * n'est qu'un repère. Les sources viennent de l'onglet Données (ECO-L02), les scénarios de l'onglet Analyser (ECO-L03).
 */
export function documentDeSaisie(
  s: SaisieCadre, langue: LangueDate = "fr", sources: readonly SourceEconomique[] = [], scenarios: readonly ScenarioEconomique[] = [],
  sensibilites: readonly Sensibilite[] = [], diagnostic: DiagnosticTerritorial | null = null,
  rattachement: EtudeEconomique["rattachement"] = { type: "autonome" },
): DocumentCadre {
  if (!s.question.trim() || !s.perimetre.trim()) return { ok: false, motif: M.motifCadre };
  if (dateIso(s.dateReference, langue) === undefined) return { ok: false, motif: M.motifDate };
  const conventions = conventionsDeSaisie(s, langue);
  if (conventions.devise !== null && !/^[A-Z]{3}$/.test(conventions.devise)) return { ok: false, motif: M.motifDevise };
  if (conventions.horizon !== null && !(Number.isSafeInteger(conventions.horizon) && conventions.horizon > 0 && conventions.horizon <= 1200)) {
    return { ok: false, motif: M.motifHorizon };
  }
  const lu = lireEtudeEconomique({
    format: FORMAT_ETUDE_ECONOMIQUE, question: s.question.trim(), responsable: "compte-connecte", perimetre: s.perimetre.trim(),
    // L08c : une étude rattachée le reste (le serveur refuse tout changement) ; L08d : sinon, le projet choisi dans Cadrer.
    usage: ouNull(s.usage), rattachement: rattachement.type === "projet" ? rattachement : s.projet ? { type: "projet", projectId: s.projet } : { type: "autonome" },
    conventions, sources: [...sources], scenarios: [...scenarios],
    ...(sensibilites.length ? { sensibilites: [...sensibilites] } : {}),
    // ECO-L05 : un diagnostic vide n'est pas écrit (les études antérieures n'en ont pas).
    ...(diagnostic && Object.values(diagnostic).some((l) => l.length > 0) ? { diagnostic } : {}),
  });
  return lu.ok ? { ok: true, etude: lu.etude } : { ok: false, motif: M.motifInvalide };
}

export function saisieDeDocument(e: EtudeEconomique, langue: LangueDate = "fr"): SaisieCadre {
  const c = e.conventions;
  return {
    question: e.question, perimetre: e.perimetre, usage: e.usage ?? "", devise: c.devise ?? "",
    dateReference: c.dateReference === null ? "" : dateAffichee(c.dateReference, langue),
    taxes: c.taxes ?? "", montants: c.montants ?? "", definitionSurface: c.definitionSurface ?? "", pas: c.pas ?? "",
    horizon: c.horizon === null ? "" : String(c.horizon),
    projet: e.rattachement.type === "projet" ? e.rattachement.projectId : "",
  };
}

const LIBELLES_CONVENTIONS: Record<keyof ConventionsEconomiques, string> = {
  devise: M.conventionDevise, dateReference: M.conventionDate, taxes: M.conventionTaxes, montants: M.conventionMontants,
  definitionSurface: M.surfaces, pas: M.pas, horizon: M.horizon,
};

/** Libellés des conventions requises non déclarées (vide si toutes le sont). */
export function conventionsNonDeclarees(s: SaisieCadre, langue: LangueDate = "fr"): string[] {
  return conventionsManquantes(conventionsDeSaisie(s, langue)).map((k) => LIBELLES_CONVENTIONS[k]);
}

/** ECO-L08d : projet proposé au rattachement (code et nom affichés). */
export interface ProjetRattachable { readonly id: string; readonly code: string; readonly nom: string }

/**
 * Projets que le compte peut modifier, lus de GET /projects : seuls le propriétaire et l'éditeur peuvent rattacher une
 * étude (droit d'écriture exigé par le serveur). Une entrée mal formée est ignorée.
 */
export function projetsRattachables(brut: unknown): ProjetRattachable[] {
  if (!Array.isArray(brut)) return [];
  return brut.flatMap((p: { id?: unknown; code?: unknown; name?: unknown; role?: unknown }) =>
    typeof p?.id === "string" && typeof p.code === "string" && typeof p.name === "string" && (p.role === "proprietaire" || p.role === "editeur")
      ? [{ id: p.id, code: p.code, nom: p.name }] : []);
}

export const projetAffiche = (p: Pick<ProjetRattachable, "code" | "nom">) => `${p.code}, ${p.nom}`;

/**
 * Première révision rattachée : le rattachement ne change plus une fois enregistré, la recherche est donc dichotomique
 * sur les révisions 1 à `tete` (`rattachee(r)` lit la révision r).
 */
export async function revisionDuRattachement(tete: number, rattachee: (revision: number) => Promise<boolean>): Promise<number> {
  let bas = 1, haut = tete;
  while (bas < haut) {
    const milieu = Math.floor((bas + haut) / 2);
    if (await rattachee(milieu)) haut = milieu; else bas = milieu + 1;
  }
  return bas;
}
