/**
 * Mode Profil de Source (SRC-166) : une coupe droite du même relief relié que la 3D, version et empreinte imposées au serveur.
 * La coupe traverse la zone commune à la donnée et au relief ; sa direction et sa place se règlent ici.
 */
import { useEffect, useState } from "react";
import { api, type ProfilRecu } from "../../client";
import { longueurApprochee } from "../../terrain-ops";
import { IconeTabler } from "../IconeTabler";
import { ControleProfil, GraphiqueProfil } from "../Terrain";
import { ChoixSurface, useChoixSurface } from "./ChoixSurface";
import { modeTroisD as m, motifsModesNatifs } from "./messages";
import type { SurfaceOuvrable, SurfacesSource } from "./surfaces-source";
import { messageLectureSurface } from "./use-surface";
import "./ModeTroisD.css";

export type DirectionCoupe = "ouest-est" | "sud-nord";
/** Points lus le long d'une coupe : assez pour la largeur du graphique ; un point plus serré que la grille est dit interpolé. */
const POINTS_COUPE = 200;

/** Deux extrémités de la coupe, à `place` (0 à 100) de la zone commune. */
export function ligneCoupe([o, s, e, n]: SurfaceOuvrable["emprise"], direction: DirectionCoupe, place: number): [number, number][] {
  const t = place / 100;
  if (direction === "ouest-est") { const y = s + (n - s) * t; return [[o, y], [e, y]]; }
  const x = o + (e - o) * t;
  return [[x, s], [x, n]];
}

type Lecture = { readonly etat: "lecture" } | { readonly etat: "erreur"; readonly message: string } | { readonly etat: "pret"; readonly recu: ProfilRecu };

function Coupe({ surface }: { readonly surface: SurfaceOuvrable }) {
  const [direction, setDirection] = useState<DirectionCoupe>("ouest-est");
  const [place, setPlace] = useState(50);
  const [demandee, setDemandee] = useState(50);
  const [essai, setEssai] = useState(0);
  const [lecture, setLecture] = useState<Lecture>({ etat: "lecture" });
  const { versionId, empreinte, produit } = surface.lien;
  const cle = JSON.stringify([versionId, empreinte, surface.emprise, direction, demandee, essai]);
  useEffect(() => {
    const controle = new AbortController();
    const ligne = ligneCoupe(surface.emprise, direction, demandee);
    setLecture({ etat: "lecture" });
    api.terrainProfilVersion(ligne, longueurApprochee(ligne) / POINTS_COUPE, produit, { versionId, empreinte }, controle.signal)
      .then((recu) => { if (!controle.signal.aborted) setLecture({ etat: "pret", recu }); })
      .catch((e: unknown) => { if (!controle.signal.aborted) setLecture({ etat: "erreur", message: messageLectureSurface(e) }); });
    return () => controle.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la clé porte toute la demande.
  }, [cle]);
  const reference = lecture.etat === "pret" ? lecture.recu.sources[0]?.referenceVerticale : undefined;
  const lancer = () => setDemandee(place);
  return <>
    <div className="gd-source-relief-reglages">
      <label><span>{m.direction}</span>
        <select value={direction} data-gd-source-profil-direction onChange={(e) => setDirection(e.target.value === "sud-nord" ? "sud-nord" : "ouest-est")}>
          <option value="ouest-est">{m.ouestEst}</option><option value="sud-nord">{m.sudNord}</option></select></label>
      <label><span>{direction === "ouest-est" ? m.placeSudNord : m.placeOuestEst}</span>
        <input type="range" min={1} max={99} value={place} data-gd-source-profil-place aria-valuetext={`${place} %`}
          onChange={(e) => setPlace(Number(e.target.value))} onPointerUp={lancer} onKeyUp={lancer} onBlur={lancer} />
        <output translate="no">{place} %</output></label>
    </div>
    {lecture.etat === "lecture" && <p role="status">{m.lectureEnCours}</p>}
    {lecture.etat === "erreur" && <div role="alert" className="gd-alerte"><p>{lecture.message}</p>
      <button type="button" onClick={() => setEssai((n) => n + 1)}><IconeTabler nom="rotate-clockwise" /> {m.relire}</button></div>}
    {lecture.etat === "pret" && (reference?.statut === "non-declaree" ? <p className="gd-alerte">{motifsModesNatifs["reference-verticale-non-declaree"]}</p>
      : <><p><strong translate="no">{surface.lien.titre}</strong></p><GraphiqueProfil recu={lecture.recu} onSurvol={() => {}} /><ControleProfil recu={lecture.recu} /></>)}
  </>;
}

export function ModeProfil({ surfaces }: { readonly surfaces: SurfacesSource }) {
  const choix = useChoixSurface(surfaces);
  return choix.surface ? <div data-gd-source-profil>
    <ChoixSurface surfaces={surfaces} choix={choix} />
    <Coupe key={choix.surface.cle} surface={choix.surface} />
  </div> : null;
}
