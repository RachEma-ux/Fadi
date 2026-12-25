/**
 * Clavier virtuel du téléphone. Par défaut, Chrome pour Android (108 et suivants) et Safari pour iPhone ne réduisent que la
 * fenêtre visible (`visualViewport`) : la page garde sa hauteur, ni `100dvh` ni `@media (max-height)` ne changent. D'autres
 * navigateurs réduisent la page elle-même. Les deux cas se lisent ici, sans donnée d'appareil.
 */

/** En deçà, la hauteur change pour une autre raison (barre d'adresse du navigateur). */
export const SEUIL_CLAVIER = 120;

export interface EtatFenetre {
  /** Plus grande hauteur de page vue à cette largeur, clavier fermé (px). */
  readonly reference: number;
  /** Fenêtre visible : hauteur, décalage sous le haut de la page fixe, agrandissement au pincement. */
  readonly hauteur: number;
  readonly decalage: number;
  readonly echelle: number;
}

/** Bord haut du clavier, dans le repère des éléments fixes (px) ; `null` : clavier fermé. */
export function bordClavier({ reference, hauteur, decalage, echelle }: EtatFenetre): number | null {
  return reference - hauteur * echelle > SEUIL_CLAVIER ? decalage + hauteur : null;
}

/**
 * Pose la rangée de saisie au-dessus du clavier tant qu'elle a le focus : attribut `data-clavier` et variable
 * `--clavier-bord` sur `pied` (la mise en forme est dans sandbox.css). Sans `visualViewport`, rien ne change.
 */
export function suivreClavier(pied: HTMLElement): () => void {
  const w = pied.ownerDocument.defaultView;
  const vv = w?.visualViewport;
  if (!w || !vv) return () => undefined;
  const page = pied.ownerDocument.documentElement;
  let largeur = page.clientWidth, reference = page.clientHeight;
  const maj = () => {
    if (page.clientWidth !== largeur) {
      largeur = page.clientWidth;
      reference = page.clientHeight;
    }
    reference = Math.max(reference, page.clientHeight);
    const bord = pied.contains(pied.ownerDocument.activeElement) ? bordClavier({ reference, hauteur: vv.height, decalage: vv.offsetTop, echelle: vv.scale }) : null;
    if (bord === null) {
      delete pied.dataset["clavier"];
      pied.style.removeProperty("--clavier-bord");
    } else {
      pied.dataset["clavier"] = "ouvert";
      pied.style.setProperty("--clavier-bord", `${bord}px`);
    }
  };
  // Le focus passe du champ à OK : lu une fois le nouvel élément actif, la rangée ne bouge pas sous le doigt.
  const sortie = (e: FocusEvent) => { if (!(e.relatedTarget instanceof w.Node) || !pied.contains(e.relatedTarget)) w.setTimeout(maj, 0); };
  maj();
  vv.addEventListener("resize", maj);
  vv.addEventListener("scroll", maj);
  w.addEventListener("resize", maj);
  pied.addEventListener("focusin", maj);
  pied.addEventListener("focusout", sortie);
  return () => {
    vv.removeEventListener("resize", maj);
    vv.removeEventListener("scroll", maj);
    w.removeEventListener("resize", maj);
    pied.removeEventListener("focusin", maj);
    pied.removeEventListener("focusout", sortie);
  };
}
