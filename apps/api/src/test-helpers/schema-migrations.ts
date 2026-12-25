/** Tables et colonnes de la base, lues dans les fichiers SQL du dépôt : les essais du registre des données d'un compte n'ont pas besoin d'une base. */
import { readdirSync, readFileSync } from "node:fs";

const dossier = new URL("../db/migrations/", import.meta.url);

const complet = (n: string) => (n.includes(".") ? n : `public.${n}`).toLowerCase().replaceAll('"', "");

/** Découpe une liste SQL sur ses virgules de premier niveau : ni celles des parenthèses, ni celles des textes. */
function decouper(liste: string): string[] {
  const morceaux: string[] = [];
  let courant = "";
  let niveau = 0;
  let texte = false;
  for (const c of liste) {
    if (c === "'") texte = !texte;
    if (!texte) niveau += c === "(" ? 1 : c === ")" ? -1 : 0;
    // La parenthèse qui ferme le CREATE TABLE.
    if (niveau < 0) break;
    if (c === "," && !texte && niveau === 0) {
      morceaux.push(courant.trim());
      courant = "";
    } else courant += c;
  }
  return [...morceaux, courant.trim()];
}
const CONTRAINTE = /^(constraint|primary|unique|check|foreign|exclude|like)\b/i;
const nomDe = (definition: string) => (CONTRAINTE.test(definition) ? undefined : /^"?(\w+)"?/.exec(definition)?.[1]?.toLowerCase());

/** Tables et colonnes créées par la base de départ puis par les migrations, dans l'ordre ; suppressions et renommages suivis. */
export function colonnesDuSchema(sources: readonly string[]): Map<string, Set<string>> {
  const tables = new Map<string, Set<string>>();
  const motif = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([\w."]+)\s*\(|DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?([\w."]+)|ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?([\w."]+)\s+([^;]*)/gi;
  for (const s of sources) {
    const sql = s.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of sql.matchAll(motif)) {
      if (m[1]) {
        const t = complet(m[1]);
        if (!tables.has(t)) tables.set(t, new Set(decouper(sql.slice(m.index + m[0].length)).flatMap((d) => nomDe(d) ?? [])));
      } else if (m[2]) tables.delete(complet(m[2]));
      else if (m[3]) {
        const t = complet(m[3]);
        const colonnes = tables.get(t);
        if (!colonnes) continue;
        const deplacee = /^(?:SET\s+SCHEMA\s+(\w+)|RENAME\s+TO\s+(\w+))/i.exec(m[4]!);
        if (deplacee) {
          tables.delete(t);
          tables.set(deplacee[1] ? `${deplacee[1].toLowerCase()}.${t.split(".")[1]}` : `${t.split(".")[0]}.${deplacee[2]!.toLowerCase()}`, colonnes);
          continue;
        }
        for (const action of decouper(m[4]!)) {
          const ajout = /^ADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(.*)/is.exec(action);
          const retrait = /^DROP\s+COLUMN\s+(?:IF\s+EXISTS\s+)?"?(\w+)/i.exec(action);
          const renommage = /^RENAME\s+(?:COLUMN\s+)?(?!CONSTRAINT\b)"?(\w+)"?\s+TO\s+"?(\w+)/i.exec(action);
          const nom = ajout ? nomDe(ajout[1]!) : renommage?.[2]!.toLowerCase();
          const ancien = retrait?.[1] ?? renommage?.[1];
          if (ancien) colonnes.delete(ancien.toLowerCase());
          if (nom) colonnes.add(nom);
        }
      }
    }
  }
  return tables;
}

/** Schéma du dépôt : base de départ puis migrations, dans l'ordre. */
export const schemaDesMigrations = () => colonnesDuSchema([
  readFileSync(new URL("../db/init.sql", import.meta.url), "utf8"),
  ...readdirSync(dossier).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(new URL(f, dossier), "utf8")),
]);
