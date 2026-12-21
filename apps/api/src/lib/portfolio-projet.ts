import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type {
  ElementPortfolio, EtatFamillesPortfolio, FamillePortfolio, LectureVersionPortfolio,
  PropositionPortfolio, ReferencePortfolio, VersionPortfolio,
} from "@parcours/domain-model";
import { portfolioVersions as v } from "./portfolio-projet-schema.js";
import type { Tx } from "./step-rows.js";
import { cleReferencePortfolio, empreintePortfolio, qualifierElementPortfolio, type AutoritePortfolio, type ContextePortfolio } from "./transmission-studio-parcours.js";

type Ligne = typeof v.$inferSelect;
type Metadonnees = Pick<Ligne, "version" | "parent" | "creeLe">;
const metadonnees = { version: v.version, parent: v.parent, creeLe: v.creeLe };
const versVersion = (x: Metadonnees): VersionPortfolio => ({ ...x, creeLe: x.creeLe.toISOString() });
const renvoi = (ligne: Ligne): VersionPortfolio => versVersion({ version: ligne.version, parent: ligne.parent, creeLe: ligne.creeLe });
export const MAX_ENTREES_PORTFOLIO = 60;

/** Sans la table Portfolio, la vue reste non évaluée et aucune écriture n'est essayée. */
export async function stockagePortfolioDisponible(q: Tx): Promise<boolean> {
  const resultat = await q.execute<{ existe: boolean }>(sql`select to_regclass('public.portfolio_projet_versions') is not null as existe`);
  return resultat.rows[0]?.existe === true;
}

export async function versionsPortfolio(tx: Tx, dossier: string): Promise<VersionPortfolio[]> {
  const lignes = await tx.select(metadonnees).from(v).where(eq(v.dossier, dossier)).orderBy(desc(v.version));
  return lignes.map(versVersion);
}

function empreinteSources(sources: readonly ReferencePortfolio[]): string {
  return empreintePortfolio(sources.map((r) => [r.famille, r.decision, r.sha256]));
}
function comparerReferences(a: ReferencePortfolio, b: ReferencePortfolio): number {
  const ka = cleReferencePortfolio(a), kb = cleReferencePortfolio(b);
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}

export function etatDesFamillesPortfolio(
  autorite: AutoritePortfolio | null, indisponibles?: ReadonlySet<FamillePortfolio>,
): EtatFamillesPortfolio {
  const etatPour = (famille: FamillePortfolio) => ({
    qualifiee: autorite?.familles.includes(famille) ?? false,
    sourceIndisponible: indisponibles?.has(famille) ?? false,
  });
  return { k4: etatPour("k4"), k5: etatPour("k5") };
}

export async function validationsPortfolio(tx: Tx, autorite: AutoritePortfolio, c: ContextePortfolio): Promise<ElementPortfolio[]> {
  const identites = await autorite.identifiants(tx, c);
  const uniques = new Set<string>();
  const elements: ElementPortfolio[] = [];
  for (const id of identites) {
    if (!autorite.familles.includes(id.famille)) continue;
    const cle = cleReferencePortfolio(id);
    if (uniques.has(cle)) continue;
    uniques.add(cle);
    const element = await qualifierElementPortfolio(tx, autorite, c, id);
    if (element) elements.push(element);
  }
  return elements;
}

export async function lireVersionPortfolio(tx: Tx, autorite: AutoritePortfolio | null, c: ContextePortfolio, version: number): Promise<LectureVersionPortfolio | null> {
  const [ligne] = await tx.select().from(v).where(and(eq(v.dossier, c.dossier), eq(v.version, version))).limit(1);
  if (!ligne) return null;
  const elements: ElementPortfolio[] = [];
  const indisponibles = new Set<FamillePortfolio>();
  const sources = ligne.sources;
  const autoriteDeLecture = empreinteSources(sources) === ligne.sha256 ? autorite : null;
  for (const ref of sources) {
    const element = autoriteDeLecture?.familles.includes(ref.famille)
      ? await qualifierElementPortfolio(tx, autoriteDeLecture, c, ref)
      : null;
    if (element?.ref.sha256 === ref.sha256) elements.push(element);
    else indisponibles.add(ref.famille);
  }
  return { version: renvoi(ligne), elements, familles: etatDesFamillesPortfolio(autorite, indisponibles) };
}

type Enregistrement =
  | { etat: "source-indisponible" | "conflit" }
  | { etat: "cree" | "rejoue"; version: VersionPortfolio };

/** Appelée avec le verrou projet et les droits déjà relus. La qualification est refaite même lors d'un rejeu. */
export async function enregistrerVersionPortfolio(tx: Tx, autorite: AutoritePortfolio, c: ContextePortfolio, p: PropositionPortfolio): Promise<Enregistrement> {
  const sources = [...p.sources].sort(comparerReferences);
  if (!sources.length || sources.length > MAX_ENTREES_PORTFOLIO || new Set(sources.map(cleReferencePortfolio)).size !== sources.length) return { etat: "source-indisponible" };
  for (const ref of sources) {
    if (!autorite.familles.includes(ref.famille)) return { etat: "source-indisponible" };
    const element = await qualifierElementPortfolio(tx, autorite, c, ref);
    if (element?.ref.sha256 !== ref.sha256) return { etat: "source-indisponible" };
  }
  const sha256 = empreinteSources(sources);
  const cleDemande = empreintePortfolio([c.utilisateur, p.demande]);
  const [demande] = await tx.select(metadonneesEtEmpreinte).from(v)
    .where(and(eq(v.dossier, c.dossier), eq(v.demande, cleDemande))).limit(1);
  if (demande) {
    return demande.parent === p.parent && demande.sha256 === sha256
      ? { etat: "rejoue", version: versVersion({ version: demande.version, parent: demande.parent, creeLe: demande.creeLe }) }
      : { etat: "conflit" };
  }
  const [tete] = await tx.select(metadonneesEtEmpreinte).from(v).where(eq(v.dossier, c.dossier)).orderBy(desc(v.version)).limit(1);
  if ((tete?.version ?? null) !== p.parent) {
    // Deux demandes concurrentes, même base et contenu => la même version, jamais une version supplémentaire.
    const [identique] = await tx.select(metadonnees).from(v).where(and(eq(v.dossier, c.dossier),
      p.parent === null ? isNull(v.parent) : eq(v.parent, p.parent), eq(v.sha256, sha256))).limit(1);
    return identique ? { etat: "rejoue", version: versVersion(identique) } : { etat: "conflit" };
  }
  const [cree] = await tx.insert(v).values({
    dossier: c.dossier, demande: cleDemande, version: (tete?.version ?? 0) + 1, parent: p.parent, sha256, sources,
  }).returning(metadonnees);
  if (!cree) throw new Error("Insertion de version Portfolio incomplète");
  return { etat: "cree", version: versVersion(cree) };
}

const metadonneesEtEmpreinte = { ...metadonnees, sha256: v.sha256 };
