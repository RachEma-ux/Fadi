/** GDE-L01. Le document n'accorde aucun droit. Les attestations courantes
 * viennent du serveur et ne sont jamais lues dans la définition enregistrée. */
import { schemaAnnotationPlan } from "./annotations-plan.js";
import { schemaVueDiagramme } from "./vue-diagramme.js";
import { z } from "zod";
import { canonique, MAX_COUCHES, validerComposition, type Camera } from "./composition.js";
import { CADRES_DIAGRAMME } from "./cadre-diagramme.js";
import {
  lireDemandeDiagrammeCE01, type DemandeDiagrammeCE01, type PorteeDiagramme,
  type RefCoucheDiagramme, type UsageDiagramme,
} from "./contrat-diagramme-ce01.js";
import { lireDroits, verifierUsage } from "./droits.js";

export const FORMAT_DIAGRAMME = "geospatial-diagram/1" as const;
const id = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
// Même politique pour les textes libres du document et ceux de la composition : un schéma d'URL ou un paramètre
// de clé n'a rien à faire dans un texte ; « // » seul (« Zone A // zone B ») reste un texte libre.
const interdit = /\b[a-z][a-z0-9+.-]*:\/\/|https?:|(?:key|token|secret|password|passwd|authorization|api[-_ ]?key|access[-_ ]?token)\s*[:=]/i;
const texte = z.string().refine(s => !!s.trim() && !interdit.test(s));
const revision = z.int().positive();
const empreinte = z.string().regex(/^[0-9a-f]{64}$/);
const version = z.strictObject({ id, version: id });
const distance = z.number().nonnegative();
const unite = z.enum(["m", "deg"]);
const coordonnees = z.tuple([z.number(), z.number(), z.number()]);

// Les lecteurs historiques normalisent les extensions. Dans le format fermé
// une extension, même imbriquée, doit être refusée et non perdue au retour.
const demande = z.unknown().transform((v, ctx) => {
  const lu = lireDemandeDiagrammeCE01(v);
  if (lu && canonique(lu) === canonique(v)) return lu;
  ctx.addIssue({ code: "custom", message: "Référence CE-01 invalide" });
  return z.NEVER;
});
const carte = z.unknown().transform((v, ctx) => {
  const lu = validerComposition(v);
  if (lu.ok) {
    // validerComposition ramène le cap modulo 360, y compris les caps
    // fractionnaires. Comparer avant normalisation pour détecter les champs
    // supplémentaires sans rejeter une caméra valide à cause de l'arrondi.
    const { camera } = lu.composition;
    const cap = (v as { camera: Camera }).camera.cap;
    const avant = { ...lu.composition, camera: { ...camera, cap } };
    if (canonique(avant) === canonique(v) &&
        lu.composition.couches.every(c => !c.filtre || !interdit.test(c.filtre.valeur))) return lu.composition;
  }
  ctx.addIssue({ code: "custom", message: "Composition invalide" });
  return z.NEVER;
});

const absent = z.strictObject({ etat: z.literal("non évaluée"), motif: texte });
const sansObjet = z.strictObject({ etat: z.literal("sans objet") });
const repere = z.strictObject({
  id, origine: coordonnees, axes: z.tuple([id, id, id]).refine(a => new Set(a).size === 3),
  unite: z.literal("m"), transformation: version,
});
const spatial = z.strictObject({
  // Les autres systèmes exigent une extension explicite du contrat.
  crsSource: z.enum(["OGC:CRS84", "EPSG:4326", "EPSG:3857"]),
  unite, vertical: z.union([version, sansObjet, absent]),
  repereLocal: z.union([repere, sansObjet, absent]),
  // Passage explicite de la zone CRS84 vers la source, y compris pour un changement d'axes.
  transformationZone: version.optional(),
}).refine(s => s.unite === (s.crsSource === "EPSG:3857" ? "m" : "deg"));

// JSON omet une option indéfinie. Normaliser aussi les valeurs TypeScript
// fournies directement à la projection canonique ou à la comparaison de preuves.
function normaliserSpatial(s: z.output<typeof spatial>): z.output<typeof spatial> {
  const { transformationZone, ...reste } = s;
  return transformationZone === undefined ? reste : s;
}

const source = z.strictObject({
  coucheId: id, versionId: id, empreinte, spatial: spatial.transform(normaliserSpatial),
  // La participation à l'analyse ne suit jamais la visibilité graphique.
  analytique: z.boolean(),
});
const decoupage = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("aucun") }),
  z.strictObject({ mode: z.literal("zone"), tolerance: distance, unite }),
]);
const artefact = version.extend({ empreinte }).readonly();
const resultat = version.extend({
  empreinte, empreinteEntrees: empreinte, artefacts: z.array(artefact).readonly(),
}).readonly();
const ancienneAnnotation = z.strictObject({ id, coucheId: id, texte, position: z.tuple([z.number(), z.number()]) });
const annotation = z.union([ancienneAnnotation, schemaAnnotationPlan]);
const etape = z.strictObject({
  id, instantMs: distance, couches: z.array(id),
  // Titre du chapitre écrit par l'auteur du récit (« Démonstration … » pour une démonstration) ; absent, l'id le désigne.
  titre: z.string().max(120).refine(s => !!s.trim() && !interdit.test(s)).optional(),
  espacementM: distance.optional(),
  camera: z.strictObject({
    azimutDeg: z.number().min(-360).max(360),
    elevationDeg: z.number().min(-90).max(90),
    zoom: z.number().positive(),
  }).optional(),
});
const presentation = z.strictObject({
  // Ordre, visibilité, filtres, styles et caméra utilisent directement le format GeoData.
  carte, legende: z.array(z.strictObject({ coucheId: id, libelle: texte })),
  masque: z.enum(CADRES_DIAGRAMME).nullable(), projection: z.enum(["mercator", "orthographique", "perspective"]),
  espacementM: distance, annotations: z.array(annotation),
  timeline: z.array(etape).optional(),
  // Point de vue 3D enregistré par l'auteur (GEO-100) ; absent, le diagramme s'ouvre en axonométrie.
  vue: schemaVueDiagramme.optional(),
});

function uniques(elements: readonly { id: string }[]): boolean {
  return new Set(elements.map(e => e.id)).size === elements.length;
}

const definition = z.strictObject({
  format: z.literal(FORMAT_DIAGRAMME), id, revision, gabarit: version, demande,
  sources: z.array(source).max(MAX_COUCHES), decoupage,
  disponibilite: z.union([z.strictObject({ etat: z.literal("disponible") }), absent]),
  resultats: z.array(resultat).readonly(), presentation,
}).refine(d => {
  const p = d.presentation;
  const versions = new Map(d.sources.map(s => [s.coucheId, s.versionId]));
  const connus = (ids: string[]) => new Set(ids).size === ids.length && ids.every(i => versions.has(i));
  if (versions.size !== d.sources.length || versions.size !== p.carte.couches.length ||
      p.carte.couches.some(c => versions.get(c.coucheId) !== c.versionId)) return false;
  const artefacts = new Set<string>();
  for (const r of d.resultats) {
    for (const a of r.artefacts) {
      const cle = canonique([a.id, a.version]);
      if (artefacts.has(cle)) return false;
      artefacts.add(cle);
    }
  }
  if (!uniques(d.resultats) || !uniques(p.annotations) || !uniques(p.timeline ?? []) ||
      !connus(p.legende.map(l => l.coucheId)) || p.annotations.some(a => !versions.has(a.coucheId) ||
        ("repere" in a && a.repere.versionId !== versions.get(a.coucheId)))) return false;
  if (p.timeline?.some((e, i, t) => !connus(e.couches) || (i > 0 && e.instantMs <= t[i - 1]!.instantMs))) return false;
  return d.disponibilite.etat === "disponible" || d.resultats.length === 0;
});

export type DefinitionDiagramme = z.output<typeof definition>;
export type SourceDiagramme = z.output<typeof source>;
export type ResultatAnalytiqueDiagramme = z.output<typeof resultat>;

/** Éphémère. Ne fait pas partie de DefinitionDiagramme. */
export interface EtatRenduDiagramme {
  readonly selection: readonly string[];
  readonly survol: string | null;
  readonly camera: Camera;
  readonly instantMs: number | null;
}

export function lireDefinitionDiagramme(v: unknown): DefinitionDiagramme | null {
  try {
    const lu = definition.safeParse(v);
    return lu.success ? lu.data : null;
  } catch {
    // Notamment entrée non JSON cyclique ou accesseur défaillant.
    return null;
  }
}

/** Matériau canonique de l'empreinte, sans édition, ordre graphique ni clé d'accès.
 * La portée du cache reste à la charge de l'hôte, comme dans CE-01. */
export function entreesCanoniquesDiagramme(d: DefinitionDiagramme): string {
  const sources = d.sources.filter(s => s.analytique)
    .map(s => ({ ...s, spatial: normaliserSpatial(s.spatial) }))
    .sort((a, b) => a.coucheId < b.coucheId ? -1 : a.coucheId > b.coucheId ? 1 : 0);
  return canonique({ format: d.format, zone: d.demande.zone, methode: d.demande.methode,
    sources, decoupage: d.decoupage });
}

/** Instantané courant fourni par l'hôte pour l'usage demandé. La référence
 * du verdict ne permet ni de le produire ni de l'étendre à un autre usage. */
export interface ContexteDiagramme {
  readonly portee: PorteeDiagramme;
  readonly usage: UsageDiagramme;
  readonly verdict: {
    readonly reference: string;
    readonly portee: PorteeDiagramme;
    readonly usage: UsageDiagramme;
    readonly diagrammeId: string;
    readonly revision: number;
  } | null;
  readonly demande: DemandeDiagrammeCE01;
  readonly gabarit: DefinitionDiagramme["gabarit"];
  readonly composition: unknown;
  readonly couches: readonly (RefCoucheDiagramme & {
    readonly source: SourceDiagramme;
    readonly droits: unknown;
    readonly attribution: string;
    readonly licence: string;
  })[];
  /** Résultats et artefacts autorisés dans cette portée, pour cet usage uniquement. */
  readonly resultats: readonly ResultatAnalytiqueDiagramme[];
  /** SHA-256 hexadécimal du texte UTF-8, fourni par l'hôte. */
  readonly empreinteEntrees: (entrees: string) => string;
}

export type ReouvertureDiagramme =
  | { etat: "invalide" }
  | { etat: "indisponible"; actualisationVolontaire: boolean; motif?: "preuve incohérente" }
  | { etat: "disponible"; definition: DefinitionDiagramme; referenceVerdict: string;
      empreinteEntrees: string; provenance: readonly (RefCoucheDiagramme & { attribution: string; licence: string })[] };

function indisponible(actualisationVolontaire = false): ReouvertureDiagramme {
  return { etat: "indisponible", actualisationVolontaire };
}

/** La méthode utilise le référentiel de la zone même sans découpage.
 * Une unité commune ne prouve ni la concordance des axes ni celle des origines. */
function reperesCompatibles(d: DefinitionDiagramme, analyse: boolean): boolean {
  const reperes = new Map<string, string>();
  for (const s of d.sources) {
    const { vertical, repereLocal, unite, crsSource, transformationZone } = s.spatial;
    if ("origine" in repereLocal) {
      const cle = canonique([repereLocal.origine, repereLocal.axes, repereLocal.unite]);
      if (reperes.has(repereLocal.id) && reperes.get(repereLocal.id) !== cle) return false;
      reperes.set(repereLocal.id, cle);
    }
    if (!analyse || !s.analytique) continue;
    if (crsSource !== d.demande.zone.crsSource && !transformationZone) return false;
    if (("etat" in vertical && vertical.etat === "non évaluée") ||
        ("etat" in repereLocal && repereLocal.etat === "non évaluée")) return false;
    if (d.decoupage.mode === "zone" && d.decoupage.unite !== unite &&
        !("transformation" in repereLocal && d.decoupage.unite === repereLocal.unite)) return false;
  }
  return true;
}

/** Comparaison pure, jamais une décision d'autorisation. L'hôte serveur doit
 * revérifier l'accès au moment de la restitution ou de l'export. */
export function rouvrirDiagramme(v: unknown, contexte: ContexteDiagramme): ReouvertureDiagramme {
  const d = lireDefinitionDiagramme(v);
  if (!d) return { etat: "invalide" };
  try {
    const { verdict, usage, portee, couches, resultats } = contexte;
    if (!verdict || !id.safeParse(verdict.reference).success ||
        !id.safeParse(portee.espaceId).success || !id.safeParse(portee.cloisonId).success ||
        verdict.portee.espaceId !== portee.espaceId || verdict.portee.cloisonId !== portee.cloisonId ||
        verdict.diagrammeId !== d.id || verdict.revision !== d.revision ||
        !["consultation", "calcul", "export"].includes(usage) || verdict.usage !== usage) return indisponible();

    // Une divergence de révision ne doit jamais court-circuiter le contrôle
    // des droits d'une autre source, même masquée, ou celui des artefacts.
    const incoherente = { etat: "indisponible", motif: "preuve incohérente", actualisationVolontaire: false } as const;
    let preuveIncoherente = false;
    const provenance = [];
    // CE-01 filtre les invisibles. Vérifier ici la composition complète, même
    // si la présentation masque une couche ou si elle ne participe pas au calcul.
    for (const s of d.sources) {
      const correspond = (c: RefCoucheDiagramme) => c.coucheId === s.coucheId && c.versionId === s.versionId;
      const trouvees = couches.filter(correspond);
      const c = trouvees[0];
      if (!c || trouvees.length !== 1) return indisponible();
      const droits = lireDroits(c.droits);
      if (!verifierUsage(droits, "consultation").ok || !verifierUsage(droits, usage).ok ||
          !c.attribution.trim() || !c.licence.trim()) return indisponible();
      const courante = source.safeParse(c.source);
      // À version figée, même une différence d’empreinte invalide la preuve.
      if (!courante.success || canonique(courante.data) !== canonique(s)) preuveIncoherente = true;
      provenance.push({ coucheId: c.coucheId, versionId: c.versionId, attribution: c.attribution, licence: c.licence });
    }
    for (const r of d.resultats) {
      const preuves = resultats.filter(p => p.id === r.id);
      if (preuves.length !== 1 || canonique(preuves[0]) !== canonique(r)) return indisponible();
    }

    if (preuveIncoherente) return incoherente;
    if (usage === "calcul" && d.disponibilite.etat !== "disponible") return indisponible();
    if (!reperesCompatibles(d, usage === "calcul" || d.resultats.length > 0)) return indisponible();
    const cle = contexte.empreinteEntrees(entreesCanoniquesDiagramme(d));
    if (!empreinte.safeParse(cle).success || d.resultats.some(r => r.empreinteEntrees !== cle)) return incoherente;

    // Seules des références courantes valides, après vérification des anciennes
    // entrées, permettent de proposer un nouveau brouillon.
    const origine = validerComposition(contexte.composition);
    const actuelle = demande.safeParse(contexte.demande);
    if (!origine.ok || !actuelle.success || canonique(contexte.gabarit) !== canonique(d.gabarit)) return incoherente;
    const { zone, composition, methode } = actuelle.data;
    const ancienne = d.demande;
    if (zone.zoneId !== ancienne.zone.zoneId || zone.crsSource !== ancienne.zone.crsSource ||
        composition.carteId !== ancienne.composition.carteId || canonique(methode) !== canonique(ancienne.methode) ||
        zone.revision < ancienne.zone.revision || composition.revision < ancienne.composition.revision) return incoherente;
    if (composition.revision > ancienne.composition.revision) return indisponible(true);

    const versions = new Map(origine.composition.couches.map(c => [c.coucheId, c.versionId]));
    if (versions.size !== d.sources.length || d.sources.some(s => !versions.has(s.coucheId))) return incoherente;
    if (zone.revision > ancienne.zone.revision || d.sources.some(s => versions.get(s.coucheId) !== s.versionId)) return indisponible(true);
    return { etat: "disponible", definition: d, referenceVerdict: verdict.reference, empreinteEntrees: cle, provenance };
  } catch {
    return indisponible();
  }
}
