import {
  choixDeVariante, coucheDuCritere, definitionDeCritere, nomMethodeRatio, nomMethodeSeuil, revisionDeMesure, type EntreesRatioVariante, type IntentionComparaison,
  type RevisionEtude, type RevisionMesureVariante, type SelectionContexteStudio05,
} from "@parcours/domain-model";
import { useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "../../../lib/api";
import type { ZoneGeoData } from "./contexte-terrain";
import { MComparaison as M } from "./messages";
import { type SaisieCriteres, type VarianteChoisie } from "./saisie-criteres";

/** Couche surfacique publiée et qualifiée, à une version exacte. */
export interface CoucheMesurable {
  id: string;
  titre: string;
  version: string;
  libelle: string;
  empreinte: string;
  /** Emprise couverte déclarée à la publication ; sans elle, la couverture n'est pas évaluée. */
  couverte: boolean;
  /** Titre de la source et licence déclarés dans GeoData ; `null` si rien n'est déclaré. */
  source: string | null;
  licence: string | null;
}

export type ZoneChoisissable = Pick<ZoneGeoData, "id" | "revision" | "nom"> & Partial<Pick<ZoneGeoData, "geometrie">>;

export interface SourcesVariantes {
  zones: readonly ZoneChoisissable[];
  /** GeoData n'a rendu que les zones les plus récentes (G7-023). */
  zonesLimitees?: boolean;
  couches: readonly CoucheMesurable[];
  /** Méthodes que le serveur admet pour départager des variantes. */
  methodes: readonly string[];
}

export type LectureSources = { etat: "chargement" | "erreur" } | { etat: "prete"; sources: SourcesVariantes };

const objet = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const texte = (v: unknown): v is string => typeof v === "string" && v !== "";
const declare = (v: unknown) => typeof v === "string" && v.trim() ? v.trim() : null;

function lireCouche(v: unknown): CoucheMesurable | null {
  if (!objet(v) || !objet(v.version) || v.typeGeometrie !== "polygone" || !texte(v.id) || !texte(v.titre)) return null;
  const { id, libelle, empreinte, etat, qualification, empriseCouverte, source, licence } = v.version;
  if (!texte(id) || !texte(libelle) || !texte(empreinte) || etat !== "publiee"
      || !objet(qualification) || qualification.etat !== "qualifiee") return null;
  return {
    id: v.id, titre: v.titre, version: id, libelle, empreinte, couverte: objet(empriseCouverte),
    source: objet(source) ? declare(source.titre) : null, licence: declare(licence),
  };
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
  const [{ zones, tronque }, { methodes }, couches] = await Promise.all([
    lire<{ zones: ZoneGeoData[]; tronque?: boolean }>("/geodata/api/zones"),
    lire<{ methodes: string[] }>("/studio05/api/methodes-comparaison"),
    lireCouches(signal),
  ]);
  return { zones: zones.filter(zone => zone.nature === "zone" && zone.etat === "active"),
    ...(tronque === true ? { zonesLimitees: true } : {}), couches, methodes };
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

/** Une mesure à lancer, et le critère ou la contrainte qu'elle renseigne. */
export type MesureDemandee = { entrees: EntreesRatioVariante; methode: RevisionMesureVariante }
  & ({ critereId: string; contrainteId?: never } | { contrainteId: string; critereId?: never });

/** `code` : `null` quand le serveur n'a pas répondu de motif. */
export type MesureRefusee = MesureDemandee & { code: string | null; motif: string };

const memeReference = (a: RevisionEtude, b: RevisionEtude) => a.id === b.id && a.revision === b.revision;

/** Mesures d'une intention : chaque critère et chaque contrainte reliés à une couche consultable, sur chaque variante. */
export function mesuresDe(
  intention: IntentionComparaison | null | undefined, perimetre: ZoneEtude | null, sources: SourcesVariantes | null,
): MesureDemandee[] {
  if (!intention || !perimetre || !sources) return [];
  const demandeurs = [
    ...intention.criteres.map(({ id, definition }) => ({ demandeur: { critereId: id }, definition })),
    ...intention.contraintes.filter(({ controle }) => controle.type === "seuil")
      .map(({ id, definition }) => ({ demandeur: { contrainteId: id }, definition })),
  ];
  return demandeurs.flatMap(({ demandeur, definition }) => {
    const cible = definition && coucheDuCritere(definition);
    const couche = cible && sources.couches.find(c => c.id === cible.id && c.empreinte === cible.empreinte);
    const methode = definition && revisionDeMesure(definition);
    if (!couche || !methode || !sources.methodes.includes(nomMethodeRatio(methode))
      || ("contrainteId" in demandeur && !sources.methodes.includes(nomMethodeSeuil(methode)))) return [];
    return intention.variantes.map(({ scenario }) => ({
      ...demandeur, methode,
      entrees: {
        perimetre: { id: perimetre.id, revision: perimetre.revision },
        variante: { id: scenario.id, revision: Number(scenario.revision) },
        couche: { id: couche.id, version: couche.version, empreinte: couche.empreinte },
      },
    }));
  });
}

/**
 * Lance les mesures sur la révision enregistrée. Une mesure refusée garde son motif et n'arrête pas les autres. La même
 * mesure, demandée par un critère et par une contrainte, part une seule fois.
 */
export async function lancerMesures(
  etude: { id: string; revision: number }, mesures: readonly MesureDemandee[], signal: AbortSignal,
): Promise<MesureRefusee[]> {
  const refus: MesureRefusee[] = [];
  const parEntrees = new Map<string, Pick<MesureRefusee, "code" | "motif"> | null>();
  for (const mesure of mesures) {
    const cle = JSON.stringify([mesure.methode, mesure.entrees]);
    const connu = parEntrees.get(cle);
    if (connu !== undefined) {
      if (connu) refus.push({ ...mesure, ...connu });
      continue;
    }
    parEntrees.set(cle, null);
    try {
      await apiRequest<unknown>(
        "/studio05/api/studies/" + encodeURIComponent(etude.id) + "/versions/" + etude.revision + "/mesures-variantes", {
          method: "POST", cache: "no-store", signal,
          body: JSON.stringify({ requeteId: globalThis.crypto.randomUUID(), entrees: mesure.entrees, ...(mesure.methode === "1" ? {} : { methode: mesure.methode }) }),
        });
    } catch (erreur) {
      signal.throwIfAborted();
      const connue = erreur instanceof ApiError && erreur.status >= 400 && erreur.status < 500 ? erreur : null;
      const refuse = { code: connue?.code ?? null, motif: connue?.serverMessage ?? M.mesure.echec };
      parEntrees.set(cle, refuse);
      refus.push({ ...mesure, ...refuse });
    }
  }
  return refus;
}

export type ErreurVariante =
  | { motif: "vide" | "doublon" | "absente" | "dehors" | "nonConservee" }
  | { motif: "revisee"; courante: number };

/**
 * Une variante désigne une zone à sa révision exacte : une révision plus récente se signale, sans être prise d'office.
 * `conservees` : la saisie mesure les révisions passées sur le contour gardé avec l'étude ; elles ne sont plus à corriger.
 */
export function controlerVariantes(
  variantes: SaisieCriteres["variantes"], zones: readonly ZoneChoisissable[] | null,
  refus: readonly MesureRefusee[] = [], perimetre: ZoneEtude | null = null,
  conservees = false,
): (ErreurVariante | null)[] {
  return variantes.map((variante, index) => {
    if (!variante) return { motif: "vide" };
    const { scenario } = variante;
    if (variantes.slice(0, index).some(autre => autre?.scenario.id === scenario.id)) return { motif: "doublon" };
    const zone = zones?.find(({ id }) => id === scenario.id);
    if (zones && !zone) return { motif: "absente" };
    if (!conservees && zone && String(zone.revision) !== scenario.revision) return { motif: "revisee", courante: zone.revision };
    const refusee = (motif: string) => refus.some(({ code, entrees }) => code === motif
      && memeReference(choixDeVariante(entrees.variante).scenario, scenario)
      && entrees.perimetre.id === perimetre?.id && entrees.perimetre.revision === perimetre.revision);
    if (refusee("contour_non_conserve")) return { motif: "nonConservee" };
    return refusee("variant_outside_study") ? { motif: "dehors" } : null;
  });
}

export const varianteDeZone = ({ id, revision }: ZoneChoisissable): VarianteChoisie => choixDeVariante({ id, revision });

/** Place une variante sur la première ligne encore vide, sinon après les autres. */
export function placerVariante(variantes: SaisieCriteres["variantes"], choix: VarianteChoisie): SaisieCriteres["variantes"] {
  const vide = variantes.indexOf(null);
  return vide < 0 ? [...variantes, choix] : variantes.map((variante, i) => i === vide ? choix : variante);
}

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
