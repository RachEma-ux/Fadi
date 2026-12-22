import type { RapportPoteauxP118 } from "@parcours/atelier-model/studio-exemples";
import type { StudioExempleRapport } from "../../../lib/api";
import { LIBELLES_REFUS_POTEAUX, MESSAGES_EXEMPLE_STUDIO as messages } from "./messages";

function BilanPoteaux({ niveaux }: { niveaux: StudioExempleRapport["niveaux"] }) {
  const bilans = niveaux.flatMap(({ rapport }) => rapport.poteaux ? [rapport.poteaux] : []);
  // Une somme partielle ne donne pas le bilan de l’étude entière.
  const complet = bilans.length > 0 && bilans.length === niveaux.length;
  const total = (champ: keyof RapportPoteauxP118) => complet
    ? bilans.reduce((nombre, bilan) => nombre + bilan[champ], 0)
    : messages.nonEvalue;
  const hauteursNonEvaluees = total("hauteursNonEvaluees");
  return (
    <section data-studio-poteaux-source>
      <h4>{messages.poteaux}</h4>
      <dl>
        <div><dt>{messages.enregistres}</dt><dd data-studio-poteaux-convertis>{total("convertis")}</dd></div>
        <div><dt>{messages.sections}</dt><dd data-studio-poteaux-sections>{total("sectionsNonEvaluees")}</dd></div>
        <div><dt>{messages.hauteursDeclarees}</dt><dd data-studio-poteaux-hauteurs>{total("hauteursDeclarees")}</dd></div>
        {hauteursNonEvaluees !== 0 && <div><dt>{messages.hauteursNonEvaluees}</dt><dd>{hauteursNonEvaluees}</dd></div>}
        <div><dt>{messages.refuses}</dt><dd data-studio-poteaux-refuses>{total("refuses")}</dd></div>
        <div><dt>{messages.materiau}</dt><dd>{messages.nonEvalue}</dd></div>
        <div><dt>{messages.source}</dt><dd>{messages.modelNatif}</dd></div>
      </dl>
    </section>
  );
}

export function RapportExempleP118({ rapport }: { rapport: StudioExempleRapport }) {
  // Le rapport de conversion 3 introduit les poteaux de source.
  const historique = rapport.version < 3;
  const absents = rapport.niveaux.reduce((n, x) => n + x.rapport.absents.reduce((m, a) => m + a.nombre, 0), 0);
  return (
    <details data-studio-exemple-rapport>
      <summary>{historique ? messages.rapportHistorique.replace("{0}", String(absents)) : messages.rapport}</summary>
      {!historique && <BilanPoteaux niveaux={rapport.niveaux} />}
      {rapport.niveaux.map((n, rang) => {
        const refusPoteaux = historique ? [] : n.rapport.refus.filter((refus) => refus.famille === "columns");
        const refusAutres = n.rapport.refus.length - refusPoteaux.length;
        return (
          <section key={`${rang}-${n.niveauId}`} data-studio-exemple-niveau={n.niveauId}>
            <h4 translate="no">{n.nom}</h4>
            {n.rapport.absents.length ? (
              <ul>
                {n.rapport.absents.map((a, i) => (
                  <li key={`${i}-${a.famille}`} translate={historique || a.origine?.famille !== "columns" ? "no" : undefined}>
                    <code translate="no">{a.famille}</code> × {a.nombre} — <span>{a.raison}</span>
                  </li>
                ))}
              </ul>
            ) : <p>{messages.aucunAbsent}</p>}
            {refusAutres > 0 && <p>{messages.nombreRefus.replace("{0}", String(refusAutres))}</p>}
            {refusPoteaux.length > 0 && (
              <ul aria-label={messages.refuses}>
                {refusPoteaux.map(({ code, sourceId, repere }, i) => (
                  <li key={`${sourceId ?? repere ?? code}-${i}`}>
                    <span>{(code && LIBELLES_REFUS_POTEAUX[code]) || messages.refusAutre}</span>
                    {(sourceId ?? repere) && <> <code translate="no">{sourceId ?? repere}</code></>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </details>
  );
}
