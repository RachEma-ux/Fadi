import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CADRES_DIAGRAMME, cadreDiagramme, lireModeCadreDiagramme, libelleDistance, type Composition, type ModeCadreDiagramme } from "@parcours/geodata-model";
import type { ZoneRecue } from "../client";
import { basculerVisibilite, definirOpacite, deplacerCouche } from "../composition-ops";
import { lireDiagramme, type DiagrammeLu, type LectureDiagramme } from "../etat/diagramme";
import { legendesEffectives } from "../etat/legende-effective";
import { PanneauLegende } from "./consultation";
import { IconeTabler } from "./IconeTabler";
import { FondDiagramme } from "./FondDiagramme";
import { LIBELLES as cadres } from "./PlanZone";
import "./diagramme-etude.css";

type Props = { zone: ZoneRecue; composition: Composition };
type Trace = { type: "sommets" | "contour"; visible: boolean; opacite: number };
type Etat = { carte: Composition; traces: Trace[] };
const noms = { sommets: "Sommets de la zone", contour: "Contour de la zone" };

export function DiagrammeEtude({ zone, composition }: Props) {
  const [ouvert, ouvrir] = useState(false);
  return <>
    <button type="button" aria-haspopup="dialog" onClick={() => ouvrir(true)} data-gd-diagramme>
      <IconeTabler nom="stack-2" /> Diagramme multicouche
    </button>
    {ouvert && createPortal(<Editeur key={JSON.stringify([zone.id, zone.revision, composition.couches])}
      zone={zone} composition={composition} fermer={() => ouvrir(false)} />, document.body)}
  </>;
}

function Editeur({ zone, composition, fermer }: Props & { fermer(): void }) {
  const dialogue = useRef<HTMLDialogElement>(null);
  const titre = useId();
  const alerte = useRef<HTMLDivElement>(null);
  const [historique, modifier] = useState<Etat[]>([{ carte: composition, traces: [
    { type: "sommets", visible: true, opacite: 1 }, { type: "contour", visible: true, opacite: 0.75 },
  ] }]);
  const etat = historique[historique.length - 1]!;
  const { carte, traces } = etat;
  const ajouter = (suivant: Etat) => modifier(h => [...h.slice(-49), suivant]);
  const [mode, cadrer] = useState<ModeCadreDiagramme>("rectangle");
  const [tentative, relire] = useState(0);
  const [lecture, recevoir] = useState<{ cle: string; resultat: LectureDiagramme }>();
  const [incident, refuser] = useState("");
  // Un changement de visibilité, y compris par Annuler, invalide le verdict.
  // Aucun ancien dessin n'est affiché entre la demande et sa résolution.
  const cle = JSON.stringify([tentative, carte.couches.filter(k => k.visible).map(k => k.coucheId).sort()]);
  useEffect(() => {
    const fenetre = dialogue.current!;
    fenetre.showModal();
    return () => fenetre.close();
  }, []);
  useEffect(() => {
    let actif = true;
    recevoir(undefined);
    refuser("");
    void lireDiagramme(zone, carte).then(resultat => { if (actif) recevoir({ cle, resultat }); });
    return () => { actif = false; };
  }, [cle]);
  const resultat = lecture?.cle === cle ? lecture.resultat : undefined;
  const erreur = incident || resultat?.erreur;
  useLayoutEffect(() => {
    if (erreur) alerte.current?.focus();
  }, [erreur]);
  const lu = resultat?.plan && !erreur ? resultat : undefined;
  const legendes = lu && legendesEffectives(carte, new Map(), lu.categories, lu.couches);
  const lignes = [...carte.couches].reverse();
  return <dialog className="gd-diagramme" ref={dialogue} aria-labelledby={titre} onCancel={fermer}>
    <div className="geodata-page">
      <header><h2 id={titre}><IconeTabler nom="stack-2" /> Diagramme multicouche</h2>
        <button type="button" aria-label="Fermer" onClick={fermer}><IconeTabler nom="x" /></button></header>
      <p>Composition courante / Aperçu local</p>
      <div className="gd-diagramme-grille">
        <section>
          {erreur ? <div role="alert" tabIndex={-1} ref={alerte}><IconeTabler nom="lock" /> <span>{erreur}</span>
            <button type="button" onClick={() => relire(t => t + 1)}>Réessayer</button></div>
          : !lu ? <p role="status">Vérification des sources</p> : <>
            <h3><IconeTabler nom="map-2" /> <span translate="no">{lu.zone.nom}</span></h3>
            <label>{cadres.cadre} <select value={mode} onChange={e => {
              const valeur = lireModeCadreDiagramme(e.target.value);
              if (valeur) cadrer(valeur);
            }}>{CADRES_DIAGRAMME.map(m => <option key={m} value={m}>{cadres.modes[m]}</option>)}</select></label>
            {traces.some(t => t.visible) || lu.couches.size > 0
              ? <Dessin lu={lu} etat={etat} mode={mode} refuser={refuser} />
              : <p role="status">Aucune couche visible.</p>}
            {mode !== "rectangle" && <p>{cadres.avis}</p>}
            <h3>Légende</h3>
            <div className="gd-diagramme-legende">
              {traces.filter(t => t.visible).map(t => <span key={t.type}><i className={t.type} />{noms[t.type]}</span>)}
            </div>
            {!!legendes?.length && <PanneauLegende couches={lu.couches} legendes={legendes}
              onRetour={id => document.getElementById(titre + id)?.focus()} />}
          </>}
        </section>
        <aside>
          <header><h3>Couches</h3><button type="button" disabled={historique.length < 2}
            onClick={() => modifier(h => h.slice(0, -1))}><IconeTabler nom="arrow-back-up" /> Annuler</button></header>
          {lu && traces.map((trace, i) => {
            const editer = (t: Trace) => ajouter({ carte, traces: traces.map(v => v === trace ? t : v) });
            return <Reglage key={trace.type} nom={noms[trace.type]} {...trace} indice={i} total={traces.length}
              basculer={() => editer({ ...trace, visible: !trace.visible })}
              deplacer={() => ajouter({ carte, traces: [...traces].reverse() })}
              opacifier={opacite => editer({ ...trace, opacite })}>
              <span translate="no">{lu.zone.provenanceDetail?.replaceAll("\u2192", "/") || lu.zone.provenance}</span>
              <div><span>Révision de la zone</span> {lu.zone.revision}</div>
            </Reglage>;
          })}
          {lignes.map((k, i) => {
            const source = lu?.couches.get(k.coucheId);
            return <Reglage key={k.coucheId} bloque={!lu} id={titre + k.coucheId} nom={source?.titre ?? k.coucheId} {...k}
              indice={i} total={lignes.length} basculer={() => ajouter({ traces, carte: basculerVisibilite(carte, k.coucheId) })}
              deplacer={sens => ajouter({ traces, carte: deplacerCouche(carte, k.coucheId, sens) })}
              opacifier={valeur => ajouter({ traces, carte: definirOpacite(carte, k.coucheId, valeur) })}>
              {source && <div translate="no">{source.version.source.titre} / {source.version.attribution} / {source.version.licence}</div>}
              {!lu ? <span>{erreur || "Vérification des sources"}</span> : <>
                <span>{source ? "Version figée" : "Version demandée"}</span> <span translate="no">{source?.version.libelle && source.version.libelle !== k.versionId ? source.version.libelle + " / " : ""}{k.versionId}</span>
              </>}
            </Reglage>;
          })}
          <div className="gd-diagramme-avis"><IconeTabler nom="alert-circle" />
            <div><strong>Irradiation non évaluée</strong><br /><span>Aucune source radiométrique qualifiée pour ce diagramme.</span></div>
          </div>
        </aside>
      </div>
    </div>
  </dialog>;
}

function Reglage(p: {
  nom: string; id?: string; bloque?: boolean; visible: boolean; opacite: number; indice: number; total: number;
  basculer(): void; deplacer(sens: 1 | -1): void; opacifier(valeur: number): void; children: React.ReactNode;
}) {
  const interrupteur = useRef<HTMLButtonElement>(null);
  const recentrer = useRef(false);
  function deplacer(sens: 1 | -1) {
    recentrer.current = true;
    p.deplacer(sens);
  }
  useLayoutEffect(() => {
    if (!recentrer.current) return;
    recentrer.current = false;
    interrupteur.current?.focus();
    interrupteur.current?.scrollIntoView({ block: "nearest" });
  }, [p.indice]);
  return <fieldset disabled={p.bloque} data-gd-reglage={p.id ? "carte" : "zone"}>
    <legend translate={p.id ? "no" : undefined}>{p.nom}</legend>
    <small>{p.children}</small>
    <div className="gd-diagramme-actions">
      <button ref={interrupteur} id={p.id} type="button" onClick={p.basculer} aria-pressed={p.bloque ? undefined : p.visible} aria-label="Afficher la couche">
        <IconeTabler nom={p.visible ? "eye" : "eye-off"} /></button>
      <button type="button" aria-label="Monter la couche" disabled={p.indice === 0} onClick={() => deplacer(1)}><IconeTabler nom="arrow-up" /></button>
      <button type="button" aria-label="Descendre la couche" disabled={p.indice === p.total - 1} onClick={() => deplacer(-1)}><IconeTabler nom="arrow-down" /></button>
      <span>{p.bloque ? "Indisponible" : p.visible ? "Visible" : "Masquée"}</span>
    </div>
    <label><span>Opacité</span><input type="range" min="0" max="100" value={Math.round(p.opacite * 100)}
      disabled={!p.visible} onChange={e => p.opacifier(e.currentTarget.valueAsNumber / 100)} />
      <output>{Math.round(p.opacite * 100)}%</output></label>
  </fieldset>;
}

function Dessin({ lu, etat, mode, refuser }: {
  lu: DiagrammeLu; etat: Etat; mode: ModeCadreDiagramme; refuser(motif: string): void;
}) {
  const id = useId();
  const forme = cadreDiagramme(mode);
  const pct = (n: number) => n * 100 / 220 + "%";
  const clipPath = forme.type === "cercle" ? `circle(${pct(forme.rayon)})`
    : forme.type === "polygone" ? `polygon(${forme.sommets.map(([x,y]) => pct(x) + " " + pct(y)).join(",")})`
    : `inset(${pct(forme.x)})`;
  return <figure>
    <div className="gd-diagramme-plan" style={{ clipPath }}>
      {lu.couches.size > 0 && <FondDiagramme lu={lu} composition={etat.carte} refuser={refuser} />}
      <svg viewBox="0 0 220 220" role="img" aria-label={lu.zone.nom}>
        <defs><marker id={id} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse">
          <circle cx="5" cy="5" r="4" fill="#ffe7b6" stroke="#913e13" strokeWidth="1.5" />
        </marker></defs>
        {etat.traces.slice().reverse().filter(t => t.visible).map(t =>
          <g key={t.type} data-gd-trace={t.type} opacity={t.opacite}>
            {lu.plan.chemins.map((d, i) => t.type === "contour"
              ? <path key={i} d={d} fillRule="evenodd" stroke="#1a6b70" fill="#88cbc0" fillOpacity=".52" />
              : <path key={i} d={d} fill="none" markerStart={`url(#${id})`} markerMid={`url(#${id})`} />)}
          </g>)}
      </svg>
    </div>
    <figcaption><IconeTabler nom="navigation" /><span>Nord en haut</span>
      <i style={{ width: (50 / 220 * 100) + "%" }} /><span>Environ</span> {libelleDistance(lu.plan.barreMetres)}
    </figcaption>
  </figure>;
}
