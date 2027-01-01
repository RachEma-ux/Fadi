/* Pont Fadi pour l'outil Parcelle (remplace local-files.js du prototype).
 * L'outil parle l'API `/api/parcels` de son « Site » d'origine (voir
 * project-files.js) : on la dirige vers le projet Fadi indiqué dans l'URL
 * de l'iframe (`?project=<id>`), avec les identifiants de session. Rien
 * d'autre n'est modifié : `ParcelFiles.create` reçoit simplement un
 * `fetch` et l'identifiant de parcelle à rouvrir.
 * Ce `fetch` est celui que la page Fadi donne au compte qu'elle affiche à
 * l'ouverture de l'outil : une saisie de ce compte ne part jamais sous un
 * autre, et un refus du serveur s'affiche avec sa phrase. */
(() => {
  'use strict';
  const projectId = new URL(location.href).searchParams.get('project') || '';
  const base = '/projects/' + encodeURIComponent(projectId) + '/parcels';
  let envoyer = null;
  try { envoyer = parent !== window ? parent.fadiEnvoisDuCompte ?? null : null; } catch { /* page d'une autre origine */ }
  async function request(path, init = {}) {
    if (!projectId) throw new Error('Projet Fadi absent : ouvrez la parcelle depuis un projet.');
    const target = path === '/api/parcels' ? base : path.startsWith('/api/parcels/') ? base + path.slice('/api/parcels'.length) : null;
    if (!target) return { ok: false, status: 404, json: async () => ({ error: 'Opération indisponible.' }) };
    const ecrit = !['GET', 'HEAD'].includes((init.method || 'GET').toUpperCase());
    // Dans un cadre sans ce `fetch` : la page date d'avant cet outil.
    if (!envoyer && ecrit) throw new Error(parent !== window ? 'Rien n’a été enregistré : cette page est ancienne. Téléchargez votre saisie, puis rechargez la page.' : 'Rien n’a été enregistré : ouvrez la parcelle depuis un projet de Fadi.');
    let r;
    try { r = await (envoyer || fetch)(target, { ...init, credentials: 'include' }); }
    // Une erreur réseau de la page n'est pas une `TypeError` de ce document.
    catch (e) { throw e?.name === 'TypeError' ? new TypeError(e.message) : e; }
    if (r.ok) return r;
    // `error` peut n'être qu'un code : la phrase destinée à la personne est dans `message`.
    // Lue par l'outil : une réponse illisible (serveur frontal, corps vide) y a déjà sa phrase.
    return { ok: false, status: r.status, json: async () => { const corps = await r.json(); return { ...corps, error: corps.message || corps.error }; } };
  }
  if (!crypto.randomUUID) {
    crypto.randomUUID = () => {
      const a = new Uint8Array(16);
      crypto.getRandomValues(a);
      a[6] = (a[6] & 15) | 64;
      a[8] = (a[8] & 63) | 128;
      return Array.from(a, (v, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + v.toString(16).padStart(2, '0')).join('');
    };
  }
  const originalCreate = ParcelFiles.create;
  ParcelFiles.create = (options) => originalCreate({ ...options, fetch: request });
})();
