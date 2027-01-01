// Studio 05, ASP-L10 : lecture seule des constats documentaires GeoData (P20, P21), par le client API partagé.
// Une réponse incomplète ou relative à une autre demande est refusée : elle ne devient jamais un constat.
import { ApiError, apiRequest } from "../../../lib/api";
import { MESSAGES_CONTRAINTES as M } from "./messages-contraintes";

export type FamilleContrainte = "regles" | "eau-risques";

export interface DemandeContraintes {
  zone: string;
  revision: string;
  couche: string;
  version: string;
  famille: FamilleContrainte;
  date: string;
}

export interface CoucheDocumentaire {
  id: string;
  titre: string;
  version: string;
  /** Libellé publié de la version : c'est lui que l'écran montre. */
  libelle: string;
}

export interface Constat {
  code: string;
  document: string;
  repere: string;
  constat: string;
  juridiction: string;
  debut: string;
  fin: string | null;
  scenario: string | null;
  nonCompensable: boolean | null;
  /** Empreinte du contenu et du tracé de la clause : un avis ne vaut que pour elle. Absente, la clause ne se choisit pas. */
  empreinte?: string;
}

export interface LectureContraintes {
  source: string;
  version: string;
  attribution: string;
  licence: string;
  constats: Constat[];
  ecartes: number;
  finsMasquees: number;
  champsPerdus: number;
  textesTronques: number;
  integritesNonProuvees: number;
}

const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const renseigne = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const texteOuNul = (v: unknown): v is string | null => v === null || renseigne(v);
const compte = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

function documentaire(v: unknown): CoucheDocumentaire | null {
  if (!objet(v) || !renseigne(v.id) || !renseigne(v.titre) || v.typeGeometrie !== "polygone" ||
      !Array.isArray(v.proprietesExposees) || !v.proprietesExposees.includes("studio05_nature") ||
      !objet(v.version) || !renseigne(v.version.id) || !renseigne(v.version.libelle) || v.version.etat !== "publiee" ||
      !objet(v.version.qualification) || v.version.qualification.etat !== "qualifiee") return null;
  return { id: v.id, titre: v.titre, version: v.version.id, libelle: v.version.libelle };
}

/** Couches surfaciques publiées et qualifiées qui exposent la nature documentaire de leurs objets. */
export async function lireCouchesDocumentaires(signal: AbortSignal): Promise<CoucheDocumentaire[]> {
  const couches = new Map<string, CoucheDocumentaire>();
  for (let debut = 0; ;) {
    const page = await apiRequest<{ couches: unknown[]; suivant: number | null }>(
      "/geodata/api/catalogue" + (debut > 0 ? "?" + new URLSearchParams({ debut: String(debut) }) : ""),
      { cache: "no-store", signal },
    );
    for (const recue of page.couches) {
      const couche = documentaire(recue);
      if (couche) couches.set(couche.id, couche);
    }
    if (page.suivant === null) return [...couches.values()];
    if (!Number.isSafeInteger(page.suivant) || page.suivant <= debut) throw new Error(M.catalogueIndisponible);
    debut = page.suivant;
  }
}

function lireConstat(v: unknown, famille: FamilleContrainte): Constat {
  if (!objet(v) || !renseigne(v.code) || !renseigne(v.document) || !renseigne(v.repere) || !renseigne(v.constat) ||
      !renseigne(v.juridiction) || !renseigne(v.debut) || !texteOuNul(v.fin) || !texteOuNul(v.scenario) ||
      (v.nonCompensable !== null && typeof v.nonCompensable !== "boolean") ||
      (famille === "regles" ? v.nature !== "clause" : (v.nature !== "eau" && v.nature !== "risque") || v.scenario === null)) {
    throw new Error(M.lectureImpossible);
  }
  return {
    code: v.code, document: v.document, repere: v.repere, constat: v.constat, juridiction: v.juridiction,
    debut: v.debut, fin: v.fin, scenario: v.scenario, nonCompensable: v.nonCompensable,
    ...(renseigne(v.empreinte) ? { empreinte: v.empreinte } : {}),
  };
}

export function lireReponseContraintes(v: unknown, demande: DemandeContraintes): LectureContraintes {
  if (!objet(v) || v.zone !== demande.zone || String(v.revision) !== demande.revision || v.couche !== demande.couche ||
      v.version !== demande.version || v.date !== demande.date ||
      !renseigne(v.source) || typeof v.attribution !== "string" || typeof v.licence !== "string" ||
      !Array.isArray(v.constats) || !compte(v.ecartes)) throw new Error(M.lectureImpossible);
  const motifs = v.motifsEcartes === undefined ? {} : v.motifsEcartes;
  if (!objet(motifs)) throw new Error(M.lectureImpossible);
  const nombre = (cle: string) => {
    const n = Object.hasOwn(motifs, cle) ? motifs[cle] : 0;
    if (!compte(n)) throw new Error(M.lectureImpossible);
    return n;
  };
  const finsMasquees = nombre("fin_validite_masquee");
  const champsPerdus = nombre("champ_documentaire_perdu");
  const textesTronques = nombre("texte_documentaire_tronque");
  const integritesNonProuvees = nombre("integrite_non_prouvee");
  // Certaines références sont simplement hors date ou hors famille, sans motif documentaire.
  if (finsMasquees + champsPerdus + textesTronques + integritesNonProuvees > v.ecartes) throw new Error(M.lectureImpossible);
  return {
    source: v.source, version: demande.version, attribution: v.attribution, licence: v.licence,
    constats: v.constats.map(constat => lireConstat(constat, demande.famille)), ecartes: v.ecartes,
    finsMasquees, champsPerdus, textesTronques, integritesNonProuvees,
  };
}

export async function lireContraintes(demande: DemandeContraintes, signal: AbortSignal): Promise<LectureContraintes> {
  const params = new URLSearchParams({ ...demande });
  return lireReponseContraintes(
    await apiRequest<unknown>("/geodata/api/contraintes-site?" + params, { cache: "no-store", signal }), demande);
}

/** Motif affiché sous « Non évalué ». Le 404 reste opaque : sa cause n'est jamais déduite. */
export function motifRefusContraintes(erreur: unknown): string {
  if (erreur instanceof ApiError) {
    if (erreur.status === 400) return M.incomplet;
    if (erreur.status === 404 || erreur.status === 409) return M.lectureIndisponible;
    if (erreur.status === 422) return M.porteeTropLarge;
  }
  return M.lectureImpossible;
}
