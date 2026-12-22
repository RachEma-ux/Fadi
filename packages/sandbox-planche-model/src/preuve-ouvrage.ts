/**
 * Ce qui prouve qu'un objet est un ouvrage du bâtiment, dans un dessin qui a contenu un site importé (IP-1b). Trois
 * preuves, jamais le nom ni l'origine reçue d'un voisin d'éclatement ou de groupe :
 * - une fiche d'ouvrage de la Planche (mur, dalle, escalier…), tant que l'objet est celui que la Planche a construit ;
 * - une classe d'ouvrage posée par la personne, tant que les faces sont celles qu'elle a classées ;
 * - la donnée lue dans le fichier IFC, tant que les faces de l'objet sont celles que l'import a posées.
 * Une empreinte absente ou différente ne bloque rien : l'objet est « à vérifier ». Un groupe vaut ce que valent ses faces et chacun de ses objets : un seul sans preuve suffit à la lui retirer.
 */
import { CLE_DONNEES_IFC } from "./echanges-l6.js";
import { positionsFace, type Contexte, type Definition, type Id, type Modele, type Occurrence } from "./geometrie-libre.js";
import { estClasseOuvrage, motifOrigine } from "./origine-objets.js";
import { formeSignee } from "./murs.js";
import { piecesEscalierV2Conservees } from "./objet-escalier-v2.js";
import { signerGroupeMur } from "./provenance-mur.js";

const objetDe = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Empreinte des faces nues d'un contexte, sans identifiant ni ordre : la même après copie ou relecture. */
export function empreinteFaces(c: Contexte): string {
  let somme = 0, croise = 0;
  const faces = Object.values(c.faces);
  for (const f of faces) {
    const { exterieur, trous } = positionsFace(c, f);
    const texte = [exterieur, ...trous].map((r) => r.map((p) => [p.x, p.y, p.z].map((v) => Math.round(v * 1e6) || 0).join(",")).sort().join(";")).sort().join("|");
    let h = 0x811c9dc5;
    for (let i = 0; i < texte.length; i++) h = Math.imul(h ^ texte.charCodeAt(i), 0x01000193) >>> 0;
    somme = (somme + h) >>> 0;
    croise = (croise + Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)) >>> 0;
  }
  return `${faces.length}-${somme.toString(16)}-${croise.toString(16)}`;
}

/** Fin d'un import IFC : chaque définition qu'il pose garde l'empreinte de ses faces auprès de l'origine lue. */
export function scellerImportIfc(avant: Modele, apres: Modele): Modele {
  const definitions = { ...apres.definitions };
  for (const d of Object.values(apres.definitions)) {
    const ifc = objetDe(d.donnees?.[CLE_DONNEES_IFC]);
    if (avant.definitions[d.id] || !ifc["origine"]) continue;
    definitions[d.id] = { ...d, donnees: { ...d.donnees, [CLE_DONNEES_IFC]: { ...ifc, origine: { ...objetDe(ifc["origine"]), faces: empreinteFaces(d.contenu) } } } };
  }
  return { ...apres, definitions };
}

function lueDansUnBatiment(d: Definition): boolean {
  const o = objetDe(objetDe(d.donnees?.[CLE_DONNEES_IFC])["origine"]);
  if (typeof o["classe"] !== "string" || !Array.isArray(o["parents"]) || typeof o["faces"] !== "string") return false;
  return motifOrigine({ classes: [o["classe"]], parents: o["parents"].map(String), ...(o["batiment"] === true ? { batiment: true as const } : {}) }) === null && o["faces"] === empreinteFaces(d.contenu);
}

/** Familles de la Planche dont une fiche est un ouvrage dessiné comme tel. */
const FAMILLES_OUVRAGES = ["murs", "dalles", "toitures", "escaliers", "escaliersV2", "gardeCorps", "rampes", "menuiseriesGenerees", "solsPlinthes"] as const;
const CHAMPS_OCCURRENCE = [["occurrence", "signature"], ["occurrenceSol", "signatureSol"], ["occurrencePlinthe", "signaturePlinthe"]] as const;
/** Objet posé par une fiche : est-il encore celui que la Planche a construit ? */
export type FichesOuvrages = ReadonlyMap<Id, (m: Modele, o: Occurrence) => boolean>;

/** Au-delà de cette profondeur, la signature d'une fiche ne regarde plus : un objet rangé si bas ne serait pas vu. */
const PROFONDEUR_SIGNEE = 3;
const plusProfond = (m: Modele, d: Definition, reste: number): boolean =>
  Object.values(d.contenu.occurrences).some((x) => { const e = m.definitions[x.definition]; return reste === 0 || !e || plusProfond(m, e, reste - 1); });

/**
 * Objets posés par une fiche d'ouvrage. La fiche garde l'empreinte de ce que la Planche a construit (`signature`, écrite à
 * la pose et à chaque reconstruction) : elle ne prouve que cette forme-là, pièces comprises. Peindre, verrouiller, tourner
 * ou déplacer l'ouvrage n'y change rien ; y ranger, y coller ou y éclater quoi que ce soit, si.
 */
export function objetsDesFiches(m: Modele): FichesOuvrages {
  const familles = objetDe(m.annotations), fiches = new Map<Id, (m: Modele, o: Occurrence) => boolean>();
  const relever = (x: Record<string, unknown>) => {
    for (const [champ, signature] of CHAMPS_OCCURRENCE) {
      const occ = x[champ], posee = x[signature];
      if (typeof occ !== "string") continue;
      fiches.set(occ, (n, o) => {
        const d = n.definitions[o.definition];
        return !!d && typeof posee === "string" && posee !== "" && !plusProfond(n, d, PROFONDEUR_SIGNEE) && formeSignee(signerGroupeMur(n, o, d, 0)) === formeSignee(posee);
      });
    }
  };
  for (const f of FAMILLES_OUVRAGES) for (const x of Object.values(objetDe(familles[f])).map(objetDe)) {
    relever(x);
    if (Array.isArray(x["lucarnes"])) x["lucarnes"].forEach((l) => relever(objetDe(l)));
  }
  for (const e of Object.values(m.annotations?.escaliersV2 ?? {})) fiches.set(e.occurrence, (n, o) => piecesEscalierV2Conservees(n, e, o));
  return fiches;
}

/** Classe d'ouvrage posée par la personne, sur les faces que l'objet a encore. */
const classeeOuvrage = (d: Definition): boolean => estClasseOuvrage(d.classeIfc?.classe) && d.classeIfc?.faces === empreinteFaces(d.contenu);

export function prouveOuvrage(m: Modele, o: Occurrence, fiches: FichesOuvrages, profondeur = 0): boolean {
  const d = m.definitions[o.definition];
  if (!d || profondeur > 32) return false;
  if (fiches.get(o.id)?.(m, o)) return true;
  // Un objet sans face ne montre rien : il n'a rien à prouver.
  const faces = Object.keys(d.contenu.faces).length > 0, contenus = Object.values(d.contenu.occurrences);
  return (!faces || classeeOuvrage(d) || lueDansUnBatiment(d)) && contenus.every((x) => prouveOuvrage(m, x, fiches, profondeur + 1));
}
