import { useCallback, useMemo, useRef } from "react";
import type { AnnotationPlan } from "@parcours/geodata-model";
import { placerReperes, type VueAxonometrie } from "../../etat/adaptateur-axonometrie";
import { Statut, SYMBOLE_REPERE } from "../AnnotationsPlan";
import { MESSAGES_AXONOMETRIE as texte } from "./messages";

export interface ReperesVue {
  readonly centre: readonly [number, number] | undefined;
  /** Repères des calques visibles, dans l’ordre du plan. */
  readonly annotations: readonly AnnotationPlan[];
  readonly choisi: string | undefined;
  choisir(id: string): void;
}

const VIDE: readonly AnnotationPlan[] = [];
const ECART = 16;

/** Pose les repères sur la vue, sans rendu React à chaque image : la scène donne leur position en pixels. */
export function usePlacementReperes(vue: Extract<VueAxonometrie, { etat: "disponible" }>, reperes: ReperesVue | undefined) {
  const [lon, lat] = reperes?.centre ?? [];
  // La liste est refaite à chaque rendu de l’éditeur ; les annotations, elles, ne changent qu’avec le brouillon.
  const annotations = useStable(reperes?.annotations ?? VIDE);
  const { places, absents } = useMemo(() => placerReperes(vue.calques,
    lon === undefined || lat === undefined ? undefined : [lon, lat], annotations), [vue, lon, lat, annotations]);
  const calque = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, readonly [number, number] | null>());
  const poser = useCallback((id: string, point: readonly [number, number] | null) => {
    positions.current.set(id, point);
    const zone = calque.current;
    const bouton = zone?.querySelector<HTMLElement>(`[data-gd-repere-3d="${CSS.escape(id)}"]`);
    if (!zone || !bouton) return;
    bouton.hidden = !point;
    if (point) bouton.style.transform = `translate(${point[0]}px,${point[1]}px)`;
    const etiquette = zone.querySelector<HTMLElement>(`[data-gd-etiquette-3d="${CSS.escape(id)}"]`);
    if (!etiquette) return;
    const trait = zone.querySelector<SVGLineElement>("line")!;
    etiquette.hidden = !point;
    trait.style.display = point ? "" : "none";
    if (!point) return;
    // L’étiquette reste entière dans l’image, au-dessus du repère quand la place le permet.
    const { offsetWidth: l, offsetHeight: h } = etiquette;
    const x = Math.max(4, Math.min(zone.clientWidth - l - 4, point[0] + ECART));
    const y = point[1] - h - ECART * 1.5 >= 4 ? point[1] - h - ECART * 1.5 : Math.min(zone.clientHeight - h - 4, point[1] + ECART * 1.5);
    etiquette.style.transform = `translate(${x}px,${y}px)`;
    trait.setAttribute("x1", String(point[0]));
    trait.setAttribute("y1", String(point[1]));
    trait.setAttribute("x2", String(x + Math.min(l / 2, 24)));
    trait.setAttribute("y2", String(y < point[1] ? y + h : y));
  }, []);
  /** Un repère vu à travers un autre calque est atténué : il ne semble pas posé dessus. */
  const voiler = useCallback((id: string, voile: boolean) => {
    const bouton = calque.current?.querySelector<HTMLElement>(`[data-gd-repere-3d="${CSS.escape(id)}"]`);
    if (bouton) bouton.dataset["gdVoile"] = voile ? "oui" : "non";
  }, []);
  /** Une étiquette nouvellement montrée prend la dernière position connue de son repère. */
  const reposer = useCallback((element: HTMLDivElement | null) => {
    const id = element?.getAttribute("data-gd-etiquette-3d");
    if (id) poser(id, positions.current.get(id) ?? null);
  }, [poser]);
  return { places, absents, poser, voiler, calque, reposer };
}

function useStable(liste: readonly AnnotationPlan[]) {
  const garde = useRef(liste);
  if (garde.current.length !== liste.length || garde.current.some((a, i) => a !== liste[i])) garde.current = liste;
  return garde.current;
}

export function ReperesAxonometrie({ placement, reperes }: { placement: ReturnType<typeof usePlacementReperes>; reperes: ReperesVue }) {
  const actif = placement.places.find(p => p.annotation.id === reperes.choisi)?.annotation;
  return <div className="gd-axonometrie-reperes" ref={placement.calque} role="group" aria-label={texte.reperes}>
    {actif && <svg aria-hidden="true"><line stroke={actif.repere.couleur} strokeWidth={actif.repere.epaisseur}
      strokeDasharray={actif.repere.trait === "tirets" ? "4 3" : undefined} /></svg>}
    {placement.places.map(({ annotation: a }) => <button key={a.id} type="button" hidden data-gd-repere-3d={a.id}
      aria-pressed={a === actif} aria-label={a.texte} translate="no" onClick={() => reperes.choisir(a.id)}>
      <svg aria-hidden="true" width={a.repere.taille} height={a.repere.taille} viewBox="-16 -16 32 32">
        <path d={SYMBOLE_REPERE} transform={`rotate(${a.repere.angle})`} fill={a.repere.couleur} stroke="var(--gd-fond)" strokeWidth="1" />
      </svg>
    </button>)}
    {actif && <div key={actif.id} ref={placement.reposer} hidden className="gd-repere-texte" data-gd-etiquette-3d={actif.id}>
      <strong translate="no">{actif.texte}</strong><br /><Statut p={actif.repere.preuve} /></div>}
  </div>;
}
