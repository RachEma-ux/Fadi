import { useEffect, useMemo, useState } from "react";
import { avancerTimeline, chapitreVoisin, etatTimeline, progressionDuChapitre } from "@parcours/geodata-model";
import debut from "@tabler/icons/outline/player-skip-back.svg";
import precedent from "@tabler/icons/outline/player-track-prev.svg";
import suivant from "@tabler/icons/outline/player-track-next.svg";
import lire from "@tabler/icons/outline/player-play.svg";
import pause from "@tabler/icons/outline/player-pause.svg";
import temps from "@tabler/icons/outline/clock-hour-3.svg";
import liste from "@tabler/icons/outline/list-numbers.svg";
import recit from "@tabler/icons/outline/timeline.svg";
import type { Instant, Narration } from "../../etat/pose-narrative";
import { IconeTabler } from "../IconeTabler";
import { SectionPliable, type SectionsOuvertes } from "./SectionPliable";
import "./recit-diagramme.css";

const icone = (src: string) => <img src={src} alt="" width="18" height="18" />;
// Cadence de présentation, indépendante de l'intervalle physique entre étapes.
const DUREE_CHAPITRE_MS = 3000;

export function RecitDiagramme({narration, calques, nomDe, sections, reduit, appliquer, auDebut}: {
  auDebut: boolean; narration: Narration; calques: Calques; nomDe: NomDeCouche; sections: SectionsOuvertes; reduit: boolean;
  appliquer(instant: Instant | null): void;
}) {
  const {timeline} = narration;
  const [position, placer] = useState<number | null>(auDebut ? 0 : null);
  const [depart, jouer] = useState<number | null>(null);
  const lecture = depart !== null;
  const p = position ?? 0;
  const etat = useMemo(() => etatTimeline(timeline, p), [timeline, p]);
  const dureeMs = timeline.etapes.length * DUREE_CHAPITRE_MS;
  useEffect(() => {
    appliquer(position !== null && etat.etat === "presente" ? etat : null);
  }, [appliquer, etat, position, narration, reduit]);
  useEffect(() => {
    if (depart === null) return;
    if (reduit) { placer(1); jouer(null); return; }
    // Une seule origine par lecture ou reprise, même si des images sont sautées.
    const origine = performance.now();
    let image: number;
    const avancer = (t: number) => {
      const progression = avancerTimeline(depart, 1, t - origine, { dureeMs, mouvementReduit: false });
      placer(progression);
      if (progression === 1) jouer(null);
      else image = requestAnimationFrame(avancer);
    };
    image = requestAnimationFrame(avancer);
    return () => cancelAnimationFrame(image);
  }, [depart, reduit, dureeMs]);
  if (etat.etat !== "presente") return null;
  const aller = (v: number | null) => { jouer(null); placer(v); };
  const avant = chapitreVoisin(timeline, p, "precedent");
  const apres = chapitreVoisin(timeline, p, "suivant");
  const visibles = calques.filter(c => position === null || etat.couches.includes(c.coucheId));
  const chapitre = timeline.etapes[etat.index]!;
  return <div className="gd-recit" data-gd-recit>
    <div className="gd-diagramme-actions" role="group" aria-label="Lecture du récit">
      <button type="button" aria-label="Début" onClick={() => aller(0)}>{icone(debut)}</button>
      <button type="button" aria-label="Précédent" disabled={avant === null} onClick={() => aller(avant)}>{icone(precedent)}</button>
      <button type="button" data-gd-lecture onClick={() => {
        if (reduit) { aller(1); return; }
        if (lecture) { jouer(null); return; }
        const debutLecture = p === 1 ? 0 : p;
        placer(debutLecture);
        jouer(debutLecture);
      }}>{icone(lecture ? pause : lire)}<span>{lecture ? "Mettre en pause" : "Lire"}</span></button>
      <button type="button" aria-label="Suivant" disabled={apres === null} onClick={() => aller(apres)}>{icone(suivant)}</button>
      <button type="button" disabled={position === null} onClick={() => aller(null)}>Vue initiale</button>
    </div>
    <SectionPliable nom="progression" sections={sections} avant={icone(recit)} titre="Progression narrative"
      resume={position === null ? "Vue initiale" : <><span data-gd-compteur role="status">{`Chapitre ${etat.index + 1} sur ${timeline.etapes.length}`}</span>
        {/* Pas d'annonce à chaque image : seul le chapitre est annoncé pendant la lecture. */}{" · "}<span translate="no" data-gd-avancement>{Math.round(p * 100)} %</span></>}>
      <input aria-label="Progression narrative" type="range" min="0" max="1" step="0.001" value={p}
        onChange={e => aller(e.currentTarget.valueAsNumber)} />
      {reduit && <small>Mouvement réduit. Accès direct sans transition.</small>}
      <p className="gd-instant">{icone(temps)} <span>Instant physique</span>
        {position === null ? <span>Non évalué</span> : <strong translate="no">{etat.instantMs.toLocaleString(document.documentElement.lang || "fr", {maximumFractionDigits: 3})} ms</strong>}</p>
    </SectionPliable>
    <SectionPliable nom="chapitres" sections={sections} avant={icone(liste)} titre="Chapitres"
      resume={position === null ? `${timeline.etapes.length} ${timeline.etapes.length > 1 ? "chapitres" : "chapitre"}` : <span translate="no">{chapitre.titre ?? chapitre.id}</span>}>
      <div className="gd-chapitres">{timeline.etapes.map((e, i) =>
        <button key={e.id} type="button" aria-pressed={position !== null && etat.index === i}
          onClick={() => aller(progressionDuChapitre(timeline, e.id))}>
          <small translate="no">{String(i + 1).padStart(2, "0")}</small><span translate="no">{e.titre ?? e.id}</span>
        </button>)}</div>
    </SectionPliable>
    <CalquesVisibles visibles={visibles} nomDe={nomDe} sections={sections} />
  </div>;
}

type Calques = readonly {coucheId: string}[];
/** Nom lisible d'une couche (jamais son identifiant technique). */
export type NomDeCouche = (coucheId: string) => string;

function CalquesVisibles({visibles, nomDe, sections}: {visibles: Calques; nomDe: NomDeCouche; sections: SectionsOuvertes}) {
  return <SectionPliable nom="calques-visibles" sections={sections} avant={<IconeTabler nom="stack-2" />} titre="Calques visibles"
    resume={visibles.length ? <span translate="no">{visibles.map(c => nomDe(c.coucheId)).join(", ")}</span> : "Aucun calque visible"}>
    {visibles.map(c => <div key={c.coucheId} translate="no" data-gd-calque-visible>{nomDe(c.coucheId)}</div>)}
    <small>L’espacement est graphique. Les altitudes restent inchangées.</small>
  </SectionPliable>;
}

export function SansRecit({calques, nomDe, sections}: {calques: Calques; nomDe: NomDeCouche; sections: SectionsOuvertes}) {
  return <div className="gd-recit" data-gd-sans-recit>
    <h3>{icone(recit)} <span>Aucune narration disponible.</span></h3>
    <CalquesVisibles visibles={calques} nomDe={nomDe} sections={sections} />
  </div>;
}
