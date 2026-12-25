/**
 * Hôte générique des Workers de Studio (calculs lourds hors du fil principal) : mêmes conventions que le noyau exact
 * de l'Atelier (`atelier/nouveau/exact/moteur-exact.ts`), sans en dépendre (ADR-STUDIO-NAV-01).
 *
 * - Création paresseuse : le Worker naît à la première demande, jamais à l'ouverture de Studio.
 * - Demandes numérotées ; chaque réponse est rattachée à son identifiant, une réponse inconnue est ignorée.
 * - Délai par demande : au-delà, toutes les demandes en cours sont rejetées et le Worker est arrêté ; la demande
 *   suivante en crée un nouveau (borne de sûreté choisie par Fadi, pas une mesure de performance).
 * - Annulation par `AbortSignal` : le calcul est synchrone dans le Worker, seul son arrêt le libère. La demande
 *   annulée est rejetée (`annulee`), le Worker est arrêté sans compter d'échec et les autres demandes en cours sont
 *   renvoyées au Worker suivant, avec un délai qui repart de zéro. Les charges sont toujours copiées vers le Worker,
 *   jamais transférées, et figées à la soumission : un renvoi retrouve donc les données de la demande, même si
 *   l'appelant a modifié son objet entre-temps.
 * - Reprise après échec : une erreur fatale, une réponse illisible ou un délai dépassé arrêtent le Worker ; après
 *   `echecsMax` échecs consécutifs sans réponse réussie, le Worker n'est plus relancé pour la session : les demandes
 *   suivantes passent par l'exécution directe (`direct`, mêmes fonctions, sur le fil principal) — `repli` le signale
 *   pour que l'interface l'annonce — ou, sans `direct`, sont refusées (`indisponible`).
 * - Canal : une nouvelle demande sur le même canal remplace la précédente, dont le résultat sera écarté (`remplacee`) ;
 *   le Worker n'est pas arrêté pour autant (un réglage de feuille change souvent, le calcul suivant est court).
 * - Démarrage (`demarrageMs`) : le script d'un Worker peut rester demandé sans jamais arriver, sans erreur — vu quand le
 *   service worker est remplacé pendant l'ouverture de la page. Un Worker qui ne s'est pas annoncé à temps reçoit un
 *   Worker de secours : le premier des deux qui s'annonce sert, l'autre est arrêté, et les demandes en cours partent sur
 *   lui. Aucun échec n'est compté, et un simple réseau lent n'interrompt rien.
 * - Sans Worker (tests, navigateur ancien) : exécution directe sur le fil principal par la même fonction, mêmes
 *   résultats ; l'annulation et le remplacement écartent alors seulement le résultat.
 *
 * - Validation applicative (EX-063) : chaque message reçu passe par `lireEnveloppe` (forme de l'enveloppe) puis, pour
 *   une valeur, par le validateur de sa nature (`valider`, injecté ; pour Studio : `validation-messages.ts`). Un message mal formé arrête le
 *   Worker comme une réponse illisible ; une valeur bien formée mais forgée (outil hors registre, indice hors des
 *   sommets…) rejette ses demandes (`invalide`) et arrête le Worker : elle n'est jamais rendue. L'exécution directe
 *   passe par le même validateur.
 *
 * - Budget de la page (`budget.ts`) : l'hôte prend une place tant que son Worker calcule, une demande remplacée comprise,
 *   et la rend au repos ou à l'arrêt. Une demande qui attend une place n'est pas envoyée : son délai ne court pas.
 *
 * Ni React ni DOM : seulement l'API Worker (injectée par `creer`).
 */
import { budgetNavigateur, type BudgetCalcul } from "./budget";
import { borneErreur, lireEnveloppe } from "./enveloppe-worker";
import { posterAvecTransfert } from "./transferts";

export interface Progression {
  /** Étape en cours (identifiant stable, traduit par l'interface). */
  etape: string;
  fait?: number;
  total?: number;
}

/** Message de l'hôte vers le Worker. */
export interface DemandeWorker {
  id: number;
  nature: string;
  charge: unknown;
}

/** Message du Worker vers l'hôte : progression, valeur ou erreur de calcul. */
export type ReponseWorker =
  | { id: number; progression: Progression }
  | { id: number; valeur: unknown }
  | { id: number; erreur: string };

/** Annonce du Worker à son démarrage, avant toute demande (`demarrageMs`) : elle ne se rattache à aucune demande. */
export interface AnnonceWorker { pret: true }
export const ANNONCE_PRET: AnnonceWorker = Object.freeze({ pret: true });
const estAnnonce = (d: unknown): boolean => !!d && typeof d === "object" && (d as { pret?: unknown }).pret === true && Object.keys(d).length === 1;

export type CodeErreurHote = "annulee" | "remplacee" | "delai" | "interrompu" | "illisible" | "invalide" | "indisponible" | "calcul";

export class ErreurHote extends Error {
  constructor(readonly code: CodeErreurHote, message: string) {
    super(message);
    this.name = code === "annulee" ? "AbortError" : "ErreurHote";
  }
}

/** Le résultat de cette demande ne doit pas être affiché (annulée ou remplacée par une plus récente). */
export const estEcartee = (e: unknown): boolean => e instanceof ErreurHote && (e.code === "annulee" || e.code === "remplacee");

/** Exécution directe d'une demande (même fonction que dans le Worker). */
export type ExecutionDirecte = (nature: string, charge: unknown, progresser: (p: Progression) => void) => unknown;

export interface OptionsHote {
  /** Crée le Worker (appelé à la première demande, puis après chaque arrêt). */
  creer: () => Worker;
  /** Délai par défaut d'une demande (ms). */
  delaiMs: number;
  /** Échecs consécutifs tolérés avant l'indisponibilité pour la session (3 par défaut). */
  echecsMax?: number;
  /** Exécution sans Worker (`typeof Worker === "undefined"`). Absente : l'hôte est indisponible sans Worker. */
  direct?: ExecutionDirecte;
  /** Présence de l'API Worker (injectable pour les tests). */
  workerDisponible?: () => boolean;
  /**
   * Validation applicative de la valeur rendue pour une nature, par le Worker ou en direct (EX-063) : null = acceptée, sinon motif.
   * Absente : seule l'enveloppe est validée.
   */
  valider?: (nature: string, valeur: unknown) => string | null;
  /**
   * Temps laissé au Worker pour s'annoncer (`annoncerPret`) avant d'en lancer un de secours (ms). Seulement pour un Worker
   * qui s'annonce ; absent : pas de secours.
   */
  demarrageMs?: number;
  /** Budget des calculs simultanés : celui de la page par défaut ; `null` quand l'appelant prend lui-même la place. */
  budget?: BudgetCalcul | null;
  /** Travail que personne n'attend à l'écran : il passe après les autres. */
  fond?: boolean;
}

export interface OptionsDemande {
  signal?: AbortSignal;
  delaiMs?: number;
  /** Une demande plus récente sur le même canal écarte celle-ci. */
  canal?: string;
  surProgression?: (p: Progression) => void;
  /**
   * Faux : un échec du Worker pendant cette demande ne compte pas dans les `echecsMax` (reprise d'une demande déjà
   * comptée par l'ordonnanceur : un document qui fait toujours planter le Worker ne coûte qu'un échec par soumission).
   */
  compterEchec?: boolean;
  /**
   * Tampons de la charge à transférer plutôt que copier (D.3-01, lot B8.1-c) : ils n'appartiennent plus à l'appelant après
   * l'envoi. Une telle demande n'est jamais renvoyée à un nouveau Worker (ses tampons ne sont plus lisibles) : si son
   * Worker est arrêté pour une autre demande, elle est rejetée « interrompu ». Sans Worker, la charge est lue sur place.
   */
  transfert?: readonly ArrayBuffer[];
  /** Vrai : l'appelant garantit que la charge ne changera plus (modèle immuable) ; elle n'est pas copiée une seconde fois. */
  chargeImmuable?: boolean;
}

interface Attente {
  nature: string;
  charge: unknown;
  delai: number;
  canal: string | undefined;
  surProgression: ((p: Progression) => void) | undefined;
  compterEchec: boolean;
  transfert: readonly ArrayBuffer[] | undefined;
  /** Déjà envoyée une fois (une demande transférée ne se renvoie pas). */
  envoyee: boolean;
  resoudre: (v: unknown) => void;
  rejeter: (e: Error) => void;
  minuteur: ReturnType<typeof setTimeout> | undefined;
  detacher: () => void;
}

const MESSAGES: Record<Exclude<CodeErreurHote, "calcul">, string> = {
  annulee: "Calcul annulé.",
  remplacee: "Calcul remplacé par une demande plus récente.",
  delai: "Le calcul n'a pas répondu à temps ; il sera relancé à la prochaine demande.",
  interrompu: "Calcul interrompu ; il sera relancé à la prochaine demande.",
  illisible: "Réponse illisible du calcul ; il sera relancé à la prochaine demande.",
  invalide: "Réponse du calcul refusée par la validation ; il sera relancé à la prochaine demande.",
  indisponible: "Calcul hors du fil principal indisponible : trois échecs consécutifs ; rechargez la page pour réessayer.",
};
const NON_TRANSMISSIBLE = "Données du calcul non transmissibles au Worker.";
const erreur = (code: Exclude<CodeErreurHote, "calcul">) => new ErreurHote(code, MESSAGES[code]);

export class HoteWorker {
  /** `undefined` : à créer à la prochaine demande ; `null` : indisponible pour la session. */
  private fil: Worker | null | undefined;
  private suivant = 1;
  private echecs = 0;
  /** Démarrage surveillé du Worker courant, et son Worker de secours. */
  private veille: ReturnType<typeof setTimeout> | undefined;
  private secours: Worker | undefined;
  private readonly enAttente = new Map<number, Attente>();
  private readonly canaux = new Map<string, number>();
  /** Demandes envoyées au Worker courant et sans réponse, remplacées comprises : il calcule encore. */
  private readonly envoyees = new Set<number>();
  /** Rend la place, ou renonce à l'attendre ; absente au repos. */
  private rendrePlace: (() => void) | undefined;
  private enPlace = false;
  /** Nombre de Workers créés (diagnostic et tests). */
  creations = 0;
  /** Messages refusés par la validation applicative (EX-063), avec leur motif (diagnostic, sans contenu). */
  readonly refus: string[] = [];

  constructor(private readonly options: OptionsHote) {}

  /** Demandes en attente d'une réponse. */
  get enCours(): number { return this.enAttente.size; }
  get indisponible(): boolean { return this.fil === null; }
  /** Un Worker vivant est déjà créé : une demande n'a rien à charger (IF-007 : sinon la tâche passe par `loading`). */
  get vivant(): boolean { return this.fil !== undefined && this.fil !== null; }
  /** Les calculs se font sur le fil principal (Worker absent ou abandonné après trop d'échecs) alors qu'un repli existe. */
  get repli(): boolean {
    const disponible = this.options.workerDisponible ?? (() => typeof Worker !== "undefined");
    return this.options.direct !== undefined && (this.fil === null || !disponible());
  }

  demander<T>(nature: string, charge: unknown, o: OptionsDemande = {}): Promise<T> {
    if (o.signal?.aborted) return Promise.reject(erreur("annulee"));
    // Une charge à tampons transférés n'appartient déjà plus à l'appelant ; copiée, elle ne porterait plus ces tampons.
    if (!o.chargeImmuable && !o.transfert?.length) {
      try {
        charge = structuredClone(charge);
      } catch {
        // Charge non clonable : erreur de la demande seule, le Worker reste sain.
        return Promise.reject(new ErreurHote("calcul", NON_TRANSMISSIBLE));
      }
    }
    const id = this.suivant++;
    const precedente = o.canal === undefined ? undefined : this.canaux.get(o.canal);
    if (o.canal !== undefined) {
      this.canaux.set(o.canal, id);
    }
    const remplacer = () => { if (precedente !== undefined) this.ecarter(precedente, erreur("remplacee")); };
    const disponible = this.options.workerDisponible ?? (() => typeof Worker !== "undefined");
    if (!disponible()) { remplacer(); return this.directement<T>(id, nature, charge, o); }
    const w = this.obtenirFil();
    // Worker abandonné pour la session : repli sur l'exécution directe quand elle existe.
    if (!w) { remplacer(); return this.directement<T>(id, nature, charge, o); }
    return new Promise<T>((resoudre, rejeter) => {
      const surAbandon = () => this.annuler(id);
      o.signal?.addEventListener("abort", surAbandon, { once: true });
      this.enAttente.set(id, {
        nature, charge, delai: o.delaiMs ?? this.options.delaiMs, canal: o.canal, surProgression: o.surProgression, compterEchec: o.compterEchec !== false,
        transfert: o.transfert, envoyee: false,
        resoudre: resoudre as (v: unknown) => void, rejeter, minuteur: undefined, detacher: () => o.signal?.removeEventListener("abort", surAbandon),
      });
      // Après l'inscription : la nouvelle demande hérite du tour de celle qu'elle remplace.
      remplacer();
      if (this.enPlace) this.poster(w, id);
      else this.demanderPlace();
    });
  }

  private demanderPlace(): void {
    if (this.rendrePlace) return;
    const entrer = (rendre: () => void) => {
      this.enPlace = true;
      this.rendrePlace = rendre;
      const w = this.obtenirFil();
      for (const id of [...this.enAttente.keys()]) {
        if (w) this.poster(w, id);
        else this.ecarter(id, erreur("indisponible"));
      }
      this.quitterPlace();
    };
    if (this.options.budget === null) { entrer(() => undefined); return; }
    const renoncer = (this.options.budget ?? budgetNavigateur).prendre(entrer, this.options.fond);
    if (!this.enPlace && this.enAttente.size) this.rendrePlace = renoncer;
  }

  /** Rend la place dès que le Worker ne calcule plus rien et que rien n'attend. */
  private quitterPlace(): void {
    if (this.enAttente.size || this.envoyees.size) return;
    const rendre = this.rendrePlace;
    this.rendrePlace = undefined;
    this.enPlace = false;
    rendre?.();
  }

  /** Arrête le Worker et rejette toutes les demandes (fermeture, tests). Une demande suivante le recrée. */
  arreter(): void {
    for (const id of [...this.enAttente.keys()]) this.ecarter(id, erreur("annulee"));
    this.arreterFil();
    if (this.fil !== null) this.fil = undefined;
    this.quitterPlace();
  }

  /** Arrête le Worker courant, sa surveillance et son secours ; l'appelant décide de la suite. */
  private arreterFil(): void {
    this.finirDemarrage();
    this.fil?.terminate();
    this.envoyees.clear();
  }

  /** Le Worker courant a démarré, ou il est arrêté : plus de surveillance ni de secours. */
  private finirDemarrage(): void {
    clearTimeout(this.veille);
    this.veille = undefined;
    this.secours?.terminate();
    this.secours = undefined;
  }

  /** Le Worker courant ne s'est pas annoncé : un autre démarre à côté, et le remplace s'il s'annonce le premier. */
  private lancerSecours(w: Worker): void {
    if (this.fil !== w) return;
    let s: Worker;
    try {
      s = this.options.creer();
      this.creations += 1;
    } catch {
      return; // Le Worker courant garde ses demandes, bornées par leur délai.
    }
    this.secours = s;
    s.addEventListener("message", (e: MessageEvent<unknown>) => {
      if (this.secours !== s || !estAnnonce(e.data)) return;
      this.secours = undefined;
      this.arreterFil();
      this.fil = s;
      this.ecouter(s);
      // Sans place prise, les demandes n'ont encore été envoyées à aucun Worker : elles partiront à leur tour.
      if (this.enPlace) for (const id of [...this.enAttente.keys()]) this.poster(s, id);
    });
    s.addEventListener("error", () => { if (this.secours === s) { this.secours = undefined; s.terminate(); } });
  }

  /**
   * Relance demandée par la personne : un hôte devenu indisponible recrée un Worker à la demande suivante, avec un compte
   * d'échecs remis à zéro. Sans effet sur un hôte encore utilisable. Jamais appelée d'office.
   */
  relancer(): void {
    if (this.fil !== null) return;
    this.fil = undefined;
    this.echecs = 0;
  }

  /**
   * Envoie (ou renvoie) une demande ; son délai repart de zéro à chaque envoi. Copie, sauf les tampons déclarés
   * `transfert` ; une demande transférée n'est envoyée qu'une fois.
   */
  private poster(w: Worker, id: number): void {
    const a = this.enAttente.get(id)!;
    if (a.envoyee && a.transfert?.length) { this.ecarter(id, erreur("interrompu")); return; }
    clearTimeout(a.minuteur);
    a.minuteur = setTimeout(() => { if (this.enAttente.has(id)) this.abandonner("delai"); }, a.delai);
    const message: DemandeWorker = { id, nature: a.nature, charge: a.charge };
    try {
      if (a.transfert?.length) posterAvecTransfert((m: DemandeWorker, t) => w.postMessage(m, t), message, a.transfert);
      else w.postMessage(message);
      a.envoyee = true;
      this.envoyees.add(id);
    } catch {
      // Charge non clonable : erreur de la demande seule, le Worker reste sain.
      this.ecarter(id, new ErreurHote("calcul", NON_TRANSMISSIBLE));
    }
  }

  private async directement<T>(id: number, nature: string, charge: unknown, o: OptionsDemande): Promise<T> {
    const direct = this.options.direct;
    if (!direct) { this.liberer(id, o.canal); throw erreur("indisponible"); }
    const ecartee = () => o.signal?.aborted === true || (o.canal !== undefined && this.canaux.get(o.canal) !== id);
    // Laisse d'abord l'interface se peindre (état « en cours »), comme avec un Worker.
    await Promise.resolve();
    if (ecartee()) throw erreur(o.signal?.aborted ? "annulee" : "remplacee");
    try {
      const v = await direct(nature, charge, (p) => { if (!ecartee()) o.surProgression?.(p); });
      if (ecartee()) throw erreur(o.signal?.aborted ? "annulee" : "remplacee");
      const motif = this.options.valider?.(nature, v) ?? null;
      if (motif !== null) { this.refus.push(`${nature} : ${motif}`); throw erreur("invalide"); }
      return v as T;
    } catch (e) {
      if (e instanceof ErreurHote) throw e;
      throw new ErreurHote("calcul", borneErreur(e));
    } finally {
      this.liberer(id, o.canal);
    }
  }

  private liberer(id: number, canal: string | undefined): void {
    if (canal !== undefined && this.canaux.get(canal) === id) this.canaux.delete(canal);
  }

  /** Retire une demande et la rejette ; sa réponse éventuelle sera ignorée (identifiant inconnu). */
  private ecarter(id: number, e: Error): Attente | undefined {
    const a = this.enAttente.get(id);
    if (!a) return undefined;
    this.enAttente.delete(id);
    clearTimeout(a.minuteur);
    a.detacher();
    this.liberer(id, a.canal);
    a.rejeter(e);
    this.quitterPlace();
    return a;
  }

  /** Annulation : arrêt du Worker (sans échec compté), les autres demandes partent sur un nouveau Worker. */
  private annuler(id: number): void {
    const a = this.ecarter(id, erreur("annulee"));
    // Demande encore en attente d'une place : le Worker n'a rien reçu.
    if (!a?.envoyee || !this.fil) return;
    this.arreterFil();
    this.fil = undefined;
    this.quitterPlace();
    if (this.enAttente.size === 0) return;
    const w = this.obtenirFil();
    if (!w) { for (const autre of [...this.enAttente.keys()]) this.ecarter(autre, erreur("indisponible")); return; }
    for (const autre of [...this.enAttente.keys()]) this.poster(w, autre);
  }

  /** Échec du Worker : toutes les demandes sont rejetées, le Worker est arrêté et recréé à la demande suivante. */
  private abandonner(code: "delai" | "interrompu" | "illisible" | "invalide"): void {
    // Échec non compté seulement si toutes les demandes touchées sont des reprises (`compterEchec: false`).
    const touchees = [...this.enAttente.values()];
    const compter = touchees.length === 0 || touchees.some((a) => a.compterEchec);
    for (const id of [...this.enAttente.keys()]) this.ecarter(id, erreur(code));
    this.arreterFil();
    if (compter) this.echecs += 1;
    this.fil = this.echecs >= (this.options.echecsMax ?? 3) ? null : undefined;
    this.quitterPlace();
  }

  private obtenirFil(): Worker | null {
    if (this.fil !== undefined) return this.fil;
    let w: Worker;
    try {
      w = this.options.creer();
      this.creations += 1;
    } catch {
      this.abandonner("interrompu");
      return this.fil ?? null;
    }
    this.ecouter(w);
    if (this.options.demarrageMs !== undefined) this.veille = setTimeout(() => this.lancerSecours(w), this.options.demarrageMs);
    this.fil = w;
    return w;
  }

  private ecouter(w: Worker): void {
    // Un Worker arrêté ne résout plus rien : chaque écouteur vérifie qu'il est toujours le Worker courant.
    w.addEventListener("message", (e: MessageEvent<ReponseWorker>) => {
      if (this.fil !== w) return;
      this.finirDemarrage();
      if (estAnnonce(e.data)) return;
      // EX-063 : l'enveloppe est validée avant toute lecture ; un message mal formé vaut une réponse illisible.
      const d = lireEnveloppe(e.data);
      if (!d.ok) { this.refus.push(d.motif); this.abandonner("illisible"); return; }
      const a = this.enAttente.get(d.id);
      if (d.type !== "progression") this.envoyees.delete(d.id);
      if (!a) { this.quitterPlace(); return; }
      if (d.type === "progression") { a.surProgression?.(d.progression); return; }
      if (d.type === "valeur") {
        const motif = this.options.valider?.(a.nature, d.valeur) ?? null;
        // Valeur forgée : jamais rendue ; le Worker qui l'a produite est arrêté.
        if (motif !== null) { this.refus.push(`${a.nature} : ${motif}`); this.abandonner("invalide"); return; }
      }
      this.enAttente.delete(d.id);
      clearTimeout(a.minuteur);
      a.detacher();
      this.liberer(d.id, a.canal);
      // Une réponse, même une erreur de calcul, prouve que le Worker vit : le compteur d'échecs repart de zéro.
      this.echecs = 0;
      if (d.type === "erreur") a.rejeter(new ErreurHote("calcul", d.erreur));
      else a.resoudre(d.valeur);
      this.quitterPlace();
    });
    w.addEventListener("error", () => { if (this.fil === w) this.abandonner("interrompu"); });
    w.addEventListener("messageerror", () => { if (this.fil === w) this.abandonner("illisible"); });
  }
}
