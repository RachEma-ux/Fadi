/** Qualification F11.6a. Le texte décodé sert à qualifier ; seuls les octets reçus servent à l'archive. */
export const LIMITE_BORDEREAU_OCTETS = 1024 * 1024;
export const LIMITE_BORDEREAU_LIGNES = 2_000;
const ENTETE = ["code", "libellé", "unité", "prix_unitaire", "source"] as const;
const PRIX = /^(?:0|[1-9][0-9]{0,29})(?:[.,][0-9]{1,12})?$/;

export interface PrixBordereau {
  code: string;
  libelle: string;
  unite: string;
  prixUnitaire: string;
  source: string;
}

export class ErreurBordereau extends Error {
  constructor(readonly motif: "taille" | "encodage" | "csv" | "entete" | "vide" | "limite_lignes" | "champ" | "prix" | "doublon", readonly ligne?: number, readonly champ?: string) {
    super(motif);
  }
}

export function dateBordereauValide(date: unknown): date is string {
  if (typeof date !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) || date.startsWith("0000")) return false;
  const valeur = new Date(date);
  return Number.isFinite(valeur.getTime()) && valeur.toISOString().slice(0, 10) === date;
}

export function deviseBordereauValide(devise: unknown): devise is string {
  return typeof devise === "string" && /^[A-Z]{3}$/.test(devise);
}

export function qualifierBordereauCsv(octets: Uint8Array): PrixBordereau[] {
  if (octets.length > LIMITE_BORDEREAU_OCTETS) throw new ErreurBordereau("taille");
  let texte: string;
  try {
    texte = new TextDecoder("utf-8", { fatal: true }).decode(octets);
  } catch {
    throw new ErreurBordereau("encodage");
  }

  const prix: PrixBordereau[] = [];
  const codes = new Set<string>();
  let numero = 0;
  function ajouter(cellules: string[]) {
    numero++;
    if (numero === 1) {
      if (cellules.length !== ENTETE.length || ENTETE.some((cle, i) => cle !== cellules[i])) throw new ErreurBordereau("entete", numero);
      return;
    }
    if (prix.length === LIMITE_BORDEREAU_LIGNES) throw new ErreurBordereau("limite_lignes", numero);
    if (cellules.length !== ENTETE.length) throw new ErreurBordereau("csv", numero);
    const [code, libelle, unite, montant, source] = cellules as [string, string, string, string, string];
    for (const [i, borne] of [120, 400, 40, 43, 500].entries()) {
      const valeur = cellules[i]!;
      if (!valeur.trim() || valeur.length > borne || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(valeur)) {
        throw new ErreurBordereau("champ", numero, ENTETE[i]);
      }
    }
    if (code !== code.trim() || /[\r\n\t]/.test(code)) throw new ErreurBordereau("champ", numero, "code");
    if (unite !== unite.trim() || /[\r\n\t]/.test(unite)) throw new ErreurBordereau("champ", numero, "unité");
    if (!PRIX.test(montant)) throw new ErreurBordereau("prix", numero, "prix_unitaire");
    if (codes.has(code)) throw new ErreurBordereau("doublon", numero, "code");
    codes.add(code);
    prix.push({ code, libelle, unite, prixUnitaire: montant.replace(",", "."), source });
  }

  let cellules: string[] = [];
  let valeur = "";
  let etat: "debut" | "nu" | "cite" | "ferme" = "debut";
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i]!;
    if (etat === "cite") {
      if (c === '"') {
        if (texte[i + 1] === '"') { valeur += '"'; i++; }
        else etat = "ferme";
      } else valeur += c;
      continue;
    }
    if (c === ";" || c === "\n" || c === "\r") {
      cellules.push(valeur);
      valeur = "";
      etat = "debut";
      if (cellules.length > ENTETE.length || (c === ";" && cellules.length === ENTETE.length)) throw new ErreurBordereau("csv", numero + 1);
      if (c !== ";") {
        if (c === "\r" && texte[i + 1] === "\n") i++;
        ajouter(cellules);
        cellules = [];
      }
      continue;
    }
    if (etat === "ferme" || (c === '"' && etat !== "debut")) throw new ErreurBordereau("csv", numero + 1);
    if (c === '"') etat = "cite";
    else { valeur += c; etat = "nu"; }
  }
  if (etat === "cite") throw new ErreurBordereau("csv", numero + 1);
  if (cellules.length || etat !== "debut") ajouter([...cellules, valeur]);
  if (prix.length === 0) throw new ErreurBordereau("vide");
  return prix;
}
