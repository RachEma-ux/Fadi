/**
 * SUIVI-10 — analyse de secrets du suivi public (scripts/securite/analyse-secrets.mjs). Les exemples de secrets sont
 * composés à l'exécution (jamais écrits en clair dans ce fichier, que l'analyse lit aussi).
 *
 *   node --test scripts/securite/analyse-secrets.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyserDepot, analyserFichiers, analyserTexte, correspond, filtrer, masquer, piecesKmz, positionsExemple } from './analyse-secrets.mjs';

const RACINE = fileURLToPath(new URL('../../', import.meta.url));
const x = (n, c = 'A') => c.repeat(n);
const EXEMPLES = {
  'cle-aws': `const k = "${'AK' + 'IA'}${x(16, 'Q')}";`,
  'jeton-github': `token: ${'gh' + 'p_'}${x(36, 'a')}`,
  'jeton-slack': `${'xo' + 'xb'}-123456789012-abcdef`,
  'cle-stripe': `${'sk' + '_live_'}${x(24, 'b')}`,
  'cle-google': `${'AI' + 'za'}${x(35, 'c')}`,
  'cle-openai-anthropic': `${'sk-' + 'ant-'}${x(40, 'd')}`,
  'cle-privee': `${'-----BEGIN ' + 'RSA PRIVATE'} KEY-----`,
  jwt: `${'ey' + 'J'}${x(12, 'e')}.${'ey' + 'J'}${x(12, 'f')}.${x(12, 'g')}`,
  'affectation-secrete': `${'pass' + 'word'} = "${x(14, 'h')}"`,
  'url-identifiants': `postgresql://admin:${x(10, 'i')}@db.production.example.net:5432/fadi`,
  'url-signee': `https://bucket.s3.amazonaws.com/f?${'X-Amz-' + 'Signature'}=${x(20, '0')}`,
  webhook: `${'https://hooks.' + 'slack.com/services/'}T000/B000/XXXX`,
};

test('SUIVI-10 — chaque règle détecte son motif ; le constat ne montre jamais le secret', () => {
  for (const [regle, texte] of Object.entries(EXEMPLES)) {
    const c = analyserTexte('f.ts', `ligne 1\n${texte}\n`);
    assert.ok(c.some((k) => k.regle === regle && k.ligne === 2), `${regle} : ${JSON.stringify(c)}`);
    for (const k of c) assert.ok(!k.extrait.includes(texte.slice(8, 30)) || texte.length < 12, 'extrait masqué');
  }
  assert.equal(masquer('abcdefghijkl'), 'abcd… (12 caractères)');
});

test('SUIVI-10 — sans faux positif sur les variables et hôtes locaux', () => {
  for (const t of [
    'postgresql://fadi:${PGPASSWORD}@localhost:5432/fadi',
    'postgresql://$USER:${PGPASSWORD:-}@$HOST:5432/x',
    'DATABASE_URL=postgresql://fadi:fadi_ci_password@127.0.0.1:5432/fadi_test',
    'const password = process.env.PASSWORD;',
    'https://example.org/page?token=court',
  ]) assert.deepEqual(analyserTexte('f.ts', t), [], t);
});

test('SUIVI-10 — géométries de modèle ou de relevé refusées hors autorisation (IFC, DXF, LAS…) ; glob des autorisations', () => {
  const constats = [{ fichier: 'docs/client/plan.dwg', ligne: 0, regle: 'geometrie', extrait: 'plan.dwg' }];
  assert.equal(filtrer(constats, []).restants.length, 1);
  assert.equal(correspond('apps/api/src/**/*.test.ts', 'apps/api/src/app.test.ts'), true);
  assert.equal(correspond('apps/api/src/**/*.test.ts', 'apps/api/src/routes/x.test.ts'), true);
  assert.equal(correspond('apps/web/e2e/*.mjs', 'apps/web/e2e/sous/x.mjs'), false);
});

/** Archive non compressée ; une entrée est un nom, ou un nom et son contenu. */
const archive = (...entrees) => {
  const locales = [], centrales = [];
  let debut = 0;
  for (const e of entrees) {
    const [nom, octets] = (Array.isArray(e) ? e : [e, '']).map((x) => Buffer.from(x));
    const l = Buffer.alloc(30), c = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(nom.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt32LE(octets.length, 20); c.writeUInt16LE(nom.length, 28); c.writeUInt32LE(debut, 42);
    locales.push(l, nom, octets); centrales.push(c, nom);
    debut += 30 + nom.length + octets.length;
  }
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(entrees.length, 10);
  fin.writeUInt32LE(debut, 16);
  return Buffer.concat([...locales, ...centrales, fin]);
};

test('SUIVI-10 — un KMZ suivi ne porte que du texte, jugé sur ses octets, à la position fictive', () => {
  assert.deepEqual(piecesKmz(archive('doc.kml', 'donnees/', 'donnees/bornes.csv', 'donnees/Notice.txt')), []);
  assert.deepEqual(piecesKmz(archive('doc.kml', 'source/plan.pdf', 'files/page.PNG')), ['source/plan.pdf', 'files/page.PNG']);
  for (const octets of ['%PDF-1.7', '\x89PNG\r\n\x1a\n\0', 'GIF89a', Buffer.from([0xff, 0xd8, 0xff, 0xe0])]) {
    assert.deepEqual(piecesKmz(archive(['page.pdf.txt', octets])), ['page.pdf.txt (contenu autre que du texte)']);
  }
  assert.deepEqual(piecesKmz(archive('doc.kml', ['cache/', 'x'])), ['cache/ (dossier non vide)']);
  const trace = (p) => archive(['doc.kml', `<kml><coordinates>${p}</coordinates></kml>`]);
  assert.deepEqual(piecesKmz(trace('-7.6199,34.0082,0 -7.6194,34.0082,0')), []);
  for (const p of ['-6.8,33.9,0', '-7.6199,34.0082,0 0,0,0', '34.0082,-7.6199,0']) assert.equal(piecesKmz(trace(p)).length, 1, p);
  for (const t of ['P1;300000,00;400000,00', 'longitude -6.812345']) assert.equal(piecesKmz(archive(['bornes.csv', t])).length, 1, t);
  const bon = archive('doc.kml');
  for (const b of [Buffer.from('PK'), archive(), bon.subarray(4), Buffer.concat([Buffer.from('%PDF-1.7\n'), bon])]) assert.deepEqual(piecesKmz(b), ['archive illisible']);
  const constats = analyserFichiers(['exemples/a.kmz', 'exemples/b.KMZ', 'exemples/c.zip'], (f) => (f.endsWith('a.kmz') ? archive('doc.kml') : archive('doc.kml', 'plan.pdf')));
  assert.deepEqual(constats.map((c) => [c.fichier, c.regle, c.extrait]), [['exemples/b.KMZ', 'piece-kmz', 'plan.pdf']]);
  // Une autorisation peut ne valoir que pour un contenu exact : le fichier change, elle ne sert plus.
  const auto = (empreinte) => [{ fichier: 'exemples/b.KMZ', regle: 'piece-kmz', empreinte, raison: 'Document fictif relu, ce contenu seul.' }];
  assert.equal(filtrer(constats, auto(constats[0].empreinte)).restants.length, 0);
  const autre = filtrer(constats, auto('0'.repeat(64)));
  assert.equal(autre.restants.length, 1);
  assert.equal(autre.erreurs.length, 1);
});

test("SUIVI-10 — la parcelle de l'exemple reste à sa position fictive, quels que soient le repère, l'ordre et l'écriture", () => {
  const forme = [[0, 0], [7.29, 31.5], [49.02, 2.37], [31.86, -22.21]];
  const metres = (x, y, f = String) => forme.map(([a, b]) => `${f((x + a).toFixed(2))};${f((y + b).toFixed(2))}`).join('\n');
  const degres = (lon, lat, sens) => JSON.stringify(forme.map(([a, b]) => { const p = [lon + a / 92_400, lat + b / 110_900].map((v) => +v.toFixed(9)); return sens ? p : p.reverse(); }));
  const regles = (t) => [...new Set(positionsExemple('a.json', t).map((c) => c.regle))];
  for (const f of [String, (v) => v.replace('.', ','), (v) => v.replace('.', ',').replace(/^(\d{3})/, '$1\u00a0')]) {
    assert.deepEqual(regles(metres(294856.82, 380993.88, f)), []);
    assert.deepEqual(regles(metres(412345.67, 234567.89, f)), ['position-exemple']);
  }
  for (const sens of [true, false]) {
    assert.deepEqual(regles(degres(-7.619952, 34.008192, sens)), []);
    assert.deepEqual(regles(degres(-5.123457, 32.654321, sens)), ['position-exemple']);
  }
  // Une autre forme n'est pas l'exemple ; le constat ne recopie pas la position.
  assert.deepEqual(regles('412345.67;234567.89\n412365.67;234567.89\n412365.67;234587.89\n412345.67;234587.89'), []);
  assert.doesNotMatch(JSON.stringify(positionsExemple('a.json', metres(412345.67, 234567.89))), /412345|234567/);
  assert.equal(analyserFichiers(['a.json'], () => Buffer.from(metres(412345.67, 234567.89))).some((c) => c.regle === 'position-exemple'), true);
});

test('SUIVI-10 — autorisations : motivées (raison ≥ 15 caractères) et jamais dormantes', () => {
  const c = [{ fichier: 'a.test.ts', ligne: 1, regle: 'jwt', extrait: 'eyJh…' }];
  assert.deepEqual(filtrer(c, [{ fichier: '*.test.ts', regle: 'jwt', raison: 'Jeton factice de test du masquage.' }]), { restants: [], erreurs: [] });
  assert.match(filtrer(c, [{ fichier: '*.test.ts', regle: 'jwt', raison: 'court' }]).erreurs[0], /raison/);
  assert.match(filtrer([], [{ fichier: 'x', regle: 'jwt', raison: 'Une raison assez longue.' }]).erreurs[0], /inutilisée/);
});

test('SUIVI-10 — historique : un secret ajouté puis retiré dans la même branche est trouvé', () => {
  const d = mkdtempSync(join(tmpdir(), 'secrets-'));
  const g = (...a) => execFileSync('git', ['-C', d, ...a], { stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.org', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.org' } });
  try {
    g('init', '-q', '-b', 'main');
    mkdirSync(join(d, 'scripts/securite'), { recursive: true });
    writeFileSync(join(d, 'scripts/securite/secrets-autorises.json'), '{"autorisations": []}');
    writeFileSync(join(d, 'a.txt'), 'rien\n');
    g('add', '.'); g('commit', '-q', '-m', 'base');
    const base = g('rev-parse', 'HEAD').toString().trim();
    writeFileSync(join(d, 'a.txt'), `rien\n${EXEMPLES['cle-aws']}\n`);
    g('commit', '-q', '-am', 'ajout');
    writeFileSync(join(d, 'a.txt'), 'rien\n');
    g('commit', '-q', '-am', 'retrait');
    assert.equal(analyserDepot(d).restants.length, 0, 'arbre courant propre');
    const h = analyserDepot(d, { historique: base });
    assert.deepEqual(h.restants.map((c) => [c.fichier, c.regle]), [['a.txt', 'cle-aws']]);
    assert.match(h.restants[0].commit, /^[0-9a-f]{40}$/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('SUIVI-10 — dépôt réel : aucun secret, URL sensible ni géométrie privée non autorisés ; aucune autorisation dormante', () => {
  const r = analyserDepot(RACINE);
  assert.ok(r.analyses > 1000);
  assert.deepEqual(r.restants, []);
  assert.deepEqual(r.erreurs, []);
});

test('autorisation liée à un commit : ne couvre que l’historique de ce commit, jamais déclarée inutilisée', () => {
  const a = [{ fichier: 'x.mjs', regle: 'url-identifiants', commit: '23a4533569c6', raison: 'Exemple de format dans un commentaire, retiré ensuite.' }];
  const historique = { fichier: 'x.mjs', ligne: 0, regle: 'url-identifiants', extrait: 'sche…', commit: '23a4533569c6aa' };
  assert.deepEqual(filtrer([historique], a).restants, []);
  assert.equal(filtrer([{ ...historique, commit: undefined }], a).restants.length, 1);
  assert.equal(filtrer([{ ...historique, commit: 'ffffffffffff' }], a).restants.length, 1);
  assert.deepEqual(filtrer([], a).erreurs, []);
});
