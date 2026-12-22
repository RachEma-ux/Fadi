import { useRef } from "react";
import type { CommandeK1 } from "../../lib/contrats-projet/useTerrainK1";
import { LOCALE } from "../../lib/i18n";
import type { TerrainSceneA10 } from "../../lib/contrats-projet/terrain-scene-a10";
import { IconeTerrain } from "./IconeTerrain";
import { MESSAGES_TERRAIN_A10 as texte } from "./messages";
import "./terrain-a10.css";

const nombreSource = new Intl.NumberFormat(LOCALE, { maximumSignificantDigits: 21 });
const metres = (valeur: number | null | undefined): string | null =>
  valeur != null && Number.isFinite(valeur) && valeur >= 0 ? `${nombreSource.format(valeur)} m` : null;

export function PanneauRelief({ terrain, commande }: { readonly terrain: TerrainSceneA10; readonly commande?: CommandeK1 | null }) {
  const fichier = useRef<HTMLInputElement>(null);
  const qualification = terrain.etat === "evalue" ? terrain.qualification : null;
  const statut = texte.statuts[terrain.etat];
  const detail = terrain.etat === "relief-indisponible" && terrain.motif !== "terrain-absent" ? texte.echec : statut.detail;
  const proprietes = [
    [texte.source, qualification?.source, texte.sourceNonAttestee],
    [texte.couverture, qualification?.couverture, texte.couvertureNonEtablie],
    [texte.pasNatif, metres(qualification?.pasNatifMetres), texte.pasNonAtteste],
    [texte.precision, metres(qualification?.precisionMetres), texte.precisionNonEvaluee],
  ] as const;

  return (
    <details aria-busy={commande?.charge ?? false} open className="terrain-a10" data-terrain-a10={terrain.etat}>
      <summary>
        <IconeTerrain nom="mountain" />
        <span>{texte.titre}</span>
        <IconeTerrain nom="chevron-down" className="terrain-a10-chevron" />
      </summary>
      <div className="terrain-a10-contenu">
        <div role="status" className="terrain-a10-statut">
          <strong>{commande?.charge ? texte.verification : statut.titre}</strong>
          {!commande?.charge && detail && <p>{detail}</p>}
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
        {commande && <>
          <input hidden ref={fichier} type="file" accept=".json,application/json" onChange={e => {
            const choix = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (choix) commande.ouvrir(choix);
          }} />
          <button className="terrain-a10-ouvrir" type="button" onClick={() => fichier.current?.click()}>
            <IconeTerrain nom="file-upload" /><span>{texte.ouvrir}</span>
          </button>
          <p>{texte.aide}</p>
        </>}
      </div>
    </details>
  );
}

export { useTerrainK1 } from "../../lib/contrats-projet/useTerrainK1";
