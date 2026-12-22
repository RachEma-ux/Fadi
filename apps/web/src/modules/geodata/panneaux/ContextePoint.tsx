/**
 * « Environnement et population » d'un lieu (B3), composant autonome du volet « Que sait-on d'ici ? » : `<ContextePoint
 * lon={…} lat={…} />`. Il lit lui-même `POST /contexte-point` quand le lieu change, sans allumer de grille sur la carte.
 * Avertissement toujours ouvert ; une section pliée par lecture, dont le titre porte déjà la valeur et son unité ou « Non
 * évalué » ; le détail donne la source, ou ce qui manque.
 */
import { useEffect, useState, type ReactNode } from "react";
import { formatNombre, type ContextePoint as Contexte, type LectureContexte, type SourceContextePoint } from "@parcours/geodata-model";
import { api, ErreurGeoData } from "../client";
import { distanceFr } from "../terrain-ops";

export type EtatContextePoint = { etat: "chargement" } | { etat: "erreur"; message: string } | { etat: "ok"; contexte: Contexte };

const ICONES = {
  /** Couches superposées. */
  occupationSol: "M12 4L4 8l8 4 8-4-8-4M4 12l8 4 8-4M4 16l8 4 8-4",
  /** Deux personnes. */
  population: "M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 3.1a4 4 0 0 1 0 7.8M21 21v-2a4 4 0 0 0-3-3.9",
  /** Haut-parleur et ondes. */
  bruit: "M6 15H4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h2l4-4v14l-4-4M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12",
  /** Triangle d'alerte. */
  risques: "M12 4L2.5 20h19L12 4M12 10v4M12 17v.01",
  /** Boussole. */
  roseDesVents: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M8 16l2-6 6-2-2 6-6 2",
  /** Thermomètre. */
  temperature: "M10 13.5V5a2 2 0 1 1 4 0v8.5a4 4 0 1 1-4 0M10 9h4",
} as const;
type Cle = keyof typeof ICONES;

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
      <dt>Cellule lue</dt><dd translate="no">{`≈ ${distanceFr(s.celluleM[0])} × ${distanceFr(s.celluleM[1])}`}</dd>
      {s.precision && <><dt>Précision déclarée</dt><dd translate="no">{s.precision}</dd></>}
      <dt>Licence</dt><dd translate="no">{s.licence}</dd>
    </dl>
  );
}

function Section<T>({ id, titre, l, valeur, note }: { id: Cle; titre: string; l: LectureContexte<T>; valeur?(v: T): string; note?: ReactNode }) {
  return (
    <details className="gd-site-rubrique" data-gd-contexte={id} data-gd-contexte-etat={l.etat}>
      <summary><Icone d={ICONES[id]} /><span>{titre}</span>{" : "}{l.etat === "evaluee" ? <strong data-gd-contexte-valeur>{valeur?.(l.valeur)}</strong> : <span className="gd-etat">Non évalué</span>}</summary>
      {l.etat === "evaluee" ? <>{note}<Source s={l.source} /></> : (
        <>
          {l.motif && <p className="gd-etat">{l.motif}</p>}
          {l.pieces.length > 0 && <><p>Ce qui manque :</p><ul className="gd-liste-simple" data-gd-contexte-pieces>{l.pieces.map((p) => <li key={p}>{p}</li>)}</ul></>}
        </>
      )}
    </details>
  );
}

export function VueContextePoint({ e, onRelire }: { e: EtatContextePoint; onRelire(): void }) {
  return (
    <section aria-label="Environnement et population" data-gd-contexte-point={e.etat}>
      <h3>Environnement et population</h3>
      {e.etat === "chargement" && <p role="status" className="gd-discret">Lecture de la base…</p>}
      {e.etat === "erreur" && <div className="gd-alerte" role="alert"><p>{e.message}</p><button type="button" onClick={onRelire}>Réessayer</button></div>}
      {e.etat === "ok" && (
        <>
          <p className="gd-alerte" role="note" data-gd-contexte-avertissement><Icone d={ICONES.risques} /><span>Valeurs d'une cellule de grille, pas d'une parcelle. Lecture non réglementaire.</span></p>
          <Section id="occupationSol" titre="Occupation du sol" l={e.contexte.occupationSol} valeur={(v) => v.libelle}
            note={<p className="gd-discret">Classe dominante de la cellule.</p>} />
          <Section id="population" titre="Population estimée" l={e.contexte.population} valeur={(v) => habitantsParCellule(v.habitants)}
            note={<p className="gd-discret">Estimation d'un modèle, pas un recensement.</p>} />
          <Section id="bruit" titre="Bruit" l={e.contexte.bruit} />
          <Section id="risques" titre="Risques" l={e.contexte.risques} />
          <Section id="roseDesVents" titre="Rose des vents" l={e.contexte.roseDesVents} />
          <Section id="temperature" titre="Température" l={e.contexte.temperature} />
        </>
      )}
    </section>
  );
}

export function ContextePoint({ lon, lat }: { lon: number; lat: number }) {
  const [lu, setLu] = useState<{ lon: number; lat: number; e: EtatContextePoint } | null>(null);
  const [essai, setEssai] = useState(0);
  useEffect(() => {
    let courant = true;
    const poser = (e: EtatContextePoint) => { if (courant) setLu({ lon, lat, e }); };
    poser({ etat: "chargement" });
    api.contextePoint(lon, lat).then(
      (contexte) => poser({ etat: "ok", contexte }),
      (x: unknown) => poser({ etat: "erreur", message: x instanceof ErreurGeoData ? x.message : "Lecture impossible pour l'instant." }),
    );
    return () => { courant = false; };
  }, [lon, lat, essai]);
  // Les valeurs d'un autre lieu ne restent jamais affichées, même le temps d'un rendu.
  const e: EtatContextePoint = lu && lu.lon === lon && lu.lat === lat ? lu.e : { etat: "chargement" };
  return <VueContextePoint e={e} onRelire={() => setEssai((n) => n + 1)} />;
}
