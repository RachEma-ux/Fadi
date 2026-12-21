import { FORMAT_REFERENCE_SITE_ETUDE } from "@parcours/geodata-model/reference-etude";
import type { ReferenceSiteEtude } from "./references-etude";
import { MESSAGES_PERSISTANCE as M } from "./messages";

const roles = {
  "parcelle-juridique": M.parcelleJuridique,
  "zone-etude": M.zoneEtude,
  contexte: M.contexte,
  comparaison: M.comparaison,
} as const;

export function SiteRepris({ reference }: { reference: ReferenceSiteEtude }) {
  const lecture = reference.format === "geodata.reference-site/1" ? reference : reference.lecture;
  const { nature, point, unite, zoneId, rayonM } = lecture.entree;
  const typesEntree = { point: M.point, unite: M.unite, zone: M.zone };
  const perimetres = reference.format === FORMAT_REFERENCE_SITE_ETUDE ? reference.perimetres : [];
  return (
    <div className="as-site-reference">
      <h3>{M.referenceSite}</h3>
      <p><code>{reference.format}</code></p>
      <dl>
        <dt>{M.typeEntree}</dt><dd>{typesEntree[nature]}</dd>
        {point && <>
          <dt>{M.longitude}</dt><dd>{point.lon}</dd>
          <dt>{M.latitude}</dt><dd>{point.lat}</dd>
        </>}
        {unite && <>
          <dt>{M.identifiantCouche}</dt><dd><code>{unite.coucheId}</code></dd>
          <dt>{M.code}</dt><dd><code>{unite.code}</code></dd>
        </>}
        {zoneId && <><dt>{M.identifiant}</dt><dd><code>{zoneId}</code></dd></>}
        {rayonM !== undefined && <><dt>{M.rayon}</dt><dd>{rayonM} m</dd></>}
      </dl>
      {perimetres.length === 0 ? (
        <p>{M.perimetresNonEvalues}</p>
      ) : (
        <ul>
          {perimetres.map(perimetre => (
            <li key={perimetre.id}>
              <strong>{roles[perimetre.role]}</strong>{" "}
              <code>{perimetre.geometrie.type} / {perimetre.id} / {perimetre.revision}</code>{" "}
              <span translate="no">{perimetre.qualification}</span>{" "}
              <code>{perimetre.source.id} / {perimetre.source.revision}</code>
            </li>
          ))}
        </ul>
      )}
      {lecture.lectures.length > 0 && (
        <ul>
          {lecture.lectures.map((lue, position) => (
            <li key={position}>
              <span translate="no">{lue.provenance.titre}</span>{" "}
              <code>{lue.versionId} / {lue.empreinteVersion}</code>
            </li>
          ))}
        </ul>
      )}
      {lecture.exclusions.length > 0 && (
        <>
          <h4>{M.exclusions}</h4>
          <ul>
            {lecture.exclusions.map((exclusion, position) => (
              <li key={position}>
                {exclusion.versionId && <code>{exclusion.versionId} / </code>}
                <span translate="no">{exclusion.motif}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
