import {
  choixDeVariante, coucheDuCritere, definitionDeCritere, type EntreesRatioVariante, type IntentionComparaison,
  type RevisionEtude, type SelectionContexteStudio05,
} from "@parcours/domain-model";
import { useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "../../../lib/api";
import type { ZoneGeoData } from "./contexte-terrain";
import { MComparaison as M } from "./messages";
import type { SaisieCriteres, VarianteChoisie } from "./saisie-criteres";

/** Couche surfacique publiée et qualifiée, à une version exacte. */
export interface CoucheMesurable {
  id: string;
  titre: string;
  version: string;
  libelle: string;
  empreinte: string;
  /** Emprise couverte déclarée à la publication ; sans elle, la couverture n'est pas évaluée. */
  couverte: boolean;
}

export type ZoneChoisissable = Pick<ZoneGeoData, "id" | "revision" | "nom">;

export interface SourcesVariantes {
  zones: readonly ZoneChoisissable[];
  couches: readonly CoucheMesurable[];
  /** Méthodes que le serveur admet pour départager des variantes. */
  methodes: readonly string[];
}

export type LectureSources = { etat: "chargement" | "erreur" } | { etat: "prete"; sources: SourcesVariantes };

const objet = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const texte = (v: unknown): v is string => typeof v === "string" && v !== "";

function lireCouche(v: unknown): CoucheMesurable | null {
  if (!objet(v) || !objet(v.version) || v.typeGeometrie !== "polygone" || !texte(v.id) || !texte(v.titre)) return null;
  const { id, libelle, empreinte, etat, qualification, empriseCouverte } = v.version;
  if (!texte(id) || !texte(libelle) || !texte(empreinte) || etat !== "publiee"
      || !objet(qualification) || qualification.etat !== "qualifiee") return null;
  return { id: v.id, titre: v.titre, version: id, libelle, empreinte, couverte: objet(empriseCouverte) };
}

async function lireCouches(signal: AbortSignal): Promise<CoucheMesurable[]> {
  const couches = new Map<string, CoucheMesurable>();
  for (let debut = 0; ;) {
    const page = await apiRequest<{ couches: unknown[]; suivant: number | null }>(
      "/geodata/api/catalogue" + (debut > 0 ? "?" + new URLSearchParams({ debut: String(debut) }) : ""),
      { cache: "no-store", signal },
    );
    for (const recue of page.couches) {
      const couche = lireCouche(recue);
      if (couche) couches.set(couche.id, couche);
    }
    if (page.suivant === null) return [...couches.values()];
    if (!Number.isSafeInteger(page.suivant) || page.suivant <= debut) throw new TypeError("catalogue_geodata_incoherent");
    debut = page.suivant;
  }
}

async function lireSources(signal: AbortSignal): Promise<SourcesVariantes> {
  const lire = <T>(chemin: string) => apiRequest<T>(chemin, { cache: "no-store", signal });
  const [{ zones }, { methodes }, couches] = await Promise.all([
    lire<{ zones: ZoneGeoData[] }>("/geodata/api/zones"),
    lire<{ methodes: string[] }>("/studio05/api/methodes-comparaison"),
    lireCouches(signal),
  ]);
  return { zones: zones.filter(zone => zone.nature === "zone" && zone.etat === "active"), couches, methodes };
}

/**
 * Zones, couches et méthodes proposées dans Comparer. Relues à chaque ouverture de l'onglet ; la dernière lecture reste
 * disponible ensuite, pour enregistrer depuis Cadrer des critères saisis dans Comparer.
 */
export function useSourcesVariantes(actif: boolean): { lecture: LectureSources; relire: () => void } {
  const [lecture, setLecture] = useState<LectureSources>({ etat: "chargement" });
  const [essai, setEssai] = useState(0);
  useEffect(() => {
    if (!actif) return;
    const controleur = new AbortController();
    void lireSources(controleur.signal).then(sources => {
      if (!controleur.signal.aborted) setLecture({ etat: "prete", sources });
    }, () => {
      if (!controleur.signal.aborted) setLecture({ etat: "erreur" });
    });
    return () => controleur.abort();
  }, [actif, essai]);
  // Une zone dessinée dans l'onglet GeoData est proposée au retour.
  useEffect(() => {
    if (!actif) return;
    const revenir = () => { if (document.visibilityState === "visible") setEssai(n => n + 1); };
    document.addEventListener("visibilitychange", revenir);
    return () => document.removeEventListener("visibilitychange", revenir);
  }, [actif]);
  const relire = useCallback(() => { setLecture({ etat: "chargement" }); setEssai(n => n + 1); }, []);
  return { lecture, relire };
}

export interface ZoneEtude { id: string; revision: number }

export function zoneEtudeDe(selection: SelectionContexteStudio05 | null): ZoneEtude | null {
  const zone = selection?.zones.find(({ role }) => role === "zone-etude")?.zone;
  const revision = Number(zone?.revision);
  return zone && Number.isSafeInteger(revision) && revision > 0 ? { id: zone.id, revision } : null;
}

/** Une mesure à lancer, et ce qu'elle renseigne. */
export interface MesureDemandee {
  critereId: string;
  entrees: EntreesRatioVariante;
}

export interface MesureRefusee extends MesureDemandee {
  /** `null` : le serveur n'a pas répondu de motif. */
  code: string | null;
  motif: string;
}

const memeReference = (a: RevisionEtude, b: RevisionEtude) => a.id === b.id && a.revision === b.revision;

/** Mesures d'une intention : chaque critère relié à une couche consultable, sur chaque variante. */
export function mesuresDe(
  intention: IntentionComparaison | null | undefined, perimetre: ZoneEtude | null, sources: SourcesVariantes | null,
): MesureDemandee[] {
  if (!intention || !perimetre || !sources) return [];
  return intention.criteres.flatMap(({ id: critereId, definition }) => {
    const cible = definition && coucheDuCritere(definition);
    const couche = cible && sources.couches.find(c => c.id === cible.id && c.empreinte === cible.empreinte);
    if (!couche || !definition || !sources.methodes.some(methode => definition.id.startsWith(methode + ":"))) return [];
    return intention.variantes.map(({ scenario }) => ({
      critereId,
      entrees: {
        perimetre: { id: perimetre.id, revision: perimetre.revision },
        variante: { id: scenario.id, revision: Number(scenario.revision) },
        couche: { id: couche.id, version: couche.version, empreinte: couche.empreinte },
      },
    }));
  });
}

/** Lance les mesures sur la révision enregistrée. Une mesure refusée garde son motif et n'arrête pas les autres. */
export async function lancerMesures(
  etude: { id: string; revision: number }, mesures: readonly MesureDemandee[], signal: AbortSignal,
): Promise<MesureRefusee[]> {
  const refus: MesureRefusee[] = [];
  for (const mesure of mesures) {
    try {
      await apiRequest<unknown>(
        "/studio05/api/studies/" + encodeURIComponent(etude.id) + "/versions/" + etude.revision + "/mesures-variantes", {
          method: "POST", cache: "no-store", signal,
          body: JSON.stringify({ requeteId: globalThis.crypto.randomUUID(), entrees: mesure.entrees }),
        });
    } catch (erreur) {
      signal.throwIfAborted();
      const connue = erreur instanceof ApiError && erreur.status >= 400 && erreur.status < 500 ? erreur : null;
      refus.push({ ...mesure, code: connue?.code ?? null, motif: connue?.serverMessage ?? M.mesure.echec });
    }
  }
  return refus;
}

export type ErreurVariante =
  | { motif: "vide" | "doublon" | "absente" | "dehors" }
  | { motif: "revisee"; courante: number };

/** Une variante désigne une zone à sa révision exacte : une révision plus récente se signale, sans être prise d'office. */
export function controlerVariantes(
  variantes: SaisieCriteres["variantes"], zones: readonly ZoneChoisissable[] | null,
  refus: readonly MesureRefusee[] = [], perimetre: ZoneEtude | null = null,
): (ErreurVariante | null)[] {
  return variantes.map((variante, index) => {
    if (!variante) return { motif: "vide" };
    const { scenario } = variante;
    if (variantes.slice(0, index).some(autre => autre?.scenario.id === scenario.id)) return { motif: "doublon" };
    const zone = zones?.find(({ id }) => id === scenario.id);
    if (zones && !zone) return { motif: "absente" };
    if (zone && String(zone.revision) !== scenario.revision) return { motif: "revisee", courante: zone.revision };
    const dehors = refus.some(({ code, entrees }) => code === "variant_outside_study"
      && memeReference(choixDeVariante(entrees.variante).scenario, scenario)
      && entrees.perimetre.id === perimetre?.id && entrees.perimetre.revision === perimetre.revision);
    return dehors ? { motif: "dehors" } : null;
  });
}

export const varianteDeZone = ({ id, revision }: ZoneChoisissable): VarianteChoisie => choixDeVariante({ id, revision });

/** Variantes reprises à la révision courante de leur zone, ou `null` si rien n'est à reprendre ou si autre chose est à corriger. */
export function variantesActuelles(
  variantes: SaisieCriteres["variantes"], erreurs: readonly (ErreurVariante | null)[], zones: readonly ZoneChoisissable[] | null,
): { variantes: SaisieCriteres["variantes"]; revisees: number } | null {
  const revisees = erreurs.filter(erreur => erreur?.motif === "revisee").length;
  if (!revisees || !erreurs.every(erreur => erreur === null || erreur.motif === "revisee")) return null;
  return {
    revisees,
    variantes: variantes.map((variante, i) => {
      const zone = erreurs[i] && zones?.find(({ id }) => id === variante?.scenario.id);
      return zone ? varianteDeZone(zone) : variante;
    }),
  };
}
export const definitionDeCouche = ({ id, empreinte }: CoucheMesurable): RevisionEtude => definitionDeCritere({ id, empreinte });
export const coucheDe = (definition: RevisionEtude | undefined, couches: readonly CoucheMesurable[]) => {
  const cible = definition && coucheDuCritere(definition);
  return cible ? couches.find(c => c.id === cible.id && c.empreinte === cible.empreinte) : undefined;
};
