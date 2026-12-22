import type { ContexteSiteStudio05 } from "@parcours/domain-model";
import { MESSAGES_TERRAIN as M } from "./messages-terrain";

const titres = {
  "parcelle-juridique": M.parcelleJuridique,
  "zone-etude": M.zoneEtude,
  contexte: M.contexte,
  comparaison: M.comparaison,
} as const;

export function ContexteRepris({ contexte }: { contexte: ContexteSiteStudio05 }) {
  const qualification = contexte.qualificationParcelle;
  return (
    <section aria-label={M.contexte}>
      <h3>{M.contexte}</h3>
      <p><strong>{M.site}</strong> <code translate="no">{contexte.site.id} / {contexte.site.revision}</code></p>
      {qualification && (
        <p role="status" data-studio05-parcelle-motif={qualification.motif}>
          <strong>{M.parcelleNonEvaluee}</strong>{" "}
          {M.motifsUniteParcelle[qualification.motif]}
        </p>
      )}
      {contexte.perimetres.length > 0 && (
        <ul>
          {contexte.perimetres.map(perimetre => (
            <li key={perimetre.role}>
              <strong>{perimetre.estimee ? M.zoneEtudeEstimee : titres[perimetre.role]}</strong>{" "}
              <code translate="no">{perimetre.geometrie.id} / {perimetre.geometrie.revision}</code>
              <dl>
                {perimetre.repere.type !== "local" && (
                  <><dt>{M.repere}</dt><dd><code>{perimetre.repere.crs}</code></dd></>
                )}
                {perimetre.role === "parcelle-juridique" && (
                  <><dt>{M.surfaceReference}</dt><dd>{perimetre.surfaceDeclaree?.m2 ?? M.nonEvalue}</dd></>
                )}
                <dt>{perimetre.role === "parcelle-juridique" ? M.surfacePlane : perimetre.estimee ? M.surfaceEllipsoidaleEstimee : M.surfaceEllipsoidale}</dt>
                <dd>{perimetre.surfaceMesuree?.m2 ?? M.nonEvalue}</dd>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
