// Contrôle sans dépendance : une valeur YAML « simple » (sans guillemets ni bloc) ne doit contenir ni « : » ni « # »
// précédé d'une espace. Sinon GitHub refuse le workflow entier et aucun job ne tourne (nom d'étape IP-4c, 22.12.2026).
import fs from 'node:fs';
import path from 'node:path';

export function controlerWorkflow(texte) {
  const erreurs = [];
  let bloc = -1; // indentation d'un scalaire de bloc (| ou >) en cours : ses lignes ne sont pas des clés
  texte.split('\n').forEach((ligne, i) => {
    const retrait = ligne.length - ligne.trimStart().length;
    if (bloc >= 0) { if (ligne.trim() === '' || retrait > bloc) return; bloc = -1; }
    const m = /^(\s*)(?:- )?([A-Za-z0-9_.${}\-]+):(?: (.*))?$/.exec(ligne);
    if (!m) return;
    const valeur = (m[3] ?? '').trim();
    if (/^[|>]/.test(valeur)) { bloc = retrait; return; }
    if (valeur === '' || /^["'{[&*!]/.test(valeur) || valeur.startsWith('#')) return;
    const sansCommentaire = valeur.replace(/\s+#.*$/, '');
    if (/: |:$/.test(sansCommentaire)) erreurs.push(`ligne ${i + 1} : « : » dans une valeur sans guillemets (${m[2]})`);
  });
  return erreurs;
}

export function controlerWorkflows(dossier) {
  const fichiers = fs.readdirSync(dossier).filter((f) => /\.ya?ml$/.test(f)).sort();
  const erreurs = fichiers.flatMap((f) => controlerWorkflow(fs.readFileSync(path.join(dossier, f), 'utf8')).map((e) => `${f}, ${e}`));
  return { fichiers, erreurs };
}
