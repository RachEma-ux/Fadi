#!/usr/bin/env node
/**
 * Analyse de secrets du suivi public (SUIVI-10) : secrets, URL sensibles et géométries privées de clients, sans
 * dépendance (ni service payant, ni paquet tiers) — motifs connus + liste d'autorisations motivées.
 *
 * Ce qui est lu : les fichiers suivis par Git (`git ls-files`), au commit courant ; avec `--historique BASE`, aussi les
 * lignes AJOUTÉES par chaque commit de `BASE..HEAD` (un secret ajouté puis retiré dans la même PR reste dans l'historique
 * publié). Fichiers binaires ignorés (octet nul), sauf pour la règle des géométries (par extension).
 *
 * Règles :
 *  - secrets : clés AWS, jetons GitHub / GitLab / Slack / Stripe / Google / OpenAI / Anthropic, clés privées PEM,
 *    jetons JWT, affectations de mot de passe / clé / jeton à une valeur littérale longue ;
 *  - URL sensibles : identifiants écrits dans l’URL (utilisateur et mot de passe littéral avant l’hôte, hors hôtes locaux), paramètres de
 *    signature ou de jeton (`X-Amz-Signature`, `sig`, `token`, `access_token`, `api_key`…), webhooks Slack / Discord ;
 *  - géométries privées : fichiers de modèle ou de relevé (IFC, DXF, DWG, DGN, STEP, LAS / LAZ / E57, RVT, SKP, 3DM,
 *    OBJ, PLY) hors des dossiers de corpus et d'exemples déclarés ;
 *  - pièces jointes à un KMZ : un KMZ suivi ne contient que du tracé et du texte (KML, CSV, TXT), jamais un PDF ni une
 *    image ; une archive illisible est refusée ;
 *  - position de l'exemple P.118 : sa parcelle se reconnaît à la forme de ses côtés ; où qu'elle soit écrite, en mètres ou
 *    en degrés, elle est à la position fictive du dépôt.
 *
 * Autorisations : `scripts/securite/secrets-autorises.json` — chaque entrée {fichier (glob simple), regle, motif?, empreinte?, raison}
 * ; une entrée sans raison ou qui ne sert plus à rien fait échouer l'analyse (pas d'autorisation dormante).
 *
 *   node scripts/securite/analyse-secrets.mjs                 # dépôt courant
 *   node scripts/securite/analyse-secrets.mjs --historique origin/main
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

export const REGLES = [
  { id: 'cle-aws', motif: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { id: 'jeton-github', motif: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/ },
  { id: 'jeton-gitlab', motif: /\bglpat-[A-Za-z0-9_-]{20,}\b/ },
  { id: 'jeton-slack', motif: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { id: 'cle-stripe', motif: /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\b/ },
  { id: 'cle-google', motif: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { id: 'cle-openai-anthropic', motif: /\bsk-(?:ant-)?(?:api\d{2}-|proj-)?[A-Za-z0-9_-]{32,}\b/ },
  { id: 'cle-privee', motif: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY(?: BLOCK)?-----/ },
  { id: 'jwt', motif: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  {
    id: 'affectation-secrete',
    // mot_de_passe / password / secret / token / api_key = "valeur littérale d'au moins 12 caractères sans espace".
    motif: /\b(?:password|passwd|mot_de_passe|secret|api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|private[_-]?key)\b["']?\s*[:=]\s*["'`]([^"'`\s$]{12,})["'`]/i,
  },
  // Mot de passe littéral seulement : une variable (`${…}`, `$VAR`, `\(…\)`) n'est pas un secret écrit.
  { id: 'url-identifiants', motif: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@'"`$]+:([^\s@/'"`$\\(\[{]{3,})@(?!(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|db|postgres|host|example\.(?:com|org))(?:[:/?#'"`\s]|$))[^\s'"`]+/i },
  { id: 'url-signee', motif: /[?&](?:X-Amz-Signature|X-Goog-Signature|sig|signature|token|access_token|api_key|apikey|key)=[A-Za-z0-9%._-]{16,}/ },
  { id: 'webhook', motif: /https:\/\/(?:hooks\.slack\.com\/services\/[A-Z0-9/]+|discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+)/ },
];
export const GEOMETRIE = /\.(?:ifc|ifczip|dxf|dwg|dgn|step|stp|las|laz|e57|rvt|rfa|skp|3dm|obj|ply)$/i;

const KMZ = /\.kmz$/i;
const TEXTE_KMZ = /\.(?:kml|csv|txt)$/i;
/** Entrées d'un KMZ : nom et contenu décompressé, lus depuis le répertoire central ; `null` si l'archive est illisible. */
export function entreesKmz(contenu) {
  try {
    const fin = contenu.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
    const nombre = contenu.readUInt16LE(fin + 10);
    if (fin < 0 || !nombre) return null;
    const entrees = [];
    for (let i = 0, p = contenu.readUInt32LE(fin + 16); i < nombre; i++) {
      if (contenu.readUInt32LE(p) !== 0x02014b50) return null;
      const [methode, taille, longueur, local] = [contenu.readUInt16LE(p + 10), contenu.readUInt32LE(p + 20), contenu.readUInt16LE(p + 28), contenu.readUInt32LE(p + 42)];
      if (contenu.readUInt32LE(local) !== 0x04034b50) return null;
      const debut = local + 30 + contenu.readUInt16LE(local + 26) + contenu.readUInt16LE(local + 28);
      const octets = contenu.subarray(debut, debut + taille);
      if (octets.length !== taille || (methode !== 0 && methode !== 8)) return null;
      entrees.push({ nom: contenu.toString('utf8', p + 46, p + 46 + longueur), octets: methode === 8 ? inflateRawSync(octets, { maxOutputLength: 1 << 25 }) : octets });
      p += 46 + longueur + contenu.readUInt16LE(p + 30) + contenu.readUInt16LE(p + 32);
    }
    return entrees;
  } catch {
    return null;
  }
}
const estTexte = (octets) => {
  if (octets.includes(0) || /^(?:%PDF|GIF8|RIFF|BM|\s*<svg)/.test(octets.toString('latin1', 0, 64))) return false;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(octets).length >= 0; } catch { return false; }
};
/** Un KMZ suivi ne porte que du texte (KML, CSV, TXT, jugé sur ses octets et non sur son nom), à la position fictive de l'exemple. */
export function piecesKmz(contenu) {
  const entrees = entreesKmz(contenu);
  if (!entrees) return ['archive illisible'];
  return entrees.flatMap(({ nom, octets }) => {
    if (nom.endsWith('/')) return octets.length ? [`${nom} (dossier non vide)`] : [];
    if (!TEXTE_KMZ.test(nom)) return [nom];
    if (!estTexte(octets)) return [`${nom} (contenu autre que du texte)`];
    return horsPositionFictive(octets.toString('utf8')) ? [`${nom} (position autre que la position fictive)`] : [];
  });
}

/**
 * Parcelle de l'exemple : ses deux tracés, en mètres depuis une borne, et la position fictive qu'ils ont dans le dépôt.
 * Le contrôle porte sur la forme et sur la seule position permise ; il n'a donc rien d'autre à nommer.
 */
const TRACES_EXEMPLE = [
  [[0, 0], [7.29, 31.5], [49.02, 2.37], [31.86, -22.21]],
  [[0, 0], [16.847693, 23.181306], [-24.838223, 53.623282], [-32.127246, 22.092358]],
];
/** La position fictive de l'exemple, puis celle, en nombres ronds, des essais de l'outil Parcelle. */
const POSITIONS_EXEMPLE = [[294880, 380997], [300024, 400003]];
const DEGRES_EXEMPLE = [-7.619711, 34.008229];
const cotesDe = (t) => t.map((p, i) => { const q = t[(i + 1) % t.length]; return [q[0] - p[0], q[1] - p[1]]; });
/** Suites de côtés, dans les deux sens de parcours. */
const SUITES_EXEMPLE = TRACES_EXEMPLE.flatMap((t) => [cotesDe(t), cotesDe([...t].reverse())]);
const RAYON_M = 200, LAT_M = 110_900, LON_M = 92_400; // un degré, en mètres, à la latitude de l'exemple (à 0,5 % près au Maroc)
/** Vrai si un texte porte une coordonnée, en degrés ou en mètres, à plus de 200 m de la position fictive de l'exemple. */
function horsPositionFictive(texte) {
  const [[x, y]] = POSITIONS_EXEMPLE, [lon, lat] = DEGRES_EXEMPLE;
  const loin = (v, a, b, ecart) => Math.min(Math.abs(v - a), Math.abs(v - b)) > ecart;
  const points = [...texte.matchAll(/<coordinates>([^<]*)</g)].flatMap((m) => m[1].trim().split(/\s+/).filter(Boolean)).map((p) => p.split(',').map(Number));
  return points.some(([a, b]) => !(Math.hypot((a - lon) * LON_M, (b - lat) * LAT_M) <= RAYON_M))
    || [...texte.matchAll(/(?<![\d.])-?\d{1,3}[.,]\d{5,}/g)].some((m) => loin(Number(m[0].replace(',', '.')), lon, lat, RAYON_M / LON_M))
    || [...texte.matchAll(/(?<![\d.])\d{6}(?:[.,]\d+)?(?![\d.])/g)].some((m) => loin(Number(m[0].replace(',', '.')), x, y, RAYON_M));
}
/** Vrai si les déplacements sont des côtés qui se suivent dans l'un des tracés. */
const suitExemple = (deplacements, tolerance) => SUITES_EXEMPLE.some((s) => s.some((_, i) =>
  deplacements.every(([dx, dy], k) => { const [a, b] = s[(i + k) % s.length]; return Math.abs(dx - a) < tolerance && Math.abs(dy - b) < tolerance; })));

/** Constats de position : un côté reconnu en mètres, ou deux côtés de suite en degrés, ailleurs qu'à la position fictive. */
export function positionsExemple(fichier, texte) {
  const out = [];
  const constat = (index) => out.push({ fichier, ligne: texte.slice(0, index).split('\n').length, regle: 'position-exemple', extrait: 'parcelle de l’exemple hors de sa position fictive' });
  const valeur = (t) => Number(t.replace(/[ \u00a0\u202f]/g, '').replace('−', '-').replace(',', '.'));
  const metres = [...texte.matchAll(/(?<![\d.])\d{3}[ \u00a0\u202f]?\d{3}(?:[.,]\d+)?(?!\d)/g)].map((m) => ({ v: valeur(m[0]), i: m.index }));
  for (let k = 0; k + 3 < metres.length; k++) {
    const [x, y, x2, y2] = [metres[k].v, metres[k + 1].v, metres[k + 2].v, metres[k + 3].v];
    if (suitExemple([[x2 - x, y2 - y]], 0.05) && POSITIONS_EXEMPLE.every(([a, b]) => Math.hypot(x - a, y - b) > RAYON_M)) constat(metres[k].i);
  }
  const degres = [...texte.matchAll(/(?<![\d.])[-−]?\d{1,2}[.,]\d{6,}/g)].map((m) => ({ v: valeur(m[0]), i: m.index }));
  // Longitude puis latitude, ou l'inverse ; une altitude écrite en entier entre deux points ne gêne pas la lecture.
  for (const [lon, lat] of [[0, 1], [1, 0]]) for (let k = 0; k + 5 < degres.length; k++) {
    const p = [0, 2, 4].map((d) => [degres[k + d + lon].v, degres[k + d + lat].v]);
    const pas = (a, b) => [(b[0] - a[0]) * LON_M, (b[1] - a[1]) * LAT_M];
    if (suitExemple([pas(p[0], p[1]), pas(p[1], p[2])], 1.2) && Math.hypot(...pas(DEGRES_EXEMPLE, p[0])) > RAYON_M) constat(degres[k].i);
  }
  return out;
}

// Glob simple : « **/ » = zéro ou plusieurs dossiers, « ** » = tout, « * » = tout sauf « / ».
export function correspond(glob, chemin) {
  const simple = (p) => p.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*');
  const re = glob.split('**/').map((morceau) => morceau.split('**').map(simple).join('.*')).join('(?:.*/)?');
  return new RegExp(`^${re}$`).test(chemin);
}

/** Constats d'un texte (une ligne = un constat par règle). */
export function analyserTexte(fichier, texte) {
  const out = [];
  texte.split('\n').forEach((ligne, i) => {
    for (const r of REGLES) {
      const m = r.motif.exec(ligne);
      if (m) out.push({ fichier, ligne: i + 1, regle: r.id, extrait: masquer(m[0]) });
    }
  });
  return out;
}
/** Un constat n'affiche jamais le secret : 4 premiers caractères, puis la longueur. */
export const masquer = (s) => `${s.slice(0, 4)}… (${s.length} caractères)`;

export function analyserFichiers(fichiers, lire) {
  const out = [];
  for (const f of fichiers) {
    if (GEOMETRIE.test(f)) out.push({ fichier: f, ligne: 0, regle: 'geometrie', extrait: f });
    const b = lire(f);
    if (b && KMZ.test(f)) for (const piece of piecesKmz(b)) out.push({ fichier: f, ligne: 0, regle: 'piece-kmz', extrait: piece, empreinte: createHash('sha256').update(b).digest('hex') });
    if (!b || b.includes(0)) continue;
    const texte = b.toString('utf8');
    out.push(...analyserTexte(f, texte), ...positionsExemple(f, texte));
  }
  return out;
}

/**
 * Applique les autorisations : rend les constats restants et les autorisations invalides ou inutilisées. Une autorisation
 * qui porte `commit` (préfixe de SHA, ≥ 7 caractères) ne couvre que les constats de l'historique de ce commit — une ligne
 * ajoutée puis retirée, qui reste dans l'historique ; elle n'est jamais déclarée inutilisée (l'historique relu dépend de la
 * base de comparaison). `empreinte` (SHA-256) limite l'autorisation à ce contenu exact du fichier.
 */
export function filtrer(constats, autorisations) {
  const servies = new Set();
  const erreurs = [];
  autorisations.forEach((a, i) => {
    if (!a.fichier || !a.regle || !(typeof a.raison === 'string' && a.raison.trim().length >= 15)) erreurs.push(`autorisation ${i} : fichier, règle et raison (≥ 15 caractères) obligatoires`);
  });
  const restants = constats.filter((c) => {
    const i = autorisations.findIndex((a) => a.regle === c.regle && correspond(a.fichier, c.fichier) && (!a.empreinte || a.empreinte === c.empreinte) && (!a.motif || c.extrait.startsWith(a.motif.slice(0, 4)))
      && (!a.commit || (typeof c.commit === 'string' && a.commit.length >= 7 && c.commit.startsWith(a.commit))));
    if (i >= 0) { servies.add(i); return false; }
    return true;
  });
  autorisations.forEach((a, i) => { if (!servies.has(i) && !a.commit) erreurs.push(`autorisation inutilisée (à retirer) : ${a.fichier} / ${a.regle}`); });
  return { restants, erreurs };
}

function git(racine, ...args) {
  return execFileSync('git', ['-C', racine, ...args], { maxBuffer: 1 << 30 });
}

/** Lignes ajoutées par les commits de BASE..HEAD : { fichier, texte } par fichier et par commit. */
export function ajoutsHistorique(racine, base) {
  const sortie = git(racine, 'log', '--format=commit %H', '-p', '--unified=0', '--no-renames', '--diff-filter=AM', `${base}..HEAD`).toString('utf8');
  const out = [];
  let fichier = null, commit = null, lignes = [];
  const pousser = () => { if (fichier && lignes.length) out.push({ fichier, commit, texte: lignes.join('\n') }); lignes = []; };
  for (const l of sortie.split('\n')) {
    if (l.startsWith('commit ')) { pousser(); commit = l.slice(7); fichier = null; }
    else if (l.startsWith('+++ ')) { pousser(); fichier = l.startsWith('+++ b/') ? l.slice(6) : null; }
    else if (l.startsWith('+') && fichier) lignes.push(l.slice(1));
  }
  pousser();
  return out;
}

export function analyserDepot(racine, { historique } = {}) {
  const fichiers = git(racine, 'ls-files', '-z').toString('utf8').split('\0').filter(Boolean);
  const lire = (f) => { const p = join(racine, f); return existsSync(p) ? readFileSync(p) : null; };
  let constats = analyserFichiers(fichiers, lire);
  if (historique) {
    for (const a of ajoutsHistorique(racine, historique)) {
      if (GEOMETRIE.test(a.fichier)) constats.push({ fichier: a.fichier, ligne: 0, regle: 'geometrie', extrait: a.fichier, commit: a.commit });
      constats.push(...[...analyserTexte(a.fichier, a.texte), ...positionsExemple(a.fichier, a.texte)].map((c) => ({ ...c, ligne: 0, commit: a.commit })));
    }
    const vus = new Set();
    constats = constats.filter((c) => { const k = `${c.fichier}|${c.regle}|${c.extrait}`; if (vus.has(k)) return false; vus.add(k); return true; });
  }
  const autorisations = JSON.parse(readFileSync(join(racine, 'scripts/securite/secrets-autorises.json'), 'utf8')).autorisations;
  return { analyses: fichiers.length, ...filtrer(constats, autorisations) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const racine = fileURLToPath(new URL('../../', import.meta.url));
  const i = process.argv.indexOf('--historique');
  const historique = i > 0 ? process.argv[i + 1] : undefined;
  const r = analyserDepot(racine, { historique });
  if (r.restants.length || r.erreurs.length) {
    for (const c of r.restants) console.error(`SECRET_POSSIBLE ${c.regle} ${c.fichier}${c.ligne ? `:${c.ligne}` : ''}${c.commit ? ` (commit ${c.commit.slice(0, 12)})` : ''} — ${c.extrait}`);
    for (const e of r.erreurs) console.error(`AUTORISATION ${e}`);
    console.error(`Analyse de secrets : ${r.restants.length} constat(s), ${r.erreurs.length} erreur(s) d'autorisation. Retirer le secret (et le révoquer s'il est réel) ou motiver une autorisation dans scripts/securite/secrets-autorises.json.`);
    process.exit(1);
  }
  console.log(`Analyse de secrets : ${r.analyses} fichiers suivis${historique ? ` et ajouts de ${historique}..HEAD` : ''}, aucun secret, URL sensible ni géométrie privée non autorisés.`);
}
