import type { ProjectionsSourceRecues, RegistreSourcesRecu } from "../../client";
import { qualification as m } from "./messages";

interface Props {
  sourceId: string;
  registre: RegistreSourcesRecu;
  projections: ProjectionsSourceRecues | null;
  compact?: boolean;
}

/** L’API livre la nature principale en premier, puis les natures supplémentaires par rang. */
export function NaturesReference({ sourceId, registre, projections, compact }: Props) {
  if (!registre.empreinte || projections?.regroupements?.registreRevision !== registre.empreinte) {
    return <span>{m.natureInconnue}</span>;
  }
  const natures = projections.references?.find((r) => r.id === sourceId)?.natures;
  if (!natures?.length) return <span>{m.natureInconnue}</span>;
  return <span className="gd-qualification-natures">
    {natures.map(({ code, provenance }, index) => {
      const libelle = projections.natures?.find((n) => n.code === code)?.libelle;
      return <span key={code ?? index}>
        {code ? <span translate="no">{code}{!compact && libelle && " " + libelle}</span> : m.natureInconnue}
        {!compact && provenance && <small translate="no">{provenance}</small>}
      </span>;
    })}
  </span>;
}
