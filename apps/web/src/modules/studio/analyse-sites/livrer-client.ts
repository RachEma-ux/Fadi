/**
 * ASP-L14e (Studio 05) : logique pure de l'onglet Livrer. Lecture défensive des réponses de l'API de publication et de
 * remise (`/studio05/api/studies/:id/…`), corps des demandes, messages de refus et export HTML d'une publication figée.
 *
 * Rien n'est inventé : une réponse mal formée est ignorée (liste) ou refusée (`null`), jamais complétée. Le rapport
 * affiché est celui que le serveur a relu sur son empreinte ; l'écran n'en recalcule rien.
 */
import { designeZoneGeoData, dessinForme, LIMITE_ZONE_NON_MONTREE, lireContourForme, SiteContextSchema, type CarteRecit, longueurEchelle, type ContourForme, type EtatForme } from "@parcours/domain-model";
import { FLECHE_NORD, LIBELLES_FORME } from "../../../components/FormeZoneEtude";
import { ApiError } from "../../../lib/api";
import { MESSAGES_ENVOI, MESSAGES_LIVRER as M, MESSAGES_MESURES_PUBLIEES as P } from "./messages";
import { MESSAGES_RECIT } from "./messages-recit";

export interface Rattachement {
  /** Projet nommé seulement si le compte le lit encore ; une étude peut être rattachée à un projet masqué. */
  readonly projet: string | null;
  readonly rattachee: boolean;
  readonly lecture: boolean;
  readonly ecriture: boolean;
  readonly diffusion: boolean;
  /** Code et nom du projet lisible, renvoyés par le serveur avec le rattachement (sans lire la liste des projets). */
  readonly nomme: { readonly code: string; readonly nom: string } | null;
}

export interface ProjetModifiable { readonly id: string; readonly code: string; readonly nom: string }

export interface PublicationListee { readonly id: string; readonly revision: number; readonly empreinte: string; readonly publieLe: string; readonly forme: EtatForme | null }

export type GenreCarte = keyof typeof MESSAGES_RECIT.titresDefaut;
/** Carte citée par le rapport ; un titre vide reste vide (ASP-L13c) et s'affiche par le libellé par défaut du genre. */
export interface CarteCitee { readonly id: string; readonly titre: string; readonly legende: string; readonly genre: GenreCarte }
const genreCarte = (g: unknown): g is GenreCarte => typeof g === "string" && Object.hasOwn(MESSAGES_RECIT.titresDefaut, g);
/** Titre affiché : celui de l'auteur, sinon le libellé par défaut du genre (jamais enregistré). */
export const titreAffiche = (c: CarteCitee) => c.titre || MESSAGES_RECIT.titresDefaut[c.genre];
/** Mesure figée d'une carte « résultat » (ASP-L16-7) ; `valeurs` à `null` si la mesure enregistrée était illisible. */
export interface MesurePubliee {
  readonly carte: string;
  readonly methode: string;
  readonly mesureLe: string;
  readonly valeurs: readonly { readonly libelle: string; readonly texte: string }[] | null;
  readonly limites: readonly string[];
  /** Période déclarée par la couche, ou « Non évaluée ». */
  readonly periode: string | null;
  readonly couvertureConnue: boolean;
  /** Identifiants, version et empreinte : seulement dans « Références techniques ». */
  readonly references: readonly string[];
}
export interface LimiteRapport { readonly code: string; readonly texte: string }

export interface RapportLu {
  readonly etudeRevision: number;
  readonly projet: string;
  readonly empreinte: string;
  readonly cadre: { readonly nom: string; readonly question: string; readonly territoire: string; readonly phase: string; readonly scenario: string };
  readonly sources: readonly { readonly id: string; readonly empreinte: string; readonly titre: string | null }[];
  readonly recit: readonly CarteCitee[];
  /** Mesures citées, par carte ; une carte « résultat » absente vient d'une publication figée sans ses valeurs. */
  readonly mesures: readonly MesurePubliee[];
  readonly obligatoires: readonly LimiteRapport[];
  readonly declarees: readonly string[];
  readonly conclusion: string | null;
  /** Zone d'étude figée (nom, surface au m²) ; absente sans zone d'étude GeoData. */
  readonly zoneEtude: ZoneEtudeLue | null;
}

export interface ZoneEtudeLue { readonly nom: string; readonly surfaceM2: number | null }
const lireZoneEtude = (v: unknown): ZoneEtudeLue | null | undefined => v === undefined ? null
  : objet(v) && texte(v.nom) && (v.surfaceM2 === null || (typeof v.surfaceM2 === "number" && Number.isSafeInteger(v.surfaceM2) && v.surfaceM2 >= 0))
    ? { nom: v.nom, surfaceM2: v.surfaceM2 as number | null } : undefined;

/** Ligne affichée de la zone d'étude : nom et surface (nombre en LOCALE), jamais sa forme ni sa position. */
/** Surface d'interface, écrite à la française (le traducteur la convertit) : règle du coordinateur, 22.12.2026. */
export const surfaceZoneEtude = (z: ZoneEtudeLue) => z.surfaceM2 === null
  ? M.surfaceNonEvaluee : M.surfaceM2.replace("{0}", z.surfaceM2.toLocaleString("fr-FR"));
/** Texte du document exporté (non traduit) : nom et surface dans la langue du document. */
export const texteZoneEtude = (z: ZoneEtudeLue, locale: string) => (z.surfaceM2 === null
  ? M.zoneEtudeNonEvaluee.replace("{0}", z.nom) : M.zoneEtude.replace("{0}", z.nom).replace("{1}", z.surfaceM2.toLocaleString(locale)));

export interface PublicationLue {
  readonly id: string;
  readonly publieLe: string;
  readonly situation: "a-jour" | "revision-posterieure";
  readonly rapport: RapportLu;
  /** E90 : contour montré par l'auteur, rangé à part du rapport figé ; `null` s'il ne l'est pas ou s'il est retiré. */
  readonly forme: ContourForme | null;
}

export type EtatTransmission = "non-validee" | "approuvee" | "retiree";
export interface Transmission {
  readonly id: string;
  readonly decision: string;
  readonly etat: EtatTransmission;
  readonly creeLe: string;
  readonly decideLe: string | null;
  readonly motif: string | null;
}

const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const texte = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const chaine = (v: unknown): v is string => typeof v === "string";
const entier = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const identifiant = (v: unknown): v is string => typeof v === "string" && /^[1-9]\d{0,17}$/.test(v);
const empreinte = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);

export function lireRattachement(v: unknown): Rattachement | null {
  if (!objet(v) || !(v.projet === null || texte(v.projet))) return null;
  if (typeof v.lecture !== "boolean" || typeof v.ecriture !== "boolean" || typeof v.diffusion !== "boolean") return null;
  const rattachee = v.rattachee === true || v.projet !== null;
  const nomme = v.projet !== null && texte(v.projetCode) && chaine(v.projetNom) ? { code: v.projetCode, nom: v.projetNom } : null;
  return { projet: v.projet, rattachee, lecture: v.lecture, ecriture: v.ecriture, diffusion: v.diffusion, nomme };
}

/** Projets que le compte peut modifier (GET /projects) : seuls le propriétaire et l'éditeur rattachent une étude. */
export function projetsModifiables(v: unknown): ProjetModifiable[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((p: unknown) => objet(p) && texte(p.id) && chaine(p.code) && chaine(p.name)
    && (p.role === "proprietaire" || p.role === "editeur") ? [{ id: p.id, code: p.code, nom: p.name }] : []);
}

/** Projet à l'écran : son nom, puis son code entre parenthèses (consigne du 22.12.2026). */
export const projetAffiche = (p: Pick<ProjetModifiable, "code" | "nom">) =>
  p.nom && p.code ? `${p.nom} (${p.code})` : p.nom || p.code;

export function lirePublications(v: unknown): { revisionCourante: number | null; publications: PublicationListee[] } {
  if (!objet(v)) return { revisionCourante: null, publications: [] };
  const liste = Array.isArray(v.publications) ? v.publications : [];
  return {
    revisionCourante: entier(v.revisionCourante) ? v.revisionCourante : null,
    publications: liste.flatMap((p: unknown) => objet(p) && identifiant(p.id) && entier(p.revision) && empreinte(p.empreinte) && texte(p.publieLe)
      ? [{ id: p.id, revision: p.revision, empreinte: p.empreinte, publieLe: p.publieLe, forme: lireEtatForme(p.forme) }] : []),
  };
}

function lireRecit(v: unknown): CarteCitee[] | null {
  if (!Array.isArray(v)) return null;
  const cartes = v.map((c: unknown) => objet(c) && texte(c.id) && chaine(c.titre) && chaine(c.legende) && objet(c.reference) && genreCarte(c.reference.genre)
    ? { id: c.id, titre: c.titre, legende: c.legende, genre: c.reference.genre } : null);
  return cartes.every((c) => c !== null) ? cartes as CarteCitee[] : null;
}

const revisionLue = (v: unknown): v is { id: string; revision: string } => objet(v) && texte(v.id) && texte(v.revision);
export const majuscule = (t: string) => t.charAt(0).toLocaleUpperCase("fr-FR") + t.slice(1);

/** Mesures figées : absentes d'une publication antérieure (liste vide), refusées (`null`) si l'une est mal formée. */
function lireMesures(v: unknown): MesurePubliee[] | null {
  if (v === undefined) return [];
  if (!Array.isArray(v)) return null;
  const T = P;
  const mesures = v.map((m: unknown): MesurePubliee | null => {
    if (!objet(m) || !texte(m.carte) || !revisionLue(m.resultat) || !revisionLue(m.methode) || !texte(m.mesureLe) || Number.isNaN(Date.parse(m.mesureLe))
      || !(m.projection === null || texte(m.projection)) || !Array.isArray(m.sources) || !m.sources.every(revisionLue)
      || !Array.isArray(m.limites) || !m.limites.every(texte) || !(m.valeurs === null || Array.isArray(m.valeurs))
      || m.perimetre !== "zone-etude" || !(m.periode === null || texte(m.periode)) || !(m.couverture === null || typeof m.couverture === "number")) return null;
    const valeurs = m.valeurs?.map((x: unknown) => objet(x) && texte(x.grandeur) && typeof x.valeur === "number" && Number.isFinite(x.valeur) && texte(x.unite)
      ? {
        libelle: Object.hasOwn(T.grandeurs, x.grandeur) ? T.grandeurs[x.grandeur as keyof typeof T.grandeurs] : x.grandeur,
        // Écrit à la française ; le traducteur de l'interface convertit le nombre avec sa phrase.
        // Une surface s'arrondit au mètre carré, comme celle de la zone d'étude du même dossier ; jamais « 0 » si elle n'est pas nulle.
        texte: x.unite === "m2" && x.valeur > 0 && x.valeur < 0.5 ? T.moinsDeUnM2
          : (Object.hasOwn(T.unites, x.unite) ? T.unites[x.unite as keyof typeof T.unites] : "{0} " + x.unite)
            .replace("{0}", x.valeur.toLocaleString("fr-FR", { maximumFractionDigits: x.unite === "m2" ? 0 : 2 })),
      } : null) ?? null;
    if (valeurs?.some((x) => x === null)) return null;
    const methode = m.methode.id + "/" + m.methode.revision;
    return {
      carte: m.carte, mesureLe: m.mesureLe, valeurs: valeurs as MesurePubliee["valeurs"],
      methode: Object.hasOwn(T.methodes, methode) ? T.methodes[methode as keyof typeof T.methodes] : methode,
      limites: m.limites.map(majuscule), periode: m.periode, couvertureConnue: m.couverture !== null,
      references: [m.resultat.id + " / " + m.resultat.revision, methode + (m.projection ? " / " + m.projection : ""), ...m.sources.map((x) => x.id + " / " + x.revision)],
    };
  });
  return mesures.every((m) => m !== null) ? mesures as MesurePubliee[] : null;
}

/** Limites des méthodes citées, sans répétition, puis la couverture inconnue d'une couche. La couche est nommée dans « Sources ». */
export const limitesDesMesures = (r: Pick<RapportLu, "mesures">) => r.mesures.length === 0 ? []
  : [...new Set(r.mesures.flatMap((m) => m.limites)), ...(r.mesures.some((m) => !m.couvertureConnue) ? [P.couvertureInconnue] : [])];
/** Phrase « Non évalué : motif » d'une carte « résultat » sans valeurs ; `null` si ses valeurs sont figées. */
export const mesureNonEvaluee = (m: MesurePubliee | undefined) => !m ? P.nonFigee : m.valeurs === null ? P.illisible : null;
export const dateMesure = (iso: string) => new Date(iso).toLocaleString("fr-CH", { timeZone: "Europe/Zurich", dateStyle: "short", timeStyle: "short" });

/** Rapport d'une publication figée, telle que le serveur la sert ; `null` s'il n'est pas complet. */
export function lireRapport(p: unknown): RapportLu | null {
  if (!objet(p) || !entier(p.etudeRevision) || !texte(p.projet) || !empreinte(p.empreinte) || !objet(p.rapport)) return null;
  const r = p.rapport;
  const c = r.cadre;
  if (!objet(c) || ![c.nom, c.question, c.territoire, c.phase, c.scenario].every(chaine)) return null;
  if (!Array.isArray(r.sources) || !objet(r.limites) || !Array.isArray(r.limites.obligatoires) || !Array.isArray(r.limites.declarees)) return null;
  const sources = r.sources.map((s: unknown) => objet(s) && texte(s.id) && texte(s.empreinte) && (s.titre === null || chaine(s.titre))
    ? { id: s.id, empreinte: s.empreinte, titre: s.titre as string | null } : null);
  const obligatoires = r.limites.obligatoires.map((l: unknown) => objet(l) && texte(l.code) && texte(l.texte) ? { code: l.code, texte: l.texte } : null);
  const declarees = r.limites.declarees.filter(chaine);
  const recit = lireRecit(r.recit);
  const mesures = lireMesures(r.resultats);
  const zoneEtude = lireZoneEtude(r.zoneEtude);
  if (zoneEtude === undefined) return null;
  if (sources.some((s) => s === null) || obligatoires.some((l) => l === null) || declarees.length !== r.limites.declarees.length
    || recit === null || mesures === null || !(r.conclusion === null || texte(r.conclusion))) return null;
  // E66 : une publication qui désigne une zone sans figer son nom ni sa surface le dit, à l'écran comme dans le document.
  const contexte = SiteContextSchema.safeParse(r.contexteSite);
  if (!zoneEtude && !obligatoires.some((l) => l?.code === LIMITE_ZONE_NON_MONTREE.code)
    && designeZoneGeoData({ contexteSite: contexte.success ? contexte.data : null, recit: r.recit as CarteRecit[] })) obligatoires.push({ ...LIMITE_ZONE_NON_MONTREE });
  return {
    etudeRevision: p.etudeRevision, projet: p.projet, empreinte: p.empreinte,
    cadre: { nom: c.nom as string, question: c.question as string, territoire: c.territoire as string, phase: c.phase as string, scenario: c.scenario as string },
    sources: sources as RapportLu["sources"], recit, mesures, obligatoires: obligatoires as LimiteRapport[], declarees, conclusion: r.conclusion as string | null,
    zoneEtude,
  };
}

/** Publication figée relue par le serveur ; `null` si la réponse ne porte pas un rapport complet. */
export function lirePublication(v: unknown): PublicationLue | null {
  if (!objet(v) || !identifiant(v.id) || !texte(v.publieLe) || (v.situation !== "a-jour" && v.situation !== "revision-posterieure")) return null;
  const rapport = lireRapport(v.publication);
  return rapport ? { id: v.id, publieLe: v.publieLe, situation: v.situation, rapport, forme: lireContourForme(v.forme) } : null;
}

/** E90 : état de la forme d'une publication ; `null` si l'auteur ne l'a pas montrée, ou si l'état ne se lit pas. */
const lireEtatForme = (v: unknown): EtatForme | null => !objet(v) ? null : v.etat === "montree" ? { etat: "montree" }
  : v.etat === "retiree" && texte(v.retireeLe) ? { etat: "retiree", retireeLe: v.retireeLe } : null;
export const dateForme = (iso: string) => new Date(iso).toLocaleDateString("fr-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric" });

const ETATS: readonly EtatTransmission[] = ["non-validee", "approuvee", "retiree"];
export function lireTransmissions(v: unknown): Transmission[] {
  const liste = objet(v) && Array.isArray(v.transmissions) ? v.transmissions : [];
  return liste.flatMap((t: unknown) => objet(t) && identifiant(t.id) && texte(t.decision) && ETATS.includes(t.etat as EtatTransmission) && texte(t.creeLe)
    ? [{ id: t.id, decision: t.decision, etat: t.etat as EtatTransmission, creeLe: t.creeLe,
      decideLe: texte(t.decideLe) ? t.decideLe : null, motif: texte(t.motif) ? t.motif : null }] : []);
}

export type Suspension = "source_reference_unavailable" | "recit_reference_unavailable";
/** Motif pour lequel une remise en cours n'est plus servie ; `null` si elle l'est, ou si le serveur ne le dit pas. */
export function lireSuspension(v: unknown): Suspension | null {
  const s = objet(v) ? v.suspendue : null;
  return s === "source_reference_unavailable" || s === "recit_reference_unavailable" ? s : null;
}

/** Refus de servir une publication (source retirée, projet fermé, session close). « Trop de demandes » n'en est pas un. */
export const plusServie = (e: unknown): boolean => e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429;

/** La remise qui compte : la plus récente (le serveur les sert de la plus récente à la plus ancienne). */
export const remiseCourante = (t: readonly Transmission[]): Transmission | null => t[0] ?? null;

export const LIMITE_TEXTE = 2000;
export const LIMITES_MAX = 20;

/** Corps de POST /publications ; `null` si la rédaction dépasse ce que le serveur accepte. */
export function corpsPublication(revision: number, conclusion: string, limites: readonly string[], requestId: string, forme = false) {
  const c = conclusion.trim();
  const l = limites.map((x) => x.trim()).filter(Boolean);
  if (c.length > LIMITE_TEXTE || l.length > LIMITES_MAX || l.some((x) => x.length > LIMITE_TEXTE)) return null;
  return { requestId, revision, conclusion: c === "" ? null : c, limites: l, forme };
}

/** Message d'un refus du serveur (code de l'API) ; un code inconnu reste générique, sans rien supposer. */
export function messageRefus(code: string): string {
  const messages: Record<string, string> = {
    study_not_attached: M.refusNonRattachee,
    project_not_accessible: M.refusProjet,
    attachment_immutable: M.refusRattachementFige,
    source_reference_unavailable: M.refusSource,
    recit_reference_unavailable: M.refusRecit,
    zone_non_publiable: M.refusZone,
    forme_indisponible: M.refusForme,
    invalid_stored_configuration: M.refusConfiguration,
    publish_not_allowed: M.refusDiffusion,
    transmission_pending: M.refusRemiseVivante,
    conclusion_absente: M.refusConclusion,
    "conclusion-absente": M.refusConclusion,
    request_conflict: M.refusDemande,
    destination_not_accessible: MESSAGES_ENVOI.destinationPerdue,
    export_not_allowed: MESSAGES_ENVOI.refusExport,
    no_measure: MESSAGES_ENVOI.sansMesure,
  };
  return messages[code] ?? M.refusGenerique;
}

/** Aperçu de publication d'une révision (lu avant l'envoi) ; `null` si la réponse est mal formée. */
export type ApercuPublication = { readonly publiable: true; readonly zoneEtude: ZoneEtudeLue | null; readonly forme: ContourForme | null }
  | { readonly publiable: false; readonly motif: string };
export function lireApercuPublication(v: unknown): ApercuPublication | null {
  if (!objet(v) || typeof v.publiable !== "boolean") return null;
  if (v.publiable) {
    const zoneEtude = lireZoneEtude(v.zoneEtude);
    return zoneEtude === undefined ? null : { publiable: true, zoneEtude, forme: lireContourForme(v.forme) };
  }
  return texte(v.motif) ? { publiable: false, motif: v.motif } : null;
}

/** Carte du récit refusée (422 recit_reference_unavailable) ; `phrase` dit pourquoi une mesure ne se publie pas, `couche` nomme la couche mesurée. */
export interface CarteRefusee { readonly carte: string; readonly motif: string; readonly phrase?: string; readonly couche?: string }
export function cartesRefusees(corps: unknown): CarteRefusee[] {
  const liste = objet(corps) && Array.isArray(corps.cartes) ? corps.cartes : [];
  return liste.flatMap((c: unknown) => objet(c) && texte(c.carte) && texte(c.motif) ? [{
    carte: c.carte, motif: c.motif,
    ...(c.genre === "resultat" && Object.hasOwn(P.refus, c.motif) ? { phrase: P.refus[c.motif as keyof typeof P.refus] } : {}),
    ...(texte(c.couche) ? { couche: c.couche } : {}),
  }] : []);
}

const ECHAPPEMENTS: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const echapper = (s: string) => s.replace(/[&<>"']/g, (c) => ECHAPPEMENTS[c]!);

/** Valeurs d'une mesure dans le document exporté, ou « Non évalué : motif ». */
function mesureHtml(m: MesurePubliee | undefined): string {
  const absente = mesureNonEvaluee(m);
  const ligne = (nom: string, valeur: string) => `<dt>${echapper(nom)}</dt><dd>${echapper(valeur)}</dd>`;
  return `<dl>${absente !== null ? ligne(P.valeur, absente) : m!.valeurs!.map((v) => ligne(v.libelle, v.texte)).join("")}${
    m ? ligne(P.perimetre, P.zoneEtude) + ligne(P.periode, m.periode ?? P.periodeNonEvaluee) + ligne(P.methode, m.methode) + ligne(P.date, dateMesure(m.mesureLe)) : ""}</dl>`;
}

/** Forme de la zone d'étude dans le document exporté (E90) : le même dessin qu'à l'écran, sans ressource externe. */
function formeHtml(contour: ContourForme | null): string {
  const d = contour && dessinForme(contour);
  if (!d) return "";
  const echelle = d.echelle ? `<span style="inline-size:${d.echelle.part * 100}%"><i></i>${echapper(longueurEchelle(d.echelle.metres))}</span>` : "";
  return `<figure><svg viewBox="0 0 ${d.largeur} ${d.hauteur}" role="img" aria-label="${echapper(LIBELLES_FORME.forme)}"><path d="${d.trace}" fill="currentColor" fill-opacity=".1" fill-rule="evenodd" stroke="currentColor" stroke-width="2.5"/></svg>
<figcaption>${echelle}<b><svg width="12" height="18" viewBox="0 0 12 18" aria-hidden="true"><path d="${FLECHE_NORD}" fill="currentColor"/></svg> ${echapper(LIBELLES_FORME.nord)}</b></figcaption></figure>`;
}

/**
 * Export HTML autonome d'une publication figée : aucune ressource externe, aucun script. Le texte est échappé ; le
 * fichier reste sur l'appareil et n'est pas une remise (la mention le dit).
 */
/** Document HTML exporté : écrit en français, nombres compris, quelle que soit la langue de l'interface (relecture du 22.12.2026). */
export function htmlPublication(p: PublicationLue, projet: string): string {
  const r = p.rapport;
  const e = echapper;
  // Liste vide : la phrase s'accorde avec la rubrique (« Aucune source retenue. », récit « Aucun. », limites « Aucune. »).
  const liste = (items: readonly string[], vide: string = M.aucune) =>
    items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>` : `<p>${e(vide)}</p>`;
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>${e(r.cadre.nom || M.sansTitre)}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#1a1a1a;overflow-wrap:anywhere}h2{font-size:.8rem;letter-spacing:.08em;text-transform:uppercase;margin-top:1.6rem}code{font-size:.85em}small{color:#555}dl{display:grid;grid-template-columns:auto 1fr;gap:.1rem .8rem;margin:.3rem 0 .6rem}dd{margin:0}figure{margin:.5rem 0 .75rem;border:1px solid;border-radius:8px;padding:.75rem;max-width:26rem;break-inside:avoid}figure>svg{display:block;width:100%}figcaption{display:flex;justify-content:space-between;align-items:end;font-size:.85rem}figcaption span{white-space:nowrap}figcaption i{display:block;border:solid;border-width:0 1px 1px;height:6px;margin-bottom:2px}figcaption b{font-weight:400;margin-left:auto}@media(max-width:540px){dl{grid-template-columns:1fr}dd{margin-bottom:.4rem}}</style>
</head><body>
<p><small>STUDIO 05 · ${e(M.publicationRevision)} ${r.etudeRevision} · ${e(M.figee)}</small></p>
<h1>${e(r.cadre.nom || M.sansTitre)}</h1>
<p>${e(r.cadre.question)}</p>
<p>${e([r.cadre.territoire, r.cadre.phase, r.cadre.scenario].filter(Boolean).join(" · "))}</p>
${r.zoneEtude ? `<p>${e(texteZoneEtude(r.zoneEtude, "fr-FR"))}</p>${formeHtml(p.forme)}` : ""}
<p><small>${e(M.projet)} ${e(projet)} · ${e(M.empreinte)} <code>${e(r.empreinte)}</code></small></p>
<h2>${e(M.sources)}</h2>
${liste(r.sources.map((s) => `${s.titre ? e(s.titre) + " · " : ""}<code>${e(s.id)} / ${e(s.empreinte)}</code>`), M.aucuneSourceRetenue)}
<h2>${e(M.recit)}</h2>
${liste(r.recit.map((c) => `<strong>${e(titreAffiche(c))}</strong>${c.legende ? " · " + e(c.legende) : ""}${c.genre === "resultat" ? mesureHtml(r.mesures.find((m) => m.carte === c.id)) : ""}`), M.aucun)}
<h2>${e(M.limites)}</h2>
${liste([...r.obligatoires.map((l) => l.texte), ...limitesDesMesures(r), ...r.declarees].map(e))}
${r.mesures.length ? `<h2>${e(P.references)}</h2>\n${liste(r.mesures.flatMap((m) => m.references).map((x) => `<code>${e(x)}</code>`))}\n` : ""}<h2>${e(M.conclusion)}</h2>
<p>${e(r.conclusion ?? M.aucune)}</p>
<h2>${e(M.statuts)}</h2>
<p>${e(M.statutsTexte)}</p>
<p><small>${e(M.exportPasRemise)}</small></p>
</body></html>
`;
}
