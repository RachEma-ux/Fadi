import { verifierUsage } from "@parcours/geodata-model";
import type { IndicateurRecu, JeuTerrainRecu, VersionRecue } from "../../client";
import { pasProfil } from "../../terrain-ops";
import {
  cleCoucheRetenue,
  couchesRetenuesPourPresentation,
  type CoucheReluePourPresentation,
  type ReferenceCoucheRetenue,
} from "./presentation-retenues";

type CoucheRelue = CoucheReluePourPresentation & {
  readonly version: Pick<VersionRecue, "id" | "etat" | "droits" | "periode">;
};

export interface ObservationModeNatif {
  readonly reference: ReferenceCoucheRetenue;
  readonly indicateur: Pick<IndicateurRecu, "unite" | "denominateur">;
  readonly tauxDeclare: boolean;
  readonly valeur: number | null;
}

interface ProfilRetenu {
  readonly reference: ReferenceCoucheRetenue;
  readonly jeu: Pick<JeuTerrainRecu, "versionId" | "droits" | "referenceVerticale" | "pas">;
  readonly longueurLigneM: number | null;
  /** Garantie de lecture native fournie pour le couple exact de versions, dans leurs catalogues respectifs. */
  readonly lectureNative: { readonly versionCatalogueId: string; readonly versionTerrainId: string } | null;
}

export type MotifModeNatif =
  | "aucune-retenue-consultable"
  | "aucune-variable-chiffree"
  | "une-seule-date"
  | "dates-sans-periode-declaree"
  | "periodes-non-comparables"
  | "versions-non-comparables"
  | "versions-non-consultables"
  | "territoire-non-selectionne"
  | "unites-non-superposables"
  | "denominateur-non-declare"
  | "denominateurs-non-superposables"
  | "valeurs-negatives"
  | "aucun-jeu-altitude"
  | "reference-verticale-non-declaree"
  | "resolution-inadaptee"
  | "lecture-native-non-garantie";

export type EtatModeNatif =
  | { readonly disponible: true }
  | { readonly disponible: false; readonly motif: MotifModeNatif };

const disponible = { disponible: true } as const;
const indisponible = (motif: MotifModeNatif): EtatModeNatif => ({ disponible: false, motif });
const cleObservation = ({ reference }: ObservationModeNatif): string => cleCoucheRetenue(reference.coucheId, reference.versionId);

function estTaux(observation: ObservationModeNatif): boolean {
  const unite = observation.indicateur.unite.trim();
  return observation.tauxDeclare || unite === "%" || unite === "‰";
}

export function etatObservations(
  observations: readonly ObservationModeNatif[],
  { refuserNegatives = true }: { readonly refuserNegatives?: boolean } = {},
): EtatModeNatif {
  if (!observations.some(({ valeur }) => valeur !== null && Number.isFinite(valeur))) {
    return indisponible("aucune-variable-chiffree");
  }

  const unites = new Set(observations.map(({ indicateur }) => indicateur.unite.trim()));
  if (unites.size !== 1 || unites.has("")) return indisponible("unites-non-superposables");

  const taux = observations.filter(estTaux);
  const denominateurs = new Set(taux.map(({ indicateur }) => indicateur.denominateur?.trim() ?? ""));
  if (denominateurs.has("")) return indisponible("denominateur-non-declare");
  if (denominateurs.size > 1 || (taux.length > 0 && taux.length !== observations.length)) {
    return indisponible("denominateurs-non-superposables");
  }

  // Le Diagramme refuse les valeurs négatives ; une Série peut en contenir (solde, température).
  if (refuserNegatives && observations.some(({ valeur }) => valeur !== null && valeur < 0)) {
    return indisponible("valeurs-negatives");
  }
  return disponible;
}

/** Année, mois ou jour déclaré. Une période descriptive reste lisible sans être convertie en date. */
export function periodeChronologique(periode: string): string | null {
  if (/^\d{4}(?:-(?:0[1-9]|1[0-2]))?$/.test(periode)) return periode;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(periode)) return null;
  const date = new Date(`${periode}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === periode ? periode : null;
}

function etatSerie(
  observations: readonly ObservationModeNatif[],
  couches: ReadonlyMap<string, CoucheRelue>,
): EtatModeNatif {
  const etat = etatObservations(observations, { refuserNegatives: false });
  if (!etat.disponible) return etat;
  if (new Set(observations.map(cleObservation)).size !== couches.size) return indisponible("versions-non-comparables");

  const declarees = observations.map((observation) => couches.get(cleObservation(observation))?.version.periode?.trim());
  if (declarees.some((periode) => !periode)) return indisponible("dates-sans-periode-declaree");

  const periodes = declarees.flatMap((periode) => {
    const comparable = periode ? periodeChronologique(periode) : null;
    return comparable ? [comparable] : [];
  });
  if (periodes.length !== declarees.length || new Set(periodes.map((periode) => periode.length)).size !== 1) {
    return indisponible("periodes-non-comparables");
  }
  const datesDistinctes = new Set(periodes).size;
  if (datesDistinctes < 2) return indisponible("une-seule-date");
  if (datesDistinctes !== periodes.length) return indisponible("periodes-non-comparables");
  return disponible;
}

function etatProfil(profil: ProfilRetenu | null, couches: ReadonlyMap<string, CoucheRelue>): EtatModeNatif {
  if (!profil) return indisponible("aucun-jeu-altitude");
  const { reference, jeu, longueurLigneM } = profil;
  const couche = couches.get(cleCoucheRetenue(reference.coucheId, reference.versionId));
  if (!couche || !verifierUsage(couche.version.droits, "calcul").ok || !verifierUsage(jeu.droits, "calcul").ok) {
    return indisponible("aucun-jeu-altitude");
  }
  if (jeu.referenceVerticale.statut !== "declaree") return indisponible("reference-verticale-non-declaree");

  const pasNatif = jeu.pas.metres;
  if (!Number.isFinite(pasNatif) || pasNatif <= 0) return indisponible("resolution-inadaptee");
  if (longueurLigneM !== null) {
    if (!Number.isFinite(longueurLigneM) || longueurLigneM < pasNatif) {
      return indisponible("resolution-inadaptee");
    }
    const pas = pasProfil(longueurLigneM, pasNatif);
    if (pas < pasNatif || pas > longueurLigneM) return indisponible("resolution-inadaptee");
  }
  const lecture = profil.lectureNative;
  return lecture?.versionCatalogueId === couche.version.id && lecture.versionTerrainId === jeu.versionId
    ? disponible
    : indisponible("lecture-native-non-garantie");
}

/** Diagramme et série reçoivent les observations de la variable et du territoire du rendu choisi. */
export function modesNatifsSource({
  retenues,
  couchesRelues,
  diagramme,
  serie,
  profil,
}: {
  readonly retenues: readonly ReferenceCoucheRetenue[];
  readonly couchesRelues: readonly CoucheRelue[];
  readonly diagramme: readonly ObservationModeNatif[];
  readonly serie: readonly ObservationModeNatif[];
  readonly profil: ProfilRetenu | null;
}): Readonly<Record<"diagramme" | "serie" | "profil", EtatModeNatif>> {
  const couches = new Map(couchesRetenuesPourPresentation(retenues, couchesRelues, "tableau")
    .map((couche) => [cleCoucheRetenue(couche.id, couche.version.id), couche]));
  if (couches.size === 0) {
    const motif = indisponible("aucune-retenue-consultable");
    return { diagramme: motif, serie: motif, profil: motif };
  }

  const consultables = (observation: ObservationModeNatif) => couches.has(cleObservation(observation));
  return {
    diagramme: etatObservations(diagramme.filter(consultables)),
    serie: couches.size === retenues.length ? etatSerie(serie.filter(consultables), couches) : indisponible("versions-non-consultables"),
    profil: etatProfil(profil, couches),
  };
}
