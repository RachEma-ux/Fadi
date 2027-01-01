/**
 * Studio 05 · Analyse de sites · ASP-L14 : rapport, publication figée et remise K5 au Parcours (modèle pur).
 *
 * Pur : ni React, ni DOM, ni base, ni réseau, ni hachage (l'empreinte SHA-256 est calculée par l'appelant sur
 * `contenuCanoniqueSite`). Patron de Studio 06 (ECO-L08), décision de Roch du 21.12.2026 reprise à l'identique.
 *
 * - Le rapport est composé depuis UNE révision scellée de l'étude : cadre (nom, question, territoire, phase, scénario),
 *   référence du site et contexte L04 tels qu'enregistrés, manifeste des sources (identifiant, titre déclaré,
 *   empreinte de version), limites obligatoires et limites déclarées, conclusion de l'auteur. Aucun nombre analytique
 *   n'y entre : aucun résultat de calcul Studio 05 n'est encore enregistré avec l'étude (QA-26 exige que chaque valeur
 *   renvoie à la même révision).
 * - ASP-L14b2 : le récit (L13a) entre dans le rapport par ses seules cartes à référence enregistrée (`recitCitable`),
 *   dans l'ordre de l'auteur, chacune relue par le serveur avant le gel ; le modèle refuse une carte dont la
 *   référence n'a pas été relue. Sans carte citable, une limite obligatoire le dit ; les cartes du prototype, sans
 *   référence, ne sont jamais citées et une limite le dit aussi.
 * - Rien n'y est présenté comme validé : examen « non examiné », diffusion « non diffusé ». Seule une décision K5
 *   approuvée par l'administrateur de Fadi, relue par le serveur, vaut validation.
 * - Une publication est figée (gelée, liée à l'empreinte de son contenu canonique). Une révision postérieure de l'étude
 *   donne une nouvelle publication ; l'ancienne reste lisible telle quelle (QA-27).
 * - Les identifiants transmis au Parcours sont préfixés (`s05-`) : une étude ou une décision de Studio 05 ne se
 *   confond jamais avec celles d'un autre Studio dans le Portfolio.
 */
import type { ContenuK5, PorteeK5 } from "./contrat-etudes-studio-k5.js";
import type { ReferenceEtudeStudio } from "./reference-etude-studio.js";
import { texteContrat } from "./reference-modele.js";
import type { ContexteSiteStudio05, RevisionEtude } from "./studio-etude.js";
import { lireConfigurationStudio05 } from "./studio05-configuration.js";
import { CarteRecitSchema, cleReferenceRecit, lireRecit, recitCitable, type CarteRecit } from "./studio05-recit.js";
import { empreinteContratValide } from "./validation-contrat.js";

export const FORMAT_RAPPORT_SITE = "studio05.rapport-site/1" as const;
export const FORMAT_PUBLICATION_SITE = "studio05.publication-site/1" as const;
/** Préfixe des identifiants Studio 05 transmis au Parcours (études et décisions K5). */
export const PREFIXE_STUDIO05 = "s05-" as const;

/** Limites que le modèle pose : elles disent ce que le rapport ne contient pas, sans rien affirmer d'autre. */
export const LIMITE_RECIT_ABSENT = {
  code: "recit-absent", texte: "Récit absent : l’étude ne porte aucune carte de récit à référence enregistrée",
} as const;
export const LIMITE_CARTES_IMPORTEES = {
  code: "recit-cartes-importees", texte: "Cartes du prototype non citées : elles ne portent aucune référence enregistrée",
} as const;
export const LIMITE_RESULTATS_SITE = {
  code: "resultats-non-cites", texte: "Résultats analytiques non cités : le récit ne cite aucun résultat de calcul enregistré",
} as const;
/** Posée à la lecture seulement, jamais figée : elle remplace la zone d'étude pour qui ne la voit pas dans GeoData (E66). */
export const LIMITE_ZONE_NON_MONTREE = { code: "zone-non-montree", texte: "Zone d’étude non montrée" } as const;
export type LimiteObligatoireSite = typeof LIMITE_RECIT_ABSENT | typeof LIMITE_CARTES_IMPORTEES | typeof LIMITE_RESULTATS_SITE;

/**
 * Limites obligatoires d'un rapport selon son récit : cartes citées, cartes du prototype laissées de côté, cartes
 * « résultat » citées (ASP-L14b3 : la limite sur les résultats ne tient que si le récit n'en cite aucun).
 */
export function limitesObligatoiresSite(citees: number, importees: number, resultats = 0): LimiteObligatoireSite[] {
  return [
    ...(citees === 0 ? [LIMITE_RECIT_ABSENT] : []),
    ...(importees > 0 ? [LIMITE_CARTES_IMPORTEES] : []),
    ...(resultats === 0 ? [LIMITE_RESULTATS_SITE] : []),
  ].map((l) => ({ ...l }));
}

const resultatsCites = (recit: readonly CarteRecit[]) => recit.filter((c) => c.reference.genre === "resultat").length;

/** Texte rédigé par l'auteur ; jamais complété par le modèle. */
export interface RedactionRapportSite {
  readonly conclusion: string | null;
  readonly limites: readonly string[];
}

export interface CadreRapportSite {
  readonly nom: string;
  readonly question: string;
  readonly territoire: string;
  readonly phase: string;
  readonly scenario: string;
}

export interface SourceRapportSite {
  /** Version du registre GeoData et son empreinte, telles que scellées dans la révision. */
  readonly id: string;
  readonly empreinte: string;
  /** Titre déclaré dans l'étude, s'il y en a un (les lectures du site n'en ont pas). */
  readonly titre: string | null;
}

export interface RapportSite {
  readonly format: typeof FORMAT_RAPPORT_SITE;
  readonly etude: string;
  readonly etudeRevision: number;
  readonly projet: string;
  readonly cadre: CadreRapportSite;
  /**
   * Manifeste des lectures de la référence du site (rubrique, version, empreinte), ou absent. Le point d'entrée, les
   * paramètres, la provenance et les géométries des périmètres de la référence enregistrée n'y entrent jamais.
   */
  readonly referenceSite: ManifesteReferenceSite | null;
  readonly contexteSite: ContexteSiteStudio05 | null;
  readonly sources: readonly SourceRapportSite[];
  /** Cartes de récit citées, dans l'ordre de l'auteur, chacune relue avant le gel (ASP-L14b2). */
  readonly recit: readonly CarteRecit[];
  readonly limites: { readonly obligatoires: readonly LimiteObligatoireSite[]; readonly declarees: readonly string[] };
  readonly conclusion: string | null;
  readonly statuts: { readonly examen: "non-examine"; readonly diffusion: "non-diffuse" };
}

export const FORMAT_MANIFESTE_REFERENCE_SITE = "studio05.manifeste-lectures/1" as const;
export interface ManifesteReferenceSite {
  readonly format: typeof FORMAT_MANIFESTE_REFERENCE_SITE;
  readonly lectures: readonly { readonly rubrique: string; readonly versionId: string; readonly empreinteVersion: string }[];
}

const objetSimple = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Manifeste publié d'une référence de site enregistrée (`geodata.reference-site/1` ou `/2`) : la rubrique, la version et
 * l'empreinte de chaque lecture, rien d'autre. `null` si la référence est absente ; `undefined` si elle est illisible.
 */
export function manifesteReferenceSite(brut: unknown): ManifesteReferenceSite | null | undefined {
  if (brut === undefined || brut === null) return null;
  if (!objetSimple(brut)) return undefined;
  const lecture = brut.format === "geodata.reference-site/2" ? brut.lecture : brut.format === "geodata.reference-site/1" ? brut : undefined;
  if (!objetSimple(lecture) || !Array.isArray(lecture.lectures)) return undefined;
  const lectures = lecture.lectures.map((l: unknown) => objetSimple(l) && texteContrat(l.rubrique) && texteContrat(l.versionId, 256)
    && texteContrat(l.empreinteVersion, 256) ? { rubrique: l.rubrique as string, versionId: l.versionId as string, empreinteVersion: l.empreinteVersion as string } : null);
  if (lectures.some((l) => l === null)) return undefined;
  return { format: FORMAT_MANIFESTE_REFERENCE_SITE, lectures: lectures as ManifesteReferenceSite["lectures"] };
}

/** Contexte publié : l'origine d'un périmètre estimé ne garde que sa nature (ni identifiant ni révision du site privé). */
function contexteSansOrigine(c: ContexteSiteStudio05 | null): ContexteSiteStudio05 | null {
  return c === null ? null : {
    ...c, perimetres: c.perimetres.map((p) => (p.origine ? { ...p, origine: { genre: p.origine.genre } } : p)),
  };
}

export interface RevisionScelleeSite {
  readonly etude: string;
  readonly etudeRevision: number;
  readonly projet: string;
  readonly configuration: unknown;
  readonly sources: readonly RevisionEtude[];
}

export type RefusRapportSite =
  | "reference-invalide" | "configuration-invalide" | "sources-invalides" | "conclusion-invalide" | "limite-invalide"
  | "rapport-non-serialisable" | "recit-non-relu" | "reference-site-illisible";

const LIMITE_TEXTE = 2000;
const LIMITES_DECLAREES_MAX = 20;

/** Texte que la base JSON garde tel quel : ni caractère nul, ni demi-paire UTF-16 isolée. */
const TEXTE_NON_STOCKABLE = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

function textesStockables(v: unknown): boolean {
  if (typeof v === "string") return !TEXTE_NON_STOCKABLE.test(v);
  if (Array.isArray(v)) return v.every(textesStockables);
  if (v && typeof v === "object") return Object.entries(v).every(([k, x]) => textesStockables(k) && textesStockables(x));
  return true;
}

/** JSON canonique : clés triées à chaque niveau, tableaux dans leur ordre. */
export function canoniqueSite(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map((x) => canoniqueSite(x === undefined ? null : x)).join(",")}]`;
  if (v && typeof v === "object") {
    const entrees = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entrees.map(([k, x]) => `${JSON.stringify(k)}:${canoniqueSite(x)}`).join(",")}}`;
  }
  return JSON.stringify(v);
}

/** Le rapport survit-il tel quel à son enregistrement JSON ? Sinon l'empreinte relue ne correspondrait plus. */
export function rapportSiteSerialisable(r: RapportSite): boolean {
  if (!textesStockables(r)) return false;
  try {
    return canoniqueSite(JSON.parse(JSON.stringify(r))) === canoniqueSite(r);
  } catch {
    return false;
  }
}

function geler<T>(v: T): T {
  if (v && typeof v === "object" && !Object.isFrozen(v)) {
    for (const k of Object.keys(v)) geler((v as Record<string, unknown>)[k]);
    Object.freeze(v);
  }
  return v;
}

/**
 * Compose le rapport d'une révision scellée. Reproductible : mêmes entrées, même rapport et même contenu canonique.
 * Les sources sont celles de la révision, dans leur ordre ; le titre vient de la déclaration de l'étude.
 * `relues` porte les clés (`cleReferenceRecit`) des références que le serveur vient de relire : une carte citable
 * dont la référence n'y est pas refuse le rapport (`recit-non-relu`) ; rien d'autre n'est cité.
 */
export function composerRapportSite(revision: RevisionScelleeSite, redaction: RedactionRapportSite,
  relues: ReadonlySet<string> = new Set()):
  { ok: true; rapport: RapportSite } | { ok: false; refus: RefusRapportSite } {
  if (!texteContrat(revision.etude) || !texteContrat(revision.projet) || !Number.isSafeInteger(revision.etudeRevision) || revision.etudeRevision < 1)
    return { ok: false, refus: "reference-invalide" };
  let configuration;
  try {
    configuration = lireConfigurationStudio05(revision.configuration);
  } catch {
    return { ok: false, refus: "configuration-invalide" };
  }
  if (!revision.sources.every((s) => texteContrat(s.id, 120) && texteContrat(s.revision, 256))
    || new Set(revision.sources.map((s) => s.id)).size !== revision.sources.length) return { ok: false, refus: "sources-invalides" };
  if (redaction.conclusion !== null && !texteContrat(redaction.conclusion, LIMITE_TEXTE)) return { ok: false, refus: "conclusion-invalide" };
  if (redaction.limites.length > LIMITES_DECLAREES_MAX || redaction.limites.some((l) => !texteContrat(l, LIMITE_TEXTE)))
    return { ok: false, refus: "limite-invalide" };
  const recit = recitCitable(configuration);
  if (recit.some((c) => !relues.has(cleReferenceRecit(c.reference)))) return { ok: false, refus: "recit-non-relu" };
  const importees = lireRecit(configuration.recit).length - recit.length;

  const titres = new Map(configuration.references.map((r) => [r.id, r.titre]));
  const { nom, question, territoire, phase, scenario } = configuration.cadre;
  const referenceSite = manifesteReferenceSite((configuration as { referenceSite?: unknown }).referenceSite);
  if (referenceSite === undefined) return { ok: false, refus: "reference-site-illisible" };
  const rapport: RapportSite = {
    format: FORMAT_RAPPORT_SITE, etude: revision.etude, etudeRevision: revision.etudeRevision, projet: revision.projet,
    cadre: { nom, question, territoire, phase, scenario },
    referenceSite,
    contexteSite: contexteSansOrigine(configuration.schema === "studio05-brouillon/2" ? configuration.contexteSite ?? null : null),
    sources: revision.sources.map((s) => ({ id: s.id, empreinte: s.revision, titre: titres.get(s.id) ?? null })),
    recit,
    limites: { obligatoires: limitesObligatoiresSite(recit.length, importees, resultatsCites(recit)), declarees: [...redaction.limites] },
    conclusion: redaction.conclusion,
    statuts: { examen: "non-examine", diffusion: "non-diffuse" },
  };
  const copie = structuredClone(rapport);
  if (!rapportSiteSerialisable(copie)) return { ok: false, refus: "rapport-non-serialisable" };
  return { ok: true, rapport: copie };
}

/** Contenu canonique du rapport : l'empreinte SHA-256 de la publication se calcule dessus. */
export function contenuCanoniqueSite(r: RapportSite): string {
  return canoniqueSite(r);
}

export interface PublicationSite {
  readonly format: typeof FORMAT_PUBLICATION_SITE;
  readonly etude: string;
  readonly etudeRevision: number;
  readonly projet: string;
  readonly empreinte: string;
  readonly rapport: RapportSite;
}

export type RefusPublicationSite = "rapport-invalide" | "empreinte-invalide" | "empreinte-divergente";

/** Récit enregistré : cartes à référence seulement, valides et d'identifiants uniques. */
function recitEnregistreValide(recit: unknown): recit is CarteRecit[] {
  try {
    return Array.isArray(recit) && lireRecit(recit).length === recit.length
      && recit.every((c) => CarteRecitSchema.safeParse(c).success);
  } catch {
    return false;
  }
}

/** Limites obligatoires attendues pour ce récit (les cartes du prototype ne se comptent pas : la limite est facultative). */
function obligatoiresValides(obligatoires: readonly LimiteObligatoireSite[], recit: readonly CarteRecit[]): boolean {
  const lues = canoniqueSite(obligatoires);
  return [0, 1].some((importees) =>
    canoniqueSite(limitesObligatoiresSite(recit.length, importees, resultatsCites(recit))) === lues);
}

function rapportBienForme(r: unknown): r is RapportSite {
  const x = r as Partial<RapportSite> | null;
  return !!x && typeof x === "object" && x.format === FORMAT_RAPPORT_SITE && texteContrat(x.etude) && texteContrat(x.projet)
    && Number.isSafeInteger(x.etudeRevision) && (x.etudeRevision ?? 0) >= 1
    && x.statuts?.examen === "non-examine" && x.statuts?.diffusion === "non-diffuse"
    && Array.isArray(x.sources) && Array.isArray(x.limites?.obligatoires) && Array.isArray(x.limites?.declarees)
    && recitEnregistreValide(x.recit) && obligatoiresValides(x.limites.obligatoires, x.recit);
}

/**
 * Fige un rapport (enregistré ou relu) en publication. L'appelant fournit l'empreinte et la fonction qui la recalcule
 * sur le contenu canonique : une empreinte qui ne correspond pas au contenu est refusée, comme un rapport mal formé ou
 * privé de ses limites obligatoires.
 */
export function publierRapportSite(rapport: unknown, empreinte: string, verifier: (contenu: string) => string):
  { ok: true; publication: PublicationSite } | { ok: false; refus: RefusPublicationSite } {
  if (!rapportBienForme(rapport)) return { ok: false, refus: "rapport-invalide" };
  if (!empreinteContratValide(empreinte)) return { ok: false, refus: "empreinte-invalide" };
  if (verifier(contenuCanoniqueSite(rapport)) !== empreinte) return { ok: false, refus: "empreinte-divergente" };
  return {
    ok: true,
    publication: geler(structuredClone({
      format: FORMAT_PUBLICATION_SITE, etude: rapport.etude, etudeRevision: rapport.etudeRevision, projet: rapport.projet,
      empreinte, rapport,
    })),
  };
}

/** Identifiant K5 d'une décision de Studio 05 (`s05-<id>`), et l'inverse : `null` si ce n'est pas une décision de 05. */
export const decisionK5Studio05 = (id: string): string => PREFIXE_STUDIO05 + id;
export function idDecisionK5Studio05(decision: string): string | null {
  if (!decision.startsWith(PREFIXE_STUDIO05)) return null;
  const id = decision.slice(PREFIXE_STUDIO05.length);
  return /^[1-9]\d{0,17}$/.test(id) ? id : null;
}

/** Référence K5 d'une publication : étude préfixée, variante = identifiant de la publication. */
export function referenceK5PublicationSite(p: PublicationSite, publicationId: string): ReferenceEtudeStudio | null {
  if (!texteContrat(publicationId) || !texteContrat(p.projet)) return null;
  return { projet: p.projet, etude: PREFIXE_STUDIO05 + p.etude, variante: publicationId, revision: String(p.etudeRevision) };
}

export type RefusTransmissionSite = "portee-divergente" | "conclusion-absente" | "empreinte-invalide" | "reference-invalide";

/**
 * Contenu K5 proposé au Parcours : référence de la publication et, si l'auteur le demande, de sa conclusion, avec
 * leurs empreintes, sans copie du rapport. La décision nommée n'est qu'un identifiant : sa validité est relue par
 * `lireContenuK5` côté serveur, jamais affirmée ici.
 */
export function contenuK5DepuisSite(
  p: PublicationSite, publicationId: string, conclusion: { readonly id: string; readonly empreinte: string } | null,
  portee: PorteeK5, decision: string,
): { ok: true; contenu: ContenuK5 } | { ok: false; refus: RefusTransmissionSite } {
  const ref = referenceK5PublicationSite(p, publicationId);
  if (!ref) return { ok: false, refus: "reference-invalide" };
  if (portee.dossier !== portee.projetStudio || ref.projet !== portee.projetStudio) return { ok: false, refus: "portee-divergente" };
  if (!empreinteContratValide(p.empreinte)) return { ok: false, refus: "empreinte-invalide" };
  const conclusions: ContenuK5["conclusions"][number][] = [];
  if (conclusion !== null) {
    if (p.rapport.conclusion === null) return { ok: false, refus: "conclusion-absente" };
    if (!empreinteContratValide(conclusion.empreinte)) return { ok: false, refus: "empreinte-invalide" };
    conclusions.push({ id: conclusion.id, source: { ...ref }, texte: p.rapport.conclusion, empreinte: conclusion.empreinte });
  }
  return { ok: true, contenu: structuredClone({ decision, dossier: portee.dossier, projetStudio: portee.projetStudio, etudes: [{ ref, empreinte: p.empreinte }], conclusions }) };
}

/** Réception côté Parcours : la référence K5 acceptée désigne-t-elle exactement cette publication (révision, empreinte) ? */
export function memePublicationSite(p: PublicationSite, publicationId: string, contenu: ContenuK5): boolean {
  const ref = referenceK5PublicationSite(p, publicationId);
  return ref !== null && contenu.etudes.some((e) => e.empreinte === p.empreinte && e.ref.projet === ref.projet
    && e.ref.etude === ref.etude && e.ref.variante === ref.variante && e.ref.revision === ref.revision);
}

/** Diagramme GeoData cité par le récit d'une publication, tel que le Portfolio l'affiche (GDE-L12c). */
export interface DiagrammeCite {
  /** GDE-L12d : identifiants seulement, pour l'adresse directe dans GeoData (jamais une position). */
  readonly id: string;
  readonly zoneId: string;
  readonly revision: number;
  readonly zoneRevision: number;
}

/** Diagrammes cités par le récit figé, dans l'ordre de l'auteur, sans doublon (même révision et même empreinte). */
export function diagrammesCitesSite(recit: readonly CarteRecit[]): DiagrammeCite[] {
  const vus = new Set<string>();
  const liste: DiagrammeCite[] = [];
  for (const carte of recit) {
    if (carte.reference.genre !== "diagramme") continue;
    const d = carte.reference.diagramme;
    const cle = JSON.stringify([d.id, d.revision, d.empreinte]);
    if (vus.has(cle)) continue;
    vus.add(cle);
    liste.push({ id: d.id, zoneId: d.zone.id, revision: d.revision, zoneRevision: d.zone.revision });
  }
  return liste;
}

/** Périmètre d'une zone GeoData choisie : ni la parcelle, ni le contour estimé du site. */
const deZoneGeoData = (p: ContexteSiteStudio05["perimetres"][number]) => p.role !== "parcelle-juridique" && p.estimee !== true;

/** Le rapport désigne-t-il une zone GeoData, par son contexte ou par son récit ? */
export function designeZoneGeoData(r: Pick<RapportSite, "contexteSite" | "recit">): boolean {
  return (r.contexteSite?.perimetres.some(deZoneGeoData) ?? false) || r.recit.some((c) => c.reference.genre !== "resultat");
}

/** Référence d'une carte sans la zone GeoData qu'elle désigne ; un diagramme garde son identité et son empreinte. */
function referenceSansZone(r: CarteRecit["reference"]) {
  if (r.genre === "situation") return { genre: r.genre };
  if (r.genre === "resultat") return r;
  const { format, id, revision, empreinte } = r.diagramme;
  return { genre: r.genre, diagramme: { format, id, revision, empreinte } };
}

/**
 * E66 : publication lue par un autre compte que son auteur. Les zones GeoData sont dans l'espace personnel de l'auteur ;
 * leur identifiant, leur révision et leur surface sont retirés, et une limite écrite le dit. L'empreinte reste celle de
 * l'original, que le serveur a contrôlé avant. Une publication sans zone est rendue telle quelle.
 */
export function publicationSiteSansZone(p: PublicationSite) {
  const r = p.rapport;
  if (!designeZoneGeoData(r)) return p;
  return {
    ...p, zoneRetiree: true as const, empreinteControlee: true as const,
    rapport: {
      ...r,
      contexteSite: r.contexteSite && { ...r.contexteSite, perimetres: r.contexteSite.perimetres.filter((x) => !deZoneGeoData(x)) },
      recit: r.recit.map((c) => ({ ...c, reference: referenceSansZone(c.reference) })),
      limites: { ...r.limites, obligatoires: [...r.limites.obligatoires, { ...LIMITE_ZONE_NON_MONTREE }] },
    },
  };
}
