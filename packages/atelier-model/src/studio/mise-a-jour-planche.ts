/**
 * Mise à jour d'une variante Studio depuis sa Planche (lot IP-2) : fusion à trois voies (`studioFusionnerVariantes`) entre
 * la copie telle qu'elle est entrée (`base`), la Planche d'aujourd'hui convertie (`source`) et la variante (`cible`).
 *
 * Règle : ce qui a été changé dans Studio reste ; la Planche ne met à jour que ce que Studio n'a pas touché, propriété
 * par propriété. Une même propriété changée des deux côtés est un DÉSACCORD : Studio est gardé, sauf choix explicite
 * (`prendre`). Un ouvrage gardé contre un retrait garde aussi ses baies et sa couleur. Pur et déterministe.
 */
import { geometrieMur, placerOuverture, STUDIO_LIMITES_MUR } from "./architecture/geometrie.js";
import { studioQuantitesArchitecture } from "./architecture/quantites.js";
import type { StudioArchitectureItem, StudioBoutsMur, StudioOpening, StudioWall } from "./architecture/types.js";
import { studioRelations } from "./cmd/effets.js";
import { validateStudioDocument, type StudioDocument } from "./document-2d.js";
import { nomLocal } from "./locaux-importes.js";
import type { StudioLocal } from "./objets/local.js";
import { studioEmpreinteFusion, studioFusionnerVariantes, type StudioApercuFusion, type StudioConflitFusion, type StudioCoteFusion, type StudioEtatChangementFusion } from "./fusion-variantes.js";

/** Objet nommé pour l'utilisateur : nature, nom s'il en a un, mur qui le porte, niveau. Jamais un identifiant seul. */
export interface StudioObjetMaj { cle: string; type: string; nom: string | null; hote: { type: string; nom: string | null } | null; niveau: string | null }
export interface StudioProprieteMaj { nom: string; studio: string | number | boolean | null | undefined; planche: string | number | boolean | null | undefined }
export interface StudioChangementMaj extends StudioObjetMaj { etat: StudioEtatChangementFusion; proprietes: StudioProprieteMaj[] }
export interface StudioDesaccordMaj {
  /** Conflits de la fusion que ce choix tranche ensemble. */
  ids: string[];
  genre: "propriete" | "retire-planche" | "supprime-studio" | "objet" | "vantaux-a-verifier";
  objet: StudioObjetMaj;
  /** Objets de Studio liés à l'ouvrage en cause (cote, baie…) : gardés ou retirés avec lui. */
  lies: StudioObjetMaj[];
  propriete: StudioProprieteMaj | null;
  prendre: boolean;
}
export interface StudioMiseAJour {
  document: StudioDocument;
  empreinte: string;
  /** La Planche a changé quelque chose qui entre dans Studio. */
  plancheChangee: boolean;
  suivra: StudioChangementMaj[];
  reste: StudioChangementMaj[];
  desaccords: StudioDesaccordMaj[];
  /** Murs dont seule la coupe des bouts change (angles mieux dessinés), et leur volume total avant et après ; null : aucun. */
  coupes: { cles: string[]; volumeAvant: number; volumeApres: number } | null;
  /** Murs dont un bout reste comme dans Studio : la coupe de la Planche n'y tient pas (baie contre l'angle, mur épaissi). */
  boutsGardes: StudioObjetMaj[];
}

const TOURS_MAX = 24;
type Item = Record<string, unknown>;
const estObjet = (v: unknown): v is Item => !!v && typeof v === "object" && !Array.isArray(v);
const identite = (famille: string, x: unknown): string | null => !estObjet(x) ? null
  : famille === "proprietes" && typeof x.cibleId === "string" ? `${x.cibleId}#${String(x.nom)}` : typeof x.id === "string" ? x.id : null;

function elements(doc: StudioDocument): Map<string, Item> {
  const out = new Map<string, Item>();
  for (const [f, l] of Object.entries(doc)) if (Array.isArray(l)) for (const x of l) { const id = identite(f, x); if (id !== null) out.set(`${f}:${id}`, x as Item); }
  return out;
}
const egal = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => egal(x, b[i]));
  if (!estObjet(a) || !estObjet(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => egal(a[k], b[k]));
};
const idDe = (cle: string): string => cle.slice(cle.indexOf(":") + 1);
/** Un ouvrage change de nom, de classe ou de type : chacun se dit à part, avec l'ancien et le nouveau. */
const declarations = (studio: unknown, planche: unknown): StudioProprieteMaj[] => {
  const lire = (x: unknown, k: string) => simple(estObjet(x) ? x[k] ?? null : null), l = ["nom", "classe", "origineClasse", "type"].map((k) => ({ nom: `ouvrage-${k}`, studio: lire(studio, k), planche: lire(planche, k) }));
  return l.filter((p) => p.studio !== p.planche);
};
/** Un local : ce qui change dans sa déclaration se dit à part ; un contour importé avant IP-4b en reçoit une. */
const CHAMPS_LOCAL = ["numero", "nom", "usage", "hauteur", "surfaceSource", "vides", "base"] as const;
const declarationLocal = (studio: unknown, planche: unknown): StudioProprieteMaj[] => {
  if (!estObjet(studio) || !estObjet(planche)) return [{ nom: "local", studio: undefined, planche: undefined }];
  return CHAMPS_LOCAL.filter((k) => !egal(studio[k], planche[k]) || (k === "hauteur" && studio.origineHauteur !== planche.origineHauteur)).map((k) => ({ nom: `local-${k}`, studio: simple(studio[k]), planche: simple(planche[k]) }));
};
const simple = (v: unknown): string | number | boolean | null | undefined => (v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? v : undefined);

/**
 * `noms` : noms connus des objets (identifiant Studio → nom), fournis par l'appelant ; `prendre` : conflits où la version
 * de la Planche est choisie (un identifiant inconnu est sans effet : l'empreinte du résultat fait foi).
 */
export function studioMettreAJourDepuisPlanche(base: StudioDocument, planche: StudioDocument, cible: StudioDocument, prendre: readonly string[] = [], noms: Readonly<Record<string, string>> = {}): StudioMiseAJour {
  const voulus = new Set(prendre), incertains = vantauxIncertains(base, planche, cible);
  const { source, gardes } = boutsTenus(base, sansVantaux(planche, incertains.filter((id) => !voulus.has(idVantaux(id)))), cible);
  const B = elements(base), S = elements(source), C = elements(cible);
  const resolutions: Record<string, StudioCoteFusion> = {}, caches = new Set<string>(), pris = new Set<string>();
  let a: StudioApercuFusion = studioFusionnerVariantes(base, source, cible);
  // Chaque tour tranche les conflits apparus au précédent : Studio est gardé, sauf choix explicite, qui entraîne ses liens.
  for (let tour = 0; a.nonResolus.length; tour++) {
    if (tour >= TOURS_MAX) throw new Error("mise_a_jour_instable");
    const ouverts = a.conflits.filter((c) => c.resolution === null);
    for (const c of ouverts) {
      const auto = coteEvident(c, B, S, C);
      const cote = voulus.has(c.id) ? "source" : c.type === "reference-cassee" && c.cles.some((k) => pris.has(k)) ? "source" : auto ?? "cible";
      resolutions[c.id] = cote;
      if (auto !== null || (cote === "source" && !voulus.has(c.id))) caches.add(c.id);
      if (cote === "source") c.cles.forEach((k) => pris.add(k));
    }
    a = studioFusionnerVariantes(base, source, cible, resolutions);
  }
  if (!a.document) throw new Error("mise_a_jour_invalide");
  const document = rendreLiens(a.document, S, C, B, cible), D = elements(document);

  const decrire = (cle: string): StudioObjetMaj => {
    const brut = C.get(cle) ?? S.get(cle) ?? B.get(cle) ?? {}, venu = S.get(cle);
    // Contour importé avant IP-4b : il se nomme déjà comme le local qu'il devient.
    const x = estObjet(venu?.local) && !estObjet(brut.local) ? { ...brut, local: venu.local, ...(venu.niveauId !== undefined ? { niveauId: venu.niveauId } : {}) } : brut, id = idDe(cle), tous = [C, S, B];
    const trouver = (k: string) => tous.map((m) => m.get(k)).find((v) => v !== undefined);
    const nomDe = (i: string, o: Item | undefined): string | null => noms[i] ?? (estObjet(o?.local) ? nomLocal(o.local as unknown as StudioLocal) : estObjet(o?.ouvrage) && typeof o.ouvrage.nom === "string" ? o.ouvrage.nom : typeof o?.name === "string" ? o.name : typeof o?.nom === "string" ? o.nom : null);
    const visee = estObjet(x.target) && typeof x.target.id === "string" ? x.target.id : typeof x.cibleId === "string" ? x.cibleId : null;
    const porteur = typeof x.hostId === "string" ? `architecture:${x.hostId}` : visee === null ? null : tous.flatMap((m) => [...m.keys()]).find((k) => idDe(k) === visee) ?? null;
    const lieu = porteur ? trouver(porteur) : x, niveau = typeof lieu?.niveauId === "string" ? trouver(`niveaux:${lieu.niveauId}`) : undefined;
    return { cle, type: typeDe(cle, x), nom: nomDe(id, x), hote: porteur ? { type: typeDe(porteur, trouver(porteur) ?? {}), nom: nomDe(idDe(porteur), trouver(porteur)) } : null, niveau: typeof niveau?.nom === "string" ? niveau.nom : null };
  };
  const visibles = a.conflits.filter((c) => !caches.has(c.id));
  const desaccords = [...regrouper(visibles, B, S, C, resolutions, decrire), ...incertains.map((id): StudioDesaccordMaj => ({
    ids: [idVantaux(id)], genre: "vantaux-a-verifier", objet: decrire(`architecture:${id}`), lies: [], propriete: { nom: "swing", studio: undefined, planche: undefined }, prendre: voulus.has(idVantaux(id)),
  }))];
  const enCause = new Set(visibles.flatMap((c) => (c.propriete ? c.propriete.split("+").map((p) => `${c.cles[0]}/${p}`) : c.cles)).concat(incertains.map((id) => `architecture:${id}/swing`)));
  const changements = (avant: Map<string, Item>, apres: Map<string, Item>, garder: (cle: string, p: string | null) => boolean): StudioChangementMaj[] => {
    const out: StudioChangementMaj[] = [];
    for (const cle of new Set([...avant.keys(), ...apres.keys()])) {
      if (cle.startsWith("sources:") || enCause.has(cle)) continue;
      const x = avant.get(cle), y = apres.get(cle);
      if (x === undefined || y === undefined) { if (garder(cle, null)) out.push({ ...decrire(cle), etat: x === undefined ? "ajoute" : "supprime", proprietes: [] }); continue; }
      const proprietes = [...new Set([...Object.keys(x), ...Object.keys(y)])].sort().filter((p) => !egal(x[p], y[p]) && !enCause.has(`${cle}/${p}`) && garder(cle, p))
        .flatMap((nom) => (nom === "ouvrage" ? declarations(C.get(cle)?.ouvrage, S.get(cle)?.ouvrage) : nom === "local" ? declarationLocal(C.get(cle)?.local, S.get(cle)?.local) : [{ nom, studio: simple(C.get(cle)?.[nom]), planche: simple(S.get(cle)?.[nom]) }]));
      if (proprietes.length) out.push({ ...decrire(cle), etat: "modifie", proprietes });
    }
    return out;
  };
  const suivra = changements(C, D, () => true), coupes = new Set(suivra.filter((c) => c.type === "wall" && c.etat === "modifie" && c.proprietes.every((p) => p.nom === "bouts")).map((c) => c.cle));
  const volume = (d: StudioDocument) => studioQuantitesArchitecture(d.architecture ?? []).reduce((s, q) => (q.type === "wall" && coupes.has(`architecture:${q.id}`) ? s + q.volumeNet : s), 0);
  // Dit seulement si le mur garde bien le tracé de la Planche : un tracé de Studio garde ses bouts, et se tranche à part.
  const boutsGardes = [...gardes].filter((id) => egal(D.get(`architecture:${id}`)?.axis, S.get(`architecture:${id}`)?.axis)).map((id) => decrire(`architecture:${id}`));
  return {
    boutsGardes,
    document, empreinte: studioEmpreinteFusion(document), plancheChangee: a.changementsSource.length > 0,
    coupes: coupes.size ? { cles: [...coupes], volumeAvant: volume(cible), volumeApres: volume(document) } : null,
    suivra,
    // Ce que Studio a changé depuis la copie, et que le résultat garde.
    reste: changements(B, C, (cle, p) => (p === null ? D.has(cle) === C.has(cle) : egal(D.get(cle)?.[p], C.get(cle)?.[p]) && !egal(S.get(cle)?.[p], C.get(cle)?.[p]))),
    desaccords,
  };
}

const idVantaux = (id: string): string => `vantaux:architecture:${id}`;
/**
 * Baies dont la Planche apporte les vantaux à une copie qui n'en avait pas (étude d'avant leur import), alors que le mur
 * a été retouché dans Studio : une symétrie a pu échanger ses deux côtés, et rien ne le dit. Le côté se vérifie, il ne se
 * suppose pas.
 */
function vantauxIncertains(base: StudioDocument, planche: StudioDocument, cible: StudioDocument): string[] {
  const parId = (d: StudioDocument) => new Map((d.architecture ?? []).map((x) => [x.id, x] as const));
  const B = parId(base), C = parId(cible);
  return (planche.architecture ?? []).flatMap((x) => {
    if (x.type !== "opening" || !x.swing) return [];
    const b = B.get(x.id), c = C.get(x.id);
    if (b?.type !== "opening" || c?.type !== "opening" || b.swing || c.swing) return [];
    const avant = B.get(b.hostId), apres = C.get(c.hostId);
    const intact = b.hostId === c.hostId && avant?.type === "wall" && apres?.type === "wall" && egal(avant.axis, apres.axis) && avant.justification === apres.justification;
    return intact ? [] : [x.id];
  });
}
function sansVantaux(doc: StudioDocument, ids: readonly string[]): StudioDocument {
  if (!ids.length) return doc;
  const sans = new Set(ids);
  return { ...doc, architecture: doc.architecture!.map((x) => { if (x.type !== "opening" || !sans.has(x.id)) return x; const { swing: _vantaux, ...reste } = x; return reste; }) };
}

function typeDe(cle: string, x: Item): string {
  const famille = cle.slice(0, cle.indexOf(":"));
  if (x.type === "opening") return x.kind === "porte" || x.kind === "fenetre" ? x.kind : "baie";
  if (x.type === "surface-subdivision" && estObjet(x.ouvrage)) return "ouvrage";
  if (x.type === "polyline" && estObjet(x.local)) return "local";
  return typeof x.type === "string" ? x.type : famille;
}

/**
 * Lien rompu qui n'appelle aucun choix : un calque ou un niveau encore employé reste (retiré de la Planche) ou revient
 * (supprimé dans Studio, demandé par un ouvrage nouveau de la Planche) ; la couleur d'un objet supprimé dans Studio reste
 * dehors. Un calque retiré de la Planche, dont Studio n'a changé que l'affichage ou le verrou, part avec elle (calques
 * « Locaux … » d'avant IP-4b, allumés pour les voir).
 */
function coteEvident(c: StudioConflitFusion, B: Map<string, Item>, S: Map<string, Item>, C: Map<string, Item>): StudioCoteFusion | null {
  const r = c.reference, cle = c.cles[0]!;
  if (c.type === "suppression-modification" && c.supprimeDans === "source" && cle.startsWith("layers:") && egal({ ...B.get(cle), visible: 0, locked: 0 }, { ...C.get(cle), visible: 0, locked: 0 })) return calqueQuitte(idDe(cle), B, S, C) ? "source" : "cible";
  if (c.type !== "reference-cassee" || !r) return null;
  if (r.nature === "calque" || r.nature === "niveau") return !S.has(r.vers) ? "cible" : !B.has(r.de) && !C.has(r.de) ? "source" : null;
  return r.nature === "apparence" && !C.has(r.vers) ? "cible" : null;
}

/** Tout ce que la variante a sur ce calque le quitte avec la mise à jour : retiré de la Planche, ou rangé ailleurs par elle. */
function calqueQuitte(id: string, B: Map<string, Item>, S: Map<string, Item>, C: Map<string, Item>): boolean {
  return [...C].every(([cle, x]) => x.layerId !== id || (B.get(cle)?.layerId === id && (S.has(cle) ? S.get(cle)!.layerId !== id : egal(B.get(cle), x))));
}

/** Un ouvrage gardé contre un retrait de la Planche garde les baies, couleurs et propriétés retirées avec lui. */
function rendreLiens(doc: StudioDocument, S: Map<string, Item>, C: Map<string, Item>, B: Map<string, Item>, cible: StudioDocument): StudioDocument {
  const relations = studioRelations(cible).filter((r) => r.nature === "hote" || r.nature === "apparence" || r.nature === "propriete");
  const parId = new Map([...C.keys()].map((k) => [idDe(k), k]));
  const D = new Set(elements(doc).keys()), rendus = new Set<string>();
  for (const r of relations) {
    const de = parId.get(r.de), vers = parId.get(r.vers);
    if (de && vers && !D.has(de) && D.has(vers) && B.has(de) && B.has(vers) && !S.has(de) && !S.has(vers)) rendus.add(de);
  }
  if (!rendus.size) return doc;
  const out: Record<string, unknown> = { ...doc };
  for (const f of new Set([...rendus].map((k) => k.slice(0, k.indexOf(":"))))) {
    const actuels = (out[f] as unknown[] | undefined) ?? [], parCle = new Map(actuels.map((x) => [`${f}:${identite(f, x)}`, x]));
    const deStudio = ((cible as unknown as Record<string, unknown[]>)[f] ?? []).flatMap((x) => { const k = `${f}:${identite(f, x)}`; return parCle.has(k) ? [parCle.get(k)] : rendus.has(k) ? [x] : []; });
    out[f] = [...deStudio, ...actuels.filter((x) => !C.has(`${f}:${identite(f, x)}`))];
  }
  return validateStudioDocument(out);
}

/** Un seul choix par ouvrage retiré ou supprimé, quel que soit le nombre de liens qu'il rompt. */
function regrouper(conflits: readonly StudioConflitFusion[], B: Map<string, Item>, S: Map<string, Item>, C: Map<string, Item>, resolutions: Readonly<Record<string, StudioCoteFusion>>, decrire: (cle: string) => StudioObjetMaj): StudioDesaccordMaj[] {
  const out = new Map<string, StudioDesaccordMaj>();
  for (const c of conflits) {
    const r = c.reference, cle = r ? r.vers : c.cles[0]!, prendre = resolutions[c.id] === "source";
    if (c.propriete) {
      const noms = c.propriete.split("+"), nom = noms[0]!;
      out.set(c.id, { ids: [c.id], genre: "propriete", objet: decrire(cle), lies: [], prendre, propriete: { nom, studio: simple(C.get(cle)?.[nom]), planche: simple(S.get(cle)?.[nom]) } });
      continue;
    }
    const genre = !S.has(cle) && B.has(cle) ? "retire-planche" : !C.has(cle) && B.has(cle) ? "supprime-studio" : "objet";
    const groupe = `${genre}:${cle}`, d = out.get(groupe) ?? { ids: [], genre, objet: decrire(cle), lies: [], propriete: null, prendre };
    d.ids.push(c.id);
    if (r) d.lies.push(decrire(r.de));
    d.prendre ||= prendre;
    out.set(groupe, d);
  }
  return [...out.values()];
}

/** Le mur et ses baies tiennent-ils ensemble : coupe permise, emprise simple, aucune baie dans une jonction ? */
function murTient(w: StudioWall, baies: readonly StudioOpening[]): boolean {
  if (Object.values(w.bouts ?? {}).some((p) => Math.hypot(1, p) > STUDIO_LIMITES_MUR.limiteOnglet)) return false;
  const g = geometrieMur(w);
  return g.ok && baies.every((o) => placerOuverture(w, g.valeur, o).ok);
}
/**
 * Coupes de la Planche qui ne tiennent pas dans le mur de Studio (une baie posée ou déplacée contre ce bout, un mur devenu
 * plus épais) : ce bout reste comme dans Studio, ou droit, et le mur est rendu dans `gardes`. Tout le reste de la mise à
 * jour passe ; sans cela, un seul bout la refuserait en entier.
 */
function boutsTenus(base: StudioDocument, planche: StudioDocument, cible: StudioDocument): { source: StudioDocument; gardes: Set<string> } {
  const parId = (d: StudioDocument) => new Map((d.architecture ?? []).map((x) => [x.id, x] as const));
  const B = parId(base), S = parId(planche), C = parId(cible), gardes = new Set<string>();
  // Même règle que la fusion, propriété par propriété : ce que Studio a changé reste.
  const fondre = <T extends object>(b: T | undefined, x: T | undefined, c: T): T => {
    if (!b || !x) return c;
    const lire = (o: T, k: string) => (o as Record<string, unknown>)[k];
    return Object.fromEntries([...new Set([...Object.keys(x), ...Object.keys(c)])].map((k) => [k, egal(lire(c, k), lire(b, k)) ? lire(x, k) : lire(c, k)])) as T;
  };
  const baie = (x: StudioArchitectureItem | undefined) => (x?.type === "opening" ? x : undefined);
  const baies = new Map<string, StudioOpening[]>(), ranger = (o: StudioOpening) => baies.set(o.hostId, [...(baies.get(o.hostId) ?? []), o]);
  for (const o of C.values()) if (o.type === "opening") ranger(fondre(baie(B.get(o.id)), baie(S.get(o.id)), o));
  for (const o of S.values()) if (o.type === "opening" && !B.has(o.id) && !C.has(o.id)) ranger(o);
  const architecture = (planche.architecture ?? []).map((x) => {
    const b = B.get(x.id), c = C.get(x.id);
    if (x.type !== "wall" || !x.bouts || c?.type !== "wall" || egal(x.bouts, c.bouts) || (b?.type === "wall" && egal(x.bouts, b.bouts))) return x;
    const { bouts, ...droit } = x, voulu = { ...fondre(b?.type === "wall" ? b : undefined, x, c), axis: x.axis, justification: x.justification };
    const avec = (o: StudioBoutsMur) => { const { bouts: _b, ...reste } = voulu; return { ...reste, ...(Object.keys(o).length ? { bouts: o } : {}) }; };
    const l = baies.get(x.id) ?? [];
    if (murTient(avec(bouts), l)) return x;
    const deStudio = egal(x.axis, c.axis) && x.justification === c.justification ? c.bouts ?? {} : {};
    const retenu = [
      ...(bouts.debut !== undefined ? [{ debut: bouts.debut, fin: deStudio.fin }] : []), ...(bouts.fin !== undefined ? [{ debut: deStudio.debut, fin: bouts.fin }] : []), deStudio, {},
    ].map((o: { debut?: number | undefined; fin?: number | undefined }): StudioBoutsMur => ({ ...(o.debut !== undefined ? { debut: o.debut } : {}), ...(o.fin !== undefined ? { fin: o.fin } : {}) }))
      .find((o) => !egal(o, bouts) && murTient(avec(o), l));
    if (!retenu) return x;
    gardes.add(x.id);
    return { ...droit, ...(Object.keys(retenu).length ? { bouts: retenu } : {}) };
  });
  return gardes.size ? { source: { ...planche, architecture }, gardes } : { source: planche, gardes };
}

/**
 * Une copie faite quand Fadi finissait droit les bouts des murs gagnerait-elle à être convertie de nouveau ? Vrai si deux de
 * ses murs droits, et deux seulement, finissent au même point sans être alignés, ou si l'un finit en biais sur la face d'un
 * autre, et que la coupe tient dans le mur (limite d'onglet, baies). Lu sur la copie seule : la comparaison avec la Planche
 * reste seule juge de ce qui change. Bouts et faces sont rangés par case : le temps suit le nombre de murs.
 */
export function studioAnglesPerfectibles(doc: StudioDocument, copie: (id: string) => boolean): boolean {
  const TOL = 1e-3;
  type Pt = { x: number; y: number };
  interface Bout { p: Pt; d: Pt; e: number; mur: StudioWall; bout: "debut" | "fin" }
  interface Face { a: Pt; d: Pt; l: number; mur: StudioWall }
  const etages = new Map<string, { bouts: Bout[]; faces: Face[] }>(), baies = new Map<string, StudioOpening[]>();
  for (const w of doc.architecture ?? []) {
    if (w.type === "opening") { const l = baies.get(w.hostId); if (l) l.push(w); else baies.set(w.hostId, [w]); }
    if (w.type !== "wall" || w.axis.length !== 2 || w.bouts || !copie(w.id)) continue;
    const g = geometrieMur(w);
    if (!g.ok) continue;
    const [a, b] = w.axis as [Pt, Pt], l = Math.hypot(b.x - a.x, b.y - a.y), d = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
    const cote = (p: Pt) => (p.y - a.y) * d.x - (p.x - a.x) * d.y, n = g.valeur.anneau.map(cote), bas = Math.min(...n), haut = Math.max(...n);
    const decaler = (p: Pt, u: number): Pt => ({ x: p.x - d.y * u, y: p.y + d.x * u });
    const cle = `${w.niveauId ?? ""} ${Math.round(w.base / TOL)}`, e = etages.get(cle) ?? { bouts: [], faces: [] };
    etages.set(cle, e);
    for (const bout of ["debut", "fin"] as const) e.bouts.push({ p: decaler(bout === "debut" ? a : b, (bas + haut) / 2), d, e: haut - bas, mur: w, bout });
    for (const u of [bas, haut]) e.faces.push({ a: decaler(a, u), d, l, mur: w });
  }
  const scalaire = (u: Pt, v: Pt) => u.x * v.x + u.y * v.y, vectoriel = (u: Pt, v: Pt) => u.x * v.y - u.y * v.x;
  const tient = (x: Bout, pente: number) => Math.abs(pente) > 1e-6 && murTient({ ...x.mur, bouts: { [x.bout]: pente } }, baies.get(x.mur.id) ?? []);
  /** Coupe qui joint le coin intérieur au coin extérieur de deux murs, chacun avec son épaisseur. */
  const onglet = (x: Bout, y: Bout): number => {
    const sens = x.bout === "debut" ? 1 : -1, u = { x: x.d.x * sens, y: x.d.y * sens }, k = y.bout === "debut" ? 1 : -1, v = { x: y.d.x * k, y: y.d.y * k };
    return sens * Math.sign(vectoriel(x.d, v)) * (y.e + x.e * scalaire(u, v)) / (x.e * Math.abs(vectoriel(u, v)));
  };
  return [...etages.values()].some(({ bouts, faces }) => {
    const pres = cases<Bout>(2 * TOL), longueur = faces.reduce((s, f) => s + f.l, 0), pas = Math.max(1, longueur / (4 * faces.length)), long = cases<Face>(pas);
    for (const x of bouts) pres.ranger(x.p, x);
    for (const f of faces) for (let n = Math.ceil(f.l / (pas / 2)), i = 0; i <= n; i++) long.ranger({ x: f.a.x + f.d.x * f.l * i / n, y: f.a.y + f.d.y * f.l * i / n }, f);
    return bouts.some((x) => {
      const joints = pres.autour(x.p).filter((y) => y.mur !== x.mur && Math.hypot(y.p.x - x.p.x, y.p.y - x.p.y) < TOL);
      if (joints.length) return joints.length === 1 && Math.abs(vectoriel(x.d, joints[0]!.d)) > TOL && tient(x, onglet(x, joints[0]!));
      return long.autour(x.p).some((f) => {
        const v = { x: x.p.x - f.a.x, y: x.p.y - f.a.y }, t = scalaire(v, f.d), s = vectoriel(x.d, f.d), c = scalaire(x.d, f.d);
        return f.mur !== x.mur && t > -TOL && t < f.l + TOL && Math.abs(vectoriel(v, f.d)) < TOL && Math.abs(s) > TOL && Math.abs(c) > TOL && tient(x, c / s);
      });
    });
  });
}
/** Rangement par case du plan : `autour` rend ce qui est dans la case du point et ses huit voisines. */
function cases<T>(cote: number): { ranger(p: { x: number; y: number }, v: T): void; autour(p: { x: number; y: number }): T[] } {
  const grille = new Map<string, T[]>(), rang = (v: number) => Math.floor(v / cote);
  return {
    ranger(p, v) { const k = `${rang(p.x)} ${rang(p.y)}`, l = grille.get(k); if (!l) grille.set(k, [v]); else if (l.at(-1) !== v) l.push(v); },
    autour: (p) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => grille.get(`${rang(p.x) + i} ${rang(p.y) + j}`) ?? [])),
  };
}
