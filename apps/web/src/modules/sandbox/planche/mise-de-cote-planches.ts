/**
 * Dessins de cette personne que le serveur n'a pas encore, au moment où sa session a simplement expiré (exception à
 * BD-7.4, `lib/mise-de-cote.ts`). Jamais un dessin qui a affiché une session partagée (`session` de l'index), ni un
 * brouillon d'essai (son original, déjà envoyé, n'est pas gardé), ni une feuille vide sans nom.
 */
import { BORNES_PLANCHE_SERVEUR, dessinVierge } from "@parcours/sandbox-planche-model";
import { localStore } from "../../../lib/local-store";
import { CLE_SERVEUR, cleDe, lireBrouillon, lireSuiviServeur, type SuiviServeur } from "./brouillon";
import { empreinteDessin } from "./empreinte-dessin";
import { nomAffiche } from "./menu-planche";
import { CLE_INDEX, lireIndex, serialiserIndex, type InfoPlanche } from "./registre-planches";

type Lignes = Readonly<Record<string, string>>;

/** Écrit sur le disque le dessin à l'écran (dernier trait compris) ; posé par la Planche ouverte. */
let ecrireOuverte: (() => Promise<unknown>) | null = null;
export function declarerPlancheOuverte(ecrire: () => Promise<unknown>): () => void {
  ecrireOuverte = ecrire;
  return () => { if (ecrireOuverte === ecrire) ecrireOuverte = null; };
}

const suiviDe = (s: SuiviServeur, ids: readonly string[]): SuiviServeur => {
  const garder = <T>(r: Readonly<Record<string, T>> = {}) => Object.fromEntries(Object.entries(r).filter(([id]) => ids.includes(id)));
  return { versions: garder(s.versions), envois: garder(s.envois), empreintes: garder(s.empreintes), acceptes: garder(s.acceptes) };
};

export async function collecter(): Promise<{ lignes: Lignes; dessins: number }> {
  await ecrireOuverte?.();
  const index = lireIndex(await localStore.getValueChecked(CLE_INDEX));
  if (!index) return { lignes: {}, dessins: 0 };
  const suivi = lireSuiviServeur(await localStore.getValueChecked(CLE_SERVEUR));
  const lignes: Record<string, string> = {};
  const gardees: InfoPlanche[] = [];
  for (const p of index.planches) {
    if (p.session || p.brouillonDe) continue;
    const texte = await localStore.getValueChecked(cleDe(p.id));
    const modele = lireBrouillon(texte);
    if (texte === null || modele === null) continue;
    const envoyee = suivi.empreintes?.[p.id];
    if (envoyee === undefined ? p.nom === "" && dessinVierge(modele) : envoyee === await empreinteDessin(modele, nomAffiche(p).slice(0, BORNES_PLANCHE_SERVEUR.nom))) continue;
    lignes[cleDe(p.id)] = texte;
    gardees.push(p);
  }
  if (gardees.length === 0) return { lignes: {}, dessins: 0 };
  const ids = gardees.map((p) => p.id);
  lignes[CLE_INDEX] = serialiserIndex({ courante: ids.includes(index.courante) ? index.courante : ids[0]!, planches: gardees });
  lignes[CLE_SERVEUR] = JSON.stringify(suiviDe(suivi, ids));
  return { lignes, dessins: gardees.length };
}

/** Les dessins rendus reprennent leur place parmi ceux déjà présents ; à identifiant égal, le dessin rendu l'emporte. */
export function reunir(presentes: Lignes, rendues: Lignes): Lignes {
  const a = lireIndex(presentes[CLE_INDEX] ?? null);
  const b = lireIndex(rendues[CLE_INDEX] ?? null);
  if (!a || !b) return rendues;
  const ids = b.planches.map((p) => p.id);
  const autres = a.planches.filter((p) => !ids.includes(p.id));
  const sa = suiviDe(lireSuiviServeur(presentes[CLE_SERVEUR] ?? null), autres.map((p) => p.id));
  const sb = lireSuiviServeur(rendues[CLE_SERVEUR] ?? null);
  return {
    ...presentes,
    ...rendues,
    [CLE_INDEX]: serialiserIndex({ courante: b.courante, planches: [...autres, ...b.planches] }),
    [CLE_SERVEUR]: JSON.stringify({ versions: { ...sa.versions, ...sb.versions }, envois: { ...sa.envois, ...sb.envois }, empreintes: { ...sa.empreintes, ...sb.empreintes } } satisfies SuiviServeur),
  };
}
