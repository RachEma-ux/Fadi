/**
 * Traduction de l'interface affichée (D-163) : en anglais, les textes et les attributs lisibles (title, aria-label,
 * placeholder, alt, aria-valuetext, aria-description) du document sont traduits à l'affichage et le restent quand
 * React les met à jour. Couche d'adaptation : aucun composant n'est réécrit. Ne sont jamais touchés : les champs
 * de saisie (valeurs), les blocs marqués `translate="no"` (données du projet, aperçus de documents), les scripts et
 * les styles. Sous un conteneur marqué `ZONE_CATALOGUE_ANGLAIS` (racine de la Planche), un texte déjà écrit par le
 * catalogue anglais de la Planche reste tel quel ; ailleurs, la liste ne joue pas.
 */
import type { Traducteur } from "./traduire";
import { definirSuiviTraduction, ZONE_CATALOGUE_ANGLAIS } from "./index";

const ATTRIBUTS = ["title", "aria-label", "placeholder", "alt", "label", "aria-valuetext", "aria-description", "aria-roledescription"];
/** Contenus jamais parcourus ; le texte d'une zone de saisie est une donnée (ses attributs se traduisent). */
const EXCLUS = new Set(["SCRIPT", "STYLE", "CODE", "PRE", "NOSCRIPT"]);
const TEXTE_EXCLU = new Set(["TEXTAREA"]);
/** Panneau traduit pour lui-même (Harmonie dans l'outil Parcelle) : la traduction du document qui le contient n'y entre pas. */
export const TRADUIT_A_PART = "data-traduit-a-part";

export function demarrerTraductionDom(t: Traducteur, racine: Node = document.body, page = true): () => void {
  /** Dernière valeur écrite par la traduction : une mutation qui la redonne vient de nous. */
  const ecrits = new WeakMap<Node, string>();
  const ecritsAttr = new WeakMap<Element, Map<string, string>>();

  const exclu = (n: Node | null): boolean => {
    for (let e: Node | null = n; e; e = e.parentNode) {
      if (e.nodeType !== 1) continue;
      const el = e as Element;
      if (EXCLUS.has(el.tagName) || (el as HTMLElement).isContentEditable) return true;
      if (el.getAttribute("translate") === "no") return true;
      if (el !== racine && el.hasAttribute(TRADUIT_A_PART) && !el.contains(racine)) return true;
    }
    return false;
  };

  const ZONE = `[${ZONE_CATALOGUE_ANGLAIS}]`;
  const dansZone = (el: Element | null): boolean => !!el?.closest(ZONE);

  const texte = (n: Text) => {
    const v = n.nodeValue ?? "";
    if (ecrits.get(n) === v) return;
    if (n.parentElement && TEXTE_EXCLU.has(n.parentElement.tagName)) return;
    if (exclu(n.parentNode)) return;
    // Un même mot peut se traduire autrement selon son contexte : la clé « mot [contexte] » passe avant « mot ».
    const contexte = n.parentElement?.getAttribute("data-contexte");
    const tr = (contexte && t.enContexte(v, contexte)) || t.traduire(v, dansZone(n.parentElement));
    if (tr !== v) {
      ecrits.set(n, tr);
      n.nodeValue = tr;
    }
  };

  const attribut = (el: Element, a: string) => {
    const v = el.getAttribute(a);
    if (v === null) return;
    const deja = ecritsAttr.get(el);
    if (deja?.get(a) === v) return;
    const tr = t.traduire(v, dansZone(el));
    if (tr !== v) {
      const m = deja ?? new Map<string, string>();
      m.set(a, tr);
      ecritsAttr.set(el, m);
      el.setAttribute(a, tr);
    }
  };

  const element = (el: Element) => {
    if (exclu(el)) return;
    for (const a of ATTRIBUTS) if (el.hasAttribute(a)) attribut(el, a);
    // Boutons « input » : leur libellé est leur valeur.
    if (el.tagName === "INPUT" && ["button", "submit", "reset"].includes((el as HTMLInputElement).type)) attribut(el, "value");
    const w = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (x) => (x.nodeType === 1 && (EXCLUS.has((x as Element).tagName) || (x as Element).getAttribute("translate") === "no" || (x as Element).hasAttribute(TRADUIT_A_PART)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let x = w.nextNode(); x; x = w.nextNode()) {
      if (x.nodeType === 3) texte(x as Text);
      else {
        const e = x as Element;
        for (const a of ATTRIBUTS) if (e.hasAttribute(a)) attribut(e, a);
        if (e.tagName === "INPUT" && ["button", "submit", "reset"].includes((e as HTMLInputElement).type)) attribut(e, "value");
      }
    }
  };

  if (racine.nodeType === 1) element(racine as Element);
  const obs = new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === "characterData") texte(m.target as Text);
      // Un attribut modifié après coup sous un bloc `translate="no"` reste tel quel, comme à l'insertion.
      else if (m.type === "attributes" && m.attributeName) {
        if (!exclu(m.target)) attribut(m.target as Element, m.attributeName);
      }
      else
        m.addedNodes.forEach((n) => {
          if (n.nodeType === 3) texte(n as Text);
          else if (n.nodeType === 1) element(n as Element);
        });
    }
  });
  const suivre = (n: Node) => obs.observe(n, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTS });
  suivre(racine);
  // Un nœud déplacé dans une autre fenêtre (Planche détachée) sort de `racine` : il s'observe pour lui-même. Dans la page,
  // un même observateur ne reçoit chaque changement qu'une fois, même s'il suit le nœud et son ancêtre.
  // Un panneau traduit à part (`traduirePanneau`) ne prend ni ne retire ce suivi, qui est celui de la page.
  if (page) definirSuiviTraduction(suivre);
  // Titre de l'onglet : celui de la page, jamais celui d'un panneau.
  if (!page) return () => obs.disconnect();
  const titre = () => {
    const tr = t.traduire(document.title);
    if (tr !== document.title) document.title = tr;
  };
  titre();
  const obsTitre = new MutationObserver(titre);
  const elTitre = document.querySelector("title");
  if (elTitre) obsTitre.observe(elTitre, { childList: true, characterData: true, subtree: true });
  return () => {
    definirSuiviTraduction(null);
    obs.disconnect();
    obsTitre.disconnect();
  };
}
