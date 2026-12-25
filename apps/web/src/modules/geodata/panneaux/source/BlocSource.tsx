import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AXES_SOURCE, basculerFiltreSource, effacerAxeSource, normaliserRechercheSource, type AxeSource, type FiltresAxesSource } from "./filtres-source";

import { SommairePliable } from "../SommairePliable";
import { ListeAxes, OptionAxe, type ChoixAxe } from "./ListeAxes";
export type { ChoixAxe } from "./ListeAxes";
const AXES_LIBELLES: Record<AxeSource, string> = { familles: "Familles", natures: "Nature", fournisseurs: "Fournisseurs" };

export function BlocSource({ choix, domainesMetier = [], filtres, modifier, pret, lecturesFamilles }: {
  choix: Record<AxeSource, readonly ChoixAxe[]>;
  /** Domaines métier (M01 et suivants), choisis dans l'axe Familles : le serveur les joint aux familles par « OU ». */
  domainesMetier?: readonly ChoixAxe[];
  filtres: FiltresAxesSource;
  modifier: (prochain: FiltresAxesSource) => void;
  pret: boolean;
  /** Lectures complémentaires de l'axe Familles (métier, référentiels logiques), montrées dans l'axe ouvert. */
  lecturesFamilles?: ReactNode;
}) {
  const [actif, setActif] = useState<AxeSource | null>(null);
  const [recherches, setRecherches] = useState<Record<AxeSource, string>>({ familles: "", natures: "", fournisseurs: "" });
  // Une fois ouverte, la section des domaines métier le reste, même quand le dernier choix est retiré.
  const [metierOuvert, setMetierOuvert] = useState(false);
  const boutons = useRef<Partial<Record<AxeSource, HTMLButtonElement | null>>>({});
  const options = actif ? choix[actif] : [];
  const recherche = actif ? normaliserRechercheSource(recherches[actif]) : "";
  const correspondances = options.filter(({ code, libelle }) => normaliserRechercheSource(code + " " + libelle).includes(recherche));
  const codes = new Set(correspondances.map(({ code }) => code));
  if (actif === "familles" && recherche) {
    for (const code of codes) {
      codes.add(code.slice(0, 1));
      if (code.length > 3) codes.add(code.slice(0, 3));
    }
  }
  const metierTrouve = actif === "familles" ? domainesMetier.filter(({ code, libelle }) => normaliserRechercheSource(code + " " + libelle).includes(recherche)) : [];
  const metierActifs = domainesMetier.filter(({ code }) => filtres.familles.includes(code)).length;
  const trouve = options.filter(({ code }) => codes.has(code));
  // Repli du focus : si l'option focalisée disparaît (divergence, erreur, relecture), le focus revient au bouton de
  // l'axe, seulement quand il était dans la liste de choix.
  const focusDansChoix = useRef<AxeSource | null>(null);
  useLayoutEffect(() => {
    const axe = focusDansChoix.current;
    if (!axe) return;
    const courant = document.activeElement;
    if (!courant || courant === document.body || !courant.isConnected) {
      focusDansChoix.current = null;
      boutons.current[axe]?.focus();
    }
  });
  const etiquette = (axe: AxeSource, code: string) => {
    const option = choix[axe].find((o) => o.code === code) ?? (axe === "familles" ? domainesMetier.find((o) => o.code === code) : undefined);
    return option?.pastille ?? option?.libelle ?? code;
  };

  return <>
    <div className="gd-source-axes" role="group" aria-label="Axes de sélection">
      {AXES_SOURCE.map((axe) => <button key={axe} ref={(el) => { boutons.current[axe] = el; }} type="button"
        aria-expanded={axe === actif} aria-controls={axe === actif ? "gd-source-choix" : undefined}
        data-gd-source-axe={axe} data-gd-source-axe-filtre={filtres[axe].length > 0 || undefined}
        onClick={() => setActif(axe === actif ? null : axe)}>
        <span>{AXES_LIBELLES[axe]}</span>{" "}
        {filtres[axe].length > 0 ? <span>{filtres[axe].length}</span> : <span className="gd-source-axe-tous">tous</span>}
      </button>)}
    </div>
    {AXES_SOURCE.some((axe) => filtres[axe].length > 0) && <ul className="gd-source-pastilles" aria-label="Filtres actifs">
      {AXES_SOURCE.flatMap((axe) => filtres[axe].map((code) => <li key={axe + ":" + code}>
        <button type="button" data-gd-source-pastille={axe} className={"gd-source-pastille-" + axe} onClick={() => {
          modifier(basculerFiltreSource(filtres, axe, code));
          boutons.current[axe]?.focus();
        }}><span translate="no">{etiquette(axe, code)}</span>{" "}
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor"><path d="m3 3 6 6m0-6-6 6" /></svg>
          <span className="gd-source-visuel-seul">Retirer le filtre</span>
        </button>
      </li>))}
    </ul>}
    {actif && <div id="gd-source-choix" className="gd-source-choix"
      onFocus={() => { focusDansChoix.current = actif; }}
      onBlur={(e) => { if (e.relatedTarget) focusDansChoix.current = null; }}>
      <label>Rechercher dans cet axe<input type="search" value={recherches[actif]} maxLength={120}
        onChange={(e) => setRecherches({ ...recherches, [actif]: e.currentTarget.value })} /></label>
      <button type="button" disabled={!filtres[actif].length} onClick={() => {
        modifier(effacerAxeSource(filtres, actif));
        boutons.current[actif]?.focus();
      }}>Tous</button>
      {actif === "fournisseurs" && <p>Libellés producteurs déclarés, identités des fournisseurs non qualifiées.</p>}
      {!trouve.length && !metierTrouve.length && <p>Aucun choix à afficher.</p>}
      {trouve.length > 0 && <ListeAxes axe={actif} choix={trouve} valeurs={filtres[actif]}
        indisponible={!pret && actif === "natures"} basculer={(code) => modifier(basculerFiltreSource(filtres, actif, code))} />}
      {metierTrouve.length > 0 && <details open={recherche || metierActifs || metierOuvert ? true : undefined} onToggle={(e) => setMetierOuvert(e.currentTarget.open)} data-gd-source-domaines-metier>
        <SommairePliable titre="Domaines métier" resume={<span translate="no">{metierActifs ? `${metierActifs} / ${domainesMetier.length}` : domainesMetier.length}</span>} />
        <p className="gd-discret">Les choix s’ajoutent : une source est gardée si elle répond à l’un ou l’autre, famille ou domaine métier.</p>
        <ul>{metierTrouve.map((option) => <li key={option.code}><OptionAxe option={option} valeurs={filtres.familles} indisponible={false}
          basculer={(code) => modifier(basculerFiltreSource(filtres, "familles", code))} /></li>)}</ul>
      </details>}
      {actif === "familles" && lecturesFamilles}
    </div>}
  </>;
}
