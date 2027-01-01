/**
 * Pourquoi un niveau traversé par une gaine n'offre aucune trémie à relier (PL2-013). Pur : il lit le détail des vides des
 * dalles et nomme la première cause, dans l'ordre où elle se corrige. Rien n'est réparé ici.
 */
import { defautContourDalle, objetsDeClasse, raisonVerrou, sansSommetRepete, type Commande, type DefautContourDalle, type DetailTrousDalle, type ModeleAtelier } from "@parcours/atelier-model";

export interface NiveauSansTremie {
  niveauId: string;
  niveauNom: string;
  raison: string;
  /** Présente si le seul défaut est un sommet répété à l'identique : le retirer ne change ni la forme ni la surface. */
  correction: { commande: Commande; verrou: boolean; /** La retombée de rive n'est pas dessinée tant que le sommet est répété. */ retombee: boolean } | null;
}

const CONTOURS: Record<DefautContourDalle, string> = {
  "sommet-repete": "Le contour de la dalle répète un sommet.",
  "sommets-confondus": "Deux sommets du contour de la dalle sont presque confondus. À corriger dans le plan.",
  croisement: "Le contour de la dalle se croise. À corriger dans le plan.",
  "sans-surface": "Le contour de la dalle n'a pas de surface. À corriger dans le plan.",
};

export function niveauSansTremie(etat: ModeleAtelier, niveauId: string, details: readonly DetailTrousDalle[], reliees: ReadonlySet<string>): NiveauSansTremie {
  const niveauNom = etat.niveaux[niveauId]?.nom ?? niveauId;
  const dit = (raison: string, correction: NiveauSansTremie["correction"] = null): NiveauSansTremie => ({ niveauId, niveauNom, raison, correction });
  const dalles = objetsDeClasse(etat, "dalle", niveauId);
  if (!dalles.length) return dit("Aucune dalle à ce niveau.");
  const lues = details.filter((d) => d.niveauId === niveauId);
  if (!lues.length) return dit("Les dalles de ce niveau n'ont aucun vide.");
  // Un sommet répété d'abord : c'est le seul défaut qui se corrige d'ici. Lu une seule fois, il n'est plus la cause de rien.
  const defauts = lues.flatMap((l) => {
    const dalle = dalles.find((d) => d.id === l.dalleId);
    const defaut = dalle ? defautContourDalle(dalle.params.contour) : null;
    return dalle && defaut && !(defaut === "sommet-repete" && l.aireBrute !== null) ? [{ dalle, defaut }] : [];
  }).sort((a, b) => Number(b.defaut === "sommet-repete") - Number(a.defaut === "sommet-repete"));
  if (defauts[0]) {
    const { dalle, defaut } = defauts[0];
    return dit(CONTOURS[defaut], defaut === "sommet-repete"
      ? { commande: { type: "dalle.modifier", params: { id: dalle.id, params: { contour: sansSommetRepete(dalle.params.contour) } } }, verrou: !!raisonVerrou(etat, dalle) || !!(dalle.calqueId && etat.calques[dalle.calqueId]?.verrouille), retombee: !!dalle.params.retombee }
      : null);
  }
  const trous = lues.flatMap((l) => l.trous.map((t) => ({ ...t, dalleId: l.dalleId })));
  if (trous.some((t) => !t.anomalies.length && reliees.has(JSON.stringify([t.dalleId, t.empreinteContour])))) return dit("La trémie est déjà reliée à un autre noyau.");
  if (trous.some((t) => t.anomalies.includes("contour-invalide"))) return dit("Le contour d'un vide de la dalle n'est pas lisible. À corriger dans le plan.");
  if (trous.some((t) => t.anomalies.includes("hors-dalle"))) return dit("Un vide sort du contour de la dalle. À corriger dans le plan.");
  if (trous.some((t) => t.anomalies.includes("recouvrement"))) return dit("Deux vides de la dalle se recouvrent. À corriger dans le plan.");
  return dit("Aucun vide de la dalle n'est dans la gaine.");
}
