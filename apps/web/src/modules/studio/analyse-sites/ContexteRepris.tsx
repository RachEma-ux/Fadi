import type { ContexteSiteStudio05 } from "@parcours/domain-model";
import { MESSAGES_TERRAIN as M } from "./messages-terrain";

const titres = {
  "parcelle-juridique": M.parcelleJuridique,
  "zone-etude": M.zoneEtude,
  contexte: M.contexte,
  comparaison: M.comparaison,
} as const;

/** Surface d'interface arrondie au m², écrite à la française : le traducteur la convertit (règle du 22.12.2026). */
const surface = (s: { m2: number } | null | undefined) => (s ? Math.round(s.m2).toLocaleString("fr-FR") : M.nonEvalue);

/**
 * Contexte repris dans l'aperçu du brouillon (auteur seul). Visa du coordinateur (22.12.2026) : aucun identifiant
 * technique à l'écran ; le site et les zones par leur nom (lu avec l'étude, `noms`), les identifiants et révisions dans
 * la section pliée « Références techniques ». Un nom absent n'est pas remplacé : le libellé du rôle suffit.
 */
export function ContexteRepris({ contexte, noms }: { contexte: ContexteSiteStudio05; noms?: Readonly<Record<string, string>> | undefined }) {
  const nom = (id: string) => noms?.[id];
  const nomSite = nom(contexte.site.id);
  return (
    <section aria-label={M.contexte}>
      <h3>{M.contexte}</h3>
      <p><strong>{M.site}</strong>{nomSite && <>{" "}<span translate="no">{nomSite}</span></>}</p>
      {contexte.perimetres.length > 0 && (
        <ul>
          {contexte.perimetres.map(perimetre => {
            // La parcelle juridique est celle du site : son nom est celui du site.
            const nomPerimetre = perimetre.role === "parcelle-juridique" ? nomSite : perimetre.estimee ? undefined : nom(perimetre.geometrie.id);
            return (
              <li key={perimetre.role}>
                <strong>{perimetre.estimee ? M.zoneEtudeEstimee : titres[perimetre.role]}</strong>
                {nomPerimetre && <>{" "}<span translate="no">{nomPerimetre}</span></>}
                <dl>
                  {perimetre.repere.type !== "local" && (
                    <><dt>{M.repere}</dt><dd><code>{perimetre.repere.crs}</code></dd></>
                  )}
                  {perimetre.role === "parcelle-juridique" && (
                    <><dt>{M.surfaceReference}</dt><dd>{surface(perimetre.surfaceDeclaree)}</dd></>
                  )}
                  <dt>{perimetre.role === "parcelle-juridique" ? M.surfacePlane : perimetre.estimee ? M.surfaceEllipsoidaleEstimee : M.surfaceEllipsoidale}</dt>
                  <dd>{surface(perimetre.surfaceMesuree)}</dd>
                </dl>
              </li>
            );
          })}
        </ul>
      )}
      <details data-contexte-references>
        <summary>{M.referencesTechniques}</summary>
        <ul>
          <li><span>{M.site}</span> <code translate="no">{contexte.site.id} / {contexte.site.revision}</code></li>
          {contexte.perimetres.map(perimetre => (
            <li key={perimetre.role}>
              <span>{perimetre.estimee ? M.zoneEtudeEstimee : titres[perimetre.role]}</span>{" "}
              <code translate="no">{perimetre.geometrie.id} / {perimetre.geometrie.revision}</code>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
