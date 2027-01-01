/**
 * Mise à jour d'une variante Studio depuis sa Planche (lot IP-2) : fusion à trois voies (`studioFusionnerVariantes`) entre
 * la copie telle qu'elle est entrée (`base`), la Planche d'aujourd'hui convertie (`source`) et la variante (`cible`).
 *
 * Règle : ce qui a été changé dans Studio reste ; la Planche ne met à jour que ce que Studio n'a pas touché, propriété
 * par propriété. Une même propriété changée des deux côtés est un DÉSACCORD : Studio est gardé, sauf choix explicite
 * (`prendre`). Un ouvrage gardé contre un retrait garde aussi ses baies et sa couleur. Pur et déterministe.
 */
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
  genre: "propriete" | "retire-planche" | "supprime-studio" | "objet";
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

const FAMILLES = ["architecture", "subdivisions", "solides", "exacts", "objects"] as const;
type Famille = (typeof FAMILLES)[number];
interface ObjetFamille { f: Famille; x: { id: string } }
/** Un objet dont la famille n'est pas la même dans Studio et dans la Planche ; `studio` absent : supprimé dans Studio. */
interface DesaccordFamille { id: string; conflit: string; studio: ObjetFamille | null; planche: ObjetFamille; prendre: boolean }

/** Le document où chaque objet cité prend l'état donné, dans sa famille ; null : retiré. */
function poser(doc: StudioDocument, etats: ReadonlyMap<string, ObjetFamille | null>): StudioDocument {
  const nouveaux = FAMILLES.flatMap((f) => {
    const avant = (doc[f] ?? []) as { id: string }[], ici = new Set<string>();
    // Un objet qui reste dans sa famille y garde son rang.
    const l = avant.flatMap((x) => { const e = etats.get(x.id); if (e === undefined) return [x]; if (e?.f !== f) return []; ici.add(x.id); return [e.x]; });
    for (const e of etats.values()) if (e?.f === f && !ici.has(e.x.id)) l.push(e.x);
    return l.length || doc[f] ? [[f, l] as const] : [];
  });
  return { ...doc, ...Object.fromEntries(nouveaux) } as StudioDocument;
}

/**
 * Un objet posé apporte le calque et le niveau qu'il cite, et sa couleur s'il est remis depuis la Planche ; un objet retiré
 * emporte sa couleur et ses propriétés. Un ouvrage ne porte pas de propriété : celles d'un poteau déclassé partent avec lui.
 */
function completer(doc: StudioDocument, etats: ReadonlyMap<string, ObjetFamille | null>, docs: readonly StudioDocument[], remis: ReadonlySet<string>, source: StudioDocument): StudioDocument {
  const poses = [...etats.values()].flatMap((e) => (e ? [e.x as { layerId?: string; niveauId?: string }] : [])), retire = (id: string) => etats.get(id) === null;
  const couleurDe = (x: NonNullable<StudioDocument["scenes"]>[number]): string | null => (x.type === "appearance" && x.target.kind === "object" ? x.target.id : null);
  const teints = new Set((doc.scenes ?? []).map(couleurDe)), couleurs = (source.scenes ?? []).filter((x) => { const c = couleurDe(x); return c !== null && remis.has(c) && !teints.has(c); });
  const avec = <T extends { id: string }>(l: readonly T[] | undefined, cites: readonly (string | undefined)[], lire: (d: StudioDocument) => readonly T[] | undefined): T[] => {
    const out = [...(l ?? [])];
    for (const id of cites) if (id !== undefined && !out.some((x) => x.id === id)) { const x = docs.flatMap((d) => lire(d) ?? []).find((y) => y.id === id); if (x) out.push(x); }
    return out;
  };
  const layers = avec(doc.layers, poses.map((x) => x.layerId), (d) => d.layers), niveaux = avec(doc.niveaux, poses.map((x) => x.niveauId), (d) => d.niveaux);
  return { ...doc, ...(layers.length ? { layers } : {}), ...(niveaux.length ? { niveaux } : {}),
    ...(doc.scenes || couleurs.length ? { scenes: [...(doc.scenes ?? []).filter((x) => { const c = couleurDe(x); return c === null || !retire(c); }), ...couleurs] } : {}),
    ...(doc.proprietes ? { proprietes: doc.proprietes.filter((x) => { const e = etats.get(x.cibleId); return e === undefined || e?.f === "architecture"; }) } : {}) } as StudioDocument;
}

/**
 * Un objet qui change de famille sous le même identifiant (un ouvrage que la Planche classe poteau) ne se compare pas
 * propriété par propriété. Changé ou supprimé dans Studio, il se tranche en entier : Studio est gardé, sauf choix
 * explicite. Les trois documents rendus portent alors le même objet, ou aucun ; la fusion n'a plus rien à y décider.
 * Le désaccord n'est annoncé que si la Planche a changé l'objet depuis la copie.
 */
function trancherFamilles(base: StudioDocument, source: StudioDocument, cible: StudioDocument, prendre: ReadonlySet<string>): { base: StudioDocument; source: StudioDocument; cible: StudioDocument; desaccords: DesaccordFamille[] } {
  const parId = (doc: StudioDocument) => new Map(FAMILLES.flatMap((f) => ((doc[f] ?? []) as { id: string }[]).map((x) => [x.id, { f, x }] as const)));
  const B = parId(base), C = parId(cible), desaccords: DesaccordFamille[] = [], etats = new Map<string, ObjetFamille | null>();
  for (const [id, planche] of parId(source)) {
    const b = B.get(id), studio = C.get(id) ?? null;
    if (!b || (studio ? studio.f === planche.f : b.f === planche.f)) continue;
    // Une propriété saisie dans Studio est un changement : la perdre se choisit.
    if (studio && studio.f === b.f && egal(studio.x, b.x) && (planche.f === "architecture" || !cible.proprietes?.some((x) => x.cibleId === id))) continue;
    const conflit = `famille:${id}`, pris = prendre.has(conflit);
    if (b.f !== planche.f || !egal(b.x, planche.x)) desaccords.push({ id, conflit, studio, planche, prendre: pris });
    etats.set(id, pris ? planche : studio);
  }
  if (!etats.size) return { base, source, cible, desaccords };
  const docs = [cible, source, base], remis = new Set(desaccords.filter((d) => d.prendre && !d.studio).map((d) => d.id));
  const [b, s, c] = [base, source, cible].map((d) => completer(poser(d, etats), etats, docs, remis, source)) as [StudioDocument, StudioDocument, StudioDocument];
  return { base: b, source: s, cible: c, desaccords };
}

/**
 * `noms` : noms connus des objets (identifiant Studio → nom), fournis par l'appelant ; `prendre` : conflits où la version
 * de la Planche est choisie (un identifiant inconnu est sans effet : l'empreinte du résultat fait foi).
 */
export function studioMettreAJourDepuisPlanche(copie: StudioDocument, planche: StudioDocument, variante: StudioDocument, prendre: readonly string[] = [], noms: Readonly<Record<string, string>> = {}): StudioMiseAJour {
  const voulus = new Set(prendre), { base, source, cible, desaccords: familles } = trancherFamilles(copie, planche, variante, voulus);
  const B = elements(base), S = elements(source), C = elements(cible), V = elements(variante);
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
    const brut = V.get(cle) ?? C.get(cle) ?? S.get(cle) ?? B.get(cle) ?? {}, venu = S.get(cle);
    // Contour importé avant IP-4b : il se nomme déjà comme le local qu'il devient.
    const x = estObjet(venu?.local) && !estObjet(brut.local) ? { ...brut, local: venu.local, ...(venu.niveauId !== undefined ? { niveauId: venu.niveauId } : {}) } : brut, id = idDe(cle), tous = [V, C, S, B];
    const trouver = (k: string) => tous.map((m) => m.get(k)).find((v) => v !== undefined);
    const nomDe = (i: string, o: Item | undefined): string | null => noms[i] ?? (estObjet(o?.local) ? nomLocal(o.local as unknown as StudioLocal) : estObjet(o?.ouvrage) && typeof o.ouvrage.nom === "string" ? o.ouvrage.nom : typeof o?.name === "string" ? o.name : typeof o?.nom === "string" ? o.nom : null);
    const visee = estObjet(x.target) && typeof x.target.id === "string" ? x.target.id : typeof x.cibleId === "string" ? x.cibleId : null;
    const porteur = typeof x.hostId === "string" ? `architecture:${x.hostId}` : visee === null ? null : tous.flatMap((m) => [...m.keys()]).find((k) => idDe(k) === visee) ?? null;
    const lieu = porteur ? trouver(porteur) : x, niveau = typeof lieu?.niveauId === "string" ? trouver(`niveaux:${lieu.niveauId}`) : undefined;
    return { cle, type: typeDe(cle, x), nom: nomDe(id, x), hote: porteur ? { type: typeDe(porteur, trouver(porteur) ?? {}), nom: nomDe(idDe(porteur), trouver(porteur)) } : null, niveau: typeof niveau?.nom === "string" ? niveau.nom : null };
  };
  const visibles = a.conflits.filter((c) => !caches.has(c.id));
  const desaccords = [...familles.map((d): StudioDesaccordMaj => {
    const vu = d.studio ?? d.planche, cle = `${vu.f}:${d.id}`, x = vu.x as unknown as Item;
    return { ids: [d.conflit], genre: d.studio ? "objet" : "supprime-studio", objet: { ...decrire(cle), type: typeDe(cle, x) }, lies: [], propriete: null, prendre: d.prendre };
  }), ...regrouper(visibles, B, S, C, resolutions, decrire)];
  const enCause = new Set([...familles.flatMap((d) => FAMILLES.map((f) => `${f}:${d.id}`)), ...visibles.flatMap((c) => (c.propriete ? c.propriete.split("+").map((p) => `${c.cles[0]}/${p}`) : c.cles))]);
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
  return {
    document, empreinte: studioEmpreinteFusion(document), plancheChangee: a.changementsSource.length > 0 || familles.length > 0,
    suivra: changements(C, D, () => true),
    // Ce que Studio a changé depuis la copie, et que le résultat garde.
    reste: changements(B, C, (cle, p) => (p === null ? D.has(cle) === C.has(cle) : egal(D.get(cle)?.[p], C.get(cle)?.[p]) && !egal(S.get(cle)?.[p], C.get(cle)?.[p]))),
    desaccords,
  };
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
