/**
 * Rail des panneaux de la Console de Studio (`/studio/console/outil`) : une icône par panneau du domaine affiché, un seul
 * panneau ouvert à la fois ; un clic l'ouvre, un second le ferme. Au premier usage sur ordinateur, le premier panneau
 * utilisable du domaine est ouvert ; ensuite, le choix de la personne est gardé sur l'appareil. Au téléphone, tout est
 * fermé à l'ouverture et le panneau monte du bas. Une sélection n'ouvre jamais un panneau : elle marque son icône.
 */
import { useEffect, useRef, type KeyboardEvent as ClavierReact } from "react";
import type { DomaineStudio } from "../domaines/definitions";
import type { FonctionStudio } from "../domaines/domaines";
import { ariaRaccourci, libelleRaccourci } from "../planche2d/raccourcis";

export type IdPanneauRail = "proprietes" | "volume-3d" | Exclude<FonctionStudio, "outils" | "planches" | "portee-annuler">;

export interface PanneauRail {
  readonly id: IdPanneauRail;
  readonly titre: string;
  /** Le panneau lit une étude de projet : il s'ouvre et le dit, mais n'est jamais ouvert d'office. */
  readonly indisponible: boolean;
}

/** Tracé propre à chaque panneau (24 × 24), distinct des icônes d'outils et de commandes. */
export const TRACES_PANNEAUX: Readonly<Record<IdPanneauRail, string>> = Object.freeze({
  proprietes: "M4 7h9M17 7h3M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM4 17h3M11 17h9M9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z",
  "volume-3d": "M9 3 3 6.5v7L9 17l6-3.5v-7L9 3ZM3 6.5 9 10l6-3.5M9 10v7M13 20h8M17 17h4",
  elements: "M9 6h11M9 12h11M9 18h11M4 5h2v2H4ZM4 11h2v2H4ZM4 17h2v2H4Z",
  exigences: "M8 3h8v4H8ZM8 5H5v16h14V5h-3M9 14l2 2 4-4",
  "scenes-rendus": "M3 5h18v14H3ZM3 16l5-5 4 4 3-3 6 5M16 9h.01",
  publications: "M14 3H6v18h12V7l-4-4ZM14 3v4h4M12 18v-6M9.5 14.5 12 12l2.5 2.5",
  "commentaires-observations": "M4 4h12v8H9l-3 3v-3H4ZM19 9h1v8h-2v3l-3-3h-4",
  revisions: "M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4M12 8v4l3 2",
  metre: "M5 3h14v18H5ZM8 6h8v3H8ZM8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01M16 17h.01",
});

/** Choix gardé par domaine : un panneau, ou `null` (fermé) ; absent : jamais choisi. */
export type ChoixPanneaux = Partial<Record<DomaineStudio, IdPanneauRail | null>>;

const CLE = "fadi.studio.console.panneaux";

/** Relit le choix gardé ; une valeur inconnue est ignorée. Pur. */
export function lireChoixPanneaux(texte: string | null): ChoixPanneaux {
  try {
    const lu: unknown = texte ? JSON.parse(texte) : null;
    if (!lu || typeof lu !== "object" || Array.isArray(lu)) return {};
    return Object.fromEntries(Object.entries(lu).filter(([, v]) => v === null || (typeof v === "string" && Object.hasOwn(TRACES_PANNEAUX, v))));
  } catch { return {}; }
}
export const choixPanneauxGarde = (): ChoixPanneaux => { try { return lireChoixPanneaux(localStorage.getItem(CLE)); } catch { return {}; } };
export const garderChoixPanneaux = (c: ChoixPanneaux): void => { try { localStorage.setItem(CLE, JSON.stringify(c)); } catch { /* stockage refusé : le choix vaut pour la page */ } };

/** Panneau montré : le choix s'il existe encore, sinon le premier panneau utilisable (ordinateur), sinon aucun. Pur. */
export function panneauMontre(rail: readonly PanneauRail[], choix: IdPanneauRail | null | undefined, telephone: boolean): IdPanneauRail | null {
  if (choix === null) return null;
  if (choix !== undefined && rail.some((p) => p.id === choix)) return choix;
  return telephone ? null : rail.find((p) => !p.indisponible)?.id ?? null;
}

/** Raccourci du n-ième panneau (0 = premier), dans la notation de la table clavier ; `null` au-delà du neuvième. */
export const raccourciPanneau = (i: number): string | null => (i >= 0 && i < 9 ? `Ctrl+Shift+${i + 1}` : null);

/** Rang du panneau visé, lu sur la touche physique : Maj change le caractère sur un clavier français ou suisse. Pur. */
export function rangDuRaccourci(e: Pick<KeyboardEvent, "ctrlKey" | "shiftKey" | "altKey" | "metaKey" | "code">): number | null {
  if (!e.ctrlKey || !e.shiftKey || e.altKey || e.metaKey) return null;
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
  return m ? Number(m[1]) - 1 : null;
}

export const idPanneau = (id: string): string => `studio-panneau-${id}`;

export function RailPanneaux({ panneaux, actif, selection, clavier, surChoix }: {
  panneaux: readonly PanneauRail[];
  actif: IdPanneauRail | null;
  /** Un objet est choisi : l'icône Propriétés porte une marque. */
  selection: boolean;
  /** Les raccourcis agissent (aucune boîte de dialogue ouverte). */
  clavier: boolean;
  surChoix: (id: IdPanneauRail | null) => void;
}) {
  const suivi = useRef({ panneaux, actif, surChoix });
  suivi.current = { panneaux, actif, surChoix };
  useEffect(() => {
    if (!clavier) return;
    const touche = (e: KeyboardEvent) => {
      const rang = rangDuRaccourci(e);
      if (rang === null) return;
      // Pris avant le reste du clavier : sur un clavier suisse, Ctrl+Maj+1 vaut aussi le zoom de la page.
      e.preventDefault();
      e.stopImmediatePropagation();
      const p = suivi.current.panneaux[rang];
      if (p && !e.repeat) suivi.current.surChoix(suivi.current.actif === p.id ? null : p.id);
    };
    window.addEventListener("keydown", touche, true);
    return () => window.removeEventListener("keydown", touche, true);
  }, [clavier]);
  const fleches = (e: ClavierReact<HTMLElement>) => {
    const boutons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
    const i = boutons.indexOf(e.target as HTMLButtonElement);
    const n = boutons.length;
    const j = { ArrowDown: (i + 1) % n, ArrowUp: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key];
    if (i < 0 || j === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    boutons[j]?.focus();
  };
  return (
    <div className="studio-rail" role="toolbar" aria-orientation="vertical" aria-label="Panneaux du domaine" onKeyDown={fleches} data-studio-rail>
      {panneaux.map((p, i) => {
        const r = raccourciPanneau(i);
        const marque = p.id === "proprietes" && selection;
        return (
          <button key={p.id} type="button" aria-pressed={p.id === actif} aria-controls={idPanneau(p.id)} aria-keyshortcuts={r ? ariaRaccourci(r) : undefined}
            onClick={() => surChoix(p.id === actif ? null : p.id)} data-studio-rail-panneau={p.id} data-studio-rail-indisponible={p.indisponible ? "" : undefined} data-studio-rail-selection={marque ? "" : undefined}>
            <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={TRACES_PANNEAUX[p.id]} /></svg>
            <span className="studio-rail-bulle">
              <span>{p.titre}</span>
              {marque && <small>Sélection en cours</small>}
              {p.indisponible && <small>Indisponible dans la Console</small>}
              {r && <kbd aria-hidden="true">{libelleRaccourci(r)}</kbd>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
