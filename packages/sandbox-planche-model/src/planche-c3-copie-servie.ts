/**
 * Ce qu'un lien de consultation envoie : le dessin (géométrie, cotes, textes, scènes) et les seules rubriques que l'auteur
 * a cochées, champ par champ. La position du site n'y est que si l'auteur l'a cochée et si le serveur l'accorde. Une donnée
 * de la Planche qui n'est pas nommée ici, ou dans `copieSansPosition`, n'est jamais envoyée.
 *
 * L'étude d'ombres suit la position : le tracé d'une ombre à une date et une heure dites se calcule depuis elle.
 */
import type { Local, Niveau } from "./annotations.js";
import { copieSansPosition, situesDe, texteDuSite, type CopieSansPosition, type ReglesCopie } from "./copie-sans-position.js";
import { lireModelePlanche } from "./delta.js";
import { changerDonneesExtension, lireValeurDonnee } from "./donnees-extensions.js";
import { controlerEnveloppe, enveloppeDe, type ReglagesEnveloppe } from "./enveloppe.js";
import type { Contexte, Definition, Id, Modele } from "./geometrie-libre.js";
import { figerDossierConsultation, lireDossierConsultation, type DossierConsultation } from "./planche-c3-consultation.js";
import { lireSurfaces, releverSurfaces } from "./planche-c3-surfaces.js";
import { lirePointsClient, pointsPourClient, pointsRetenus, type ControleLieu, type PointClient } from "./points-visite.js";
import { deriverVisiteClient, lireVisiteClient, type VisiteClient } from "./visite-client.js";
import { lireUrbanisme, type RegleUrba, type VarianteUrba } from "./planche-c3-urbanisme.js";

type Ajouts = { readonly locaux?: Record<Id, Local>; readonly niveaux?: Record<Id, Niveau>; readonly enveloppe?: ReglagesEnveloppe; readonly visiteClient?: VisiteClient };
interface Rubrique {
  readonly annotations: Ajouts;
  /** Entrées de l'extension de la rubrique, dans l'ordre où le modèle les accepte. */
  readonly donnees: readonly { readonly cle: string; readonly valeur: object }[];
  /** Points de visite montrés : contrôlés un par un, un seul point refusé ne ferme pas le lien. */
  readonly points?: readonly PointClient[];
  readonly retenus?: readonly string[];
}

/** Métré : ses entrées, les locaux qu'elles citent et les niveaux qui les situent. */
function surfacesDe(m: Modele, faces: Readonly<Record<Id, unknown>>): Rubrique {
  const entrees = lireSurfaces(m) ?? [];
  const cites = new Set(entrees.flatMap(({ valeur: v }) => (v.genre === "part" ? [v.local] : [])));
  const locaux: Record<Id, Local> = {};
  for (const { id, numero, nom, usage, face } of Object.values(m.annotations?.locaux ?? {}))
    if (cites.has(id) && Object.hasOwn(faces, face)) locaux[id] = { id, numero, nom, face, ...(usage === undefined ? {} : { usage }) };
  const situants = new Set((releverSurfaces(m)?.parts ?? []).map((p) => p.niveau));
  const niveaux: Record<Id, Niveau> = {};
  for (const { id, nom, altitude, hauteur } of Object.values(m.annotations?.niveaux ?? {})) if (situants.has(id)) niveaux[id] = { id, nom, altitude, hauteur };
  return {
    annotations: { locaux, ...(Object.keys(locaux).length ? { niveaux } : {}) },
    donnees: entrees.map(({ cle, valeur: v }) => ({ cle, valeur: v.genre === "part"
      ? { genre: v.genre, categorie: v.categorie, source: v.source, local: v.local, pourcentage: v.pourcentage }
      : { genre: v.genre, categorie: v.categorie, source: v.source, document: v.document, surface: v.surface } })),
  };
}

const verdicts = (m: Modele) => JSON.stringify(controlerEnveloppe(m).lignes.map(({ id, etat, motif, valeur }) => [id, etat, motif, valeur]));
const taille = (m: Modele, definitions: readonly Id[]) => [m.racine, ...definitions.map((d) => m.definitions[d]!.contenu)]
  .reduce((n, c) => n + Object.keys(c.occurrences).length + Object.keys(c.faces).length, 0);

/** Gabarit et capacité : le contrôle de l'enveloppe, les variantes et les règles qu'elles citent. Ni permis, ni proposition. */
function capaciteDe(m: Modele, nu: Modele): Rubrique {
  const { objet, controle, regles: hauteurs } = enveloppeDe(m);
  const enveloppe: ReglagesEnveloppe = { objet, controle, regles: hauteurs.map(({ id, libelle, seuil, source }) => ({ id, libelle, seuil, source })) };
  // Un objet retiré de la copie peut changer le résultat : il est alors « non évalué », jamais différent de celui de l'auteur.
  const definitions = Object.keys(nu.definitions);
  const change = taille(m, definitions) !== taille(nu, definitions)
    && verdicts(m) !== verdicts({ ...nu, annotations: { ...nu.annotations!, enveloppe } });
  const { regles, variantes } = lireUrbanisme(m) ?? { regles: new Map<string, RegleUrba>(), variantes: [] };
  const citees = new Set(variantes.map((v) => v.regle));
  return {
    annotations: change || (!objet && !controle && !hauteurs.length) ? {} : { enveloppe },
    donnees: [
      ...[...regles].filter(([cle]) => citees.has(cle)).map(([cle, r]) => ({ cle, valeur: { genre: r.genre, grandeur: r.grandeur, unite: r.unite, source: r.source, sens: r.sens, valeur: r.valeur } satisfies RegleUrba })),
      ...variantes.map((v) => ({ cle: v.cle, valeur: { genre: v.genre, nom: v.nom, grandeur: v.grandeur, unite: v.unite, source: v.source, mesure: v.mesure, regle: v.regle } satisfies VarianteUrba })),
    ],
  };
}

/** Le dessin sans ce qui vient du site, à la racine et dans chaque groupe ou composant. */
function sansSite(m: Modele): Modele {
  const situes = situesDe(m);
  const nettoyer = (c: Contexte, d: Definition | null): Contexte => ({
    ...c, ...(situes.libre(d) ? { sommets: {}, aretes: {}, faces: {}, courbes: {} } : {}),
    occurrences: Object.fromEntries(Object.entries(c.occurrences).filter(([, o]) => !situes.objet(o))),
  });
  return { ...m, racine: nettoyer(m.racine, null), definitions: Object.fromEntries(Object.entries(m.definitions).map(([id, d]) => [id, { ...d, contenu: nettoyer(d.contenu, d) }])) };
}

/**
 * Visite virtuelle : sols, montées, noms des niveaux et des locaux praticables, et points montrés, dérivés à la création du
 * lien. Le terrain et la parcelle n'y comptent jamais, même quand la position est montrée : cet accord peut être retiré, la
 * visite rangée reste. À la lecture, ces données sont relues champ par champ ; la création relit aussi les sols, pour ne pas
 * ranger un lien illisible.
 */
function visiteDe(m: Modele, depot: boolean, situant: ControleLieu | null): Rubrique | "visite-indisponible" | "visite-trop-grande" {
  const garde = depot ? sansSite(m) : m;
  const derivee = depot ? deriverVisiteClient(garde) : m.annotations?.visiteClient;
  if (!derivee) return "visite-indisponible";
  const visiteClient = lireVisiteClient(derivee);
  if (!visiteClient) return depot ? "visite-trop-grande" : "visite-indisponible";
  const points = (depot ? pointsPourClient(garde, situant) : lirePointsClient(m.annotations?.pointsClient ?? [], situant)) ?? [];
  const niveaux: Record<Id, Niveau> = {};
  for (const { id } of visiteClient.niveaux) {
    const n = m.annotations?.niveaux?.[id];
    if (n) niveaux[id] = { id, nom: n.nom, altitude: n.altitude, hauteur: n.hauteur };
  }
  return { annotations: { niveaux, visiteClient }, donnees: [], points, ...(depot ? { retenus: pointsRetenus(garde, situant).map((p) => p.nom) } : {}) };
}

export type CopieDeConsultation = CopieSansPosition & { readonly pointsRetenus?: readonly string[] };

const textesDe = (v: unknown): string[] => (typeof v === "string" ? [v] : typeof v === "object" && v ? Object.values(v).flatMap(textesDe) : []);

/**
 * Copie envoyée par un lien, ou le motif du refus. `accordee` : le serveur a contrôlé que l'auteur peut montrer la position.
 * `depot` : copie rangée, qui garde de quoi refaire ce contrôle à chaque lecture (`projets` : ceux dont il dépend). `connus` : le lieu du dessin en degrés, quand
 * seul le serveur sait le calculer. Refaite sur elle-même, elle ne change pas.
 * `pointsRetenus`, au dépôt seulement : noms des points que l'auteur montrait et qui ne partent pas. Pour lui seul, jamais dans la copie.
 */
export function copieDeConsultation(brut: unknown, nom: string, { accordee, depot = false, projets, connus = [] }: { readonly accordee: boolean; readonly depot?: boolean; readonly projets?: readonly string[]; readonly connus?: ReglesCopie["connus"] }): CopieDeConsultation {
  const m = lireModelePlanche(brut);
  if (!m) return { ok: false, motif: "illisible" };
  const dossier = lireDossierConsultation(m);
  const position = accordee && dossier?.position === true;
  const rubriques = (dossier?.rubriques ?? []).filter((r) => r !== "ombres" || position);
  const nu = copieSansPosition(m, nom, { position, ombres: rubriques.includes("ombres"), texturesServies: true, connus });
  if (!nu.ok) return nu;
  let copie = nu.modele;
  const situant = texteDuSite(m, connus);
  const visite = rubriques.includes("visite") ? visiteDe(m, depot, position ? null : situant) : undefined;
  if (typeof visite === "string") return { ok: false, motif: visite };
  const ajouts: readonly (readonly [string, Rubrique])[] = [
    ...(rubriques.includes("surfaces") ? [["planche-c3-surfaces", surfacesDe(m, nu.modele.racine.faces)] as const] : []),
    ...(rubriques.includes("capacite") ? [["planche-c3-urbanisme", capaciteDe(m, nu.modele)] as const] : []),
    ...(visite ? [["", visite] as const] : []),
  ];
  for (const [extension, { annotations, donnees }] of ajouts) {
    const situe = position ? undefined : textesDe([annotations, donnees]).find(situant);
    if (situe !== undefined) return { ok: false, motif: "texte-coordonnees" };
    copie = { ...copie, annotations: { ...copie.annotations!, ...annotations, ...(annotations.niveaux ? { niveaux: { ...copie.annotations?.niveaux, ...annotations.niveaux } } : {}) } };
    for (const { cle, valeur } of donnees) {
      const lue = lireValeurDonnee(valeur);
      const r = lue && changerDonneesExtension(copie, extension, { genre: "projet" }, { cle, valeur: lue });
      if (!r || !r.ok) return { ok: false, motif: "illisible" };
      copie = r.valeur?.modele ?? copie;
    }
  }
  if (dossier) {
    const envoye: DossierConsultation = { revision: dossier.revision, rubriques, ...(position ? { position } : {}), ...(position && depot && dossier.planche ? { planche: dossier.planche, projets: projets ?? dossier.projets ?? [] } : {}) };
    const fige = figerDossierConsultation(copie, envoye);
    if (!fige) return { ok: false, motif: "illisible" };
    copie = fige;
  }
  // Posés en dernier : les opérations du modèle ne connaissent pas ces champs, propres à la copie d'un lien.
  if (visite) copie = { ...copie, annotations: { ...copie.annotations!, visiteClient: visite.annotations.visiteClient!, ...(visite.points?.length ? { pointsClient: visite.points } : {}) } };
  return { ...nu, modele: copie, ...(visite?.retenus?.length ? { pointsRetenus: visite.retenus } : {}) };
}
