/**
 * Changement de compte vu depuis un autre onglet (contre-revue de A, P2, T11). Le stockage local est partagé entre les
 * onglets de la même origine : quand un autre onglet se déconnecte, se reconnecte sous un autre compte ou vide le
 * stockage, cet onglet reçoit un événement `storage` sur `fadi.lastUser` (ou `key === null`). Les opérations parties
 * sous l'ancien compte (lecture de clé, collecte altimétrique, géocodage et collecte de Parcelle) doivent alors être
 * annulées ou ignorées, comme après une déconnexion dans cet onglet.
 */

/** Utilisateur mémorisé de l'appareil (même nom que `LAST_USER_KEY` de `auth-context.tsx`, et que celui lu par Parcelle). */
export const CLE_DERNIER_COMPTE = "fadi.lastUser";

const compteDe = (v: string | null | undefined): string | null => {
  try {
    const x = JSON.parse(v || "null") as { id?: unknown } | null;
    return typeof x?.id === "string" ? x.id : null;
  } catch {
    return null;
  }
};

/** L'événement de stockage dit-il que le compte de l'appareil a changé (ou que le stockage a été vidé) ? */
export function estChangementCompte(e: { key: string | null; oldValue: string | null; newValue: string | null }): boolean {
  return e.key === null || (e.key === CLE_DERNIER_COMPTE && compteDe(e.oldValue) !== compteDe(e.newValue));
}

/** Écoute les changements de compte faits dans un autre onglet ; rend la fonction qui retire l'écoute. */
export function ecouterCompteAutreOnglet(cible: Pick<EventTarget, "addEventListener" | "removeEventListener">, rappel: () => void): () => void {
  const ecouteur = (e: Event) => {
    if (estChangementCompte(e as unknown as { key: string | null; oldValue: string | null; newValue: string | null })) rappel();
  };
  cible.addEventListener("storage", ecouteur);
  return () => cible.removeEventListener("storage", ecouteur);
}
