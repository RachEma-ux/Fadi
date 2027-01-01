// Relecture d'un PDF produit par Chromium : texte de chaque page, avec sa position, sa largeur et le cadre qui le coupe.
// Lecteur borné à ce que Chromium écrit (objets en clair, flux Flate, polices Type0 et Type3 à ToUnicode) : une forme inconnue est
// une erreur, jamais un texte manquant en silence.
import { inflateSync } from "node:zlib";

const produit = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [a * g + b * i, a * h + b * j, c * g + d * i, c * h + d * j, e * g + f * i + k, e * h + f * j + l];
const point = ([a, b, c, d, e, f], x, y) => [a * x + c * y + e, b * x + d * y + f];
const cadreDe = (m, x, y, l, h) => {
  const p = [point(m, x, y), point(m, x + l, y), point(m, x, y + h), point(m, x + l, y + h)];
  return [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
};
const commun = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];

function objets(pdf) {
  const brut = pdf.toString("latin1"), lus = new Map();
  for (const m of brut.matchAll(/(?:^|[\r\n])(\d+) 0 obj\b/g)) {
    const debut = m.index + m[0].length, flux = brut.indexOf("stream", debut), fin = brut.indexOf("endobj", debut);
    if (lus.has(Number(m[1]))) continue;
    if (flux < 0 || fin < flux) { lus.set(Number(m[1]), { dico: brut.slice(debut, fin) }); continue; }
    const dico = brut.slice(debut, flux), longueur = Number(/\/Length (\d+)(?! 0 R)/.exec(dico)?.[1]);
    if (!Number.isInteger(longueur)) throw new Error(`Objet ${m[1]} : longueur de flux absente`);
    const depart = flux + (brut[flux + 6] === "\r" ? 8 : 7), octets = pdf.subarray(depart, depart + longueur);
    lus.set(Number(m[1]), { dico, flux: () => (/\/FlateDecode/.test(dico) ? inflateSync(octets) : octets).toString("latin1") });
  }
  return lus;
}

const utf16 = (hex) => Buffer.from(hex, "hex").swap16().toString("utf16le");
/** Chaîne d'un dictionnaire : entre parenthèses (échappements compris) ou en UTF-16 hexadécimal. */
const litteral = (jeton) => (jeton.startsWith("(")
  ? jeton.slice(1, -1).replace(/\\(?:([0-7]{1,3})|(.))/g, (_x, octal, c) => (octal ? String.fromCharCode(parseInt(octal, 8)) : c))
  : utf16(jeton.replace(/[<>\s]/g, "")).replace(/^\uFEFF/, ""));
function police(lus, id) {
  const { dico } = lus.get(id), unicode = Number(/\/ToUnicode (\d+) 0 R/.exec(dico)?.[1]), descendant = Number(/\/DescendantFonts \[\s*(\d+) 0 R/.exec(dico)?.[1]);
  const type3 = /\/Subtype \/Type3\b/.test(dico);
  if (!unicode || (!descendant && !type3)) throw new Error(`Police ${id} : forme inconnue de ce lecteur`);
  const table = lus.get(unicode).flux(), textes = new Map(), largeurs = new Map();
  for (const bloc of table.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
    for (const [, g, u] of bloc[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) textes.set(parseInt(g, 16), utf16(u));
  for (const bloc of table.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))
    for (const [, a, b, u] of bloc[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g))
      for (let g = parseInt(a, 16), n = 0; g <= parseInt(b, 16); g++, n++) textes.set(g, String.fromCharCode(parseInt(u, 16) + n));
  // Police variable : Chromium écrit chaque glyphe comme un dessin (Type3), un octet par caractère.
  if (type3) {
    const premier = Number(/\/FirstChar (\d+)/.exec(dico)[1]), chasses = /\/Widths \[([^\]]*)\]/.exec(dico)[1].trim().split(/\s+/).map(Number);
    const echelle = Number(/\/FontMatrix \[\s*(\S+)/.exec(dico)[1]) * 1000;
    return { chiffres: 2, texte: (g) => textes.get(g) ?? "", largeur: (g) => (chasses[g - premier] ?? 0) * echelle };
  }
  // Largeurs : tableaux « a [l l …] » et plages « a b l » mêlés ; la liste peut finir par une plage (polices sans Inter, comme en CI).
  const cid = lus.get(descendant).dico, w = /\/W (\d+) 0 R/.exec(cid), liste = w ? lus.get(Number(w[1])).dico : /\/W \[((?:[^[\]]|\[[^\]]*\])*)\]/.exec(cid)?.[1] ?? "";
  for (const [, a, l] of liste.matchAll(/(\d+)\s*\[([^\]]*)\]/g)) l.trim().split(/\s+/).forEach((v, i) => largeurs.set(Number(a) + i, Number(v)));
  for (const [, a, b, v] of liste.replace(/\d+\s*\[[^\]]*\]/g, " ; ").matchAll(/(\d+)\s+(\d+)\s+([\d.]+)/g)) for (let g = Number(a); g <= Number(b); g++) largeurs.set(g, Number(v));
  const defaut = Number(/\/DW ([\d.]+)/.exec(cid)?.[1] ?? 1000);
  return { chiffres: 4, texte: (g) => textes.get(g) ?? "", largeur: (g) => largeurs.get(g) ?? defaut };
}

function passages(contenu, polices, groupes, boite) {
  const jetons = contenu.match(/<[0-9A-Fa-f\s]*>|\((?:\\[\s\S]|[^\\()])*\)|\[|\]|\/[^\s/[\]<>()]+|<<|>>|[^\s/[\]<>()]+/g) ?? [];
  const sortie = [], pile = [];
  let etat = { m: [1, 0, 0, 1, 0, 0], cadre: boite }, t = [1, 0, 0, 1, 0, 0], ligne = t, f = null, taille = 0, args = [], rects = [];
  // Texte réel d'un glyphe de substitution (« ActualText ») : il remplace le texte des glyphes de son passage.
  const marques = [], reel = () => marques.findLast((m) => m !== null);
  const ecrire = (elements) => {
    for (const e of elements) {
      if (typeof e === "number") { t = produit([1, 0, 0, 1, -e / 1000 * taille, 0], t); continue; }
      let texte = "", largeur = 0;
      for (const g of e.replace(/[<>\s]/g, "").match(f.chiffres === 2 ? /../g : /.{4}/g) ?? []) { texte += f.texte(parseInt(g, 16)); largeur += f.largeur(parseInt(g, 16)) / 1000 * taille; }
      const remplace = reel();
      if (remplace) { texte = remplace.texte; remplace.texte = ""; }
      if (texte) sortie.push({ texte, cadre: cadreDe(produit(t, etat.m), 0, 0, largeur, taille * 0.7), coupe: etat.cadre, taille: Math.abs(produit(t, etat.m)[3]) * taille });
      t = produit([1, 0, 0, 1, largeur, 0], t);
    }
  };
  for (const j of jetons) {
    const n = args.map(Number);
    if (j === "q") pile.push(etat);
    else if (j === "Q") etat = pile.pop() ?? etat;
    else if (j === "cm") etat = { ...etat, m: produit(n.slice(-6), etat.m) };
    else if (j === "re") { rects.push(cadreDe(etat.m, ...n.slice(-4))); args = []; continue; }
    else if (j === "W" || j === "W*") { if (rects.length === 1) etat = { ...etat, cadre: commun(etat.cadre, rects[0]) }; }
    else if (/^(?:n|f\*?|F|S|s|B\*?|b\*?)$/.test(j)) rects = [];
    else if (j === "BT") t = ligne = [1, 0, 0, 1, 0, 0];
    else if (j === "Tf") { f = polices.get(args.at(-2)); taille = n.at(-1); }
    else if (j === "Tm") t = ligne = n.slice(-6);
    else if (j === "Td") t = ligne = produit([1, 0, 0, 1, ...n.slice(-2)], ligne);
    else if (j === "Do" && groupes.has(args.at(-1))) throw new Error(`Groupe ${args.at(-1)} : son texte ne serait pas lu`);
    else if (j === "Tj") ecrire([args.at(-1)]);
    else if (j === "TJ") ecrire(args.filter((a) => a !== "[" && a !== "]").map((a) => (a.startsWith("<") ? a : Number(a))));
    else if (j === "BDC" || j === "BMC") {
      const i = args.indexOf("/ActualText");
      marques.push(i < 0 ? null : { texte: litteral(args[i + 1]) });
    } else if (j === "EMC") marques.pop();
    else if (/^(?:[-+.\d]|\/|<|>>|\(|\[|\])/.test(j)) { args.push(j); continue; }
    args = [];
  }
  return sortie;
}

/** Pages d'un PDF : `boite` [gauche, bas, droite, haut] en points et `passages` { texte, cadre, coupe, taille }. */
export function lirePdf(pdf) {
  const lus = objets(pdf), pages = [], racine = [...lus.values()].find((o) => /\/Type \/Catalog\b/.test(o.dico));
  const visiter = (id, heritage) => {
    const { dico } = lus.get(id), boite = /\/MediaBox \[\s*([^\]]+)\]/.exec(dico)?.[1].trim().split(/\s+/).map(Number) ?? heritage;
    const enfants = /\/Kids \[([^\]]*)\]/.exec(dico);
    if (enfants) { for (const [, e] of enfants[1].matchAll(/(\d+) 0 R/g)) visiter(Number(e), boite); return; }
    const ressources = /\/Resources (\d+) 0 R/.exec(dico), source = ressources ? lus.get(Number(ressources[1])).dico : dico;
    const polices = new Map([...(/\/Font <<([\s\S]*?)>>/.exec(source)?.[1] ?? "").matchAll(/(\/\S+) (\d+) 0 R/g)].map(([, nom, p]) => [nom, police(lus, Number(p))]));
    const groupes = new Set([...(/\/XObject <<([\s\S]*?)>>/.exec(source)?.[1] ?? "").matchAll(/(\/\S+) (\d+) 0 R/g)].filter(([, , x]) => /\/Subtype \/Form\b/.test(lus.get(Number(x)).dico)).map(([, nom]) => nom));
    const contenu = lus.get(Number(/\/Contents (\d+) 0 R/.exec(dico)?.[1]))?.flux();
    if (contenu === undefined) throw new Error(`Page ${pages.length + 1} : contenu introuvable`);
    pages.push({ boite, passages: passages(contenu, polices, groupes, boite) });
  };
  visiter(Number(/\/Pages (\d+) 0 R/.exec(racine?.dico ?? "")?.[1]), null);
  return pages;
}

/** Ligatures ramenées à leurs lettres, aucune espace : un retour à la ligne au milieu d'une empreinte ne la cache pas. */
export const serrer = (texte) => texte.normalize("NFKC").replace(/\s+/g, "");
export const texteSerre = (pages) => serrer(pages.flatMap((p) => p.passages.map((x) => x.texte)).join(""));

/** Passages dont une partie sort de la page ou du cadre qui les coupe (tolérance d'un demi-point). */
export const passagesCoupes = (pages) => pages.flatMap((p, i) => p.passages
  .filter((x) => x.texte.trim() && (x.cadre[0] < x.coupe[0] - 0.5 || x.cadre[2] > x.coupe[2] + 0.5 || x.cadre[1] < x.coupe[1] - 0.5 || x.cadre[3] > x.coupe[3] + 0.5))
  .map((x) => ({ page: i + 1, texte: x.texte })));
