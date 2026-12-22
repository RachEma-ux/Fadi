/**
 * Traduction d'un texte d'interface français vers l'anglais (D-163). Pur : aucun DOM.
 *
 * - Correspondance exacte (espaces normalisés, espaces de bord conservés).
 * - Motifs : une clé contenant `{0}`, `{1}`… (gabarit du code) devient une expression ; les valeurs capturées sont
 *   traduites à leur tour quand elles sont elles-mêmes au dictionnaire, et leurs décimales passent au point.
 * - Nombres écrits en français (`NOMBRES`, `index.ts`) : virgule décimale en point ; séparateur de milliers français
 *   (espace fine ou insécable entre chiffres, jamais l'espace ordinaire) en virgule : « 1 000 » devient « 1,000 ». Un
 *   nombre à forme anglaise certaine (« 1,000.0 », « 1,234,567 ») n'est jamais touché ; « 1,234 » ne se devine pas et
 *   serait lu comme français (« 1.234 ») : le contrôle `nombres-interface.test.ts` garantit qu'aucun n'arrive ici.
 * - Le texte anglais du dictionnaire écrit ses milliers avec une espace fine (`catalogue-nombres.test.ts`) : ils passent
 *   à la virgule à la lecture du dictionnaire (« 20 000 points at most » s'affiche « 20,000 points at most »).
 * - Une valeur entre guillemets (« », “ ”, " ") est un nom saisi : elle ne se traduit jamais, ni capturée par un motif,
 *   ni seule, ni comme morceau d'un texte composé (point 3 de la Planche en anglais).
 * - Aucune mémoire des textes produits : l'idempotence est tenue par `dom.ts`, nœud par nœud ; le traducteur ne retient
 *   aucune sortie.
 */
export type Dictionnaire = Record<string, string>;

interface Motif {
  re: RegExp;
  en: string;
  /** Fragment littéral le plus long : filtre rapide avant l'expression. */
  indice: string;
  /** Nombre de lettres littérales (hors valeurs). */
  lettres: number;
  /** Valeurs placées entre guillemets dans le gabarit : recopiées telles quelles. */
  citees: Set<string>;
}

/** Texte entièrement entre guillemets : un nom, jamais traduit. */
export const estCite = (s: string) => /^(«[^«»]*»|“[^“”]*”|"[^"]*"|‘[^‘’]*’)$/.test(s.trim());
/** Indices des valeurs `{n}` encadrées de guillemets dans un gabarit. */
// Une référence de formule « {0}! » ou « {0}!{1} » (objet nommé, puis attribut) est citée de même, et un
// nom de balise (« <{0}> », « </{0}> ») aussi : il vient du fichier lu.
const valeursCitees = (fr: string) => new Set([...fr.matchAll(/(?:«[\s\u00a0\u202f]*|“|"|‘)\{(\d+)\}(?:!(?:\{\d+\})?)?(?:[\s\u00a0\u202f]*»|”|"|’)|<\/?\{(\d+)\}>/g)].map((m) => (m[1] ?? m[2])!));

/** Séparateurs d'énumération de l'interface, du plus large au plus fin (« ; » avant « : », comme dans « tapez la valeur ; Entrée : appliquer ») : un texte composé se traduit morceau par morceau. */
const SEPARATEURS = [" · ", " — ", " ; ", " : ", " – "];

const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * Nombres français écrits à l'anglaise : virgule décimale en point, puis groupes de milliers (espace fine ou insécable
 * entre groupes de trois chiffres) séparés par une virgule. L'espace ordinaire ne groupe jamais (« Tél. 022 123 456 »,
 * « HEA 200 300 » restent tels quels) ; un nombre collé à une lettre (code « B265 268 »), qui commence par zéro, suivi ou
 * précédé d'un autre groupe de chiffres (téléphone « 022 123 45 67 »), ou annoncé comme une référence (« n° 12 345 »,
 * « réf. 12 345 »), non plus.
 */
/**
 * Nombre déjà écrit à l'anglaise, sans doute possible : groupes de milliers puis point décimal (« 1,000.0 »), ou au moins
 * deux groupes de milliers (« 1,234,567 »). Il n'est jamais touché. « 1,234 » ne se devine pas : il est lu comme français,
 * et c'est le contrôle `nombres-interface.test.ts` qui garantit qu'aucun nombre à l'anglaise n'arrive ici.
 */
const ANGLAIS_SUR = /^\d{1,3}(?:,\d{3})+\.\d+$|^\d{1,3}(?:,\d{3}){2,}$/;
const MILLIERS = /(?<![\p{L}\d.,]|\d[\u202f\u00a0])([1-9]\d{0,2})((?:[\u202f\u00a0]\d{3})+)(?![\d\p{L}]|[\u202f\u00a0]\d)/gu;
/**
 * Mot qui annonce une référence, juste avant le nombre : ses chiffres ne sont pas une quantité. « référence » en toutes
 * lettres n'en est pas : « surface de référence 1 200 m² » en est une.
 */
const REFERENCE = /(?<!\p{L})(?:n[°º]|no\.|r[ée]f\.?|identifiant|identifier|id|t[ée]l\.?|t[ée]l[ée]phone|phone)[\s\u00a0\u202f]*:?[\s\u00a0\u202f]*$/iu;
const milliersBruts = (s: string) => s.replace(MILLIERS, (x: string, tete: string, groupes: string, pos: number, tout: string) =>
  REFERENCE.test(tout.slice(Math.max(0, pos - 20), pos)) ? x : tete + groupes.replace(/[\u202f\u00a0]/g, ","));
const decimalesBrutes = (s: string) => milliersBruts(s.replace(/(?<![\d.,])\d+(?:[.,]\d+)+/g, (n: string) => (ANGLAIS_SUR.test(n) ? n : n.replace(/(\d),(\d)/g, "$1.$2"))));
/**
 * Nom saisi entre guillemets typographiques (« », “ ”, ‘ ’) : ses chiffres restent tels quels (une balise « 12,5 » ne
 * devient pas « 12.5 »). Les guillemets droits n'en sont pas : ils marquent aussi les pouces (« 12" »).
 */
const NOM_CITE = /(«[^«»]*»|“[^“”]*”|‘[^‘’]*’)/;
const horsNoms = (f: (s: string) => string) => (s: string) => (NOM_CITE.test(s) ? s.split(NOM_CITE).map((p, i) => (i % 2 ? p : f(p))).join("") : f(s));
const decimales = horsNoms(decimalesBrutes);
/** Texte anglais du dictionnaire : seuls ses milliers changent (« 2,3 » y est une liste de facteurs, pas un décimal). */
const milliers = horsNoms(milliersBruts);

/** Espaces ramenés à une espace ordinaire, sauf l'espace fine ou insécable entre deux chiffres (séparateur de milliers). */
const normaliser = (s: string) => s.replace(/\s+/g, (w: string, i: number, tout: string) =>
  /^[\u202f\u00a0]$/.test(w) && /\d/.test(tout[i - 1] ?? "") && /\d/.test(tout[i + 1] ?? "") ? w : " ");

export class Traducteur {
  private exact = new Map<string, string>();
  /** Gabarits du code (clés à `{0}`, `{1}`…) et leur anglais, pour un rendu où les valeurs sont posées après coup. */
  private gabarits = new Map<string, string>();
  private motifs: Motif[] = [];
  private cache = new Map<string, string | null>();
  // Aucune mémoire des textes produits (relecture de la pile des extensions, P2-1) : une sortie peut être aussi un texte
  // français (« Location » après « Emplacement ») ou un nombre français (« 12,345 m »). L'idempotence est tenue par
  // l'appelant, nœud par nœud (`dom.ts` : valeur écrite retenue par nœud et par attribut, jamais retraduite).

  /**
   * Textes déclarés déjà en anglais (catalogue anglais de la Planche, `declarerTextesAnglais`) : un texte entier qui en
   * est un ne se traduit pas, seuls ses milliers s'écrivent à l'anglaise. Sans cela, « Close » (fermer) deviendrait
   * « Closed » et « Location » « Rental », le dictionnaire les lisant comme français. Un texte de la liste est de
   * l'anglais par construction : le laisser tel quel ne laisse jamais de français à l'écran.
   */
  private readonly anglais: ReadonlySet<string>;
  /**
   * Même règle pour un texte composé (« Location · Rabat », « Close (Échap) ») et pour un texte à paramètres
   * (« 2 occurrences » écrit par « {nombre} occurrences ») : la liste contient aussi les gabarits du catalogue, compilés
   * à la première lecture. `zone` : le texte en cours est affiché sous la racine de la Planche.
   */
  private zone = false;
  private modeles: { re: RegExp; indice: string; lettres: number; compose: boolean }[] = [];
  /** Morceaux sans paramètre des gabarits composés (« your files » de « {nom} · your files »). */
  private fragments = new Set<string>();
  private modelesLus = 0;
  private cacheZone = new Map<string, string | null>();
  /**
   * Passages anglais du dictionnaire qui portent un millier (« 20,000 points at most ») : un texte qui en contient un est
   * déjà traduit (relu dans la page, recopié dans une infobulle), ses nombres ne se relisent pas comme français.
   */
  private readonly dejaEcrits: string[] = [];

  constructor(dico: Dictionnaire, anglais: ReadonlySet<string> = new Set()) {
    this.anglais = anglais;
    for (const [cle, brut] of Object.entries(dico)) {
      if (!brut) continue;
      // Les espaces de bord d'une clé viennent du code (« · historique depuis le {0} » suit un nom) : ceux du texte affiché sont
      // conservés à part, la comparaison se fait sans eux.
      const fr = cle.trim(), propre = brut.trim(), en = milliers(propre);
      if (en !== propre) {
        for (const p of en.split(/\{\d+\}/)) if (/\d,\d{3}/.test(p) && p.replace(/[^A-Za-z]/g, "").length >= 5) this.dejaEcrits.push(p.trim());
      }
      if (/\{\d+\}/.test(fr)) {
        this.gabarits.set(normaliser(fr).trim(), milliers(brut));
        const parts = fr.split(/\{\d+\}/);
        const lettres = parts.join("").replace(/[^A-Za-zÀ-ÿ]/g, "");
        // Un motif sans au moins quelques lettres littérales reconnaîtrait n'importe quoi.
        if (lettres.length < 3) continue;
        const vus = new Set<string>();
        let src = "^";
        fr.split(/(\{\d+\})/).forEach((p) => {
          const n = /^\{(\d+)\}$/.exec(p)?.[1];
          if (n !== undefined) {
            // Une valeur répétée dans le gabarit : la seconde occurrence reprend la première.
            src += vus.has(n) ? `\\k<v${n}>` : `(?<v${n}>[\\s\\S]*?)`;
            vus.add(n);
          } else src += echapper(normaliser(p));
        });
        src += "$";
        try {
          this.motifs.push({ re: new RegExp(src), en, indice: parts.reduce((a, b) => (b.length > a.length ? b : a), ""), lettres: lettres.length, citees: valeursCitees(fr) });
        } catch {
          /* motif illisible : ignoré */
        }
      } else this.exact.set(normaliser(fr).trim(), en);
    }
    // Les motifs les plus longs (les plus précis) d'abord ; à indice égal, celui qui a le plus de lettres littérales :
    // « … révision {0}, zone révision {1} » passe avant « … révision {0} », dont la valeur avalerait la suite (de même
    // « Disponibles : plus de {0} · plafond {1} » avant « Disponibles : plus de {0} »).
    this.motifs.sort((a, b) => b.indice.length - a.indice.length || b.lettres - a.lettres);
  }

  /** Gabarits et morceaux du catalogue anglais, relus quand un catalogue s'ajoute. */
  private lireModeles(): void {
    this.modelesLus = this.anglais.size;
    this.modeles = [];
    this.fragments.clear();
    this.cacheZone.clear();
    for (const x of this.anglais) {
      if (!x.includes("{")) continue;
      const sep = SEPARATEURS.find((s) => x.includes(s));
      if (sep) for (const p of x.split(sep)) if (!p.includes("{") && p.replace(/[^A-Za-z]/g, "").length >= 3) this.fragments.add(p.trim());
      const parts = normaliser(x).split(/\{\w+(?:\|[^|{}]*\|[^|{}]*)?\}/);
      // Sans quelques lettres littérales, un gabarit reconnaîtrait n'importe quel texte.
      const n = parts.join("").replace(/[^A-Za-z]/g, "").length;
      if (n < 3) continue;
      this.modeles.push({ lettres: n, compose: SEPARATEURS.some((s) => x.includes(s)), re: new RegExp(`^${parts.map(echapper).join("[\\s\\S]*?")}$`), indice: parts.reduce((a, b) => (b.length > a.length ? b : a), "") });
    }
  }

  /** Texte entier du catalogue anglais de la Planche, affiché dans la Planche. */
  private dejaAnglais(t: string): boolean {
    return this.zone && (this.anglais.has(t) || this.fragments.has(t));
  }

  /**
   * Texte écrit par un gabarit du catalogue anglais (« 2 occurrences »). Le dictionnaire l'emporte s'il connaît le texte
   * exact, ou par un motif plus précis (`lettres` littérales) : « Zone de comparaison » n'est pas « Zone {nom} ».
   */
  private parGabaritAnglais(t: string, lettres: number, compose = false): boolean {
    if (!this.zone) return false;
    // Une lettre accentuée hors des guillemets : ce texte n'est pas sûrement de l'anglais, le dictionnaire le lit.
    if (/[À-ÿœŒ]/.test(t.replace(NOM_CITE, ""))) return false;
    return this.modeles.some((m) => m.lettres >= lettres && (!compose || m.compose) && t.includes(m.indice) && m.re.test(t));
  }

  /** Traduction du cœur d'un texte (sans ses espaces de bord), ou null si inconnu. */
  private coeur(t: string, profondeur = 0): string | null {
    if (this.dejaAnglais(t)) return null;
    const e = this.exact.get(t);
    if (e !== undefined) return e;
    if (profondeur > 1) return null;
    for (const m of this.motifs) {
      if (m.indice && !t.includes(m.indice)) continue;
      const r = m.re.exec(t);
      if (!r) continue;
      const g = r.groups ?? {};
      // Un motif court ne doit pas « traduire » une donnée : sa partie littérale couvre au moins la moitié du texte,
      // ou elle compte au moins 10 lettres.
      const valeurs = Object.values(g).reduce((n, v) => n + (v?.length ?? 0), 0);
      if (m.lettres < 10 && t.length - valeurs < t.length * 0.5) continue;
      if (this.parGabaritAnglais(t, m.lettres) || this.lettresAnglaises(t) >= m.lettres) return null;
      return m.en.replace(/\{(\d+)\}/g, (_x, i: string) => {
        const v = g[`v${i}`] ?? "";
        const vt = v.trim();
        if (!vt) return v;
        // Un nom entre guillemets reste tel quel, décimales comprises.
        if (m.citees.has(i) || estCite(vt)) return v;
        const tr = this.dejaAnglais(vt) ? null : this.exact.get(vt) ?? (/[A-Za-zÀ-ÿ]/.test(vt) && vt.length > 2 ? (this.coeur(vt, profondeur + 1) ?? this.morceaux(vt, 0, profondeur + 1)) : null);
        // Une valeur déjà traduite a déjà ses nombres à l'anglaise : la repasser changerait « 1,000 » en « 1.000 ».
        return tr !== null && tr !== undefined ? v.replace(vt, tr) : decimales(v);
      });
    }
    return null;
  }

  /** Texte composé (« Mur (M) — aide », « 01 · Titre · Terminée ») : chaque morceau traduit s'il est connu. */
  private morceaux(t: string, niveau = 0, profondeur = 0): string | null {
    // Un gabarit anglais lui-même composé (« {n} · your files ») ne se découpe pas.
    if (niveau === 0 && this.parGabaritAnglais(t, 0, true)) return null;
    for (let k = niveau; k < SEPARATEURS.length; k++) {
      const sep = SEPARATEURS[k]!;
      if (!t.includes(sep)) continue;
      let change = false;
      const out = t.split(sep).map((p) => {
        const r = this.morceau(p, k + 1, profondeur);
        if (r !== null) change = true;
        // Un morceau inconnu à côté d'un morceau traduit garde ses nombres à l'anglaise (« Bâti · 12,5 m² »).
        return r ?? decimales(p);
      });
      if (change) return out.join(sep);
    }
    return null;
  }

  /**
   * Lettres des morceaux d'un texte composé (« Surface · Rabat », « Surface (Alt+J) ») que le catalogue anglais a écrits :
   * un motif du dictionnaire moins précis (« Surface · {0} ») ne le relit pas. « : » précédé d'une espace est du français.
   */
  private lettresAnglaises(t: string): number {
    if (!this.zone) return 0;
    const sans = t.replace(/\s\([^()]{1,8}\)$/, "");
    const lus = this.dejaAnglais(sans) ? [sans] : sans.split(/ [·—–] /).filter((p) => this.dejaAnglais(p.trim()));
    return lus.join("").replace(/[^A-Za-z]/g, "").length;
  }

  /** Un morceau : symbole de tête et suffixe court entre parenthèses (raccourci, unité) conservés. */
  private morceau(p: string, niveau: number, profondeur: number): string | null {
    if (this.dejaAnglais(p.trim())) return null;
    const m = /^([^A-Za-zÀ-ÿ0-9]*\s)?(.*?)(\s\([^()]{1,4}\))?$/.exec(p)!;
    const c = m[2]!;
    if (!/[A-Za-zÀ-ÿ]/.test(c) || estCite(c) || this.dejaAnglais(c)) return null;
    const r = this.coeur(c, profondeur) ?? this.morceaux(c, niveau, profondeur);
    return r === null ? null : `${m[1] ?? ""}${r}${m[3] ?? ""}`;
  }

  /** Traduction propre à un contexte (clé « mot [contexte] ») ; null si le dictionnaire n'en donne pas. */
  enContexte(texte: string, contexte: string): string | null {
    return this.exact.get(`${texte.trim()} [${contexte}]`) ?? null;
  }

  /**
   * Anglais d'un gabarit du code (« « {0} » : couverture incohérente ({1}). ») ou d'un libellé exact, **sans valeurs** :
   * les valeurs (libellés saisis, nombres déjà formatés) y sont posées ensuite telles quelles, jamais relues par le
   * dictionnaire ni passées au point décimal. Ses propres milliers sont déjà à l'anglaise, par la règle du dictionnaire.
   * `null` si la clé n'est pas au dictionnaire.
   */
  gabarit(fr: string): string | null {
    const cle = normaliser(fr).trim();
    return this.gabarits.get(cle) ?? this.exact.get(cle) ?? null;
  }

  /**
   * Texte traduit (espaces de bord conservés) ; un texte inconnu ne change que par ses décimales. `catalogueAnglais` :
   * le texte est affiché sous la racine de la Planche (`ZONE_CATALOGUE_ANGLAIS`), où un texte déjà écrit par son
   * catalogue anglais reste tel quel ; ailleurs, la même liste ne joue pas (« Location » reste « Rental » dans GeoData).
   */
  traduire(texte: string, catalogueAnglais = false): string {
    if (!/[A-Za-zÀ-ÿ0-9]/.test(texte)) return texte;
    // Avant le cache : un catalogue anglais peut être déclaré après une première lecture du même texte.
    if (catalogueAnglais && this.anglais.size && this.anglais.has(texte.trim())) return decimales(texte);
    this.zone = catalogueAnglais && this.anglais.size > 0;
    if (this.zone && this.modelesLus !== this.anglais.size) this.lireModeles();
    const cache = this.zone ? this.cacheZone : this.cache;
    const c = cache.get(texte);
    if (c !== undefined) return c ?? decimales(texte);
    if (/\d,\d{3}/.test(texte) && this.dejaEcrits.some((p) => texte.includes(p))) return texte;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(texte)!;
    const coeur = normaliser(m[2]!);
    const tr = /[A-Za-zÀ-ÿ]/.test(coeur) && !estCite(coeur) && !this.dejaAnglais(coeur) ? (this.coeur(coeur) ?? this.morceau(coeur, 0, 0)) : null;
    const res = tr === null ? null : `${m[1]}${tr}${m[3]}`;
    if (cache.size > 20000) cache.clear();
    cache.set(texte, res);
    return res ?? decimales(texte);
  }
}
