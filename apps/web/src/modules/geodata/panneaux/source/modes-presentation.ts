import type { CoucheRecue } from "../../client";
import type { EtatModePresentationSource, ModePresentationSource } from "./BlocPresentation";
import { couchesModeTableau } from "./ModeTableau";
import { couchesRetenuesPourPresentation, type CoucheReluePourPresentation, type ReferenceCoucheRetenue } from "./presentation-retenues";

type CouchePourLesModes = CoucheReluePourPresentation & Pick<CoucheRecue, "typeGeometrie">;

export function modesPresentationSource(
  retenues: readonly ReferenceCoucheRetenue[],
  couchesRelues: readonly CouchePourLesModes[],
  carteDisponible: boolean,
): Readonly<Record<ModePresentationSource, EtatModePresentationSource>> {
  let carte: EtatModePresentationSource = { disponible: false, motif: "Aucune donnée retenue ne peut être affichée sur la carte." };
  if (!carteDisponible) {
    carte = { disponible: false, motif: "La carte de Source ne peut pas afficher les données actuellement." };
  } else if (couchesRetenuesPourPresentation(retenues, couchesRelues, "carte").length > 0) {
    carte = { disponible: true, aide: "Afficher les données sur la carte de Source." };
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
    "3d": { disponible: false, motif: "Le moteur 3D n’est pas encore raccordé au panneau Source." },
  };
}
