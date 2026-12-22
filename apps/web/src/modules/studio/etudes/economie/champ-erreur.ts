import { conventionInvalide, type Langue } from "./resumes-sections";
import type { SaisieCadre } from "./cadre-etude";

/**
 * Studio 06 · sections pliables : champ ou section en cause d'un enregistrement refusé. La page passe à l'onglet,
 * ouvre la section, y amène la vue et le focus (le champ, ou le titre de la section s'il n'y a pas de champ
 * unique), et marque le champ `aria-invalid` jusqu'à sa prochaine saisie.
 */
export interface ChampErreur {
  onglet: "cadrer" | "donnees" | "analyser" | "comparer";
  /** Clé de la section (`data-section`). */
  section: string;
  /** Sélecteur du champ dans la section ; absent : le titre de la section reçoit le focus. */
  champ?: string;
}

export const CHAMPS_ERREUR = {
  question: { onglet: "cadrer", section: "cadrer-etude", champ: "[data-studio-cadre-question]" },
  perimetre: { onglet: "cadrer", section: "cadrer-etude", champ: "[data-studio-cadre-perimetre]" },
  date: { onglet: "cadrer", section: "cadrer-conventions", champ: "[data-studio-cadre-date]" },
  devise: { onglet: "cadrer", section: "cadrer-conventions", champ: "[data-studio-cadre-devise]" },
  horizon: { onglet: "cadrer", section: "cadrer-conventions", champ: "[data-studio-cadre-horizon]" },
  sources: { onglet: "donnees", section: "donnees-sources" },
  diagnostic: { onglet: "donnees", section: "donnees-diagnostic" },
  postes: { onglet: "analyser", section: "analyser-postes" },
  sensibilite: { onglet: "comparer", section: "comparer-sensibilite", champ: "[data-studio-sensibilite-basse]" },
} as const satisfies Record<string, ChampErreur>;

/** Champ de Cadrer qui fait refuser le document, dans l'ordre des refus de `documentDeSaisie` ; aucun sinon. */
export function champDuCadre(s: SaisieCadre, langue: Langue): ChampErreur | undefined {
  if (!s.question.trim()) return CHAMPS_ERREUR.question;
  if (!s.perimetre.trim()) return CHAMPS_ERREUR.perimetre;
  const c = conventionInvalide(s, langue);
  return c === null ? undefined : CHAMPS_ERREUR[c];
}

/** Amène la vue et le focus sur le champ en cause d'une section ouverte, marqué `aria-invalid` ; `null` si pas encore ouverte. */
export function pointerChamp(racine: ParentNode, c: ChampErreur): HTMLElement | null {
  const section = racine.querySelector<HTMLDetailsElement>(`details[data-section="${c.section}"]`);
  // Section pas encore ouverte (rendu suivant) : rien n'est pointé, la page réessaie.
  if (!section?.open) return null;
  const cible = (c.champ ? section.querySelector<HTMLElement>(c.champ) : null) ?? section.querySelector<HTMLElement>(":scope > summary");
  if (!cible) return null;
  cible.scrollIntoView?.({ block: "center" });
  cible.focus({ preventScroll: true });
  if (c.champ && cible.matches(c.champ)) {
    cible.setAttribute("aria-invalid", "true");
    cible.addEventListener("input", () => cible.removeAttribute("aria-invalid"), { once: true });
  }
  return cible;
}
