import { useEffect, useId, useState } from "react";
import { directionRegard, lireHauteurOeil, type TypeVue, type VueDiagramme } from "@parcours/geodata-model";
import { IconeTabler } from "../IconeTabler";
import { MESSAGES_AXONOMETRIE as texte, MESSAGES_POINT_DE_VUE as m } from "./messages";

/** Enregistrement du point de vue avec le diagramme (GEO-100). */
export interface EnregistrementVue {
  /** Vue gardée dans le diagramme ouvert, enregistrée ou non. */
  readonly vue: VueDiagramme | undefined;
  /** Vrai si elle est celle de la révision enregistrée. */
  readonly enregistree: boolean;
  /** Diagramme publié, ou dont la preuve est à refaire : la vue ne s'y enregistre pas. */
  readonly figee: boolean;
  /** Absent : diagramme figé ou en cours d'envoi. */
  readonly enregistrer?: (vue: VueDiagramme) => void;
}

const PROJECTIONS = [["axonometrie", "box"], ["un-point", "un-point-de-fuite"], ["deux-points", "deux-points-de-fuite"]] as const;

export function BarreProjection({ type, projeter, tourner, zoomer, cadrer, selectionnerAuCentre }: {
  type: TypeVue; projeter(type: TypeVue): void; tourner(sens: 1 | -1): void; zoomer(facteur: number): void;
  cadrer(): void; selectionnerAuCentre(): void;
}) {
  // Les flèches suivent le diagramme vu d'en haut : à gauche, ce qui est devant part vers la gauche.
  const gestes = [
    ["rotate-clockwise", texte.gauche, () => tourner(1)], ["rotate", texte.droite, () => tourner(-1)],
    ["zoom-in", texte.rapprocher, () => zoomer(1.25)], ["zoom-out", texte.eloigner, () => zoomer(1 / 1.25)],
    ["focus-2", texte.cadrer, cadrer], ["vector", texte.selectionCentre, selectionnerAuCentre],
  ] as const;
  return <>
    <div className="gd-diagramme-actions gd-projections" role="group" aria-label={texte.typeProjection}>
      {PROJECTIONS.map(([t, icone]) => <button key={t} type="button" aria-pressed={t === type} aria-label={t === "axonometrie" ? m.axonometrie : undefined} data-gd-projection={t}
        onClick={() => { if (t !== type) projeter(t); }}>
        <IconeTabler nom={icone} /> <span>{m.projections[t]}</span></button>)}
    </div>
    <div className="gd-diagramme-actions gd-gestes-3d" role="group" aria-label={texte.navigation}>
      {gestes.map(([icone, nom, agir]) => <button key={icone} type="button" aria-label={nom} title={nom} onClick={agir}>
        <IconeTabler nom={icone} /> <span>{nom}</span></button>)}
    </div>
  </>;
}

const nombre = (v: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(v);

export function VueNommee({ vue }: { vue: VueDiagramme }) {
  return <><span>{m.projections[vue.type]}</span>
    {vue.type !== "axonometrie" && <>{", "}<span>{m.oeil}</span> <span>{`${nombre(vue.hauteurOeilM)} m`}</span></>}
    {", "}<span>{m.direction}</span> <span>{`${nombre(directionRegard(vue.azimutDeg))}°`}</span></>;
}

function Hauteur({ hauteurOeilM, plat, type, fixer, refuser }: {
  hauteurOeilM: number; plat: boolean; type: "un-point" | "deux-points"; fixer(h: number): void; refuser(refusee: boolean): void;
}) {
  const [saisie, saisir] = useState(() => nombre(hauteurOeilM));
  const aide = useId(), etat = useId();
  // Une saisie refusée part avec son champ : l'autre projection reprend la hauteur en place.
  useEffect(() => () => refuser(false), [refuser]);
  const lue = lireHauteurOeil(saisie);
  return <>
    <label><span>{m.hauteur}</span> <input type="text" inputMode="decimal" autoComplete="off" value={saisie} aria-invalid={!lue.ok}
      aria-describedby={`${aide} ${etat}`} data-gd-hauteur-oeil onChange={e => {
        saisir(e.target.value);
        const h = lireHauteurOeil(e.target.value);
        refuser(!h.ok);
        if (h.ok) fixer(h.hauteurOeilM);
      }} /></label>
    <small id={aide}><span>{m.depuis}</span> <span>{m.pivot[type]}</span></small>
    <p id={etat} role="status" data-gd-hauteur-etat>{!lue.ok ? <><span>{m.refus[lue.motif]}</span> <span>{m.gardee}</span> <span>{`${nombre(hauteurOeilM)} m.`}</span></>
      : plat && lue.hauteurOeilM === 0 ? m.plat : null}</p>
  </>;
}

export function PointDeVue({ vue, plat, enregistrement, fixerHauteur, lire, reprendre }: {
  /** Null : vue d'ouverture, en axonométrie. */
  vue: VueDiagramme | null; plat: boolean; enregistrement: EnregistrementVue | undefined;
  fixerHauteur(hauteurOeilM: number): void; lire(): VueDiagramme | null; reprendre(vue: VueDiagramme): void;
}) {
  const [refusee, refuser] = useState(false);
  const [reprise, noterReprise] = useState(0);
  const fuite = vue && vue.type !== "axonometrie" ? vue : null;
  if (!fuite && !enregistrement) return null;
  const gardee = enregistrement?.vue;
  const identique = !!gardee && JSON.stringify(gardee) === JSON.stringify(vue);
  return <fieldset className="gd-point-de-vue" data-gd-point-de-vue>
    <legend>{m.titre}</legend>
    {fuite && <Hauteur key={`${fuite.type}:${reprise}`} type={fuite.type} hauteurOeilM={fuite.hauteurOeilM} plat={plat} fixer={fixerHauteur} refuser={refuser} />}
    {enregistrement && <>
      <div className="gd-diagramme-actions">
        <button type="button" className="gd-principal" disabled={!enregistrement.enregistrer || identique || (!!fuite && refusee)}
          onClick={() => { const v = lire(); if (v) { if (!vue) reprendre(v); enregistrement.enregistrer?.(v); } }}>
          <IconeTabler nom="device-floppy" /> {m.enregistrer}</button>
        <button type="button" disabled={!gardee || (identique && !refusee)}
          onClick={() => { if (gardee) { refuser(false); noterReprise(n => n + 1); reprendre(gardee); } }}>
          <IconeTabler nom="history" /> {m.reprendre}</button>
      </div>
      {enregistrement.figee && <p data-gd-vue-figee>{m.figee}</p>}
      <p role="status" data-gd-vue-etat>{!gardee ? vue ? m.modifiee : m.aucune
        : !identique ? m.modifiee
        : <><span>{enregistrement.enregistree ? m.enregistree : m.gardeeAEnregistrer}</span>{" : "}<VueNommee vue={gardee} />.</>}</p>
    </>}
  </fieldset>;
}
