/**
 * Dessiner à plusieurs (cas 4, lot C1, étape 6, D1-F19-034 ; option 11a accordée le 29 novembre 2026 ; maquettes
 * `cas-4/maquettes/c1-etape-6a-a-plusieurs.png` et `c1-etape-6b-session.png`) — côté navigateur. Seul appelant de
 * `/projects/:id/sessions-dessin` et du canal `/temps-reel-dessin`.
 *
 * - **Durable** : chaque opération terminée part au serveur (`POST …/operations`), une à la fois, dans l'ordre où elle a
 *   été faite ; le serveur la reporte après celles arrivées entre-temps ou la refuse (conflit) ; ce qui est enregistré
 *   est relu (`GET …?depuis=`) et devient le dessin de tous. Une opération faite pendant qu'une autre est en route est
 *   reportée ici sur ce que le serveur a enregistré (même règle que le serveur, `reporterOperation`) avant de partir.
 *   Rien n'est fusionné en silence : un refus est annoncé et le dessin revient à celui du serveur.
 * - **Éphémère** : curseur nommé, inférence visée, saisie de Mesures et tracé en cours, regroupés (dix envois par
 *   seconde au plus, la dernière valeur seulement), jamais enregistrés.
 *
 * Indépendant de React et de la vue ; la prise WebSocket, `fetch` et les minuteries sont injectables (tests).
 */
import { signalDuCompte } from "../../../lib/envois-du-compte";
import { corpsJson } from "./corps-compresse";
import { appliquerDeltaPlanche, differencePlanche, estDeltaPlanche, lireModelePlanche, modelePartage, positionPartagee, type PositionAnnoncee, entreesTouchees, lireQualiteAltitude, MAX_OPERATIONS_SESSION_DESSIN, modifierAnnotations, operationsAnnulees, renumeroterModele, reporterOperation, suivreSiteImporte, modeleVide, rendreReserve, tracesDe, EN_TETE_TRACES, type DeltaPlanche, type GenreReservation, type Modele, type QualiteAltitude, type ReservationSession } from "@parcours/sandbox-planche-model";

export type DroitDessin = "dessine" | "lecture";

export interface FicheSessionDessin {
  readonly id: string;
  readonly plancheId: string;
  readonly nom: string;
  readonly hoteId: string;
  readonly seq: number;
  readonly statut: "ouverte" | "close";
}

export interface ParticipantDessin {
  readonly userId: string;
  readonly nom: string;
  readonly droit: DroitDessin;
  readonly hote: boolean;
  readonly connecte?: boolean;
}

export interface OperationSession {
  readonly seq: number;
  readonly auteurId: string;
  readonly auteur: string;
  readonly libelle: string;
  readonly delta: DeltaPlanche;
  readonly annule: number | null;
  /** Date d'enregistrement (ISO), donnée par le serveur ; lue par l'historique d'un objet (F19, lot 2). */
  readonly creeLe?: string;
}

/** ±0,00 de l'hôte à l'ouverture, figé pour la session : altitude (`null` = non évaluée), système vertical, statut. */
export interface ZeroSession extends QualiteAltitude {
  readonly altitude: number | null;
}

/** ±0,00 lu d'une session ; `null` = non transmis (session plus ancienne) ou illisible, jamais 0. */
export function lireZeroSession(v: unknown): ZeroSession | null {
  if (typeof v !== "object" || v === null) return null;
  const { altitude } = v as Record<string, unknown>;
  if (altitude !== null && !(typeof altitude === "number" && Number.isFinite(altitude))) return null;
  const { systemeVertical, statut } = v as Record<string, unknown>;
  const qualite = altitude === null ? null : lireQualiteAltitude({ systemeVertical, statut });
  return { altitude, systemeVertical: qualite?.systemeVertical ?? "", statut: qualite?.statut ?? null };
}

/** Motif de la lecture seule du ±0,00 : même valeur pour tous, non évaluée à l'ouverture, ou non transmise. */
export const cleZeroSession = (z: ZeroSession | null, invite: boolean) =>
  z === null ? "planche.l5.zero.session.non-transmis" as const : z.altitude === null ? "planche.l5.zero.session.non-evalue" as const : invite ? "planche.l5.zero.session.invite" as const : "planche.l5.zero.session" as const;

/** Invité : dans la session sans en être l'hôte ; un compte pas encore connu n'est pas pris pour l'hôte. */
export const estInvite = (s: Pick<SessionEnCours, "moi" | "session"> | null): boolean => s !== null && s.moi !== s.session.hoteId;

/** ±0,00 envoyé à l'ouverture : sans altitude, ni système ni statut (un ancien index peut en garder un seul). */
export const zeroAEnvoyer = (altitude: number | null, qualite: { readonly systemeVertical: string; readonly statut: ZeroSession["statut"] } | null | undefined): ZeroSession =>
  altitude === null ? { altitude, systemeVertical: "", statut: null } : { altitude, systemeVertical: qualite?.systemeVertical ?? "", statut: qualite?.statut ?? null };

/** En session, le ±0,00 est figé : une opération (import IFC, fiche de calage) ne pose pas un autre système vertical au point de base. */
export function systemeVerticalFige(avant: Modele, apres: Modele): { readonly modele: Modele; readonly ecarte: boolean } {
  const fige = avant.annotations?.reglages?.pointDeBase?.systemeVertical ?? "";
  const point = apres.annotations?.reglages?.pointDeBase;
  if (!point || (point.systemeVertical ?? "") === fige) return { modele: apres, ecarte: false };
  const { systemeVertical: _ecarte, ...reste } = point;
  return { ecarte: true, modele: modifierAnnotations(apres, (a) => { a.reglages = { ...a.reglages!, pointDeBase: { ...reste, ...(fige ? { systemeVertical: fige } : {}) } }; }).modele };
}

/** Session où l'on est (état d'interface de la Planche). */
export interface SessionEnCours {
  readonly projet: ProjetDessin;
  readonly session: FicheSessionDessin;
  readonly participants: readonly (ParticipantDessin & { readonly connecte: boolean })[];
  /** Son propre compte, rendu à l'entrée puis confirmé par le canal ; `null` avec un serveur plus ancien, avant le canal. */
  readonly moi: string | null;
  readonly droit: DroitDessin;
  readonly canal: EtatCanal;
  readonly membres: readonly MembreProjet[] | null;
  /** Planche de ce navigateur qui suit la session : en ouvrir une autre quitte la session. */
  readonly plancheLocale: string;
  /** ±0,00 transmis à l'ouverture ; `null` = non transmis. */
  readonly zero: ZeroSession | null;
}

export interface ProjetDessin { readonly id: string; readonly nom: string; readonly ecrit: boolean }
export interface MembreProjet { readonly userId: string; readonly email: string; readonly ecrit: boolean }

// --- Couleurs des participants -------------------------------------------------------------------------------------

/** Couleurs des autres participants, dans l'ordre d'arrivée (lisibles sur le fond clair de la vue). */
export const COULEURS_PARTICIPANTS: readonly string[] = Object.freeze([
  "rgb(37, 99, 235)",
  "rgb(194, 65, 12)",
  "rgb(126, 34, 206)",
  "rgb(4, 120, 87)",
  "rgb(190, 24, 93)",
  "rgb(161, 98, 7)",
  "rgb(14, 116, 144)",
  "rgb(71, 85, 105)",
]);

/** Couleur de chaque participant : stable pour la session (ordre de la liste du serveur), la sienne exclue. */
export function couleursParticipants(participants: readonly { readonly userId: string }[], moi: string | null): ReadonlyMap<string, string> {
  const m = new Map<string, string>();
  let i = 0;
  for (const p of participants) {
    if (p.userId === moi) continue;
    m.set(p.userId, COULEURS_PARTICIPANTS[i % COULEURS_PARTICIPANTS.length]!);
    i++;
  }
  return m;
}

// --- Annuler / rétablir : chacun les siennes ------------------------------------------------------------------------

/** Opérations annulées (une annulation annulée rétablit) : même règle que le serveur. */
const annulees = (ops: readonly OperationSession[]) => operationsAnnulees(ops);

/** La dernière de SES opérations encore en vigueur (jamais celle d'un autre) ; `null` s'il n'y en a pas. */
export function operationAAnnulerSession(ops: readonly OperationSession[], moi: string): OperationSession | null {
  const a = annulees(ops);
  for (let i = ops.length - 1; i >= 0; i--) {
    const o = ops[i]!;
    if (o.auteurId !== moi || a.has(o.seq)) continue;
    if (o.annule !== null) {
      // Une annulation en vigueur est le « rétablir » possible ; on remonte à l'opération précédente en vigueur.
      continue;
    }
    return o;
  }
  return null;
}

/**
 * La dernière de SES annulations encore en vigueur, si aucune opération nouvelle de sa part ne l'a suivie (comme
 * l'historique local : une opération nouvelle efface ce qu'on pouvait rétablir).
 */
export function operationARetablirSession(ops: readonly OperationSession[], moi: string): OperationSession | null {
  const a = annulees(ops);
  const parSeq = new Map(ops.map((o) => [o.seq, o]));
  for (let i = ops.length - 1; i >= 0; i--) {
    const o = ops[i]!;
    if (o.auteurId !== moi || a.has(o.seq)) continue;
    if (o.annule === null) return null;
    // Un rétablissement (annulation d'une annulation) est passé : on remonte à l'annulation précédente.
    if (parSeq.get(o.annule)?.annule !== null) continue;
    return o;
  }
  return null;
}

// --- Appels au serveur ----------------------------------------------------------------------------------------------

export type Appel = (adresse: string, init?: RequestInit) => Promise<Response>;
const appelParDefaut: Appel = (a, i) => fetch(a, { credentials: "include", ...i });

/** (F19, lot 4) Réservation d'une session, avec le nom de son auteur. */
export interface ReservationVue extends ReservationSession {
  readonly auteur: string;
}

export type Refus = { readonly genre: "refus"; readonly status: number; readonly code: string; readonly message: string; readonly entrees?: readonly string[]; readonly reservation?: ReservationVue } | { readonly genre: "hors-ligne" };
export type Issue<T> = { readonly genre: "ok"; readonly valeur: T } | Refus;

type PropositionSession = { planche: string; id: string; empreinte: string; resultatScript?: string };
type RequeteOperation = { baseSeq: number; delta: DeltaPlanche; libelle: string; requestId: string; annule?: number; propositionAgent?: PropositionSession };
type AccuseOperation = { seq: number; delta: DeltaPlanche; rejoue: boolean };
type IssueOperation = Issue<AccuseOperation> | { readonly genre: "incertain" };

/** (F19, lot 4) Réservation lue d'une réponse ; `null` si mal formée. */
export function lireReservation(v: unknown): ReservationVue | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  return (o["genre"] === "objet" || o["genre"] === "balise") && typeof o["cible"] === "string" && typeof o["auteurId"] === "string" && typeof o["depuis"] === "string"
    ? { genre: o["genre"], cible: o["cible"], auteurId: o["auteurId"], auteur: typeof o["auteur"] === "string" ? o["auteur"] : "", depuis: o["depuis"] }
    : null;
}
export const lireReservations = (v: unknown): ReservationVue[] => (Array.isArray(v) ? v.map(lireReservation).filter((x): x is ReservationVue => x !== null) : []);

async function json<T>(appel: Appel, adresse: string, init?: RequestInit): Promise<Issue<T>> {
  let r: Response;
  try {
    r = await appel(adresse, { ...init, headers: { ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}), [EN_TETE_TRACES]: "1", ...(init?.headers ?? {}) } });
  } catch {
    return { genre: "hors-ligne" };
  }
  const corps = (r.status === 204 ? {} : await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) return { genre: "refus", status: r.status, code: typeof corps["error"] === "string" ? corps["error"] : "refus", message: typeof corps["message"] === "string" ? corps["message"] : "", ...(Array.isArray(corps["entrees"]) ? { entrees: corps["entrees"] as string[] } : {}), ...(lireReservation(corps["reservation"]) ? { reservation: lireReservation(corps["reservation"])! } : {}) };
  return { genre: "ok", valeur: corps as T };
}

const adresseSessions = (projet: string) => `/projects/${encodeURIComponent(projet)}/sessions-dessin`;
const adresseSession = (projet: string, id: string) => `${adresseSessions(projet)}/${encodeURIComponent(id)}`;

export class ApiSessionsDessin {
  constructor(private readonly appel: Appel = appelParDefaut) {}

  /** Projets du compte où l'on peut suivre une session (jamais un accès de support). */
  async projets(): Promise<Issue<readonly ProjetDessin[]>> {
    const r = await json<unknown>(this.appel, "/projects");
    if (r.genre !== "ok") return r;
    const liste = Array.isArray(r.valeur) ? (r.valeur as Record<string, unknown>[]) : [];
    return {
      genre: "ok",
      valeur: liste
        .filter((p) => typeof p["id"] === "string" && p["role"] !== "support")
        .map((p) => ({ id: p["id"] as string, nom: [p["code"], p["name"]].filter((x) => typeof x === "string" && x).join(" · "), ecrit: p["role"] === "proprietaire" || p["role"] === "editeur" })),
    };
  }

  /** Membres du projet, à inviter (le propriétaire compris). */
  async membres(projet: string): Promise<Issue<readonly MembreProjet[]>> {
    const r = await json<{ owner?: { userId: string; email: string | null }; members?: { userId: string; email: string; role: string; accessExpired?: boolean }[] }>(this.appel, `/projects/${encodeURIComponent(projet)}/members`);
    if (r.genre !== "ok") return r;
    const proprietaire = r.valeur.owner ? [{ userId: r.valeur.owner.userId, email: r.valeur.owner.email ?? "", ecrit: true }] : [];
    const membres = (r.valeur.members ?? []).filter((m) => !m.accessExpired).map((m) => ({ userId: m.userId, email: m.email, ecrit: m.role === "editeur" }));
    return { genre: "ok", valeur: [...proprietaire, ...membres] };
  }

  async sessions(projet: string): Promise<Issue<{ readonly actif: boolean; readonly sessions: readonly FicheSessionDessin[] }>> {
    const r = await json<{ actif?: boolean; sessions?: FicheSessionDessin[] }>(this.appel, adresseSessions(projet));
    if (r.genre !== "ok") return r;
    return { genre: "ok", valeur: { actif: r.valeur.actif !== false, sessions: r.valeur.sessions ?? [] } };
  }

  async ouvrir(projet: string, c: { plancheId: string; nom: string; modele: Modele; requestId: string; zero: ZeroSession }) {
    // Relevé avant la compression : la session s'ouvre pour le compte qui l'a demandée.
    const signal = signalDuCompte();
    // L'annonce que l'hôte a sous les yeux part avec le dessin : sans elle, le serveur ne garde aucune position.
    const position = positionPartagee(c.modele);
    return json<{ session: FicheSessionDessin; participants: ParticipantDessin[] }>(this.appel, adresseSessions(projet), { method: "POST", ...(await corpsJson(JSON.stringify({ ...c, modele: modelePartage(c.modele, position), position }))), signal });
  }

  async lire(projet: string, id: string, depuis?: number) {
    const r = await json<{ session: FicheSessionDessin; participants: ParticipantDessin[]; droit: DroitDessin; moi?: string; modeleBase?: unknown; zero?: unknown; position?: unknown; operations: OperationSession[]; reservations?: unknown }>(
      this.appel, `${adresseSession(projet, id)}${depuis !== undefined ? `?depuis=${depuis}` : ""}`);
    // Les en-têtes peuvent arriver alors que le corps ne peut pas être lu.
    if (r.genre === "ok" && !Array.isArray(r.valeur?.operations)) return { genre: "hors-ligne" } as const;
    return r;
  }

  inviter(projet: string, id: string, userId: string) {
    return json<{ participants: ParticipantDessin[] }>(this.appel, `${adresseSession(projet, id)}/participants`, { method: "POST", body: JSON.stringify({ userId }) });
  }

  changerDroit(projet: string, id: string, userId: string, droit: DroitDessin) {
    return json<{ participants: ParticipantDessin[] }>(this.appel, `${adresseSession(projet, id)}/participants/${encodeURIComponent(userId)}`, { method: "PATCH", body: JSON.stringify({ droit }) });
  }

  retirer(projet: string, id: string, userId: string) {
    return json<Record<string, never>>(this.appel, `${adresseSession(projet, id)}/participants/${encodeURIComponent(userId)}`, { method: "DELETE" });
  }

  clore(projet: string, id: string) {
    return json<{ session: FicheSessionDessin }>(this.appel, `${adresseSession(projet, id)}/clore`, { method: "POST", body: "{}" });
  }

  /** (F19, lot 4) Réserver un groupe, un composant ou une balise. */
  reserver(projet: string, id: string, genre: GenreReservation, cible: string) {
    return json<{ reservations: unknown }>(this.appel, `${adresseSession(projet, id)}/reservations`, { method: "POST", body: JSON.stringify({ genre, cible }) });
  }

  /** (F19, lot 4) Libérer la sienne, ou retirer celle d'un autre (hôte). */
  liberer(projet: string, id: string, genre: GenreReservation, cible: string) {
    return json<{ reservations: unknown }>(this.appel, `${adresseSession(projet, id)}/reservations/${genre}/${encodeURIComponent(cible)}`, { method: "DELETE" });
  }

  async operation(projet: string, id: string, o: RequeteOperation): Promise<IssueOperation> {
    const r = await json<unknown>(this.appel, `${adresseSession(projet, id)}/operations`, { method: "POST", body: JSON.stringify(o) });
    if (r.genre !== "ok") return r;
    if (typeof r.valeur !== "object" || r.valeur === null) return { genre: "incertain" };
    const { seq, delta, rejoue } = r.valeur as Record<string, unknown>;
    // Le rejeu peut désigner une opération déjà relue, mais elle suit la base de la requête initiale.
    if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq <= 0 || seq <= o.baseSeq || seq > MAX_OPERATIONS_SESSION_DESSIN) return { genre: "incertain" };
    if (o.propositionAgent && seq !== o.baseSeq + 1) return { genre: "incertain" };
    if (typeof rejoue !== "boolean" || !estDeltaPlanche(delta)) return { genre: "incertain" };
    return { genre: "ok", valeur: { seq, delta, rejoue } };
  }
}

// --- Suivi d'une session : dessin enregistré, file d'envoi ------------------------------------------------------------

export interface RappelsSuivi {
  /** Le dessin enregistré a changé et aucune opération locale n'est en route : il devient le dessin affiché. */
  readonly dessin: (modele: Modele, nouvelles: readonly OperationSession[]) => void;
  /** Une opération locale a été refusée (conflit, lecture seule, session close…) : annoncée, jamais fusionnée. */
  readonly refus: (r: Refus, libelle: string) => void;
  /** État de la file (pour le bandeau). */
  readonly etat: () => void;
}

interface Envoi {
  readonly libelle: string;
  readonly requestId: string;
  /** Opération faite ici : dessin de départ et d'arrivée, reportée au départ sur le dessin enregistré. */
  readonly local?: { readonly avant: Modele; readonly apres: Modele };
  /** Annulation ou rétablissement : delta déjà calculé sur le dessin enregistré au numéro `baseSeq`. */
  readonly calcule?: { readonly baseSeq: number; readonly delta: DeltaPlanche; readonly annule: number };
  /** Identité et corps du premier POST, identiques sur une reprise. */
  tentative?: { readonly requete: RequeteOperation; readonly incertaine: boolean };
  /** Annulation ou rétablissement demandé pendant un enregistrement : l'opération visée se choisit à son tour. */
  readonly geste?: GesteSession;
}

/** Opération à inverser, choisie parmi celles enregistrées au moment où le geste s'exécute ; `null` s'il n'y en a pas. */
export type GesteSession = () => { readonly operation: OperationSession; readonly libelle: string } | null;

let compteurRequetes = 0;
export const nouvelIdRequete = (prefixe: string) => `${prefixe}-${Date.now().toString(36)}-${(compteurRequetes++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * Dessin d'une session tel que le serveur l'a enregistré, et la file des opérations locales à envoyer. Une seule
 * opération est en route à la fois ; la suivante est reportée sur le résultat avant de partir.
 */
export class SuiviSession {
  /** Dessin enregistré après chaque opération : `modeles[n]` = après l'opération n (0 = dessin de départ). */
  private modeles: Modele[];
  private ops: OperationSession[] = [];
  private readonly file: Envoi[] = [];
  private enRoute = false;
  private relectureDemandee = false;
  private arrete = false;
  /** Dernière écriture locale confirmée par le serveur, même si le GET a échoué. */
  private seqConfirmee = 0;
  /** Les opérations relues après ce numéro attendent encore leur remise au journal. */
  private seqPubliee: number;
  private propositionIncertaine: RequeteOperation | null = null;
  /** Ombres capturées et diagramme solaire non transmis, gardés ici : un objet effacé puis rétabli les retrouve. */
  private traces: Modele = { ...modeleVide(), prochainId: 0 };
  /** Renumérotations du serveur que le dessin à l'écran n'a pas encore suivies. */
  private renumerotations: { readonly de: number; readonly decalage: number }[] = [];

  constructor(
    private readonly api: ApiSessionsDessin,
    readonly projet: string,
    readonly id: string,
    base: Modele,
    operations: readonly OperationSession[],
    private readonly rappels: RappelsSuivi,
    /** Position annoncée à l'ouverture ; `null` = non partagée, même posée depuis. */
    readonly position: PositionAnnoncee,
  ) {
    this.modeles = [base];
    this.ajouter(operations);
    this.seqPubliee = this.seq;
  }

  get seq(): number { return this.modeles.length - 1; }
  get operations(): readonly OperationSession[] { return this.ops; }
  /** (F19, lot 2) Dessin enregistré après chaque opération : `etats[n]` = après l'opération n (0 = départ). */
  get etats(): readonly Modele[] { return this.modeles; }
  get dessin(): Modele { return this.modeles[this.modeles.length - 1]!; }
  get enAttente(): number { return this.file.length; }
  /** Une opération est en route, ou enregistrée mais pas encore relue : la dernière à annuler n'est pas encore connue ici. */
  get occupe(): boolean { return this.file.length > 0 || this.enRoute || this.propositionIncertaine !== null || this.seq < this.seqConfirmee; }
  get envoiTermine(): boolean { return !this.arrete && !this.enRoute && this.file.length === 0 && !this.propositionIncertaine && this.seq >= this.seqConfirmee; }

  arreter(): void {
    this.arrete = true;
    this.file.length = 0;
    this.propositionIncertaine = null;
  }

  /** Une opération faite ici (dessin avant → après) : part dès que les précédentes sont enregistrées. */
  operer(libelle: string, avant: Modele, apres: Modele): void {
    if (this.arrete || avant === apres) return;
    this.retenir(avant);
    this.retenir(apres);
    // Seul le dessin transmis voyage : ce qui est réservé à l'hôte ne part pas (le serveur le retire aussi).
    this.file.push({ libelle, requestId: nouvelIdRequete("op"), local: { avant: this.numerote(modelePartage(avant, this.position)), apres: this.numerote(modelePartage(apres, this.position)) } });
    this.rappels.etat();
    void this.vider();
  }

  /** Un dessin d'ici, dans les numéros du serveur : l'écran n'a pas encore suivi ceux reçus depuis son dernier affichage. */
  private numerote(m: Modele): Modele {
    return this.renumerotations.reduce((x, r) => renumeroterModele(x, r.de, r.decalage), m);
  }

  private retenir(m: Modele): void {
    if (this.position === "emplacement" || this.position === "les-deux") return;
    const traces = tracesDe(m);
    if (Object.keys(traces).length) this.traces = { ...this.traces, definitions: { ...this.traces.definitions, ...traces } };
  }

  /**
   * Dessin à afficher pour un dessin reçu : ce que `local` n'a pas transmis lui est rendu. `local` suit d'abord les numéros
   * que le serveur a donnés à ses créations, sans quoi un objet créé ici ne retrouverait pas ce qui lui est réservé.
   */
  rendre(transmis: Modele, local: Modele): Modele {
    let ici = local;
    for (const { de, decalage } of this.renumerotations.splice(0)) {
      ici = renumeroterModele(ici, de, decalage);
      this.traces = renumeroterModele(this.traces, de, decalage);
    }
    this.retenir(ici);
    return rendreReserve(transmis, ici, this.position, this.traces.definitions);
  }

  /** Annule (ou rétablit, en annulant l'annulation) une de SES opérations enregistrées. */
  annuler(o: OperationSession, libelle: string): boolean {
    if (!this.envoiTermine) return false;
    const calcule = this.inverse(o);
    if (!calcule) return false;
    this.file.push({ libelle, requestId: nouvelIdRequete("annule"), calcule });
    this.rappels.etat();
    void this.vider();
    return true;
  }

  /**
   * Annuler ou rétablir demandé pendant un enregistrement (le sien, ou celui d'un autre en cours de relecture) : le geste
   * prend son rang dans la file, après les opérations déjà faites et avant les suivantes. Il ne se perd pas ; si une
   * opération qui le précède est refusée, il tombe avec elle.
   */
  differer(geste: GesteSession): void {
    if (this.arrete) return;
    this.file.push({ libelle: "", requestId: "", geste });
    this.rappels.etat();
    void this.vider();
  }

  /** Envoi qui inverse une opération enregistrée ; `null` si elle n'a rien laissé à inverser. */
  private inverse(o: OperationSession): Envoi["calcule"] | null {
    const apres = this.modeles[o.seq];
    const avant = this.modeles[o.seq - 1];
    if (!apres || !avant) return null;
    // Annuler l'import d'un site n'en efface pas la mémoire.
    const delta = differencePlanche(apres, suivreSiteImporte(apres, avant));
    if (!delta) return null;
    // Si les entrées que l'inverse remet sont aujourd'hui telles que l'opération les a laissées (rien depuis, ou une
    // annulation suivie d'un rétablissement), l'inverse vaut sur le dessin courant : il part sur le dernier numéro, sans
    // report sur des opérations qui s'annulent entre elles (Annuler → Rétablir → Annuler, codex PR #578).
    const depuis = differencePlanche(apres, this.dessin);
    const touchees = entreesTouchees(delta);
    const intactes = !depuis || ![...entreesTouchees(depuis)].some((e) => touchees.has(e));
    return { baseSeq: intactes ? this.seq : o.seq, delta, annule: o.seq };
  }

  /** Même circuit F19 et aucun rebase pour une proposition examinée à un numéro précis. */
  async accepterProposition(propositionAgent: PropositionSession, avant: Modele, apres: Modele, libelle: string): Promise<boolean> {
    if (!this.envoiTermine) return false;
    const depart = modelePartage(avant, this.position);
    if (differencePlanche(this.dessin, depart)) return false;
    const delta = differencePlanche(depart, modelePartage(apres, this.position));
    if (!delta) return false;
    this.enRoute = true;
    try {
      const acceptee = await this.traiterProposition({ baseSeq: this.seq, delta, libelle, requestId: nouvelIdRequete("agent"), propositionAgent });
      this.publierDessin();
      return acceptee;
    } finally {
      this.enRoute = false;
      if (!this.arrete && !this.propositionIncertaine && this.seq >= this.seqConfirmee && (this.relectureDemandee || this.file.length)) void this.vider();
      this.rappels.etat();
    }
  }

  private async traiterProposition(requete: RequeteOperation, reprise = false): Promise<boolean> {
    const r = await this.envoyer(requete, reprise);
    if (this.arrete) return r.genre === "ok";
    // Le transport peut couper avant les en-têtes, alors que la proposition est déjà enregistrée.
    this.propositionIncertaine = r.genre === "incertain" || r.genre === "hors-ligne" ? requete : null;
    if (r.genre === "incertain") return false;
    if (r.genre === "ok") this.seqConfirmee = Math.max(this.seqConfirmee, r.valeur.seq);
    await this.relire();
    return r.genre === "ok";
  }

  private async envoyer(requete: RequeteOperation, reprise: boolean): Promise<IssueOperation> {
    if (reprise) await this.relire();
    if (this.arrete) return { genre: "incertain" };
    let r = await this.api.operation(this.projet, this.id, requete);
    const incertain = reprise || r.genre === "incertain";
    if (!reprise && r.genre === "incertain" && !this.arrete) {
      // Le GET actualise le dessin. Le POST identique récupère l'acquittement associé à son identifiant.
      await this.relire();
      if (!this.arrete) r = await this.api.operation(this.projet, this.id, requete);
    }
    if (incertain && (r.genre === "hors-ligne" || (r.genre === "refus" && r.status >= 500))) return { genre: "incertain" };
    return r;
  }

  /** Le serveur annonce une opération enregistrée : relue maintenant, ou après l'envoi en cours. */
  annonce(seq: number): void {
    if (this.arrete || seq <= this.seq) return;
    this.relectureDemandee = true;
    void this.vider();
  }

  /** Relit les opérations enregistrées depuis la dernière connue (retour de connexion, annonce). */
  async relire(): Promise<readonly OperationSession[]> {
    if (this.arrete) return [];
    let r = await this.api.lire(this.projet, this.id, this.seq);
    // Le canal peut rester connecté malgré un échec du GET. Une seule reprise immédiate.
    if (!this.arrete && (r.genre === "hors-ligne" || (r.genre === "refus" && r.status >= 500))) {
      r = await this.api.lire(this.projet, this.id, this.seq);
    }
    if (this.arrete || r.genre !== "ok") return [];
    return this.ajouter(r.valeur.operations.filter((o) => o.seq > this.seq));
  }

  private ajouter(ops: readonly OperationSession[]): OperationSession[] {
    const ajoutees: OperationSession[] = [];
    for (const o of [...ops].sort((a, b) => a.seq - b.seq)) {
      if (o.seq !== this.seq + 1) continue;
      this.modeles.push(appliquerDeltaPlanche(this.dessin, o.delta));
      this.ops.push(o);
      ajoutees.push(o);
    }
    return ajoutees;
  }

  private publierDessin(editionTraitee = false): void {
    if (this.arrete || this.file.length || this.propositionIncertaine || this.seq < this.seqConfirmee) return;
    if (!editionTraitee && this.seq === this.seqPubliee) return;
    const nouvelles = this.ops.slice(this.seqPubliee);
    this.seqPubliee = this.seq;
    this.rappels.dessin(this.dessin, nouvelles);
  }

  private async vider(): Promise<void> {
    if (this.arrete || this.enRoute) return;
    this.enRoute = true;
    let editionTraitee = false;
    try {
      // Relire le POST déjà confirmé avant de reporter l'édition suivante.
      if (this.seq < this.seqConfirmee) {
        this.relectureDemandee = false;
        await this.relire();
      }
      if (this.propositionIncertaine && this.seq >= this.seqConfirmee && !this.arrete) {
        this.relectureDemandee = false;
        await this.traiterProposition(this.propositionIncertaine, true);
      }
      let horsLigne = false;
      while (!this.arrete && !this.propositionIncertaine && this.seq >= this.seqConfirmee) {
        // Garder le verrou pour une édition ou une annonce reçue pendant le GET de rattrapage.
        // Après une panne POST, seules les annonces sont consommées jusqu’à la reprise explicite.
        if (!this.file.length || horsLigne) {
          if (!this.relectureDemandee) break;
          this.relectureDemandee = false;
          await this.relire();
          continue;
        }
        editionTraitee = true;
        const e = this.file[0]!;
        if (e.geste) {
          // La boucle ne tourne qu'une fois sa propre dernière opération relue (seq >= seqConfirmee) : le geste vise la bonne.
          const g = e.geste();
          const calcule = g && this.inverse(g.operation);
          if (g && calcule) this.file[0] = { libelle: g.libelle, requestId: nouvelIdRequete("annule"), calcule };
          else this.file.shift();
          continue;
        }
        let corps: Pick<RequeteOperation, "baseSeq" | "delta" | "annule"> | undefined = e.tentative?.requete ?? e.calcule;
        if (!corps) {
          const { avant, apres } = e.local!;
          const propre = differencePlanche(avant, apres);
          if (!propre) { this.file.shift(); continue; }
          // Reportée sur le dessin enregistré : ce que les autres (ou le report de la précédente) ont changé depuis.
          const ecart = differencePlanche(avant, this.dessin);
          const r = reporterOperation(avant, ecart ? [ecart] : [], propre);
          if (!r.ok) { this.refuser({ genre: "refus", status: 409, code: r.motif, message: "", entrees: r.entrees }, e.libelle); continue; }
          corps = { baseSeq: this.seq, delta: r.delta };
        }
        const requete = e.tentative?.requete ?? { ...corps, libelle: e.libelle, requestId: e.requestId };
        const r = await this.envoyer(requete, e.tentative?.incertaine === true);
        if (this.arrete) break;
        if (r.genre === "incertain" || r.genre === "hors-ligne") {
          e.tentative = { requete, incertaine: r.genre === "incertain" };
          if (r.genre === "incertain") break;
          horsLigne = true;
          continue;
        }
        if (r.genre === "refus") { this.refuser(r, e.libelle); continue; }
        this.seqConfirmee = Math.max(this.seqConfirmee, r.valeur.seq);
        this.file.shift();
        // Création renumérotée (d'autres ont créé avant elle) : les opérations locales encore en file ont été faites sur
        // les anciens numéros ; elles sont renumérotées de même avant leur report (codex PR #578).
        if (e.local) {
          const fin = e.local.apres.prochainId;
          const decalage = (r.valeur.delta.prochainId ?? fin) - fin;
          if (decalage !== 0 && fin > e.local.avant.prochainId) {
            const de = e.local.avant.prochainId;
            this.renumerotations.push({ de, decalage });
            for (let i = 0; i < this.file.length; i++) {
              const suite = this.file[i]!;
              if (suite.local) this.file[i] = { ...suite, local: { avant: renumeroterModele(suite.local.avant, de, decalage), apres: renumeroterModele(suite.local.apres, de, decalage) } };
            }
          }
        }
        await this.relire();
      }
    } finally {
      this.enRoute = false;
    }
    this.publierDessin(editionTraitee);
    this.rappels.etat();
  }

  /** Refus : la file est vidée (les suivantes reposaient sur la refusée), le dessin revient à celui du serveur. */
  private refuser(r: Refus, libelle: string): void {
    this.file.length = 0;
    this.rappels.refus(r, libelle);
  }

  /** Retour de la connexion : reprend la file ou relit s’il n’y a rien à envoyer. */
  async reprendre(): Promise<void> {
    if (this.arrete || this.enRoute) return;
    if (!this.file.length) this.relectureDemandee = true;
    return this.vider();
  }
}

/** La reprise affiche le suivi qui l'a lancée s'il est toujours actif et courant. */
export async function reprendreSessionCourante(lireSuivi: () => SuiviSession | null, afficher: RappelsSuivi["dessin"]): Promise<void> {
  const suivi = lireSuivi();
  if (!suivi) return;
  await suivi.reprendre();
  if (lireSuivi() === suivi && suivi.envoiTermine) afficher(suivi.dessin, []);
}

/** Dessin de départ relu (comme une Planche enregistrée) ; `null` s'il est illisible. */
export const lireDessinDeDepart = (brut: unknown): Modele | null => lireModelePlanche(brut);

// --- Canal des éphémères ----------------------------------------------------------------------------------------------

export interface PointVue { readonly x: number; readonly y: number; readonly z: number }
export interface CurseurDistant { readonly point: PointVue; readonly inference?: string; readonly saisie?: string; readonly outil?: string }
export interface TraceDistant { readonly genre: "trait" | "volume"; readonly points: readonly PointVue[] }

export type EtatCanal = "connexion" | "connecte" | "reconnexion" | "ferme";

export type MessageCanalDessin =
  | { v: 1; type: "bienvenue"; connexionId: string; userId: string }
  | { v: 1; type: "etat"; sessionId: string; seq: number; participants: (ParticipantDessin & { connecte: boolean })[] }
  | { v: 1; type: "participants"; participants: (ParticipantDessin & { connecte: boolean })[] }
  | { v: 1; type: "operation"; seq: number; de: string }
  | { v: 1; type: "session-close" }
  | { v: 1; type: "reservations" }
  | ({ v: 1; type: "curseur"; de: string } & CurseurDistant)
  | { v: 1; type: "curseur-masque"; de: string }
  | ({ v: 1; type: "trace"; de: string } & TraceDistant)
  | { v: 1; type: "trace-masque"; de: string }
  | { v: 1; type: "pong" }
  | { v: 1; type: "erreur"; code: string; message: string };

export interface PriseDessinNavigateur {
  readonly readyState: number;
  send(texte: string): void;
  close(code?: number, raison?: string): void;
  onopen: ((e: unknown) => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e: { code: number }) => void) | null;
  onerror: ((e: unknown) => void) | null;
}

export interface OptionsCanalDessin {
  readonly adresse?: string;
  readonly ouvrirPrise?: (adresse: string) => PriseDessinNavigateur;
  readonly attendre?: (f: () => void, ms: number) => unknown;
  readonly annulerAttente?: (id: unknown) => void;
}

const OUVERT = 1;
/** Codes de fermeture sans reprise (`temps-reel-protocole.ts` : compte, accès retiré, session indisponible). */
const FERMETURES_DEFINITIVES = new Set([4401, 4403, 4404]);
const TROIS_DECIMALES = (n: number) => Math.round(n * 1000) / 1000;
const arrondi = (p: PointVue): PointVue => ({ x: TROIS_DECIMALES(p.x), y: TROIS_DECIMALES(p.y), z: TROIS_DECIMALES(p.z) });

export function adresseCanalDessin(loc: { protocol: string; host: string } = window.location): string {
  return `${loc.protocol === "https:" ? "wss" : "ws"}://${loc.host}/temps-reel-dessin`;
}

/**
 * Connexion au canal de la session : reprise automatique (1 s, 2 s, 4 s… 15 s), arrêt sur un refus ; curseur et tracé
 * regroupés (la dernière valeur toutes les 100 ms, 200 points au plus).
 */
export class CanalDessin {
  private prise: PriseDessinNavigateur | null = null;
  private sessionId: string | null = null;
  private tentatives = 0;
  private attente: unknown = null;
  private tic: unknown = null;
  private arrete = true;
  private etatCourant: EtatCanal = "ferme";
  private curseur: { valeur: CurseurDistant | null; cle: string; envoyee: string } = { valeur: null, cle: "", envoyee: "" };
  private trace: { valeur: TraceDistant | null; cle: string; envoyee: string } = { valeur: null, cle: "", envoyee: "" };
  private readonly o: Required<OptionsCanalDessin>;

  constructor(private readonly recevoir: (m: MessageCanalDessin) => void, private readonly surEtat: (e: EtatCanal) => void, options: OptionsCanalDessin = {}) {
    this.o = {
      adresse: options.adresse ?? adresseCanalDessin(),
      ouvrirPrise: options.ouvrirPrise ?? ((a) => new WebSocket(a) as unknown as PriseDessinNavigateur),
      attendre: options.attendre ?? ((f, ms) => setTimeout(f, ms)),
      annulerAttente: options.annulerAttente ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>)),
    };
  }

  get etat(): EtatCanal { return this.etatCourant; }

  rejoindre(sessionId: string): void {
    if (this.sessionId === sessionId && !this.arrete) return;
    this.quitter();
    this.sessionId = sessionId;
    this.arrete = false;
    this.tentatives = 0;
    this.poser("connexion");
    this.connecter();
    this.tic = this.o.attendre(() => this.vider(), 100);
  }

  quitter(): void {
    this.arrete = true;
    if (this.attente !== null) this.o.annulerAttente(this.attente);
    if (this.tic !== null) this.o.annulerAttente(this.tic);
    this.attente = null;
    this.tic = null;
    const p = this.prise;
    this.prise = null;
    if (p) {
      p.onclose = null;
      if (p.readyState === OUVERT) p.send(JSON.stringify({ v: 1, type: "quitter" }));
      p.close(1000, "quitter");
    }
    this.sessionId = null;
    this.poser("ferme");
  }

  /** Curseur, inférence visée, saisie de Mesures, outil ; `null` le masque chez les autres. */
  poserCurseur(c: CurseurDistant | null): void {
    if (!c) {
      if (this.curseur.envoyee !== "masque") { this.curseur = { valeur: null, cle: "masque", envoyee: "masque" }; this.envoyer({ type: "curseur-masque" }); }
      return;
    }
    const valeur: CurseurDistant = { point: arrondi(c.point), ...(c.inference ? { inference: c.inference.slice(0, 60) } : {}), ...(c.saisie ? { saisie: c.saisie.slice(0, 60) } : {}), ...(c.outil ? { outil: c.outil.slice(0, 60) } : {}) };
    this.curseur = { ...this.curseur, valeur, cle: JSON.stringify(valeur) };
  }

  /** Tracé en cours (trait en tirets, volume en transparence) ; `null` l'efface chez les autres. */
  poserTrace(t: TraceDistant | null): void {
    if (!t || !t.points.length) {
      if (this.trace.envoyee !== "masque") { this.trace = { valeur: null, cle: "masque", envoyee: "masque" }; this.envoyer({ type: "trace-masque" }); }
      return;
    }
    const valeur: TraceDistant = { genre: t.genre, points: t.points.slice(0, 200).map(arrondi) };
    this.trace = { ...this.trace, valeur, cle: JSON.stringify(valeur) };
  }

  private vider(): void {
    if (this.arrete) return;
    for (const r of [this.curseur, this.trace]) {
      if (r.valeur && r.cle !== r.envoyee && this.envoyer(r === this.curseur ? { type: "curseur", ...r.valeur } : { type: "trace", ...r.valeur })) r.envoyee = r.cle;
    }
    this.tic = this.o.attendre(() => this.vider(), 100);
  }

  private connecter(): void {
    if (this.arrete || !this.sessionId) return;
    let p: PriseDessinNavigateur;
    try { p = this.o.ouvrirPrise(this.o.adresse); } catch { return this.reprendrePlusTard(); }
    this.prise = p;
    p.onopen = () => { this.tentatives = 0; p.send(JSON.stringify({ v: 1, type: "rejoindre", sessionId: this.sessionId })); };
    p.onmessage = (e) => {
      if (typeof e.data !== "string") return;
      let m: MessageCanalDessin;
      try { m = JSON.parse(e.data) as MessageCanalDessin; } catch { return; }
      if (m.type === "etat") {
        this.poser("connecte");
        // Ce qui était affiché chez les autres avant la coupure est renvoyé.
        this.curseur.envoyee = "";
        this.trace.envoyee = "";
      }
      this.recevoir(m);
    };
    p.onerror = () => {};
    p.onclose = (e) => {
      if (this.prise !== p) return;
      this.prise = null;
      if (FERMETURES_DEFINITIVES.has(e.code)) { this.arrete = true; this.poser("ferme"); return; }
      this.reprendrePlusTard();
    };
  }

  private reprendrePlusTard(): void {
    if (this.arrete) return;
    this.poser("reconnexion");
    const ms = Math.min(15_000, 1000 * 2 ** this.tentatives);
    this.tentatives += 1;
    this.attente = this.o.attendre(() => { this.attente = null; this.connecter(); }, ms);
  }

  private envoyer(m: Record<string, unknown>): boolean {
    const p = this.prise;
    if (!p || p.readyState !== OUVERT || this.etatCourant !== "connecte") return false;
    p.send(JSON.stringify({ v: 1, ...m }));
    return true;
  }

  private poser(e: EtatCanal): void {
    if (e === this.etatCourant) return;
    this.etatCourant = e;
    this.surEtat(e);
  }
}
