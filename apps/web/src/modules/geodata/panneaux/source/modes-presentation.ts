import type { CoucheRecue } from "../../client";
import type { EtatModePresentationSource, ModePresentationSource } from "./BlocPresentation";
import { couchesModeTableau } from "./ModeTableau";
import type { CoucheComposee } from "@parcours/geodata-model";
import { couchesRetenuesRenduesCarte } from "./ModeCarte";
import { modeTroisDSource, type RelectureTroisDSource } from "./adaptateur-3d";
import type { LiensRetenues } from "./surfaces-source";
import { couchesRetenuesPourPresentation, type CoucheReluePourPresentation, type ReferenceCoucheRetenue } from "./presentation-retenues";

type CouchePourLesModes = CoucheReluePourPresentation & Pick<CoucheRecue, "typeGeometrie">;

export function modesPresentationSource(
  retenues: readonly ReferenceCoucheRetenue[],
  couchesRelues: readonly CouchePourLesModes[],
  carteDisponible: boolean,
  /** Couches de la composition native du canevas hôte (SRC-5b) ; absentes, aucune n'est considérée. */
  natives: readonly Pick<CoucheComposee, "coucheId" | "versionId" | "visible">[] = [],
  relectureTroisD?: RelectureTroisDSource,
  /** Liens attestés des retenues avec un relief (SRC-173) ; absents, aucun n'est supposé. */
  liens: LiensRetenues = new Map(),
): Readonly<Record<ModePresentationSource, EtatModePresentationSource>> {
  let carte: EtatModePresentationSource = { disponible: false, motif: "Aucune donnée retenue ne peut être affichée sur la carte." };
  if (!carteDisponible) {
    carte = { disponible: false, motif: "La carte de Source ne peut pas afficher les données actuellement." };
  } else if (couchesRetenuesRenduesCarte(natives, retenues, couchesRelues).length > 0) {
    carte = { disponible: true, aide: "Afficher les données sur la carte de Source." };
  } else if (couchesRetenuesPourPresentation(retenues, couchesRelues, "carte").length > 0) {
    // La version retenue n'est pas celle que la carte rendrait (couche native masquée ou dans une autre version).
    carte = { disponible: false, motif: "La carte affiche déjà cette donnée masquée ou dans une autre version." };
  }
  const tableau: EtatModePresentationSource = couchesModeTableau(retenues, couchesRelues).length > 0
    ? { disponible: true, aide: "Consulter les valeurs et leurs unités." }
    : { disponible: false, motif: "Aucune donnée retenue ne dispose d’un tableau consultable." };

  return {
    carte,
    tableau,
    diagramme: { disponible: false, motif: "Le panneau Source ne peut pas encore afficher de diagramme." },
    serie: { disponible: false, motif: "Le panneau Source ne peut pas encore afficher de série temporelle." },
    profil: { disponible: false, motif: "Le panneau Source ne peut pas encore afficher de profil ou de coupe." },
    "3d": modeTroisDSource(retenues, couchesRelues, relectureTroisD, liens),
  };
}
