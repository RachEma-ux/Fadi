/** F21.5. Coordonnées locales en mètres, sections en mm. Pas de dimensionnement. */
export interface ReseauFluide {
  readonly id: string;
  readonly nom: string;
  readonly nature: string;
  readonly couleur: string;
  readonly ecoulement: boolean;
}

export type SectionFluide =
  | { readonly forme: "tuyau"; readonly diametre: number | null }
  | { readonly forme: "gaine"; readonly largeur: number | null; readonly hauteur: number | null };

export interface PointFluide {
  readonly x: number;
  readonly y: number;
}

export interface PortFluide extends PointFluide {
  /** Altitude du port après placement. Absente si le plan de pose n’est pas coté. */
  readonly z?: number | null;
  readonly id: string;
  readonly section: SectionFluide | null;
}

/** Numéro d'usage (« Conduit 3 »), écrit à la première commande et jamais réattribué. Absent des dessins antérieurs. */
interface ElementNumerote {
  readonly id: string;
  readonly numero?: number;
}

export interface EquipementFluide extends ElementNumerote {
  readonly niveau?: string;
  readonly origine:
    | { readonly genre: "equipement"; readonly element: string; readonly version: number; readonly source: string }
    | { readonly genre: "composant"; readonly instance: string };
  /** Positions des ports placés dans le repère local du modèle. */
  readonly ports: readonly PortFluide[];
}

/** Un piquage explicite est partagé par trois tronçons. Un croisement en plan ne crée aucun nœud. */
export type BoutFluide =
  | { readonly equipement: string; readonly port: string }
  | { readonly piquage: string };

export interface ConduitFluide extends ElementNumerote {
  readonly balise?: string;
  readonly reseau: string;
  readonly depart: BoutFluide;
  readonly arrivee: BoutFluide;
  readonly coins: readonly PointFluide[];
  readonly section: SectionFluide;
  readonly altitude: number | null;
  /** Variation d'altitude en pourcentage dans le sens départ → arrivée. */
  readonly pente: number | null;
}

export interface PiquageFluide extends PointFluide, ElementNumerote {
  /** Ancrages du segment initial, indépendants de sa subdivision en tronçons. */
  readonly suivi?: { readonly a: BoutFluide | PointFluide; readonly b: BoutFluide | PointFluide; readonly fraction: number };
}

export interface Fluides {
  readonly reseaux: readonly ReseauFluide[];
  readonly equipements: readonly EquipementFluide[];
  readonly piquages: readonly PiquageFluide[];
  readonly conduits: readonly ConduitFluide[];
  /** Plus grand numéro donné par sorte, gardé après une suppression pour ne jamais le redonner. */
  readonly derniersNumeros?: { readonly equipements: number; readonly conduits: number; readonly piquages: number };
}

export type ConstatFluide =
  | { readonly genre: "port-libre"; readonly equipement: string; readonly port: string }
  | { readonly genre: "sections-differentes"; readonly bout: BoutFluide }
  | { readonly genre: "raccord-incomplet"; readonly bout: { readonly piquage: string }; readonly conduits: number }
  | { readonly genre: "contre-pente"; readonly conduit: string }
  | { readonly genre: "traversee"; readonly conduit: string; readonly porteur: string };

export interface LigneFluide {
  readonly reseau: string;
  readonly section: SectionFluide;
  readonly nombre: number;
  readonly longueur: number | null;
  readonly coudes: number;
}

function cleBout(b: BoutFluide): string {
  return JSON.stringify("port" in b ? [b.equipement, b.port] : [b.piquage]);
}

function dimensions(s: SectionFluide): (number | null)[] {
  return s.forme === "tuyau" ? [s.diametre] : [s.largeur, s.hauteur];
}

function valide(ok: unknown): asserts ok {
  if (!ok) throw new Error("Données de réseau de fluides incohérentes");
}

function cleSection(s: SectionFluide): string {
  const valeurs = dimensions(s);
  valide(valeurs.every(v => v === null || (Number.isFinite(v) && v > 0)));
  return JSON.stringify([s.forme, ...valeurs]);
}

function ids(elements: readonly { readonly id: string }[]) {
  const ensemble = new Set(elements.map(e => e.id));
  valide(ensemble.size === elements.length && elements.every(e => e.id.trim()));
  return ensemble;
}

/** Altitude inconnue si la cote initiale manque, ou au-delà du départ si la pente manque. */
export function axeFluide(points: readonly PointFluide[], altitude: number | null, pente: number | null) {
  valide(points.length >= 2 && (altitude === null || Number.isFinite(altitude)) && (pente === null || Number.isFinite(pente)));
  let distance = 0, coudes = 0;
  const chemin = points.map(({ x, y }, i) => {
    valide(Number.isFinite(x) && Number.isFinite(y));
    const avant = points[i - 1], apres = points[i + 1];
    if (avant) {
      const dx = x - avant.x, dy = y - avant.y;
      const pas = Math.hypot(dx, dy);
      valide(pas > 0 && Number.isFinite(pas));
      distance += pas;
      if (apres) {
        const ux = apres.x - x, uy = apres.y - y;
        const tourne = Math.abs(dx * uy - dy * ux) > Number.EPSILON * pas * Math.hypot(ux, uy);
        if (tourne) coudes++;
        else valide(dx * ux + dy * uy > 0);
      }
    }
    const z = altitude === null || i === 0 ? altitude : pente === null ? null : altitude + distance * (pente / 100);
    valide(z === null || Number.isFinite(z));
    return { x, y, z };
  });
  const longueur = pente === null ? null : distance * Math.hypot(1, pente / 100);
  valide(longueur === null || Number.isFinite(longueur));
  return { chemin, longueur, coudes };
}

/** Les traversées sont celles constatées par Coordination. L'absence de bilan reste distincte d'un bilan vide. */
export function bilanFluides(f: Fluides, traversees: readonly { conduit: string; porteur: string }[] | null) {
  const { lignes, tes, constats, coordinationEvaluee } = calculerBilan(f, traversees);
  return { lignes, tes, constats, coordinationEvaluee };
}

function calculerBilan(f: Fluides, traversees: readonly { conduit: string; porteur: string }[] | null) {
  const reperes = new Map<string, { conduits: string[]; coudes: string[] }>();
  const piquages = new Map<string, string[]>();
  const constats: ConstatFluide[] = [];
  const lignes = new Map<string, LigneFluide>();
  const reseaux = new Map(f.reseaux.map(r => [r.id, r]));
  ids(f.reseaux);
  ids(f.equipements);
  ids(f.piquages);
  const conduits = ids(f.conduits);
  for (const sorte of SORTES) {
    const elements: readonly ElementNumerote[] = f[sorte];
    const numeros = elements.flatMap(e => e.numero === undefined ? [] : [e.numero]);
    const dernier = f.derniersNumeros?.[sorte] ?? 0;
    valide(new Set(numeros).size === numeros.length && numeros.every(n => Number.isSafeInteger(n) && n > 0));
    valide(Number.isSafeInteger(dernier) && dernier >= 0);
  }
  for (const r of f.reseaux) valide(r.nom.trim() && r.nature.trim() && r.couleur.trim() && typeof r.ecoulement === "boolean");
  const noeuds = new Map<string, { bout: BoutFluide; point: PointFluide; sections: SectionFluide[]; liaisons: string[] }>();
  for (const e of f.equipements) {
    ids(e.ports);
    valide(e.ports.length > 0);
    const o = e.origine;
    valide(o.genre === "composant" ? o.instance.trim() : o.element.trim() && o.source.trim() && Number.isInteger(o.version) && o.version > 0);
    for (const p of e.ports) {
      valide(p.z === undefined || p.z === null || Number.isFinite(p.z));
      const bout = { equipement: e.id, port: p.id };
      noeuds.set(cleBout(bout), { bout, point: p, sections: p.section ? [p.section] : [], liaisons: [] });
    }
  }
  for (const p of f.piquages) {
    if (p.suivi !== undefined) {
      const {a,b,fraction} = p.suivi;
      valide(fraction > 0 && fraction < 1 && Number.isFinite(fraction));
      // Aucun cycle possible : seules les jonctions antérieures ont été inscrites.
      for (const ancre of [a,b]) {
        if ("x" in ancre) valide(Number.isFinite(ancre.x) && Number.isFinite(ancre.y));
        else valide(noeuds.has(cleBout(ancre)));
      }
    }
    const bout = { piquage: p.id };
    noeuds.set(cleBout(bout), { bout, point: p, sections: [], liaisons: [] });
  }
  for (const c of f.conduits) {
    valide(c.balise === undefined || (typeof c.balise === "string" && !!c.balise.trim()));
    const r = reseaux.get(c.reseau);
    valide(r && cleBout(c.depart) !== cleBout(c.arrivee));
    function raccorder(b: BoutFluide) {
      const n = noeuds.get(cleBout(b));
      valide(n);
      n.sections.push(c.section);
      n.liaisons.push(c.reseau);
      return n.point;
    }
    const axe = axeFluide([raccorder(c.depart), ...c.coins, raccorder(c.arrivee)], coteDepart(f, c), c.pente);
    if (r.ecoulement && c.pente !== null && c.pente > 0) constats.push({ genre: "contre-pente", conduit: c.id });
    const cle = JSON.stringify([r.id, cleSection(c.section)]);
    const ids = reperes.get(cle) ?? { conduits: [], coudes: [] };
    ids.conduits.push(c.id);
    if (axe.coudes) ids.coudes.push(c.id);
    reperes.set(cle, ids);
    const precedent = lignes.get(cle);
    const longueur = axe.longueur === null || precedent?.longueur === null ? null : (precedent?.longueur ?? 0) + axe.longueur;
    lignes.set(cle, { reseau: r.id, section: c.section, nombre: (precedent?.nombre ?? 0) + 1, longueur, coudes: (precedent?.coudes ?? 0) + axe.coudes });
  }
  const tes = new Map<string, number>();
  const incomplets: { reseau: string | null; piquage: string }[] = [];
  for (const { bout, point, sections, liaisons } of noeuds.values()) {
    valide(Number.isFinite(point.x) && Number.isFinite(point.y));
    if ("port" in bout) {
      if (!liaisons.length) constats.push({ genre: "port-libre", ...bout });
    } else {
      const reseau = liaisons[0];
      valide(liaisons.length <= 3 && liaisons.every(id => id === reseau));
      // Un conduit supprimé laisse son raccord en place : il est signalé, jamais retiré ni compté comme té.
      if (!reseau || liaisons.length < 3) {
        constats.push({ genre: "raccord-incomplet", bout, conduits: liaisons.length });
        incomplets.push({ reseau: reseau ?? null, piquage: bout.piquage });
      } else {
        const ids = piquages.get(reseau) ?? [];
        ids.push(bout.piquage);
        piquages.set(reseau, ids);
        tes.set(reseau, (tes.get(reseau) ?? 0) + 1);
      }
    }
    const connues = new Set(sections.map(s => {
      const cle = cleSection(s);
      return dimensions(s).includes(null) ? null : cle;
    }).filter(c => c !== null));
    if (connues.size > 1) constats.push({ genre: "sections-differentes", bout });
  }
  for (const t of traversees ?? []) {
    valide(conduits.has(t.conduit) && t.porteur.trim());
    constats.push({ genre: "traversee", conduit: t.conduit, porteur: t.porteur });
  }
  return { reperes, piquages, incomplets, lignes: [...lignes.values()], tes, constats, coordinationEvaluee: traversees !== null };
}

const SORTES = ["equipements", "conduits", "piquages"] as const;

/** Numéros d'usage (« Équipement 1 », « Conduit 3 », « Raccord 2 ») : celui gardé par l'élément. Un dessin antérieur, sans
 * numéro écrit, suit l'ordre de création lu dans l'identifiant, à la suite du plus grand numéro déjà donné. Couper un
 * conduit donne un numéro neuf au tronçon aval seulement. */
export function rangsFluides(f: Fluides) {
  const creation = (id: string) => Number(/\d+$/.exec(id)?.[0] ?? Infinity);
  const rangs = (sorte: (typeof SORTES)[number]) => {
    const elements: readonly ElementNumerote[] = f[sorte];
    const numeros = new Map(elements.flatMap(e => e.numero === undefined ? [] : [[e.id, e.numero] as const]));
    let dernier = Math.max(f.derniersNumeros?.[sorte] ?? 0, ...numeros.values());
    const neufs = elements.filter(e => e.numero === undefined).map(e => e.id).sort((a, b) => {
      const na = creation(a), nb = creation(b);
      return na === nb ? (a < b ? -1 : a > b ? 1 : 0) : na - nb;
    });
    for (const id of neufs) numeros.set(id, ++dernier);
    return numeros;
  };
  return { equipements: rangs("equipements"), conduits: rangs("conduits"), raccords: rangs("piquages") };
}

/** Écrit les numéros d'usage dans le dessin, pour qu'une suppression ne renomme rien et ne libère aucun numéro. */
export function numeroterFluides(f: Fluides): Fluides {
  const { equipements, conduits, raccords } = rangsFluides(f);
  const poser = <T extends ElementNumerote>(elements: readonly T[], rangs: ReadonlyMap<string, number>) =>
    elements.map(e => e.numero === undefined ? { ...e, numero: rangs.get(e.id)! } : e);
  const dernier = (sorte: (typeof SORTES)[number], rangs: ReadonlyMap<string, number>) =>
    Math.max(f.derniersNumeros?.[sorte] ?? 0, ...rangs.values());
  return {
    ...f,
    equipements: poser(f.equipements, equipements), conduits: poser(f.conduits, conduits), piquages: poser(f.piquages, raccords),
    derniersNumeros: { equipements: dernier("equipements", equipements), conduits: dernier("conduits", conduits), piquages: dernier("piquages", raccords) },
  };
}

/** Retire un nœud sans conduit (équipement ou raccord). Les raccords qui suivaient sa position gardent un point fixe. */
export function retirerNoeud(f: Fluides, id: string): Fluides | null {
  const vise = (b: BoutFluide) => ("port" in b ? b.equipement : b.piquage) === id;
  if (![...f.equipements, ...f.piquages].some(e => e.id === id) || f.conduits.some(c => vise(c.depart) || vise(c.arrivee))) return null;
  const fixer = (b: BoutFluide | PointFluide): BoutFluide | PointFluide => {
    if ("x" in b || !vise(b)) return b;
    const p = "port" in b ? f.equipements.find(e => e.id === id)?.ports.find(p => p.id === b.port) : f.piquages.find(p => p.id === id);
    valide(p);
    return { x: p.x, y: p.y };
  };
  return {
    ...f,
    equipements: f.equipements.filter(e => e.id !== id),
    piquages: f.piquages.filter(p => p.id !== id)
      .map(p => p.suivi ? { ...p, suivi: { ...p.suivi, a: fixer(p.suivi.a), b: fixer(p.suivi.b) } } : p),
  };
}

/** Repère d'un port tel qu'il s'affiche : une lettre seule en capitale, sauf si elle se confondrait avec un autre port. */
export function nomPortFluide(f: Fluides, equipement: string, port: string): string {
  if (!/^[a-z]$/.test(port)) return port;
  const majuscule = port.toUpperCase();
  return f.equipements.find(e => e.id === equipement)?.ports.some(p => p.id === majuscule) ? port : majuscule;
}

/** Lignes de la section Fluides dans le CSV à sept colonnes de la nomenclature F21.3. */
export function lignesCsvFluides(f: Fluides): string[] {
  const { lignes, tes, reperes, piquages, incomplets } = calculerBilan(f, null);
  const rangs = rangsFluides(f);
  // Deux réseaux homonymes se distinguent par leur rang de création, jamais par un identifiant technique.
  const noms = new Map(f.reseaux.map(r => {
    const homonymes = f.reseaux.filter(x => x.nom === r.nom);
    return [r.id, homonymes.length > 1 ? `${r.nom} (${homonymes.indexOf(r) + 1})` : r.nom];
  }));
  const conduits = (liste: string[]) => liste.map(id => "Conduit " + rangs.conduits.get(id)).join(", ");
  const texte = (s: string) => '"' + (/^\s*[=+@-]/.test(s) ? "'" : "") + s.replace(/"/g, '""') + '"';
  const mesure = (n: number | null) => n === null ? "non évaluée" : String(n).replace(".", ",") + " mm";
  const resultat: string[] = [];
  for (const l of lignes) {
    const s = l.section;
    const ids = reperes.get(JSON.stringify([l.reseau, cleSection(s)]))!;
    const designation = s.forme === "tuyau" ? "Tuyau Ø " + mesure(s.diametre) : "Gaine " + mesure(s.largeur) + " × " + mesure(s.hauteur);
    const longueur = l.longueur === null ? texte("non évaluée") : l.longueur.toFixed(3).replace(".", ",");
    const debut = [texte("Fluides"), texte(noms.get(l.reseau)!)];
    resultat.push([...debut, texte(designation), texte(conduits(ids.conduits)), l.nombre, longueur, texte("tracé")].join(";"));
    if (l.coudes) resultat.push([...debut, texte("Coude " + designation), texte(conduits(ids.coudes)), l.coudes, "", texte("tracé")].join(";"));
  }
  for (const [id, nombre] of tes) {
    resultat.push([texte("Fluides"), texte(noms.get(id)!), texte("Té"), texte(piquages.get(id)!.map(p => "Raccord " + rangs.raccords.get(p)).join(", ")), nombre, "", texte("piquage")].join(";"));
  }
  for (const { reseau, piquage } of incomplets) {
    resultat.push([texte("Fluides"), texte(reseau === null ? "sans réseau" : noms.get(reseau)!), texte("Raccord incomplet"), texte("Raccord " + rangs.raccords.get(piquage)), 1, "", texte("piquage")].join(";"));
  }
  return resultat;
}

/** Scinde le tronçon visé au clic et raccorde la dérivation dans une seule opération pure.
 * Le point est fourni par l'accrochage du tracé. Aucun croisement n'est interprété ici.
 */
export function coteDepart(f: Fluides, c: ConduitFluide) {
  const d = c.depart;
  return c.altitude ?? ("port" in d ? f.equipements.find(e => e.id === d.equipement)?.ports.find(p => p.id === d.port)?.z : null) ?? null;
}

export function piquerConduit(
  f: Fluides, cible: string, segment: number, fraction: number,
  idPiquage: string, idSuite: string, branche: Omit<ConduitFluide, "depart" | "reseau">, versTe = false,
): Fluides {
  const c = f.conduits.find(c => c.id === cible);
  valide(c && Number.isInteger(segment) && segment >= 0 && segment <= c.coins.length && fraction > 0 && fraction < 1);
  function point(b: BoutFluide): PointFluide {
    const p = "port" in b
      ? f.equipements.find(e => e.id === b.equipement)?.ports.find(p => p.id === b.port)
      : f.piquages.find(p => p.id === b.piquage);
    valide(p);
    return p;
  }
  const chemin = [point(c.depart), ...c.coins, point(c.arrivee)];
  const a = chemin[segment]!, b = chemin[segment + 1]!;
  const suivi = { a: c.coins[segment - 1] ?? c.depart, b: c.coins[segment] ?? c.arrivee, fraction };
  const p = { id: idPiquage, ...(versTe ? { suivi } : {}), x: a.x + fraction * (b.x - a.x), y: a.y + fraction * (b.y - a.y) };
  const amont = axeFluide([...chemin.slice(0, segment + 1), p], coteDepart(f, c), c.pente);
  const jonction = { piquage: idPiquage };
  const avant = { ...c, arrivee: jonction, coins: c.coins.slice(0, segment) };
  const { numero: _numero, ...sansNumero } = c;
  const apres = { ...sansNumero, id: idSuite, depart: jonction, coins: c.coins.slice(segment), altitude: amont.chemin.at(-1)!.z };
  const ajout = versTe
    ? { ...branche, reseau: c.reseau, depart: branche.arrivee, arrivee: jonction }
    : { ...branche, reseau: c.reseau, depart: jonction };
  const resultat = {
    ...f, piquages: [...f.piquages, p],
    conduits: [...f.conduits.flatMap(x => x.id === cible ? [avant, apres] : [x]), ajout],
  };
  bilanFluides(resultat, null);
  return resultat;
}

/** Frontière de lecture du modèle et des deltas. Aucune réparation implicite. */
export function estFluides(v: unknown): v is Fluides {
  if (!v || typeof v !== "object") return false;
  const f = v as Fluides;
  if (![f.reseaux, f.equipements, f.piquages, f.conduits].every(Array.isArray)) return false;
  try {
    for (const e of f.equipements) {
      if (!Array.isArray(e.ports) || !["equipement", "composant"].includes(e.origine.genre)) return false;
      for (const p of e.ports) if (p.section !== null && !["tuyau", "gaine"].includes(p.section.forme)) return false;
    }
    for (const c of f.conduits) {
      if (!Array.isArray(c.coins) || !["tuyau", "gaine"].includes(c.section.forme)) return false;
      for (const b of [c.depart, c.arrivee]) {
        if ("piquage" in b ? "equipement" in b || "port" in b : !("equipement" in b && "port" in b)) return false;
      }
    }
    bilanFluides(f, null);
    return true;
  } catch {
    return false;
  }
}
