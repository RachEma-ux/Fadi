/**
 * Registre universel des sources GeoData (programme « Source universelle », SU-1 ; validation reprise de la PR #688) :
 * lecture et contrôle **purs** du fichier `registre/registre-universel-v2.json` (format
 * `fadi-geodata/source-registry-seed/2`), puis forme normalisée prête à être rangée dans les tables `geodata_registre_*`.
 *
 * Le registre est documentaire : il ne vaut ni autorisation, ni couverture, ni connecteur vérifié. Toute source qui se
 * déclare activée (`autorisation_exploitation` autre que `false`) fait refuser le registre entier. Un droit absent vaut
 * `inconnu` (jamais `autorise` par défaut) ; un usage ou un état de droit inconnu fait refuser le registre.
 * Aucune donnée n'est écrite ici : le contenu vient du fichier, chargé par la chaîne d'import.
 */
import { USAGES, type DroitsVersion, type EtatDroit, type Usage } from "../droits.js";
import type { ConditionsSource } from "./acquisition.js";
import { normaliserRecherche } from "../dimensions.js";

export const SCHEMA_REGISTRE_SOURCES = "fadi-geodata/source-registry-seed/2";

export interface DomaineRegistre { readonly code: string; readonly nom: string; readonly ordre: number }
export interface FamilleRegistre { readonly code: string; readonly domaine: string; readonly nom: string; readonly ordre: number }
export interface SousFamilleRegistre {
  readonly code: string; readonly famille: string; readonly nom: string; readonly ordre: number;
  readonly exemples: string | null; readonly limiteSpecifique: string | null; readonly qualification: string | null;
  readonly disponibilite: string | null; readonly action: string | null;
  /** Identifiants des sources, dans l'ordre du registre (`pistes_ordonnees`). */
  readonly pistes: readonly string[];
}
export interface NiveauPreuveRegistre { readonly code: string; readonly libelle: string; readonly ordre: number }
export interface SourceRegistreUniversel {
  readonly id: string; readonly ordre: number;
  readonly producteur: string; readonly jeuOuService: string; readonly territoireDeclare: string; readonly urlDocumentaire: string | null;
  readonly niveauPreuve: string; readonly preuve: string; readonly acces: string; readonly formats: string;
  readonly licenceIndicative: string; readonly limites: string; readonly statut: string;
  readonly verificationConnecteur: string; readonly couvertureEffective: string; readonly stockageEffectif: string;
  readonly droits: DroitsVersion; readonly politiqueCandidate: readonly string[];
  readonly autorisationExploitation: false;
  readonly taxonomie: readonly string[];
  /** L'objet source tel qu'il est dans le fichier (champs complémentaires compris), jamais réécrit. */
  readonly brut: Readonly<Record<string, unknown>>;
}
export interface LienRegistre { readonly sousFamille: string; readonly source: string; readonly ordre: number }
export interface RegistreSourcesUniversel {
  readonly schema: string; readonly date: string | null; readonly statut: string | null; readonly taxonomieReference: string | null;
  readonly niveauxPreuve: readonly NiveauPreuveRegistre[];
  readonly domaines: readonly DomaineRegistre[];
  readonly familles: readonly FamilleRegistre[];
  readonly sousFamilles: readonly SousFamilleRegistre[];
  readonly sources: readonly SourceRegistreUniversel[];
  readonly liens: readonly LienRegistre[];
  readonly comptages: ComptagesRegistre;
}
export interface ComptagesRegistre {
  readonly entrees: number; readonly domaines: number; readonly familles: number; readonly sousFamilles: number; readonly liens: number;
  readonly niveauxPreuve: Readonly<Record<string, number>>;
}

export class RegistreInvalide extends Error {
  constructor(message: string) { super(`Registre des sources invalide : ${message}`); this.name = "RegistreInvalide"; }
}

const objet = (x: unknown, ou: string): Record<string, unknown> => {
  if (!x || typeof x !== "object" || Array.isArray(x)) throw new RegistreInvalide(`${ou} : objet attendu`);
  return x as Record<string, unknown>;
};
const liste = (x: unknown, ou: string): unknown[] => { if (!Array.isArray(x)) throw new RegistreInvalide(`${ou} : liste attendue`); return x; };
const chaine = (x: unknown, ou: string): string => { if (typeof x !== "string" || !x.trim()) throw new RegistreInvalide(`${ou} : texte attendu`); return x; };
const chaineOuNul = (x: unknown, ou: string): string | null => (x === undefined || x === null ? null : chaine(x, ou));

const ETATS_DROIT = new Set<EtatDroit>(["autorise", "refuse", "inconnu"]);

/** Droits d'une source : usage absent = `inconnu` ; usage hors `USAGES` ou état illisible = registre refusé. */
function droitsDe(x: unknown, ou: string): DroitsVersion {
  const o = objet(x, ou);
  for (const [k, v] of Object.entries(o)) {
    if (!(USAGES as readonly string[]).includes(k)) throw new RegistreInvalide(`${ou} : usage inconnu « ${k} »`);
    if (!ETATS_DROIT.has(v as EtatDroit)) throw new RegistreInvalide(`${ou}.${k} : état de droit inconnu`);
  }
  return Object.fromEntries(USAGES.map((u) => [u, (o[u] as EtatDroit | undefined) ?? "inconnu"])) as DroitsVersion;
}

/** Lit et contrôle le registre ; la moindre incohérence refuse le registre entier (jamais de chargement partiel). */
export function lireRegistreSources(x: unknown): RegistreSourcesUniversel {
  const r = objet(x, "registre");
  if (r["schema"] !== SCHEMA_REGISTRE_SOURCES) throw new RegistreInvalide("schéma inconnu");
  const legende = objet(r["légende_preuves"], "légende_preuves");
  const niveauxPreuve = Object.entries(legende).map(([code, libelle], i) => {
    if (!/^[A-Z]$/.test(code)) throw new RegistreInvalide(`niveau de preuve « ${code} »`);
    return { code, libelle: chaine(libelle, `légende_preuves.${code}`), ordre: i + 1 };
  });
  if (!niveauxPreuve.length) throw new RegistreInvalide("légende des niveaux de preuve vide");
  const t = objet(r["taxonomie"], "taxonomie");
  const domaines = Object.entries(objet(t["domaines"], "domaines")).map(([code, nom], i) => {
    if (!/^[A-Z]$/.test(code)) throw new RegistreInvalide(`domaine « ${code} »`);
    return { code, nom: chaine(nom, `domaines.${code}`), ordre: i + 1 };
  });
  const codesDomaines = new Set(domaines.map((d) => d.code));
  const familles = Object.entries(objet(t["familles"], "familles")).map(([code, nom], i) => {
    if (!/^[A-Z][0-9]{2}$/.test(code) || !codesDomaines.has(code[0]!)) throw new RegistreInvalide(`famille « ${code} »`);
    return { code, domaine: code[0]!, nom: chaine(nom, `familles.${code}`), ordre: i + 1 };
  });
  const codesFamilles = new Set(familles.map((f) => f.code));
  const sousFamilles: SousFamilleRegistre[] = [];
  const pistesDe = new Map<string, Set<string>>();
  for (const [i, item] of liste(t["sous_familles"], "sous_familles").entries()) {
    const ou = `sous_familles[${i}]`;
    const s = objet(item, ou), code = chaine(s["code"], `${ou}.code`), famille = chaine(s["famille"], `${ou}.famille`);
    if (pistesDe.has(code) || !codesFamilles.has(famille) || !new RegExp(`^${famille}\\.[0-9]{2}$`).test(code)) throw new RegistreInvalide(`sous-famille « ${code} »`);
    const pistes = liste(s["pistes_ordonnees"], `${ou}.pistes_ordonnees`).map((p, j) => chaine(p, `${ou}.pistes_ordonnees[${j}]`));
    if (new Set(pistes).size !== pistes.length) throw new RegistreInvalide(`sous-famille « ${code} » : source en double`);
    pistesDe.set(code, new Set(pistes));
    sousFamilles.push({
      code, famille, nom: chaine(s["nom"], `${ou}.nom`), ordre: i + 1, pistes,
      exemples: chaineOuNul(s["exemples"], `${ou}.exemples`), limiteSpecifique: chaineOuNul(s["limite_specifique"], `${ou}.limite_specifique`),
      qualification: chaineOuNul(s["qualification"], `${ou}.qualification`), disponibilite: chaineOuNul(s["disponibilite"], `${ou}.disponibilite`),
      action: chaineOuNul(s["action"], `${ou}.action`),
    });
  }
  const codesPreuve = new Set(niveauxPreuve.map((n) => n.code));
  const sources: SourceRegistreUniversel[] = [];
  const taxDe = new Map<string, Set<string>>();
  for (const [i, item] of liste(r["sources"], "sources").entries()) {
    const ou = `sources[${i}]`;
    const s = objet(item, ou), id = chaine(s["id"], `${ou}.id`);
    if (taxDe.has(id)) throw new RegistreInvalide(`source « ${id} » en double`);
    if (s["autorisation_exploitation"] !== false) throw new RegistreInvalide(`source « ${id} » : activation refusée (autorisation_exploitation doit valoir false)`);
    const t = (k: string) => chaine(s[k], `${id}.${k}`);
    const niveauPreuve = t("niveau_preuve");
    if (!codesPreuve.has(niveauPreuve)) throw new RegistreInvalide(`source « ${id} » : niveau de preuve « ${niveauPreuve} » absent de la légende`);
    const url = chaineOuNul(s["url_documentaire"], `${id}.url_documentaire`);
    const taxonomie = liste(s["taxonomie"], `${id}.taxonomie`).map((c, j) => chaine(c, `${id}.taxonomie[${j}]`));
    if (!taxonomie.length || new Set(taxonomie).size !== taxonomie.length) throw new RegistreInvalide(`source « ${id} » : rattachement vide ou en double`);
    for (const c of taxonomie) if (!pistesDe.get(c)?.has(id)) throw new RegistreInvalide(`source « ${id} » : rattachement « ${c} » sans lien inverse`);
    taxDe.set(id, new Set(taxonomie));
    sources.push({
      id, ordre: i + 1, producteur: t("producteur"), jeuOuService: t("jeu_ou_service"), territoireDeclare: t("territoire_declare"), urlDocumentaire: url,
      niveauPreuve, preuve: t("preuve"), acces: t("acces"), formats: t("formats"), licenceIndicative: t("licence_indicative"), limites: t("limites"),
      statut: t("statut"), verificationConnecteur: t("verification_connecteur"), couvertureEffective: t("couverture_effective"), stockageEffectif: t("stockage_effectif"),
      droits: droitsDe(s["droits"], `${id}.droits`),
      politiqueCandidate: liste(s["politique_candidate"], `${id}.politique_candidate`).map((p, j) => chaine(p, `${id}.politique_candidate[${j}]`)),
      autorisationExploitation: false, taxonomie, brut: s,
    });
  }
  const liens: LienRegistre[] = [];
  for (const sf of sousFamilles) for (const [j, id] of sf.pistes.entries()) {
    if (!taxDe.get(id)?.has(sf.code)) throw new RegistreInvalide(`sous-famille « ${sf.code} » : lien inverse absent pour « ${id} »`);
    liens.push({ sousFamille: sf.code, source: id, ordre: j + 1 });
  }
  const parNiveau: Record<string, number> = {};
  for (const s of sources) parNiveau[s.niveauPreuve] = (parNiveau[s.niveauPreuve] ?? 0) + 1;
  const comptages: ComptagesRegistre = { entrees: sources.length, domaines: domaines.length, familles: familles.length, sousFamilles: sousFamilles.length, liens: liens.length, niveauxPreuve: parNiveau };
  // Comptages déclarés : contrôlés quand ils sont présents (un fichier enrichi qui oublie de les mettre à jour est refusé).
  if (r["comptages"] !== undefined) {
    const d = objet(r["comptages"], "comptages");
    const attendu: [string, number][] = [["entrees", comptages.entrees], ["domaines", comptages.domaines], ["familles", comptages.familles], ["sous_familles", comptages.sousFamilles], ["liens", comptages.liens]];
    for (const [k, n] of attendu) if (d[k] !== undefined && d[k] !== n) throw new RegistreInvalide(`comptages.${k} déclaré ${String(d[k])}, relevé ${n}`);
    if (d["niveaux_preuve"] !== undefined) {
      const np = objet(d["niveaux_preuve"], "comptages.niveaux_preuve");
      for (const n of niveauxPreuve) if ((np[n.code] ?? 0) !== (parNiveau[n.code] ?? 0)) throw new RegistreInvalide(`comptages.niveaux_preuve.${n.code}`);
    }
  }
  return {
    schema: SCHEMA_REGISTRE_SOURCES, date: chaineOuNul(r["date"], "date"), statut: chaineOuNul(r["statut"], "statut"),
    taxonomieReference: chaineOuNul(r["taxonomie_reference"], "taxonomie_reference"),
    niveauxPreuve, domaines, familles, sousFamilles, sources, liens, comptages,
  };
}

/** Valeurs du registre qui valent vérification (toute autre valeur, dont `non_testee` et `inconnue`, ne vaut pas preuve). */
export const CONNECTEUR_VERIFIE = "verifiee";
export const COUVERTURE_VERIFIEE = "verifiee";

/** Conditions réelles d'une source du registre pour la porte d'acquisition (aucune version n'est rattachée en SU-1). */
export function conditionsDeSource(s: {
  readonly autorisationExploitation: boolean; readonly verificationConnecteur: string; readonly couvertureEffective: string;
  readonly droits: Readonly<Partial<Record<Usage, EtatDroit>>>; readonly versionId?: string | null;
}): ConditionsSource {
  return {
    sourceActive: s.autorisationExploitation === true,
    versionId: s.versionId ?? null,
    connecteurVerifie: s.verificationConnecteur === CONNECTEUR_VERIFIE,
    couvertureVerifiee: s.couvertureEffective === COUVERTURE_VERIFIEE,
    // Le registre ne porte aucune évaluation de qualité : « non évaluée ».
    qualiteVerifiee: false,
    droits: s.droits,
  };
}

/** Texte de recherche d'une source (normalisation commune `normaliserRecherche`), calculé au chargement, comparé côté serveur. */
export const texteRechercheSource = (s: SourceRegistreUniversel): string =>
  normaliserRecherche([s.id, s.producteur, s.jeuOuService, s.territoireDeclare, s.formats, s.licenceIndicative, ...s.taxonomie].join(" "));

/** Filtres de la lecture du registre (API) : codes contrôlés, texte borné ; une valeur invalide est refusée. */
export interface FiltresRegistre {
  readonly domaine?: string; readonly famille?: string; readonly sousFamille?: string; readonly niveauPreuve?: string; readonly texte?: string;
}
export function lireFiltresRegistre(q: Readonly<Record<string, unknown>>): { ok: true; filtres: FiltresRegistre } | { ok: false; champ: string } {
  const f: { -readonly [K in keyof FiltresRegistre]: FiltresRegistre[K] } = {};
  const regles: [keyof FiltresRegistre, string, RegExp][] = [
    ["domaine", "domaine", /^[A-Z]$/], ["famille", "famille", /^[A-Z][0-9]{2}$/], ["sousFamille", "sous-famille", /^[A-Z][0-9]{2}\.[0-9]{2}$/],
    ["niveauPreuve", "niveau-preuve", /^[A-Z]$/], ["texte", "texte", /^[^\u0000-\u001f]{1,120}$/],
  ];
  for (const [cle, param, re] of regles) {
    const v = q[param];
    if (v === undefined || v === "") continue;
    if (typeof v !== "string" || !re.test(v)) return { ok: false, champ: param };
    f[cle] = cle === "texte" ? normaliserRecherche(v) : v;
  }
  return { ok: true, filtres: f };
}
