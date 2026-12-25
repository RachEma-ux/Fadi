/** Versions gardées du catalogue du globe : en relire une ancienne, exporter la version affichée avec sa provenance. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { VersionCatalogueGlobe } from "@parcours/geodata-model";
import { Icon } from "../../../components/Icon";
import { apiRequest } from "../../../lib/api";
import { adresseVersion, dateInstantane, exportCatalogue, type Catalogue, type ReferenceVersion } from "./catalogue-globe";

function enregistrer(nom: string, contenu: unknown) {
  const lien = document.createElement("a");
  lien.href = URL.createObjectURL(new Blob([JSON.stringify(contenu, null, 2)], { type: "application/json" }));
  lien.download = nom;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 1000);
}

export function VersionCatalogue({ catalogue, choisir }: { catalogue: Catalogue; choisir: (version: ReferenceVersion | null) => void }) {
  const { reference } = catalogue;
  const { id, revision } = reference.catalogue;
  const [ouverte, setOuverte] = useState(false);
  const [exporte, setExporte] = useState<"" | "en-cours" | "echec">("");
  const versions = useQuery({
    queryKey: ["studio05", "catalogues"],
    enabled: ouverte,
    queryFn: ({ signal }) => apiRequest<{ versions: VersionCatalogueGlobe[] }>("/studio05/api/catalogues", { signal }),
  });
  const gardees = versions.data?.versions ?? [];
  const cle = (v: ReferenceVersion) => JSON.stringify([v.id, v.revision]);
  /** La version gardée est entière : le catalogue affiché peut n'avoir que les sources consultables. */
  async function exporter() {
    setExporte("en-cours");
    try {
      const entier = await apiRequest<Catalogue>(adresseVersion({ id, revision }));
      enregistrer(`catalogue-globe-${revision.replace(/[^\w.-]+/g, "-")}.json`, exportCatalogue(entier, new Date()));
      setExporte("");
    } catch {
      setExporte("echec");
    }
  }
  return <details className="as-section-pliee" data-globe-version="" onToggle={event => setOuverte(event.currentTarget.open)}>
    <summary>
      <Icon name="chevron-right" size={16} />
      <span className="as-section-titre">Version du catalogue</span>
      <span className="as-section-ligne"><span>Instantané du</span> <span translate="no">{dateInstantane(reference.dateInstantane)}</span></span>
    </summary>
    <div className="as-section-corps">
      {versions.isError && <button onClick={() => void versions.refetch()}>Réessayer le chargement</button>}
      {gardees.length > 1 && <label>Version affichée
        <select value={cle({ id, revision })} onChange={event => {
          const place = gardees.findIndex(v => cle(v) === event.target.value);
          const voulue = gardees[place];
          if (voulue) choisir(place === 0 ? null : { id: voulue.id, revision: voulue.revision });
        }}>
          {gardees.map((v, i) => <option key={cle(v)} value={cle(v)}>
            {i === 0 ? `${dateInstantane(v.instantaneDu)}, actuelle` : `${dateInstantane(v.instantaneDu)}, révision ${v.revision}`}
          </option>)}
        </select>
      </label>}
      {gardees.length === 1 && <p>Aucune version plus ancienne sur ce serveur.</p>}
      <dl>
        <dt>Révision du catalogue</dt><dd translate="no">{revision}</dd>
        <dt>Géométrie d’affichage</dt>
        <dd translate={reference.geometrieAffichage ? "no" : undefined}>
          {reference.geometrieAffichage ? `${reference.geometrieAffichage.id} ${reference.geometrieAffichage.revision}` : "Non déclaré"}
        </dd>
      </dl>
      <button type="button" disabled={exporte === "en-cours"} onClick={() => void exporter()}>
        <Icon name="file" size={16} />Exporter ce catalogue (JSON)
      </button>
      {exporte === "echec" && <p role="alert">Le catalogue n’a pas pu être exporté.</p>}
    </div>
  </details>;
}
