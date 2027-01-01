import type { ContexteSiteStudio05, EstimationEtude } from "@parcours/domain-model";
import { NOM_NON_IMPRIME } from "../../../lib/i18n/nom-saisi";
import { MESSAGES_TERRAIN as M } from "./messages-terrain";
import { Icon } from "../../../components/Icon";
import { PhraseEstimation } from "./EstimationEtude";
import { useOuvertALImpression } from "./ReferencesTechniques";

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
 * À l'impression (contre-revue du 22.12.2026, P2) : les noms restent hors du papier, remplacés par « Nom non imprimé »
 * (jamais un libellé seul), et les références techniques sont ouvertes pour que la feuille dise de quoi elle parle.
 */
export function ContexteRepris({ contexte, noms, impression = false, estimation = null, reprendre }: {
  /** Ce qu'il est advenu de la zone d'étude estimée ; `reprendre` : seulement là où la personne peut enregistrer. */
  estimation?: EstimationEtude | null; reprendre?: (() => void) | undefined;
  contexte: ContexteSiteStudio05; noms?: Readonly<Record<string, string>> | undefined; impression?: boolean;
}) {
  const references = useOuvertALImpression<HTMLDetailsElement>();
  const nom = (id: string) => impression ? NOM_NON_IMPRIME : noms?.[id];
  const nomSite = nom(contexte.site.id);
  const qualification = contexte.qualificationParcelle;
  return (
    <section aria-label={M.contexte}>
      <h3>{M.contexte}</h3>
      <p><strong>{M.site}</strong>{nomSite && <>{" "}<span translate={impression ? undefined : "no"}>{nomSite}</span></>}</p>
      {qualification && (
        <p role="status" data-studio05-parcelle-motif={qualification.motif}>
          <strong>{M.parcelleNonEvaluee}</strong>{" "}
          {M.motifsUniteParcelle[qualification.motif]}
        </p>
      )}
      {contexte.perimetres.length > 0 && (
        <ul>
          {contexte.perimetres.map(perimetre => {
            // La parcelle juridique est celle du site : son nom est celui du site.
            const nomPerimetre = perimetre.role === "parcelle-juridique" ? nomSite : perimetre.estimee ? undefined : nom(perimetre.geometrie.id);
            return (
              <li key={perimetre.role}>
                <strong>{perimetre.estimee ? M.zoneEtudeEstimee : titres[perimetre.role]}</strong>
                {nomPerimetre && <>{" "}<span translate={impression ? undefined : "no"}>{nomPerimetre}</span></>}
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
      {estimation && <PhraseEstimation estimation={estimation} reprendre={reprendre} />}
      <details ref={references} className="as-references-techniques" open={impression || undefined} data-contexte-references>
        <summary><Icon name="chevron-right" size={16} />{M.referencesTechniques}</summary>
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

/** Révision passée dont le site a changé : son contexte ne se relit plus, l'estimation qu'elle avait retenue se lit encore. */
export function ContexteConserve({ estimation }: { estimation: EstimationEtude }) {
  const nomSite = estimation.etat === "conservee" ? estimation.nomSite : null;
  return (
    <section aria-label={M.contexte}>
      <h3>{M.contexte}</h3>
      {nomSite && <p><strong>{M.site}</strong>{" "}<span translate="no">{nomSite}</span></p>}
      <PhraseEstimation estimation={estimation} />
    </section>
  );
}
