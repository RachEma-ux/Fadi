/**
 * Ménage d'une recette : à la fin de son passage, réussi ou non, elle supprime par l'application les projets de SON compte
 * d'essai. Les recettes du jeu court sont rejouées sur la préproduction après chaque déploiement ; sans ménage, leurs
 * projets s'y accumulaient (25 décembre 2026).
 *
 * Rien n'est supprimé si l'un de ces points manque, et la raison est écrite :
 *   - l'adresse est à domaine réservé (RFC 2606 : personne ne peut la posséder) ;
 *   - la session ouverte est celle de cette adresse ;
 *   - le compte est né pendant ce passage, le projet aussi, et le projet appartient à ce compte.
 * Un ménage impossible n'est jamais un échec de la recette : une ligne « ⚠ ménage : … » le dit, `fadi-preprod e2e` la relève.
 */
const RESERVE = /^[^@\s]+@([a-z0-9-]+\.)*(example\.(com|net|org)|test|example|invalid|localhost)$/i;
export const adresseReservee = (email) => typeof email === "string" && RESERVE.test(email.trim());

/** Appels à l'API dans une session à part : celle de la recette peut être fermée, ou à un autre compte. */
export function sessionApi(base) {
  let cookie = "";
  return async (method, path, data) => {
    const r = await fetch(`${base.replace(/\/$/, "")}${path}`, {
      method,
      headers: { origin: base.replace(/\/$/, ""), ...(cookie ? { cookie } : {}), ...(data === undefined ? {} : { "content-type": "application/json" }) },
      body: data === undefined ? undefined : JSON.stringify(data),
      signal: AbortSignal.timeout(60_000),
    });
    const recus = r.headers.getSetCookie().map((c) => c.split(";")[0]);
    if (recus.length) cookie = recus.join("; ");
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}

/**
 * Supprime les projets du compte `email`, créé depuis `debut` (Date.now() pris au lancement de la recette).
 * Ne lève jamais. Rend `{ supprimes, restants, raison }` ; `raison` est nulle si tout est retiré.
 */
export async function retirerProjetsDuPassage({ base, email, password, debut, appel = sessionApi(base), dire = console.log }) {
  let supprimes = 0, restants = 0;
  const fin = (raison) => {
    dire(raison ? `⚠ ménage : ${raison}` : `ménage : ${supprimes} projet(s) de ce passage supprimé(s)`);
    return { supprimes, restants, raison };
  };
  try {
    if (!adresseReservee(email)) return fin("adresse hors domaine réservé, rien n'est supprimé");
    if (!Number.isFinite(debut)) return fin("début du passage inconnu, rien n'est supprimé");
    const connexion = await appel("POST", "/auth/login", { email, password });
    if (connexion.status !== 200) return fin(`compte d'essai non ouvert (${connexion.status}), rien n'est supprimé`);
    const lu = await appel("GET", "/auth/me/export");
    const profil = lu.status === 200 ? lu.body?.profile : null;
    if (!profil?.id || String(profil.email).toLowerCase() !== email.trim().toLowerCase()) return fin("compte ouvert différent du compte d'essai, rien n'est supprimé");
    const depuis = (date) => Date.parse(date) >= debut;
    if (!depuis(profil.createdAt)) return fin("compte antérieur à ce passage, rien n'est supprimé");
    const projets = Array.isArray(lu.body.projectsOwned) ? lu.body.projectsOwned : null;
    if (!projets) return fin("liste des projets illisible, rien n'est supprimé");
    const refus = [];
    for (const projet of projets) {
      if (!depuis(projet.createdAt)) { refus.push("antérieur au passage"); continue; }
      // La propriété est relue sur le projet lui-même, juste avant de le supprimer.
      const detail = await appel("GET", `/projects/${encodeURIComponent(projet.id)}`);
      if (detail.status !== 200 || detail.body?.ownerId !== profil.id) { refus.push(`propriétaire non confirmé (${detail.status})`); continue; }
      const r = await appel("DELETE", `/projects/${encodeURIComponent(projet.id)}`);
      if (r.status === 204) supprimes++; else refus.push(`suppression refusée (${r.status})`);
    }
    restants = refus.length;
    return fin(restants ? `${restants} projet(s) non supprimé(s) sur ${projets.length} : ${[...new Set(refus)].join(", ")}` : null);
  } catch (e) {
    return fin(`interrompu après ${supprimes} suppression(s) : ${e instanceof Error ? e.message : e}`);
  }
}
