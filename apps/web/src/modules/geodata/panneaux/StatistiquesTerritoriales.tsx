/**
 * Section « Statistiques du recensement » de la fiche d'un territoire (B4) : densité, part du pays, évolution et
 * contrôle des totaux, calculés par le serveur. Pliée par défaut, avec un résumé d'une ligne ; dépliée à l'impression
 * comme les autres blocs de la fiche. Source, recensement et licence sont ceux des versions lues.
 */
import { useEffect, useState } from "react";
import type { StatistiquesTerritoire } from "@parcours/geodata-model";
import { api, type FicheRecue } from "../client";
import { constatNiveau, CONTROLE_ABSENT, habitants, NOMS_NIVEAUX, resumeStatistiques, texteDensite, texteEvolution, textePart } from "./statistiques-ops";

/** La fiche porte-t-elle la population légale d'un recensement (total des milieux et des sexes) ? */
export const portePopulationLegale = (f: Pick<FicheRecue, "indicateurs">) => f.indicateurs.some((i) =>
  i.titre === "Population légale" && i.nature === "source" && !i.modalite && i.milieu === "ensemble" && i.sexe === "ensemble");

export type EtatStatistiques = { readonly etat: "lecture" } | { readonly etat: "erreur"; readonly message: string } | { readonly etat: "lue"; readonly s: StatistiquesTerritoire };

export function SectionStatistiques({ fiche: f }: { fiche: FicheRecue }) {
  const visible = portePopulationLegale(f);
  const cle = `${f.couche.id}|${f.code}`;
  const [lu, setLu] = useState<{ cle: string; etat: EtatStatistiques } | null>(null);
  useEffect(() => {
    if (!visible) return;
    let vivant = true;
    const poser = (etat: EtatStatistiques) => { if (vivant) setLu({ cle, etat }); };
    api.statistiquesTerritoire(f.couche.id, f.code).then((s) => poser({ etat: "lue", s })).catch((e: Error) => poser({ etat: "erreur", message: e.message }));
    return () => { vivant = false; };
  }, [visible, cle, f.couche.id, f.code]);
  // Réponse d'un autre territoire : jamais affichée sous celui-ci.
  return visible ? <BlocStatistiques etat={lu?.cle === cle ? lu.etat : { etat: "lecture" }} /> : null;
}

export function BlocStatistiques({ etat }: { etat: EtatStatistiques }) {
  const resume = etat.etat === "lue" ? resumeStatistiques(etat.s) : etat.etat === "erreur" ? "Lecture impossible" : "Lecture en cours…";
  return (
    <details className="gd-theme gd-statistiques" data-gd-statistiques={etat.etat}>
      <summary><span>Statistiques du recensement</span>{" "}<span className="gd-discret gd-statistiques-resume">{resume}</span></summary>
      {etat.etat === "lecture" && <p className="gd-discret" role="status">Lecture en cours…</p>}
      {etat.etat === "erreur" && <p className="gd-alerte" role="status">{etat.message}</p>}
      {etat.etat === "lue" && <Detail s={etat.s} />}
    </details>
  );
}

function Detail({ s }: { s: StatistiquesTerritoire }) {
  return (
    <>
      <dl className="gd-valeurs">
        <div><dt>Population légale</dt><dd>{s.population.valeur === null ? "Non évaluée" : habitants(s.population.valeur)}</dd></div>
        <div data-gd-statistique="densite"><dt>Densité</dt><dd>{texteDensite(s)}</dd></div>
        <div data-gd-statistique="part"><dt>Part du pays</dt><dd>{textePart(s)}</dd></div>
        <div data-gd-statistique="evolution"><dt>Évolution depuis le recensement précédent</dt><dd>{texteEvolution(s)}</dd></div>
      </dl>
      <h4>Contrôle des totaux</h4>
      {!s.controle && <p className="gd-discret">{CONTROLE_ABSENT}</p>}
      {s.controle && (
        <>
          <dl className="gd-valeurs">
            <div><dt>Pays</dt><dd>{habitants(s.controle.pays)}</dd></div>
            {s.controle.niveaux.map((n) => (
              <div key={n.niveau} data-gd-controle={n.etat}><dt>{NOMS_NIVEAUX[n.niveau]}</dt><dd>{constatNiveau(n).map((t, i) => <span key={i} style={{ display: "block" }}>{t}</span>)}</dd></div>
            ))}
          </dl>
          {s.controle.niveaux.some((n) => n.ecart !== 0) && <p className="gd-discret">Un écart est signalé tel quel : il n'est réparti sur aucun territoire.</p>}
        </>
      )}
      {s.sources.map((x) => (
        <dl key={`${x.attribution}|${x.periode}`} className="gd-valeurs" data-gd-statistiques-source>
          <div><dt>Source</dt><dd translate="no">{x.attribution}</dd></div>
          <div><dt>Date</dt><dd translate="no">{x.periode || "—"}</dd></div>
          <div><dt>Licence</dt><dd translate="no">{x.licences.map((l) => <span key={l} style={{ display: "block" }}>{l}</span>)}</dd></div>
        </dl>
      ))}
    </>
  );
}
