import { useEffect, useRef, useState } from "react";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { heureSuisse } from "../contexte-osm-ops";
import { api } from "../client";
import { lireDiagramme, type LectureDiagramme } from "../etat/diagramme";
import { legendesEffectives } from "../etat/legende-effective";
import { lireEpoque, zonesDe, type LectureEpoque } from "../etat/epoque-diagramme";
import type { Etat } from "../etat/revisions-diagramme";
import { useAnnotations } from "./AnnotationsPlan";
import { PanneauLegende } from "./consultation";
import { DessinDiagramme } from "./DessinDiagramme";
import { IconeTabler } from "./IconeTabler";
import { MESSAGES_EPOQUE as M } from "./diagramme/messages";

const rien = () => {};
const VIDE: Etat = { carte: COMPOSITION_INITIALE, traces: [], mode: "rectangle" };
type Lu = { epoque: LectureEpoque | undefined; lecture?: LectureDiagramme };

/** PLA-517 : une composition enregistrée, avec la zone telle qu'elle était. Lecture seule : rien ne passe à l'éditeur. */
export function EpoqueDiagramme({ reference, revenir }: { reference: { id: string; revision: number }; revenir(): void }) {
  const [lu, recevoir] = useState<Lu>();
  const [incident, refuser] = useState("");
  const retour = useRef<HTMLButtonElement>(null);
  useEffect(() => { retour.current?.focus(); }, []);
  useEffect(() => {
    let actif = true;
    recevoir(undefined);
    refuser("");
    void (async (): Promise<Lu> => {
      const epoque = await lireEpoque(reference).catch(() => undefined);
      if (epoque?.etat !== "disponible") return { epoque };
      return { epoque, lecture: await lireDiagramme(epoque.zone, epoque.carte, { ...api, zones: zonesDe(epoque) }) };
    })().then(r => { if (actif) recevoir(r); });
    return () => { actif = false; };
  }, [reference.id, reference.revision]);
  const epoque = lu?.epoque;
  const dessinable = lu?.lecture && !lu.lecture.erreur ? lu.lecture : undefined;
  const etat: Etat = epoque?.etat === "disponible" ? { carte: epoque.carte, traces: epoque.traces, mode: epoque.mode } : VIDE;
  const notes = useAnnotations(dessinable, etat, false, true, rien, rien);
  const legendes = dessinable ? legendesEffectives(etat.carte, dessinable.colorations, dessinable.categories, dessinable.couches) : [];
  const motif = epoque?.etat === "non_conservee" ? M.nonConservee : lu && (!epoque || lu.lecture?.erreur) ? lu.lecture?.erreur ?? M.indisponible : incident;
  return <section className="gd-epoque" data-gd-epoque={!lu ? "lecture" : motif ? "indisponible" : "disponible"} aria-label={M.titre}>
    <h3><IconeTabler nom="history" /> {M.titre}</h3>
    {epoque?.etat === "disponible" && <p><strong translate="no">{epoque.nom}</strong>{" · "}<span>{M.revision}</span> {epoque.revision}{" · "}
      <span>{M.zone}</span> {epoque.zone.revision}{" · "}
      <span>{M.enregistree}</span> <time dateTime={epoque.creeLe}>{heureSuisse(epoque.creeLe)}</time> <span>(heure suisse)</span></p>}
    {!lu ? <p role="status">{M.lecture}</p> : motif ? <p role="alert">{motif}</p> : <p role="status">{M.lectureSeule}{epoque?.etat === "disponible" && epoque.nonRepris && <>{" "}{M.nonRepris}</>}</p>}
    <button type="button" ref={retour} onClick={revenir}><IconeTabler nom="arrow-left" /> {M.revenir}</button>
    {!motif && dessinable && <>
      <DessinDiagramme notes={notes} terrain={undefined} lu={dessinable} etat={etat} mode={etat.mode} refuser={refuser} />
      {!!legendes.length && <PanneauLegende couches={dessinable.couches} legendes={legendes} />}
    </>}
  </section>;
}
