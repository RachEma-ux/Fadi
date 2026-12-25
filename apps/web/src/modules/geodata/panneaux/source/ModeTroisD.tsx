/**
 * Mode 3D de Source (SRC-169) : une donnée retenue, son relief relié, une lecture attestée. La légende et le bilan de lecture
 * viennent du reçu et restent lisibles quand la vue ne peut pas s'ouvrir (sans WebGL2, contexte perdu).
 */
import { lazy, Suspense, useMemo, useRef, useState } from "react";
import rotationGauche from "@tabler/icons/outline/rotate.svg";
import rotationDroite from "@tabler/icons/outline/rotate-clockwise.svg";
import zoomAvant from "@tabler/icons/outline/zoom-in.svg";
import zoomArriere from "@tabler/icons/outline/zoom-out.svg";
import { PALETTE_ALTITUDE, type RecuSurface, type ThemeContexte } from "@parcours/geodata-model";
import { degrade, nombreFr, texteReference } from "../../terrain-ops";
import { IconeTabler } from "../IconeTabler";
import { ChoixSurface, useChoixSurface } from "./ChoixSurface";
import { ContexteTroisD } from "./ContexteTroisD";
import { useContexte, type ContextePrepare } from "./contexte-source";
import { modeTroisD as m } from "./messages";
import { maillerSurface } from "./surface-3d";
import type { SurfacesSource } from "./surfaces-source";
import { useSurface } from "./use-surface";
import type { ArretVue, CommandesVue, ReglagesVue } from "./VueRelief3D";
import "./ModeTroisD.css";

const VueRelief3D = lazy(() => import("./VueRelief3D").then((x) => ({ default: x.VueRelief3D })));
const EXAGERATION_MAX = 10;
const metres = (v: number | null) => v === null ? m.nonEvaluee : `${nombreFr(v, 2)} m`;

function Vue({ recu, contexte, masques, arret, setArret }: { readonly recu: RecuSurface; readonly contexte: ContextePrepare | null; readonly masques: ReadonlySet<ThemeContexte>; readonly arret: ArretVue | null; readonly setArret: (a: ArretVue | null) => void }) {
  const maillage = useMemo(() => maillerSurface(recu), [recu]);
  const [reglages, setReglages] = useState<ReglagesVue>({ couleur: "altitude", exageration: 1 });
  const commandes = useRef<CommandesVue>(null);
  if (!maillage) return <p role="status" className="gd-alerte" data-gd-source-3d-vide>{m.tropPeu}</p>;
  if (arret) return <div role="alert" className="gd-alerte" data-gd-source-3d-repli={arret}>
    <p>{m.arrets[arret]}</p>
    {arret !== "webgl2" && <button type="button" onClick={() => setArret(null)}><IconeTabler nom="rotate-clockwise" /> {m.rouvrir}</button>}
  </div>;
  return <div className="gd-source-relief">
    <Suspense fallback={<p role="status" className="gd-source-relief-canevas">{m.ouverture}</p>}>
      <VueRelief3D maillage={maillage} contexte={contexte} masques={masques} reglages={reglages} onArret={setArret} commandes={commandes} libelle={m.vue} />
    </Suspense>
    <div className="gd-source-relief-barre" role="group" aria-label={m.navigation}>
      <button type="button" onClick={() => commandes.current?.cadrer()} data-gd-source-3d-cadrer><IconeTabler nom="focus-2" /> {m.cadrer}</button>
      <button type="button" aria-label={m.gauche} title={m.gauche} onClick={() => commandes.current?.tourner(1)}><img src={rotationGauche} alt="" width="18" height="18" /></button>
      <button type="button" aria-label={m.droite} title={m.droite} onClick={() => commandes.current?.tourner(-1)}><img src={rotationDroite} alt="" width="18" height="18" /></button>
      <button type="button" aria-label={m.rapprocher} title={m.rapprocher} onClick={() => commandes.current?.zoomer(1.25)}><img src={zoomAvant} alt="" width="18" height="18" /></button>
      <button type="button" aria-label={m.eloigner} title={m.eloigner} onClick={() => commandes.current?.zoomer(0.8)}><img src={zoomArriere} alt="" width="18" height="18" /></button>
      <span className="gd-discret">{m.glisser}</span>
    </div>
    <div className="gd-source-relief-reglages">
      <label><span>{m.hauteurs}</span>
        <input type="range" min={1} max={EXAGERATION_MAX} step={1} value={reglages.exageration} data-gd-source-3d-exageration
          aria-valuetext={`×${reglages.exageration}`} onChange={(e) => { const exageration = Number(e.target.value); setReglages((r) => ({ ...r, exageration })); }} />
        <output translate="no" data-gd-source-3d-echelle>×{reglages.exageration}</output></label>
      <span className="gd-discret">{reglages.exageration === 1 ? m.vraies : m.exagerees}</span>
      <label><span>{m.couleurs}</span>
        <select value={reglages.couleur} data-gd-source-3d-couleur onChange={(e) => { const couleur = e.target.value === "unie" ? "unie" as const : "altitude" as const; setReglages((r) => ({ ...r, couleur })); }}>
          <option value="altitude">{m.parAltitude}</option><option value="unie">{m.unie}</option></select></label>
    </div>
    {reglages.couleur === "altitude" && <p className="gd-source-relief-palette">
      <span>{`${nombreFr(maillage.min, 1)} m`}</span><i aria-hidden="true" style={{ background: degrade(PALETTE_ALTITUDE) }} /><span>{`${nombreFr(maillage.max, 1)} m`}</span></p>}
  </div>;
}

function Legende({ recu }: { readonly recu: RecuSurface }) {
  const { valides, lues } = recu.couverture, p = recu.provenance, n = recu.grille.facteur;
  return <section aria-label={m.legende} className="gd-source-relief-legende" data-gd-source-3d-legende>
    <p><strong translate="no">{p.titre}</strong></p>
    <dl>
      <div><dt>{m.nature}</dt><dd>{recu.produit === "MNT" ? m.mnt : m.mns}</dd></div>
      <div><dt>{m.grille}</dt><dd>{`${nombreFr(recu.pas.metres, recu.pas.metres < 1 ? 2 : 1)} m`}</dd></div>
      <div><dt>{m.lecture}</dt><dd data-gd-source-3d-facteur={n}>{n === 1 ? m.toutes : `Une cellule lue sur ${nombreFr(n * n, 0)}`}</dd></div>
      <div><dt>{m.reference}</dt><dd>{texteReference(recu.referenceVerticale)}</dd></div>
      {valides < lues && <div><dt>{m.sansValeur}</dt><dd>{`${nombreFr(lues - valides, 0)} cellules sur ${nombreFr(lues, 0)}`}</dd></div>}
      <div><dt>{m.precision}</dt><dd>{metres(recu.precision.mesureeM ?? recu.precision.declareeM)}</dd></div>
      <div><dt>{m.dateDonnees}</dt><dd>{p.date ?? m.nonDeclaree}</dd></div>
      <div><dt>{m.attribution}</dt><dd translate="no">{p.attribution}</dd></div>
      <div><dt>{m.licence}</dt><dd translate="no">{p.licence}</dd></div>
    </dl>
  </section>;
}

export function ModeTroisD({ surfaces }: { readonly surfaces: SurfacesSource }) {
  const choix = useChoixSurface(surfaces);
  const [essai, setEssai] = useState(0);
  return choix.surface ? <div data-gd-source-3d>
    <ChoixSurface surfaces={surfaces} choix={choix} />
    <Lecture key={choix.surface.cle} surface={choix.surface} essai={essai} relire={() => setEssai((n) => n + 1)} />
  </div> : null;
}

function Lecture({ surface, essai, relire }: { readonly surface: SurfacesSource["ouvertes"][number]; readonly essai: number; readonly relire: () => void }) {
  const lecture = useSurface(surface, essai);
  if (lecture.etat === "lecture") return <p role="status">{m.lectureEnCours}</p>;
  if (lecture.etat === "erreur") return <div role="alert" className="gd-alerte" data-gd-source-3d-erreur><p>{lecture.message}</p>
    <button type="button" onClick={relire}><IconeTabler nom="rotate-clockwise" /> {m.relire}</button></div>;
  return <Relief recu={lecture.recu} emprise={surface.emprise} />;
}

function Relief({ recu, emprise }: { readonly recu: RecuSurface; readonly emprise: SurfacesSource["ouvertes"][number]["emprise"] }) {
  const [essai, setEssai] = useState(0);
  const [masques, setMasques] = useState<ReadonlySet<ThemeContexte>>(new Set());
  const [arret, setArret] = useState<ArretVue | null>(null);
  const contexte = useContexte(emprise, recu, essai);
  const basculer = (t: ThemeContexte) => setMasques((avant) => { const s = new Set(avant); if (!s.delete(t)) s.add(t); return s; });
  return <>
    <Vue recu={recu} contexte={contexte?.etat === "pret" ? contexte.contexte : null} masques={masques} arret={arret} setArret={setArret} />
    <Legende recu={recu} />
    <ContexteTroisD lecture={contexte} masques={masques} basculer={arret ? null : basculer} relire={() => setEssai((n) => n + 1)} />
  </>;
}
