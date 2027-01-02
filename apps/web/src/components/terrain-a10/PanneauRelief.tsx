import { useRef } from "react";
import type { CommandeK1 } from "../../lib/contrats-projet/useTerrainK1";
import { NOMBRES } from "../../lib/i18n";
import type { QualificationTerrainA10, TerrainSceneA10 } from "../../lib/contrats-projet/terrain-scene-a10";
import { IconeTerrain } from "./IconeTerrain";
import { MESSAGES_TERRAIN_A10 as texte } from "./messages";
import "./terrain-a10.css";

const nombreSource = new Intl.NumberFormat(NOMBRES, { maximumSignificantDigits: 21 });
const metres = (valeur: number | null | undefined): string | null =>
  valeur != null && Number.isFinite(valeur) && valeur >= 0 ? `${nombreSource.format(valeur)} m` : null;

// Interface : écrit en français, converti par le traducteur.
const interfaceFr = (v: number, decimales: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: decimales }).format(v);
const UNITES_ECART = { emplacement: " m", nord: "°", zero: " m" } as const;

/** « lus / demandés » du serveur, avec la part manquante dite ; toute autre forme est rendue telle quelle. */
function Couverture({ valeur, absences }: { valeur: string; absences: QualificationTerrainA10["absences"] }) {
  const m = /^(\d+) \/ (\d+)$/.exec(valeur);
  if (!m) return <span translate="no">{valeur}</span>;
  const lus = Number(m[1]), total = Number(m[2]);
  // Les raisons ne remplacent « hors couverture » que si elles comptent exactement les points manquants.
  const raisons = absences && absences.horsEmprise + absences.sansDonnee === total - lus
    ? ([[absences.horsEmprise, texte.horsEmprise, "hors-emprise"], [absences.sansDonnee, texte.sansDonnee, "sans-donnee"]] as const).filter(([n]) => n > 0)
    : ([[total - lus, texte.horsCouverture, "non-precise"]] as const);
  return <span data-terrain-a10-couverture={valeur}>
    <span>{`${interfaceFr(lus, 0)} points sur ${interfaceFr(total, 0)}`}</span>
    {lus < total && raisons.map(([n, raison, cle]) => <span key={cle} data-terrain-a10-absence={cle}>, <span>{interfaceFr(n, 0)}</span> <span>{raison}</span></span>)}
  </span>;
}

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
    <details aria-busy={commande?.charge ?? false} className="terrain-a10" data-terrain-a10={terrain.etat}>
      <summary>
        <IconeTerrain nom="chevron-right" />
        <span className="terrain-a10-titre">
          <span>{texte.titre}</span>
          {/* Toujours lisible section pliée ; le statut ne donne aucune position. */}
          <small data-terrain-a10-resume>{statut.titre}</small>
        </span>
      </summary>
      <div className="terrain-a10-contenu">
        <div role="status" className="terrain-a10-statut">
          <strong>{commande?.charge ? texte.verification : terrain.etat === "site-non-compare" ? texte.manques[terrain.manques[0]!] : statut.titre}</strong>
          {!commande?.charge && detail && <p>{detail}</p>}
        </div>
        {terrain.etat === "site-non-compare" && terrain.manques.slice(1).map(m => <p key={m}>{texte.manques[m]}</p>)}
        {terrain.etat === "site-different" && (
          <dl data-terrain-a10-ecarts>
            {terrain.ecarts.map(e => <div key={e.nature}><dt>{texte.ecarts[e.nature]}</dt>
              <dd>{e.nature === "systeme-vertical" ? texte.verticalDifferent : `${interfaceFr(e.ecart, e.nature === "emplacement" && e.ecart >= 10 ? 0 : 2)}${UNITES_ECART[e.nature]}`}</dd></div>)}
          </dl>
        )}
        {(terrain.etat === "evalue" || terrain.etat === "version-numerique-non-attestee") && (
          <dl>
            {proprietes.map(([libelle, valeur, absence]) => (
              <div key={libelle}><dt>{libelle}</dt><dd translate={valeur && libelle !== texte.couverture ? "no" : undefined}>{valeur && libelle === texte.couverture ? <Couverture valeur={valeur} absences={qualification?.absences} /> : valeur || absence}</dd></div>
            ))}
            {qualification?.attribution && <div><dt>{texte.attribution}</dt><dd translate="no">{qualification.attribution}</dd></div>}
          </dl>
        )}
        {terrain.etat !== "site-non-renseigne" && terrain.etat !== "site-non-compare" && terrain.etat !== "site-different" && (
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
          <button className="terrain-a10-ouvrir" type="button" title={texte.ouvrirAide} onClick={() => fichier.current?.click()}>
            <IconeTerrain nom="file-upload" /><span>{texte.ouvrir}</span>
          </button>
          <p>{texte.aide}</p>
        </>}
      </div>
    </details>
  );
}

export { useTerrainK1 } from "../../lib/contrats-projet/useTerrainK1";
// G21-a : impression 3D du relief posé, même entrée que le relief (aucun client HTTP ici).
export { reliefPourImpression, type ReliefImpression } from "./relief-impression";
export { couchesContexteK1, decoupePourLaser, type CoucheContexteK1, type DecoupeLaser } from "./decoupe-laser";
