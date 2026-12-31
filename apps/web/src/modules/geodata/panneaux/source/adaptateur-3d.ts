import type { EtatModePresentationSource } from "./BlocPresentation";
import { motifsModeTroisD } from "./messages";
import {
  couchesRetenuesPourPresentation,
  type CoucheReluePourPresentation,
  type ReferenceCoucheRetenue,
} from "./presentation-retenues";
import { motifSansSurface, surfacesSource, type LiensRetenues } from "./surfaces-source";
import type { LectureRetenues } from "./use-retenues-source";

export interface RelectureTroisDSource {
  readonly etatSelection: LectureRetenues["etat"];
  readonly revisionSelection: number | null;
  readonly revisionRelue: number | null;
  readonly ecriture: boolean;
  readonly echecCatalogue: boolean;
}

export function modeTroisDSource(
  retenues: readonly ReferenceCoucheRetenue[],
  couchesRelues: readonly CoucheReluePourPresentation[],
  relecture?: RelectureTroisDSource,
  liens: LiensRetenues = new Map(),
): EtatModePresentationSource {
  if (relecture?.etatSelection === "erreur") {
    return { disponible: false, motif: motifsModeTroisD.lectureImpossible };
  }
  if (relecture && (relecture.etatSelection !== "pret" || relecture.ecriture
    || relecture.revisionSelection === null || relecture.revisionSelection !== relecture.revisionRelue)) {
    return { disponible: false, motif: motifsModeTroisD.lectureEnCours };
  }
  if (relecture?.echecCatalogue) {
    return { disponible: false, motif: motifsModeTroisD.lectureImpossible };
  }

  // Pour cette vérification, le droit de consultation est le même que celui du Tableau.
  const consultables = couchesRetenuesPourPresentation(retenues, couchesRelues, "tableau");
  const surfaces = surfacesSource(consultables, liens);
  return surfaces.ouvertes.length
    ? { disponible: true, aide: "Voir le relief relié en trois dimensions." }
    : { disponible: false, motif: motifSansSurface(surfaces) };
}
