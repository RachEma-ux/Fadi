import type { ReactNode } from "react";
import { NOMS_METHODES, type ResultatAnalyse, type SourceAnalyse } from "@parcours/geodata-model";
import { SommairePliable } from "./SommairePliable";

const jourSuisse = (iso: string) => new Date(iso).toLocaleDateString(document.documentElement.lang === "en" ? "en-GB" : "fr-CH",
  { timeZone: "Europe/Zurich", day: "numeric", month: "long", year: "numeric" });

export const sourcesAnalyse = (analyse: ResultatAnalyse): SourceAnalyse[] =>
  [...new Map(analyse.rubriques.flatMap(r => r.sources).map(s => [s.version, s])).values()];

interface Props { analyse: ResultatAnalyse; sources: readonly SourceAnalyse[];
  /** La source est l'auteur de la synthèse : son nom est un texte de l'écran, donc traduit. */ auteur?: boolean;
  /** Part de la zone couverte par une édition, écrite sous son nom ; rien quand elle n'est pas mesurée. */ couverture?: (version: string) => ReactNode }

/** Lignes communes des fiches d'analyse : méthode en clair, sources et leur date. */
export function PreuveAnalyse({ analyse, sources, auteur, couverture }: Props) {
  return <>
    <dt>Méthode</dt><dd>{analyse.methode && NOMS_METHODES[analyse.methode.id]}</dd>
    <dt className="gd-analyse-source-titre">Version source</dt><dd className="gd-analyse-source">{sources.map(s => <div key={s.version}><span translate={auteur ? undefined : "no"}>{s.nom}</span>{s.edition && <span translate="no">, {s.edition}</span>}<br/>
      {couverture?.(s.version)}{s.periode && <><span>Période</span> <span translate="no">{s.periode}</span><br/></>}<span>Mise en ligne dans Fadi le</span> <span translate="no">{jourSuisse(s.publieeLe)}</span></div>)}</dd>
  </>;
}

/** Attributions, puis identifiants techniques repliés. */
export function ReferencesAnalyse({ analyse, sources, auteur, children }: Omit<Props, "couverture"> & { children?: ReactNode }) {
  return <>
    {sources.map(s => <p translate={auteur ? undefined : "no"} key={s.version}><span>{s.attribution}</span> (<span>{s.licence}</span>)</p>)}
    <details className="gd-terrain-details" data-gd-references-techniques>
    <SommairePliable titre="Références techniques" resume="Méthode, version et empreinte" />
      {analyse.methode && <p translate="no">{[analyse.methode.id, analyse.methode.version].join(" ")}</p>}
      {children}
      {sources.map(s => <p translate="no" key={s.version}>{s.version}<br/>{s.empreinte}</p>)}
    </details>
  </>;
}
