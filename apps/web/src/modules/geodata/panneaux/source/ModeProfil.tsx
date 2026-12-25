/**
 * Mode Profil / Coupe de Source (SRC-166, C05-220) : une ligne choisie sur une seule version de relief, imposée au serveur
 * avec l'empreinte de son fichier. La coupe traverse la zone d'étude active ou, sans elle, la zone commune à la donnée
 * retenue et au relief ; les points saisis valent partout. Rien n'est lu avant « Tracer le profil ».
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { EmpriseWgs84 } from "@parcours/geodata-model";
import { api, ErreurGeoData, type ProfilRecu, type ZoneRecue } from "../../client";
import { traceDepuisCoordonnees } from "../../etat/outils-ops";
import { empriseGeometrie, longueurApprochee, nombreFr, texteReference } from "../../terrain-ops";
import { IconeTabler } from "../IconeTabler";
import { SommairePliable } from "../SommairePliable";
import { ControleProfil, GraphiqueProfil } from "../Terrain";
import { modeTroisD, profilSource as m } from "./messages";
import type { EtatReliefsProfil, LigneProfil, ReliefEcarte, ReliefProfil } from "./reliefs-profil";
import "./ModeTroisD.css";

export type DirectionCoupe = Exclude<LigneProfil, "points">;
export type LigneTracee = readonly (readonly [number, number])[];
/** Points lus le long d'une ligne : assez pour la largeur du graphique ; un point plus serré que la grille est dit interpolé. */
const POINTS_COUPE = 200;

/** Deux extrémités de la coupe, à `place` (0 à 100) de l'emprise. */
export function ligneCoupe([o, s, e, n]: EmpriseWgs84, direction: DirectionCoupe, place: number): [number, number][] {
  const t = place / 100;
  if (direction === "ouest-est") { const y = s + (n - s) * t; return [[o, y], [e, y]]; }
  const x = o + (e - o) * t;
  return [[x, s], [x, n]];
}

/** Refus du serveur : un relief retiré, remplacé ou dont le fichier a changé se relit ; le reste se réessaie. */
export function refusProfil(e: unknown): { readonly message: string; readonly change: boolean } {
  if (e instanceof ErreurGeoData) {
    if ([403, 404, 409, 410].includes(e.statut)) return { message: m.change, change: true };
    return { message: e.statut === 422 ? m.sansAltitude : e.statut === 413 ? m.tropLongue : m.echec, change: false };
  }
  return { message: e instanceof Error && /attestée|Profil invalide/.test(e.message) ? m.nonAtteste : m.echec, change: false };
}

type Lecture = { readonly cle: string; readonly ligne: LigneTracee } & (
  | { readonly etat: "lecture" }
  | { readonly etat: "erreur"; readonly message: string; readonly change: boolean }
  | { readonly etat: "pret"; readonly recu: ProfilRecu });

export function ModeProfil({ etat, zone, onLigne }: {
  readonly etat: EtatReliefsProfil; readonly zone: ZoneRecue | null;
  /** Ligne du profil ouvert, à montrer sur la carte de Source ; null : aucune. */
  readonly onLigne?: ((ligne: LigneTracee | null) => void) | undefined;
}) {
  const { choix, choisir } = etat;
  const admis = etat.lecture.etat === "pret" ? etat.lecture.reliefs.admis : [];
  const ecartes = etat.lecture.etat === "pret" ? etat.lecture.reliefs.ecartes : [];
  const relief: ReliefProfil | undefined = admis.find((r) => r.jeu.versionId === choix.versionId) ?? admis[0];
  const emprise = empriseGeometrie(zone?.geometrie ?? null) ?? relief?.liaison?.emprise ?? null;
  const ligne: LigneProfil = emprise ? choix.ligne : "points";
  const [saisie, setSaisie] = useState<string | null>(null);
  const [lecture, setLecture] = useState<Lecture | null>(null);
  const controle = useRef<AbortController | null>(null);
  // Un résultat ne reste affiché que pour le relief et la ligne qui l'ont produit.
  const cle = JSON.stringify([relief?.jeu.versionId, relief?.empreinte, ligne, ligne === "points" ? choix.points : [emprise, choix.place]]);
  const courante = lecture?.cle === cle ? lecture : null;
  const tracee = courante?.etat === "pret" ? courante.ligne : null;
  useEffect(() => { onLigne?.(tracee); }, [tracee, onLigne]);
  useEffect(() => () => { controle.current?.abort(); onLigne?.(null); }, [onLigne]);
  if (!relief) return null;
  const { jeu, empreinte, liaison } = relief;

  const tracer = (e: FormEvent) => {
    e.preventDefault();
    let sommets: [number, number][];
    if (ligne === "points" || !emprise) {
      const r = traceDepuisCoordonnees("profil", choix.points);
      if ("erreur" in r) { setSaisie(r.erreur); return; }
      sommets = r.trace.sommets;
    } else sommets = ligneCoupe(emprise, ligne, choix.place);
    const longueur = longueurApprochee(sommets);
    if (longueur < jeu.pas.metres) { setSaisie(m.tropCourte); return; }
    setSaisie(null);
    controle.current?.abort();
    const c = controle.current = new AbortController();
    setLecture({ cle, ligne: sommets, etat: "lecture" });
    api.terrainProfilVersion(sommets, longueur / POINTS_COUPE, jeu.produit, { versionId: jeu.versionId, empreinte }, c.signal)
      .then((recu) => { if (!c.signal.aborted) setLecture({ cle, ligne: sommets, etat: "pret", recu }); })
      .catch((err: unknown) => { if (!c.signal.aborted) setLecture({ cle, ligne: sommets, etat: "erreur", ...refusProfil(err) }); });
  };
  const modifier = (c: Parameters<typeof choisir>[0]) => { setSaisie(null); choisir(c); };
  return <div className="gd-source-profil" data-gd-source-profil>
    <form onSubmit={tracer}>
      <label className="gd-champ">{m.relief}
        <select value={jeu.versionId} data-gd-source-profil-relief onChange={(e) => modifier({ versionId: e.target.value })}>
          {admis.map((r) => <option key={r.jeu.versionId} value={r.jeu.versionId} translate="no">{r.jeu.titre}</option>)}
        </select></label>
      {liaison && <p className="gd-discret" data-gd-source-profil-liaison><span>{m.relie}</span>{" "}<span translate="no">{liaison.titre}</span></p>}
      <dl className="gd-terrain-sources">
        <Ligne nom={modeTroisD.nature}><dd data-gd-source-profil-nature>{jeu.produit === "MNT" ? modeTroisD.mnt : modeTroisD.mns}</dd></Ligne>
        <Ligne nom={m.systeme}><dd translate="no" data-gd-source-profil-altitude>{texteReference(jeu.referenceVerticale)}</dd></Ligne>
        <Ligne nom={modeTroisD.grille}><dd>{`${nombreFr(jeu.pas.metres, jeu.pas.metres % 1 ? 1 : 0)} m`}</dd></Ligne>
        <Ligne nom={modeTroisD.dateDonnees}>{jeu.date ? <dd translate="no">{jeu.date}</dd> : <dd>{modeTroisD.nonDeclaree}</dd>}</Ligne>
        <Ligne nom={modeTroisD.attribution}><dd translate="no">{jeu.attribution}</dd></Ligne>
      </dl>
      <label className="gd-champ">{m.ligne}
        <select value={ligne} data-gd-source-profil-direction onChange={(e) => modifier({ ligne: e.target.value as LigneProfil })}>
          {emprise && <option value="ouest-est">{m.lignes["ouest-est"]}</option>}
          {emprise && <option value="sud-nord">{m.lignes["sud-nord"]}</option>}
          <option value="points">{m.lignes.points}</option>
        </select></label>
      {ligne === "points" ? <>
        <label className="gd-champ">{m.points}
          <textarea rows={3} required value={choix.points} data-gd-source-profil-points onChange={(e) => modifier({ points: e.target.value })} /></label>
        <p className="gd-discret">{m.aidePoints}</p>
      </> : <>
        <p className="gd-discret">{zone ? <><span>{m.dansZone}</span>{" "}<span translate="no">{`« ${zone.nom} »`}</span></> : m.dansCommune}</p>
        <div className="gd-source-relief-reglages">
          <label><span>{ligne === "ouest-est" ? modeTroisD.placeSudNord : modeTroisD.placeOuestEst}</span>
            <input type="range" min={1} max={99} value={choix.place} data-gd-source-profil-place aria-valuetext={`${choix.place} %`}
              onChange={(e) => modifier({ place: Number(e.target.value) })} />
            <output translate="no">{choix.place} %</output></label>
        </div>
      </>}
      {saisie && <p role="alert" className="gd-alerte">{saisie}</p>}
      <button type="submit" disabled={courante?.etat === "lecture" || etat.relecture} data-gd-source-profil-tracer>{m.tracer}</button>
    </form>
    {(courante?.etat === "lecture" || etat.relecture) && <p role="status">{etat.relecture ? m.relecture : modeTroisD.lectureEnCours}</p>}
    {courante?.etat === "erreur" && !etat.relecture && <div role="alert" className="gd-alerte" data-gd-source-profil-refus><p>{courante.message}</p>
      {courante.change && <button type="button" onClick={() => { setLecture(null); etat.relire(); }}><IconeTabler nom="rotate-clockwise" /> <span>{m.relire}</span></button>}</div>}
    {courante?.etat === "pret" && (courante.recu.points.some((p) => p.altitude !== null) ? <section aria-label={m.resultat} data-gd-source-profil-resultat>
      <h4>{m.resultat}</h4>
      <p className="gd-discret"><span>{m.systeme}</span>{" : "}<span translate="no">{texteReference(jeu.referenceVerticale)}</span></p>
      <GraphiqueProfil recu={courante.recu} onSurvol={() => {}} /><ControleProfil recu={courante.recu} />
    </section> : <p className="gd-alerte" role="status">{m.sansAltitude}</p>)}
    <ReliefsEcartes ecartes={ecartes} />
  </div>;
}

/** Reliefs écartés, pliés, chacun avec toutes ses causes : dans le mode ouvert, et sous les commandes quand il est fermé. */
export function ReliefsEcartes({ ecartes }: { readonly ecartes: readonly ReliefEcarte[] }) {
  return ecartes.length === 0 ? null : <details className="gd-source-profil-ecartes" data-gd-source-profil-ecartes>
    <SommairePliable titre={m.ecartes} resume={ecartes.length === 1 ? m.unRelief : m.nReliefs.replace("{0}", String(ecartes.length))} />
    <ul className="gd-liste">{ecartes.map((r) => <li key={r.cle}><strong translate="no">{r.titre}</strong>{" : "}<span>{r.motifs.join(" ; ")}</span></li>)}</ul>
  </details>;
}

const Ligne = ({ nom, children }: { nom: string; children: React.ReactNode }) => <div className="gd-terrain-ligne-source"><dt>{nom}</dt>{children}</div>;
