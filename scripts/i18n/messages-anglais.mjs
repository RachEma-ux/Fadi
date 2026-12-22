/**
 * Séparation rejouable des messages anglais de la Planche (remède 2, première ouverture au téléphone).
 *
 * `apps/web/src/modules/sandbox/messages.ts` portait le français et l'anglais (1,39 Mo). L'anglais va dans
 * `messages-en.ts`, chargé seulement par une page en anglais. Le déplacement touche presque toutes les branches qui
 * ajoutent un message : plutôt qu'un conflit à résoudre à la main, il se refait par ce script.
 *
 *   node scripts/i18n/messages-anglais.mjs separer
 *       Sépare messages.ts (forme d'origine, français + anglais) en messages.ts + messages-en.ts, sur place.
 *       À jouer sur la main du moment, au moment d'ouvrir la PR. Refuse un fichier déjà séparé.
 *
 *   node scripts/i18n/messages-anglais.mjs reporter <ref-de-la-branche> [<ref-de-base>]
 *       Reporte dans l'arbre courant (déjà séparé) les ajouts et changements de messages d'une branche encore en vol,
 *       écrite sur la forme d'origine : fusion à trois voies, fichier par fichier, entre la base séparée, l'arbre
 *       courant et la branche séparée. Base par défaut : git merge-base HEAD <branche>. Code de sortie 1 s'il reste
 *       un conflit (marqué dans le fichier, comme git merge).
 *
 * Pur texte : aucun message n'est réécrit, seules les lignes changent de fichier.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const CHEMIN = "apps/web/src/modules/sandbox/messages.ts";
export const CHEMIN_EN = "apps/web/src/modules/sandbox/messages-en.ts";

const ENTETE_AVANT = "et du menu principal, en français (langue source) et en anglais. Le reste de l'interface est traduit à";
const ENTETE_APRES = "et du menu principal, en français (langue source) ; l'anglais est dans `messages-en.ts`, chargé à la demande. Le reste de l'interface est traduit à";
const IMPORT = 'import { LANGUE, type Langue } from "../../lib/i18n";';
const IMPORT_ACCES = 'import { messagesAnglais } from "./messages-en-acces";';
const DEBUT_TOITURE = "const EN_TOITURE_V8: Record<keyof typeof FR_TOITURE_V8, string> = {";
const DEBUT_EN = "const EN: Record<CleMessage, string> = {";
const CATALOGUE_AVANT = "export const CATALOGUE: Record<Langue, Record<CleMessage, string>> = { fr: FR, en: EN };";
const CATALOGUE_APRES = `/**
 * Catalogue par langue. L'anglais (\`messages-en.ts\`) n'est chargé que par une page en anglais ; s'il manque (chargement
 * échoué), le français source s'affiche plutôt qu'une clé.
 */
export const CATALOGUE: Readonly<Record<Langue, Record<CleMessage, string>>> = {
  fr: FR,
  get en() {
    return messagesAnglais() ?? FR;
  },
};`;
const ENTETE_EN = `/**
 * Messages de la couche d'ergonomie en anglais (D-163), séparés du français : une page en français ne les charge
 * jamais (première ouverture au téléphone, remède 2). Chargés au démarrage d'une page en anglais, avant le premier
 * rendu (\`lib/i18n/demarrer.ts\`), et inscrits dans \`messages-en-acces.ts\`. Généré par
 * scripts/i18n/messages-anglais.mjs ; un message s'ajoute ici comme dans messages.ts. Pur.
 */
import type { CleMessage } from "./messages";
`;

/** Bloc `debut … };` (lignes entières) ; null s'il est absent. */
function bloc(lignes, debut) {
  const i = lignes.indexOf(debut);
  if (i < 0) return null;
  const j = lignes.indexOf("};", i);
  if (j < 0) throw new Error(`bloc « ${debut} » sans fin`);
  return [i, j];
}

/** Forme d'origine → { fr, en } (textes des deux fichiers). */
export function separer(source) {
  if (source.includes(IMPORT_ACCES)) throw new Error("messages.ts est déjà séparé");
  const lignes = source.split("\n");
  const toiture = bloc(lignes, DEBUT_TOITURE);
  const en = bloc(lignes, DEBUT_EN);
  if (!en) throw new Error(`bloc anglais introuvable : ${DEBUT_EN}`);
  if (!lignes.includes(CATALOGUE_AVANT)) throw new Error("ligne CATALOGUE introuvable");
  const corpsEn = lignes.slice(en[0] + 1, en[1]);
  const sortie = [ENTETE_EN];
  if (toiture) {
    sortie.push("// D-163 : libellés de la toiture (F07.8a-b), repris de lib/i18n/en.json.", "const EN_TOITURE_V8 = {", ...lignes.slice(toiture[0] + 1, toiture[1]), "};", "");
  }
  sortie.push("export const EN: Record<CleMessage, string> = {", ...corpsEn, "};", "");
  // Retrait des deux blocs (du dernier au premier) et de la ligne vide qui suit chacun.
  const retraits = [en, toiture].filter(Boolean).sort((a, b) => b[0] - a[0]);
  const fr = [...lignes];
  for (const [i, j] of retraits) fr.splice(i, j - i + 1 + (fr[j + 1] === "" ? 1 : 0));
  let texte = fr.join("\n")
    .replace(ENTETE_AVANT, ENTETE_APRES)
    .replace(IMPORT, `${IMPORT}\n${IMPORT_ACCES}`)
    .replace(CATALOGUE_AVANT, CATALOGUE_APRES);
  return { fr: texte, en: sortie.join("\n") };
}

const git = (args, opts = {}) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 << 20, ...opts });

function principal(argv) {
  const [commande, ...args] = argv;
  if (commande === "separer") {
    const { fr, en } = separer(fs.readFileSync(CHEMIN, "utf8"));
    fs.writeFileSync(CHEMIN, fr);
    fs.writeFileSync(CHEMIN_EN, en);
    console.log(`✓ ${CHEMIN} (${Buffer.byteLength(fr)} o) et ${CHEMIN_EN} (${Buffer.byteLength(en)} o)`);
    return 0;
  }
  if (commande === "reporter") {
    const [branche, baseDonnee] = args;
    if (!branche) throw new Error("usage : reporter <ref-de-la-branche> [<ref-de-base>]");
    const base = baseDonnee ?? git(["merge-base", "HEAD", branche]).trim();
    const lire = (ref) => git(["show", `${ref}:${CHEMIN}`]);
    const sBase = separer(lire(base));
    const sBranche = separer(lire(branche));
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "messages-anglais-"));
    let conflits = 0;
    for (const [cle, chemin] of [["fr", CHEMIN], ["en", CHEMIN_EN]]) {
      const fBase = path.join(tmp, `${cle}.base`), fBranche = path.join(tmp, `${cle}.branche`);
      fs.writeFileSync(fBase, sBase[cle]);
      fs.writeFileSync(fBranche, sBranche[cle]);
      try {
        git(["merge-file", "-L", "courant", "-L", "base", "-L", branche, chemin, fBase, fBranche]);
      } catch (e) {
        if (typeof e.status !== "number" || e.status < 1) throw e;
        conflits += e.status;
        console.error(`✗ ${chemin} : ${e.status} conflit(s), marqués dans le fichier`);
      }
    }
    fs.rmSync(tmp, { recursive: true, force: true });
    if (conflits === 0) console.log(`✓ messages de ${branche} reportés (base ${base.slice(0, 8)})`);
    return conflits ? 1 : 0;
  }
  console.error("usage : messages-anglais.mjs separer | reporter <branche> [<base>]");
  return 2;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exitCode = principal(process.argv.slice(2));
