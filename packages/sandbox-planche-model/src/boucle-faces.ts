/** F05.6 — boucle fermée de quadrilatères par arêtes opposées, dans un seul contexte physique. */
import { contexteDuChemin } from "./cotes.js";
import { type Arete, type Face, type Id, type Modele } from "./geometrie-libre.js";
type MotifBoucle = "depart" | "ouverte" | "non-quad" | "embranchement" | "arete";
export type BoucleFaces =
  | { readonly ok: true; readonly faces: readonly Id[]; readonly arete: Id }
  | { readonly ok: false; readonly motif: MotifBoucle }
  | { readonly ok: false; readonly motif: "ambigue"; readonly aretes: readonly Id[] };

const cle = (a: Id, b: Id) => JSON.stringify(a < b ? [a,b] : [b,a]);
const contours = (f: Face): Id[][] => [Array.from(f.exterieur), ...f.trous.map(t => Array.from(t))];
const sens = (c: readonly Id[]) => c.map((a,i)=>cle(a,c[(i+1)%c.length]!));
const quad = (f: Face) => f.exterieur.length === 4 && f.trous.length === 0 && new Set(f.exterieur).size === 4;
const erreur = (motif: MotifBoucle): BoucleFaces => ({ ok: false, motif });

export function boucleFaces(m: Modele, face: Id, options: { readonly chemin?: readonly Id[]; readonly arete?: Id } = {}): BoucleFaces {
  const ctx = contexteDuChemin(m, options.chemin)?.contexte;
  const initiale = ctx?.faces[face];
  const masque = (f: Face | Arete) => !!f.masquee || !!(f.balise && m.annotations?.balises?.[f.balise]?.visible === false);
  if (!ctx || !initiale || masque(initiale)) return erreur("depart");
  if (!quad(initiale)) return erreur("non-quad");
  const vraisBords = new Map<string, Id>(), doublons = new Set<string>();
  for (const a of Object.values(ctx.aretes)) {
    const k = cle(a.a, a.b);
    if (vraisBords.has(k)) doublons.add(k);
    else if (!masque(a)) vraisBords.set(k, a.id);
  }
  const facesParBord = new Map<string, Face[]>();
  for (const f of Object.values(ctx.faces)) for (const k of new Set(contours(f).flatMap(sens))) {
    const fs = facesParBord.get(k) ?? [];
    fs.push(f);
    facesParBord.set(k, fs);
  }
  const bords = sens(initiale.exterieur);
  const cherche = (premier: string): BoucleFaces => {
    const arete = vraisBords.get(premier);
    if (!arete) return erreur("ouverte");
    let courant = initiale, sortie = premier;
    const visites = new Set<Id>([initiale.id]);
    while (true) {
      if (doublons.has(sortie)) return erreur("embranchement");
      if (!vraisBords.has(sortie)) return erreur("ouverte");
      const candidats = (facesParBord.get(sortie) ?? []).filter(f => f !== courant);
      if (candidats.length > 1) return erreur("embranchement");
      const suivante = candidats[0];
      if (!suivante || masque(suivante)) return erreur("ouverte");
      if (!quad(suivante)) return erreur("non-quad");
      const bordsSuivants = sens(suivante.exterieur);
      const entree = bordsSuivants.indexOf(sortie);
      if (entree < 0) return erreur("ouverte");
      const oppose = bordsSuivants[(entree + 2) % 4]!;
      if (suivante === initiale) return oppose === premier && visites.size >= 3
        ? { ok: true, faces: [...visites], arete } : erreur("embranchement");
      if (visites.has(suivante.id)) return erreur("embranchement");
      visites.add(suivante.id);
      courant = suivante;
      sortie = oppose;
    }
  };
  if (options.arete) {
    const depart = bords.find(k => vraisBords.get(k) === options.arete);
    return depart ? cherche(depart) : erreur("arete");
  }
  const paires = [[bords[0]!, bords[2]!], [bords[1]!, bords[3]!]];
  const perspectives = paires.map(([a,b]) => {
    const gauche = cherche(a!);
    return gauche.ok ? gauche : cherche(b!);
  });
  const valide = perspectives.filter((r): r is Extract<BoucleFaces,{ok:true}> => r.ok);
  if (valide.length === 1) return valide[0]!;
  if (valide.length > 1) return { ok: false, motif: "ambigue", aretes: valide.map(r => r.arete) };
  for (const k of ["embranchement","non-quad"] as const) {
    // Ne pas annoncer generic « ouverte » si la direction est en réalité rompue par un nœud ou une face non-quad.
    if (bords.map(cherche).some(r => !r.ok && r.motif === k)) return erreur(k);
  }
  return erreur("ouverte");
}
