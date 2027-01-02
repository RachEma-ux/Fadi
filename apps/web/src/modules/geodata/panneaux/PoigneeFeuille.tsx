/**
 * Poignée de la feuille glissante de la fiche (GWS-477), au téléphone seulement (la règle de style la masque au bureau).
 * Glisser change la hauteur, lâcher la pose sur l'une des trois ; toucher passe à la suivante ; flèches haut et bas au
 * clavier. Pendant le geste, la hauteur s'écrit sur le volet lui-même : la page n'est pas redessinée à chaque mouvement.
 */
import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { bornerPart, cranALacher, cranAuToucher, cranVoisin, LIBELLES_FEUILLE, PARTS_FEUILLE, type CranFeuille } from "../etat/feuille-ops";

/** Déplacement en deçà duquel le geste reste un simple toucher (px). */
const SEUIL_GLISSE = 6;

export function PoigneeFeuille({ cran, onCran }: { cran: CranFeuille; onCran(c: CranFeuille): void }) {
  const geste = useRef<{ volet: HTMLElement; y: number; hauteur: number; utile: number; part: number; glisse: boolean; dernier: { y: number; t: number }; vitesse: number } | null>(null);
  const aGlisse = useRef(false);
  const poser = (e: PointerEvent<HTMLButtonElement>) => {
    const volet = e.currentTarget.closest<HTMLElement>("aside");
    const utile = volet ? volet.offsetHeight / PARTS_FEUILLE[cran] : 0;
    if (!volet || !utile) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    aGlisse.current = false;
    geste.current = { volet, y: e.clientY, hauteur: volet.offsetHeight, utile, part: PARTS_FEUILLE[cran], glisse: false, dernier: { y: e.clientY, t: e.timeStamp }, vitesse: 0 };
  };
  const glisser = (e: PointerEvent<HTMLButtonElement>) => {
    const g = geste.current;
    if (!g || (!g.glisse && Math.abs(e.clientY - g.y) < SEUIL_GLISSE)) return;
    g.glisse = true;
    const dt = (e.timeStamp - g.dernier.t) / 1000;
    if (dt > 0) g.vitesse = (g.dernier.y - e.clientY) / g.utile / dt;
    g.dernier = { y: e.clientY, t: e.timeStamp };
    g.part = bornerPart((g.hauteur + g.y - e.clientY) / g.utile);
    g.volet.style.setProperty("--gd-feuille", String(g.part));
    g.volet.classList.add("gd-feuille-glisse");
  };
  const lacher = (e: PointerEvent<HTMLButtonElement>, annule = false) => {
    const g = geste.current;
    geste.current = null;
    if (!g?.glisse) return;
    aGlisse.current = !annule;
    // Le doigt s'est arrêté avant de se lever : sa vitesse d'avant ne compte plus.
    const arret = annule ? cran : cranALacher(g.part, e.timeStamp - g.dernier.t > 100 ? 0 : g.vitesse);
    g.volet.classList.remove("gd-feuille-glisse");
    g.volet.style.setProperty("--gd-feuille", String(PARTS_FEUILLE[arret]));
    onCran(arret);
  };
  const clavier = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    onCran(cranVoisin(cran, e.key === "ArrowUp" ? 1 : -1));
  };
  return (
    <button type="button" className="gd-poignee-feuille" aria-label={LIBELLES_FEUILLE[cran]} title="Changer la hauteur de la fiche (glisser, toucher ou flèches)" data-gd-poignee-feuille={cran}
      onPointerDown={poser} onPointerMove={glisser} onPointerUp={lacher} onPointerCancel={(e) => lacher(e, true)} onKeyDown={clavier}
      // Le clic qui suit un glissement ne change pas la hauteur une seconde fois.
      onClick={() => { if (aGlisse.current) { aGlisse.current = false; return; } onCran(cranAuToucher(cran)); }}>
      <span aria-hidden="true" />
    </button>
  );
}
