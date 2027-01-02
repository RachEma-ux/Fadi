/**
 * « Environnement et population » d'un lieu (B3), composant autonome du volet « Que sait-on d'ici ? » : `<ContextePoint
 * lon={…} lat={…} />`. Il lit lui-même `POST /contexte-point` quand le lieu change, sans allumer de grille sur la carte.
 * Avertissement toujours ouvert ; une section pliée par lecture, dont le titre porte déjà la valeur et son unité ou « Non
 * évalué » ; le détail donne la source, ou ce qui manque.
 */
import { useEffect, useState, type ReactNode } from "react";
import { formatNombre, type ContextePoint as Contexte, type LectureContexte, type SourceContextePoint } from "@parcours/geodata-model";
import { calculs } from "../calculs";
import { api, ErreurGeoData } from "../client";
import { distanceFr } from "../terrain-ops";
import { PliSite } from "./PliSite";

export type EtatContextePoint = { etat: "chargement" } | { etat: "erreur"; message: string } | { etat: "ok"; contexte: Contexte };

/** Triangle d'alerte. */
const ALERTE = "M12 4L2.5 20h19L12 4M12 10v4M12 17v.01";
type Cle = "occupationSol" | "population" | "bruit" | "risques" | "roseDesVents" | "temperature";

function Icone({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" focusable="false" style={{ verticalAlign: "text-bottom", marginRight: 6 }}><path d={d} /></svg>
  );
}

/** Habitants d'une cellule avec leur unité : une décimale sous 10, accord français (singulier sous 2). */
export function habitantsParCellule(n: number): string {
  const texte = formatNombre(n, n < 10 && !Number.isInteger(n) ? 1 : 0);
  return `${texte} ${Number(texte.replace(/[^\d,]/g, "").replace(",", ".")) < 2 ? "habitant" : "habitants"} par cellule`;
}

function Source({ s }: { s: SourceContextePoint }) {
  return (
    <dl className="gd-site-valeurs">
      <dt>Source</dt><dd translate="no">{s.attribution}</dd>
      <dt>Période</dt><dd translate="no">{s.periode}</dd>
      <dt>Cellule lue</dt><dd>{`≈ ${distanceFr(s.celluleM[0])} × ${distanceFr(s.celluleM[1])}`}</dd>
      {s.precision && <><dt>Précision déclarée</dt><dd translate="no">{s.precision}</dd></>}
      <dt>Licence</dt><dd translate="no">{s.licence}</dd>
    </dl>
  );
}

interface Plis { ouvert(id: string): boolean; basculer(id: string): void }

function Section<T>({ id, titre, l, valeur, note, plis }: { id: Cle; titre: string; l: LectureContexte<T>; valeur?(v: T): string; note?: ReactNode; plis: Plis }) {
  const evaluee = l.etat === "evaluee" && valeur;
  return (
    <PliSite id={`contexte-${id}`} titre={titre} ouvert={plis.ouvert(id)} basculer={() => plis.basculer(id)} classe="gd-site-rubrique"
      resume={{ parties: [{ texte: evaluee ? evaluee(l.valeur) : "Non évalué", traduire: true }], ton: l.etat === "evaluee" ? "evaluee" : "non-evaluee" }}
      attributs={{ "data-gd-contexte": id, "data-gd-contexte-etat": l.etat }}>
      {l.etat === "evaluee" ? <>{note}<Source s={l.source} /></> : (
        <>
          {l.motif && <p className="gd-etat">{l.motif}</p>}
          {l.pieces.length > 0 && <><p>Ce qui manque :</p><ul className="gd-liste-simple" data-gd-contexte-pieces>{l.pieces.map((x) => <li key={x}>{x}</li>)}</ul></>}
        </>
      )}
    </PliSite>
  );
}

export function VueContextePoint({ e, onRelire }: { e: EtatContextePoint; onRelire(): void }) {
  // Sections ouvertes, gardées d'un lieu à l'autre tant que le volet reste ouvert.
  const [ouvertes, setOuvertes] = useState<ReadonlySet<string>>(() => new Set());
  const plis: Plis = {
    ouvert: (id) => ouvertes.has(id),
    basculer: (id) => setOuvertes((o) => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n; }),
  };
  return (
    <section aria-label="Environnement et population" data-gd-contexte-point={e.etat}>
      <h3>Environnement et population</h3>
      {e.etat === "chargement" && <p role="status" className="gd-discret">Lecture de la base…</p>}
      {e.etat === "erreur" && <div className="gd-alerte" role="alert"><p>{e.message}</p><button type="button" onClick={onRelire}>Réessayer</button></div>}
      {e.etat === "ok" && (
        <>
          <p className="gd-alerte" role="note" data-gd-contexte-avertissement><Icone d={ALERTE} /><span>Valeurs d'une cellule de grille, pas d'une parcelle. Lecture non réglementaire.</span></p>
          <Section id="occupationSol" plis={plis} titre="Occupation du sol" l={e.contexte.occupationSol} valeur={(v) => v.libelle}
            note={<p className="gd-discret">Classe dominante de la cellule.</p>} />
          <Section id="population" plis={plis} titre="Population estimée" l={e.contexte.population} valeur={(v) => habitantsParCellule(v.habitants)}
            note={<p className="gd-discret">Estimation d'un modèle, pas un recensement.</p>} />
          <Section id="bruit" plis={plis} titre="Bruit" l={e.contexte.bruit} />
          <Section id="risques" plis={plis} titre="Risques" l={e.contexte.risques} />
          <Section id="roseDesVents" plis={plis} titre="Rose des vents" l={e.contexte.roseDesVents} />
          <Section id="temperature" plis={plis} titre="Température" l={e.contexte.temperature} />
        </>
      )}
    </section>
  );
}

/** `onEtat` (stable) reçoit chaque état lu : la ligne d'ensemble du volet compte ces rubriques avec les autres. */
export function ContextePoint({ lon, lat, onEtat }: { lon: number; lat: number; onEtat?(e: EtatContextePoint): void }) {
  const [lu, setLu] = useState<{ lon: number; lat: number; e: EtatContextePoint } | null>(null);
  const [essai, setEssai] = useState(0);
  useEffect(() => {
    const poser = (e: EtatContextePoint) => { setLu({ lon, lat, e }); onEtat?.(e); };
    poser({ etat: "chargement" });
    const calcul = calculs.lancer("contexte-point", (signal) => api.contextePoint(lon, lat, signal));
    void calcul.issue.then((i) => {
      if (i.etat === "ok") poser({ etat: "ok", contexte: i.valeur });
      else if (i.etat === "erreur") poser({ etat: "erreur", message: i.erreur instanceof ErreurGeoData ? i.erreur.message : "Lecture impossible pour l'instant." });
    });
    return calcul.annuler;
  }, [lon, lat, essai, onEtat]);
  // Les valeurs d'un autre lieu ne restent jamais affichées, même le temps d'un rendu.
  const e: EtatContextePoint = lu && lu.lon === lon && lu.lat === lat ? lu.e : { etat: "chargement" };
  return <VueContextePoint e={e} onRelire={() => setEssai((n) => n + 1)} />;
}
