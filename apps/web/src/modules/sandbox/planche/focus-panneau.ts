import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from "react";

/** Champs où l'on écrit : au toucher, y poser le focus fait monter le clavier de l'écran. */
const CHAMP_TEXTE = "input:not([type]), input[type=text], input[type=number], input[type=search], input[type=email], input[type=url], input[type=password], textarea, [contenteditable=true]";
const champTexte = (e: Element | null): boolean => e?.matches(CHAMP_TEXTE) === true;
/** Une recherche filtre une liste : elle n'est jamais une saisie à appliquer. */
const recherche = (e: Element | null): boolean => e?.matches("input[type=search], input[data-planche-recherche]") === true;
/** Surfaces qui ont leur propre Échap dans un panneau. */
const IMBRIQUE = "[role=dialog], [role=menu], [role=listbox]";

export interface OptionsFocusPanneau {
  /** Racine de la Planche : le panneau ouvert y est cherché par son identifiant. */
  readonly racine: RefObject<HTMLElement | null>;
  /** Panneau ouvert (`data-planche-panneau`), ou null. */
  readonly panneau: string | null;
  /** Un tracé est en cours : le focus reste au dessin. */
  readonly enCours: () => boolean;
  /** Modèle courant : une saisie suivie d'un changement du modèle est appliquée. */
  readonly modele: () => unknown;
  readonly fermer: () => void;
  /** Dit à la personne qu'un second Échap ferme le panneau malgré la saisie en cours. */
  readonly prevenir: () => void;
}

type EchapPanneau = Pick<globalThis.KeyboardEvent, "key" | "defaultPrevented" | "preventDefault" | "stopPropagation">;

/**
 * Accès au clavier des panneaux de la Planche, une seule règle pour tous :
 * - le focus entre dans le panneau que la personne ouvre (colonne, menu, raccourci), pas dans celui qu'un geste dans le
 *   dessin ouvre ni pendant un tracé ; à la fermeture il revient d'où il vient ;
 * - Échap ferme le panneau seulement si le focus y est ; ailleurs il garde son rôle dans le dessin. Un champ
 *   touché répond d'abord et rend la main au panneau ; un champ intact ferme le panneau tout de suite ;
 * - au toucher, l'ouverture ne pose jamais le focus dans un champ : le clavier de l'écran ne monte pas ;
 * - dans une recherche, Échap vide d'abord le texte, puis ferme le panneau, sans avertir : rien n'est perdu ;
 * - une saisie en cours n'est pas perdue sans être dite : le premier Échap prévient, le second ferme.
 * Rend le gestionnaire `onKeyDown` à poser sur la racine.
 */
export function useFocusPanneaux({ racine, panneau, enCours, modele, fermer, prevenir }: OptionsFocusPanneau): (e: KeyboardEvent<HTMLElement>) => void {
  const geste = useRef<"dessin" | "doigt" | "autre" | null>(null);
  const saisis = useRef(new Map<Element, { readonly avant: string; modele: unknown }>());
  const prevenu = useRef(false);
  const lire = useRef(modele);
  lire.current = modele;
  const trouver = () => (panneau === null ? null : racine.current?.querySelector<HTMLElement>(`.planche-panneau[data-planche-panneau="${CSS.escape(panneau)}"]`) ?? null);

  // Dernier geste de la personne : dit qui ouvre le panneau, et si c'est au doigt.
  useEffect(() => {
    const r = racine.current;
    if (!r) return;
    const pointe = (e: PointerEvent) => {
      geste.current = (e.target as Element).closest?.("[data-planche-vue]") ? "dessin" : e.pointerType === "touch" ? "doigt" : "autre";
    };
    const touche = () => void (geste.current = "autre");
    // Un champ d'un panneau : sa valeur au premier changement, pour reconnaître une saisie laissée en cours.
    const avant = (e: Event) => {
      const c = e.target as HTMLInputElement;
      if (champTexte(c) && !recherche(c) && c.closest(".planche-panneau") && !saisis.current.has(c)) saisis.current.set(c, { avant: c.value, modele: null });
    };
    const saisie = (e: Event) => {
      prevenu.current = false;
      const x = saisis.current.get(e.target as Element);
      if (x) x.modele = lire.current();
    };
    // Entrée valide le champ : ce n'est plus une saisie en cours.
    const valide = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Enter") saisis.current.delete(e.target as Element);
    };
    // Échap dans un champ : le champ répond d'abord (il peut rendre sa valeur ou se refermer), puis le panneau prend le focus.
    const echapChamp = (e: globalThis.KeyboardEvent) => {
      const c = e.target as HTMLElement;
      const p = e.key === "Escape" && champTexte(c) && !recherche(c) && !c.closest(IMBRIQUE) ? c.closest<HTMLElement>(".planche-panneau") : null;
      if (!p) return;
      setTimeout(() => {
        const actif = p.ownerDocument.activeElement;
        if (p.isConnected && (actif === c || !actif || actif === p.ownerDocument.body)) entrer(p);
      });
    };
    r.addEventListener("pointerdown", pointe, true);
    r.addEventListener("keydown", touche, true);
    r.addEventListener("keydown", valide, true);
    r.addEventListener("keydown", echapChamp, true);
    r.addEventListener("beforeinput", avant, true);
    r.addEventListener("input", saisie, true);
    return () => {
      r.removeEventListener("pointerdown", pointe, true);
      r.removeEventListener("keydown", touche, true);
      r.removeEventListener("keydown", valide, true);
      r.removeEventListener("keydown", echapChamp, true);
      r.removeEventListener("beforeinput", avant, true);
      r.removeEventListener("input", saisie, true);
    };
  }, [racine]);

  const ouvreur = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    saisis.current.clear();
    prevenu.current = false;
    const p = trouver();
    if (!p) return;
    const doc = p.ownerDocument;
    const actif = doc.activeElement as HTMLElement | null;
    if (actif && actif !== doc.body && !p.contains(actif)) ouvreur.current = actif;
    if (geste.current === null || geste.current === "dessin" || enCours()) return;
    if (!p.contains(actif) || (geste.current === "doigt" && champTexte(actif))) entrer(p);
    return () => {
      // Le panneau est déjà retiré : le focus qu'il tenait est retombé sur la page.
      const reste = doc.activeElement;
      if (reste && reste !== doc.body && !p.contains(reste)) return;
      const retour = ouvreur.current?.isConnected ? ouvreur.current : racine.current?.querySelector<HTMLElement>("[data-planche-vue]");
      retour?.focus({ preventScroll: true });
    };
  }, [panneau]);

  // Un bouton utilisé qui disparaît ou se grise laisse le focus retomber sur la page : Échap reste au panneau qui le tenait.
  const repondre = useRef<(e: EchapPanneau, cible: Element) => void>(() => {});
  useEffect(() => {
    const p = trouver();
    if (!p) return;
    const doc = p.ownerDocument;
    let tenait = p.contains(doc.activeElement);
    const suivre = (e: Event) => void (tenait = p.contains(e.target as Node));
    const echap = (e: globalThis.KeyboardEvent) => {
      if (tenait && p.isConnected && e.target === doc.body) repondre.current(e, p);
    };
    doc.addEventListener("focusin", suivre, true);
    doc.addEventListener("pointerdown", suivre, true);
    doc.addEventListener("keydown", echap);
    return () => {
      doc.removeEventListener("focusin", suivre, true);
      doc.removeEventListener("pointerdown", suivre, true);
      doc.removeEventListener("keydown", echap);
    };
  }, [panneau]);

  repondre.current = (e, cible) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    const p = trouver();
    if (!p?.contains(cible)) return;
    // Le menu par familles est ouvert par-dessus : Échap le ferme d'abord.
    if (racine.current?.querySelector("[data-planche-deux-temps]")) return;
    const imbrique = cible.closest(IMBRIQUE);
    if (imbrique && imbrique !== p && p.contains(imbrique)) return;
    e.preventDefault();
    e.stopPropagation();
    if (recherche(cible) && (cible as HTMLInputElement).value !== "") return void vider(cible as HTMLInputElement);
    const laissee = (c: Element) => {
      const v = saisis.current.get(c);
      return v !== undefined && c.isConnected && p.contains(c) && !["", v.avant].includes((c as HTMLInputElement).value) && v.modele === lire.current();
    };
    const enSaisie = [...saisis.current.keys()].some(laissee);
    // Une recherche vide n'a rien à répondre : le panneau prévient ou se ferme aussitôt.
    if (champTexte(cible) && !recherche(cible)) {
      // Le champ répond d'abord : s'il s'est refermé, a rendu sa valeur ou garde une saisie, le panneau reste ouvert.
      const champ = cible as HTMLInputElement, valeur = champ.value;
      setTimeout(() => {
        if (!enSaisie && champ.isConnected && champ.value === valeur && p.isConnected) fermer();
      });
      return;
    }
    if (enSaisie && !prevenu.current) {
      prevenu.current = true;
      prevenir();
      return;
    }
    fermer();
  };
  return (e) => repondre.current(e, e.target as Element);
}

function entrer(p: HTMLElement): void {
  if (!p.hasAttribute("tabindex")) p.tabIndex = -1;
  p.focus({ preventScroll: true });
}

/** Vide le champ comme le ferait la personne : le panneau reçoit le changement et sa liste revient entière. */
function vider(champ: HTMLInputElement): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(champ, "");
  champ.dispatchEvent(new Event("input", { bubbles: true }));
}
