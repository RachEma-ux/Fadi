import { NOMBRES } from "../../lib/i18n";
import type { TerrainSceneA10 } from "../../lib/contrats-projet/terrain-scene-a10";
import { IconeTerrain } from "./IconeTerrain";
import { MESSAGES_TERRAIN_A10 as texte } from "./messages";
import "./terrain-a10.css";

const nombreSource = new Intl.NumberFormat(NOMBRES, { maximumSignificantDigits: 21 });
const metres = (valeur: number | null | undefined): string | null =>
  valeur != null && Number.isFinite(valeur) && valeur >= 0 ? `${nombreSource.format(valeur)} m` : null;

export function PanneauRelief({ terrain }: { readonly terrain: TerrainSceneA10 }) {
  const qualification = terrain.etat === "evalue" ? terrain.qualification : null;
  const statut = texte.statuts[terrain.etat];
  const detail = terrain.etat === "relief-indisponible" && terrain.motif !== "terrain-absent" ? null : statut.detail;
  const proprietes = [
    [texte.source, qualification?.source, texte.sourceNonAttestee],
    [texte.couverture, qualification?.couverture, texte.couvertureNonEtablie],
    [texte.pasNatif, metres(qualification?.pasNatifMetres), texte.pasNonAtteste],
    [texte.precision, metres(qualification?.precisionMetres), texte.precisionNonEvaluee],
  ] as const;

  return (
    <details className="terrain-a10" data-terrain-a10={terrain.etat}>
      <summary>
        <IconeTerrain nom="mountain" />
        <span className="terrain-a10-titre">
          <span>{texte.titre}</span>
          {/* Toujours lisible section pliée ; le statut ne donne aucune position. */}
          <small data-terrain-a10-resume>{statut.titre}</small>
        </span>
        <IconeTerrain nom="chevron-down" className="terrain-a10-chevron" />
      </summary>
      <div className="terrain-a10-contenu">
        <div role="status" className="terrain-a10-statut">
          <strong>{statut.titre}</strong>
          {detail && <p>{detail}</p>}
        </div>
        {(terrain.etat === "evalue" || terrain.etat === "version-numerique-non-attestee") && (
          <dl>
            {proprietes.map(([libelle, valeur, absence]) => (
              <div key={libelle}><dt>{libelle}</dt><dd translate={valeur ? "no" : undefined}>{valeur || absence}</dd></div>
            ))}
            {qualification?.attribution && <div><dt>{texte.attribution}</dt><dd translate="no">{qualification.attribution}</dd></div>}
          </dl>
        )}
        {terrain.etat !== "site-non-renseigne" && (
          <p data-terrain-a10-positionnement={terrain.positionnement?.etat ?? "non-evalue"}>
            {terrain.positionnement?.etat === "evalue" ? texte.positionnementEvalue : texte.positionnementNonEvalue}
          </p>
        )}
      </div>
    </details>
  );
}
