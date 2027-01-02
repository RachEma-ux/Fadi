import { avecContextesGeoData, lireConfigurationStudio05, RevisionEtudeSchema, type ConfigurationStudio05, type RevisionEtude } from "@parcours/domain-model";
import { FORMAT_ENVELOPPE_SITE, FORMAT_K1, lireDroits, lireEnveloppeSite, lireReferenceSiteCompatible, verifierUsage, type Qualification } from "@parcours/geodata-model";

export type ReferenceSiteEtude = ReturnType<typeof lireReferenceSiteCompatible>;
export type Declaration = ConfigurationStudio05["references"][number] & { qualification?: Qualification };
export type BrouillonEtude = Omit<ConfigurationStudio05, "references"> & {
  references: Declaration[];
  referenceSite?: ReferenceSiteEtude;
};

export interface ReferencesEtude {
  references: Declaration[];
  sources: RevisionEtude[];
}

export interface SelectionVersion {
  coucheId: string;
  source: RevisionEtude;
}

export interface CoucheSource {
  id: string;
  titre: string;
  version: {
    id: string;
    empreinte: string;
    libelle: string;
    etat: string;
    droits: unknown;
    /** Fiche de la version, montrée telle que GeoData la publie. */
    periode?: string | null;
    licence?: string | null;
    precision?: string | null;
    synthetique?: boolean;
    source: { titre: string; producteur?: string | null; couverture?: string | null };
    qualification?: Qualification;
  };
}

function lireSite(value: unknown): ReferenceSiteEtude {
  // Le validateur peut normaliser des libellés du /2. Le document garde ses valeurs reçues.
  lireReferenceSiteCompatible(value);
  return value as ReferenceSiteEtude;
}

export function lireBrouillonEtude(value: unknown): BrouillonEtude {
  const { referenceSite, ...configuration } =
    lireConfigurationStudio05(value) as ConfigurationStudio05 & { references: Declaration[]; referenceSite?: unknown };
  return referenceSite === undefined ? configuration : { ...configuration, referenceSite: lireSite(referenceSite) };
}

export function configurationTravailEtude(configuration: BrouillonEtude): BrouillonEtude {
  if (configuration.schema === "studio05-brouillon/1") return configuration;
  const { contexteSite: _contexte, ...reste } = configuration;
  return { ...reste, schema: "studio05-brouillon/1" };
}

/**
 * Configuration à enregistrer : la précédente complétée par le brouillon. Les jeux GeoData retenus sont toujours ceux du
 * brouillon (aucun jeu : clé absente), jamais repris de la précédente : sinon retirer le dernier jeu ne s'enregistre
 * pas et il revient au rechargement (revue E-27 de T12-5b, P1). Le diagramme choisi, le récepteur et les
 * obstacles, et les sections retirées du dossier suivent la même règle.
 */
export function configurationAEnregistrer(precedente: BrouillonEtude | null, configuration: BrouillonEtude): BrouillonEtude {
  const { diagramme: _diagramme, ombres: _ombres, sectionsRetirees: _sections, ...anciens } = precedente ?? {};
  return avecContextesGeoData({ ...anciens, ...configuration }, configuration.contextesGeoData ?? []);
}

export type ImportEtude =
  | { type: "brouillon"; configuration: BrouillonEtude }
  | { type: "site"; reference: ReferenceSiteEtude };

/**
 * GeoData transmet un site dans une enveloppe (`geodata.enveloppe-site/1`), seule ou dans le fichier « Transmettre le
 * site ». L'enveloppe entière est vérifiée ; l'étude en garde la référence, dans le format qu'elle enregistre déjà.
 */
function siteTransmis(value: object): ReferenceSiteEtude | null {
  const format = "format" in value ? value.format : undefined;
  const enveloppe = format === FORMAT_ENVELOPPE_SITE ? value : format === FORMAT_K1 && "site" in value ? value.site : undefined;
  if (enveloppe === undefined) return null;
  const lue = lireEnveloppeSite(enveloppe);
  if (!lue.ok) throw new Error(lue.erreur);
  return lireSite(lue.enveloppe.reference);
}

export function lireImportEtude(value: unknown): ImportEtude {
  const transmis = value && typeof value === "object" ? siteTransmis(value) : null;
  if (transmis) return { type: "site", reference: transmis };
  if (value && typeof value === "object" && "format" in value &&
      (value.format === "geodata.reference-site/1" || value.format === "geodata.reference-site/2")) {
    return { type: "site", reference: lireSite(value) };
  }
  return { type: "brouillon", configuration: lireBrouillonEtude(value) };
}

export function couplesSite(reference: ReferenceSiteEtude | undefined): RevisionEtude[] {
  if (!reference) return [];
  const lecture = reference.format === "geodata.reference-site/1" ? reference : reference.lecture;
  const couples = lecture.lectures.map(lue => ({ id: lue.versionId, revision: lue.empreinteVersion }));
  if (reference.format === "geodata.reference-site/2") {
    couples.push(...reference.perimetres.map(perimetre => RevisionEtudeSchema.parse(perimetre.source)));
  }
  return couples;
}

export function referenceSitePourBrouillon(reference: ReferenceSiteEtude | undefined): ReferenceSiteEtude | undefined {
  if (!reference) return;
  const lecture = reference.format === "geodata.reference-site/1" ? reference : reference.lecture;
  return couplesSite(reference).length === 0 && lecture.exclusions.length === 0 ? reference : undefined;
}

export function siteCouvert(reference: ReferenceSiteEtude | undefined, sources: readonly RevisionEtude[]): boolean {
  const parId = new Map(sources.map(source => [source.id, source.revision]));
  return couplesSite(reference).every(source => parId.get(source.id) === source.revision);
}

export function declarationQualifiee(declaration: Declaration, sources: readonly RevisionEtude[]): boolean {
  return sources.some(source => source.id === declaration.id && source.revision === declaration.empreinte);
}

export function qualifierReference(choix: SelectionVersion, couche: CoucheSource): { declaration: Declaration; source: RevisionEtude } | null {
  const version = couche?.version;
  if (!version || couche.id !== choix.coucheId || version.id !== choix.source.id ||
      version.empreinte !== choix.source.revision || version.etat !== "publiee" ||
      typeof version.source?.titre !== "string") return null;
  const droits = lireDroits(version.droits);
  if (!verifierUsage(droits, "consultation").ok || !verifierUsage(droits, "stockage").ok) return null;
  return {
    declaration: {
      id: version.id, titre: version.source.titre, empreinte: version.empreinte,
      ...(version.qualification?.etat === "provisoire" ? { qualification: version.qualification } : {}),
    },
    source: { id: version.id, revision: version.empreinte },
  };
}

export function retenirReference(
  etat: ReferencesEtude,
  choix: { declaration: Declaration; source: RevisionEtude },
  aRemplacer?: string,
): ReferencesEtude {
  const { declaration, source } = choix;
  const ancienne = etat.references.find(ref => ref.id === aRemplacer);
  const dejaLiee = etat.sources.find(lien => lien.id === source.id);
  const dejaDeclaree = etat.references.find(ref => ref.id === declaration.id);
  if ((aRemplacer !== undefined && (!ancienne || declarationQualifiee(ancienne, etat.sources))) ||
      (dejaLiee && dejaLiee.revision !== source.revision) ||
      (dejaDeclaree && dejaDeclaree.id !== aRemplacer && dejaDeclaree.empreinte !== declaration.empreinte)) return etat;
  const cible = dejaDeclaree ?? ancienne;
  const references = cible
    ? etat.references.flatMap(ref => ref === cible ? [avecRole(declaration, declaration.role ?? cible.role)] : ref === ancienne ? [] : [ref])
    : [...etat.references, declaration];
  return { references, sources: dejaLiee ? etat.sources : [...etat.sources, source] };
}

/**
 * L16-5.4 · Registre des sources : le filtre ne réduit que les fiches proposées ; les références retenues par l'étude
 * n'y passent jamais.
 */
export function filtrerRegistre<T extends { jeu_ou_service: string; producteur: string }>(fiches: readonly T[], recherche: string): T[] {
  const requete = recherche.trim().toLocaleLowerCase();
  return fiches.filter(fiche => (fiche.jeu_ou_service + " " + fiche.producteur).toLocaleLowerCase().includes(requete));
}

/**
 * L16-5.4 · Ce qu'une nouvelle recherche remet à zéro : la page, la version choisie et le choix « Référence à
 * qualifier », pour que « Retenir la référence » ajoute et ne remplace jamais une source sans rapport. Les références
 * retenues ne changent pas.
 */
export function apresRecherche(recherche: string): { recherche: string; departs: number[]; selection: ""; ancienne: "" } {
  return { recherche, departs: [0], selection: "", ancienne: "" };
}

/** Rôle donné par la personne, ou retiré : jamais une clé vide. */
export function avecRole(declaration: Declaration, role: Declaration["role"]): Declaration {
  const { role: _avant, ...reste } = declaration;
  return role ? { ...reste, role } : reste;
}

export function retirerReference(etat: ReferencesEtude, declaration: Declaration): ReferencesEtude {
  return {
    references: etat.references.filter(ref => ref.id !== declaration.id),
    sources: etat.sources.filter(source => source.id !== declaration.id || source.revision !== declaration.empreinte),
  };
}
