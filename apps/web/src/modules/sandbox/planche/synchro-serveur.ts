/**
 * Envoi des Planches au serveur après chaque enregistrement local (écart 7 de l'audit des extensions, option A du
 * 29.11.2026). Partie sans interface : la Planche lui confie chaque dessin enregistré dans ce navigateur et les
 * opérations d'extension appliquées ; elle annonce l'état du serveur pour la Planche (enregistré avec sa version, en
 * attente hors ligne, conflit, refus). Règles :
 *  - un envoi à la fois ; seul le dernier dessin demandé part (les précédents sont dépassés) ;
 *  - la version connue du serveur est mémorisée par Planche dans ce navigateur ; 0 = jamais envoyée (première
 *    synchronisation : le serveur refuse d'écraser une Planche du même identifiant, c'est un conflit, rien n'est perdu) ;
 *  - la Planche donne avec chaque dessin les opérations d'extension qu'il contient et que le serveur n'a pas encore
 *    acceptées (une opération annulée n'y est plus) ; `accepte` est rappelé quand le serveur les a acceptées ;
 *  - un dessin vide jamais modifié, pas encore connu du serveur, n'écrit rien par-dessus celui du compte : la version du
 *    serveur est prise d'office (`reprendreVierge`), sans envoi ni dialogue ;
 *  - une Planche changée ailleurs et exactement inchangée ici depuis le dernier envoi accepté prend la version du compte à
 *    son ouverture, sans envoi ni dialogue (`prendreDuCompte`) ; au moindre doute, le dessin part et le conflit s'ouvre ;
 *  - un envoi parti sans que sa réponse soit lue (page rechargée, réseau coupé) a pu être écrit : la version suivante du
 *    serveur, si elle porte exactement un dessin écrit par cet onglet et pas encore accepté, est reconnue comme la sienne
 *    et l'envoi reprend dessus, sans dialogue ; toute autre version reste un conflit (`ecrits`) ;
 *  - un dessin que ce navigateur n'a pas pu écrire part quand même, mais la version et l'empreinte rangées ici restent celles
 *    du dernier dessin écrit (`range`) : à la page suivante, la version du compte compte comme faite ailleurs ;
 *  - en conflit ou en refus, rien n'est renvoyé pour cette Planche tant que la personne n'a pas choisi (`resoudre`).
 */
import { texteCanonique, type Modele, type OperationDeclaree, type OperationRefusee } from "@parcours/sandbox-planche-model";
import type { IssueEnvoi, PlancheServeur } from "./planches-client";

export type EtatServeur =
  | { readonly genre: "inconnu" }
  | { readonly genre: "envoi" }
  | { readonly genre: "enregistre"; readonly version: number; readonly modifieLe: string; readonly incarnation?: string }
  | { readonly genre: "attente" }
  | { readonly genre: "conflit"; readonly serveur: PlancheServeur | null; readonly versionBase: number }
  | { readonly genre: "refus"; readonly champ: string | null; readonly operation: OperationRefusee | null; readonly poids?: { readonly octets: number; readonly limite: number } }
  | { readonly genre: "limite" };

/** Issue de la reprise d'une Planche vierge : `absente` du serveur, dessinée entre-temps (`modifiee`) ou serveur injoignable. */
export interface RepriseCompte {
  readonly genre: "reprise";
  readonly nom: string;
  readonly modele: Modele;
  readonly version: number;
  readonly modifieLe: string;
  readonly incarnation?: string;
}
export type IssueReprise =
  | RepriseCompte
  | { readonly genre: "absente" }
  | { readonly genre: "modifiee" }
  | { readonly genre: "hors-ligne" };

/** Dessin d'une Planche du compte, relu sur le serveur. */
export interface DessinServeur {
  readonly nom: string;
  readonly modele: Modele;
  readonly version: number;
  readonly modifieLe: string;
  readonly incarnation?: string;
}

/**
 * Empreintes des dessins que CET ONGLET a écrits et que le serveur n'a pas encore acceptés. Gardées par onglet, jamais
 * partagées : le dessin d'un autre onglet du même navigateur doit rester un conflit.
 */
export interface EcritsOnglet {
  readonly empreinte: (nom: string, modele: Modele) => Promise<string>;
  /** Empreinte du même dessin telle qu'une page d'avant la mise à jour a pu la garder ; `null` si elle n'a pas changé de forme. */
  readonly ancienne?: (nom: string, modele: Modele) => Promise<string | null>;
  readonly lire: (id: string) => readonly string[];
  readonly ecrire: (id: string, empreintes: readonly string[]) => void;
  readonly lireServeur: (id: string) => Promise<DessinServeur | null>;
}
/** Les plus anciennes sortent de la liste : au pire, le dialogue de conflit s'ouvre. */
const ECRITS_MAX = 40;

export interface DependancesSynchro {
  /** Interrompu quand le compte de l'onglet change : un dessin de l'un ne part jamais sous l'autre. */
  readonly arret?: AbortSignal;
  readonly envoyer: (id: string, nom: string, modele: Modele, versionBase: number, operations: readonly OperationDeclaree[]) => Promise<IssueEnvoi>;
  readonly lireVersions: () => Promise<Readonly<Record<string, number>>>;
  /** Reçoit une copie : comparée à la précédente, elle dit ce que cet onglet a changé. */
  readonly ecrireVersions: (v: Readonly<Record<string, number>>) => Promise<void>;
  /** `range: false` : accepté par le serveur, mais ce dessin n'a pas pu être écrit dans ce navigateur. */
  readonly annoncer: (id: string, etat: EtatServeur, range?: boolean) => void;
  /** (F19, lot 1) Nom et dessin acceptés par le serveur : la Planche en garde l'empreinte (ouverture d'une version plus récente). */
  readonly envoye?: (id: string, nom: string, modele: Modele, empreinte: string | null) => void;
  /** Dessin vide jamais modifié : rien à garder. */
  readonly vierge?: (id: string, modele: Modele) => boolean;
  /** Lit la Planche du compte et la pose ici à la place de la Planche vierge ; n'écrit rien sur le serveur. */
  readonly reprendreVierge?: (id: string) => Promise<IssueReprise>;
  /**
   * Réponse du serveur au dernier envoi accepté (version, date, incarnation) si le dessin `modele` nommé `nom` est
   * exactement celui qu'il a déjà, sinon `null`. Un tel dessin ne repart pas (ouverture de la Planche).
   */
  readonly dejaSurServeur?: (id: string, nom: string, modele: Modele, empreinte: string | null) => Promise<{ readonly version: number; readonly modifieLe: string; readonly incarnation?: string } | null>;
  /**
   * (X-433) Premier envoi de la page, que le serveur n'a pas tel quel : si `modele` est exactement le dernier dessin accepté
   * et que le compte en a une version plus récente, la pose ici d'un seul coup et la rend. `null` au moindre doute : le
   * dessin part et le serveur tranche. `range: false` : posée, mais pas écrite dans ce navigateur.
   */
  readonly prendreDuCompte?: (id: string, modele: Modele, empreinte: string) => Promise<(RepriseCompte & { readonly range: boolean }) | null>;
  readonly ecrits?: EcritsOnglet;
}

interface Demande {
  readonly nom: string;
  readonly modele: Modele;
  readonly operations: readonly OperationDeclaree[];
  readonly accepte?: () => void;
  /** Empreinte notée pour cet onglet ; `null` si elle n'a pas pu l'être. */
  readonly empreinte: Promise<string | null>;
  /** Le dessin est-il écrit dans ce navigateur ? Connu après l'envoi quand les deux partent ensemble. */
  readonly range: Promise<boolean>;
}

/** Ce que l'onglet sait d'une Planche : écrits de la page précédente (avant un rechargement) et de celle-ci. */
interface EcritsPlanche {
  avant: readonly string[];
  ici: readonly string[];
  /** Le premier dessin de cette page vient bien de l'onglet : lui seul peut suivre un écrit d'avant le rechargement. */
  suite: boolean | null;
}

export function creerSynchroServeur(d: DependancesSynchro) {
  let versions: Promise<Record<string, number>> | null = null;
  /** Planches arrêtées : en conflit (jusqu'au choix) ou refusées (jusqu'au prochain dessin). */
  const bloquees = new Map<string, "conflit" | "refus">();
  /** Planches supprimées de ce navigateur : plus rien ne part pour elles (jusqu'à un nouvel enregistrement du même identifiant). */
  const oubliees = new Set<string>();
  const enAttente = new Map<string, Demande>();
  const derniers = new Map<string, Demande>();
  /** Dessins repris du compte, tels quels : leur premier enregistrement local ne renvoie rien au serveur. */
  const repris = new Map<string, { readonly texte: string; readonly etat: EtatServeur }>();
  const texteDe = (nom: string, modele: Modele) => texteCanonique([nom, modele]);
  /** Planches dont le premier envoi de la page a déjà été comparé au dessin du serveur. */
  const verifiees = new Set<string>();
  let file = Promise.resolve();
  /** Planche dont l'envoi est en route. */
  let enCours: string | null = null;
  /** Lues une seule fois : deux demandes parties avant la fin de la lecture partagent les mêmes versions. */
  const lesVersions = () => (versions ??= d.lireVersions().then((v) => ({ ...v }), (): Record<string, number> => ({})));

  /** Version à garder sur l'appareil tant que le dernier dessin accepté n'y est pas écrit (0 = aucune). */
  const retenues = new Map<string, number>();
  const rangerVersions = (v: Readonly<Record<string, number>>) => {
    const copie = { ...v };
    for (const [id, version] of retenues) {
      if (version > 0) copie[id] = version;
      else delete copie[id];
    }
    return d.ecrireVersions(copie).catch(() => undefined);
  };

  const ecrits = new Map<string, EcritsPlanche>();
  /** Empreintes des dessins restés dans la page : une page suivante ne doit pas les reconnaître comme les siens. */
  const sansCopie = new Set<string>();
  const ecritsDe = (id: string): EcritsPlanche => {
    let e = ecrits.get(id);
    if (!e) ecrits.set(id, (e = { avant: d.ecrits?.lire(id) ?? [], ici: [], suite: null }));
    return e;
  };
  const garderEcrits = (id: string, e: EcritsPlanche) => d.ecrits?.ecrire(id, [...e.avant, ...e.ici].filter((x) => !sansCopie.has(x)).slice(-ECRITS_MAX));
  /** Un écrit d'avant le rechargement, gardé sous l'ancienne forme de son empreinte, prend la forme actuelle. */
  const actualiserAvant = async (e: EcritsPlanche, nom: string, modele: Modele, empreinte: string) => {
    if (!e.avant.length || e.avant.includes(empreinte)) return;
    const ancienne = await d.ecrits?.ancienne?.(nom, modele);
    if (ancienne) e.avant = e.avant.map((x) => (x === ancienne ? empreinte : x));
  };
  const noterEcrit = async (id: string, nom: string, modele: Modele): Promise<string | null> => {
    if (!d.ecrits) return null;
    try {
      const empreinte = await d.ecrits.empreinte(nom, modele);
      const e = ecritsDe(id);
      await actualiserAvant(e, nom, modele, empreinte);
      e.suite ??= e.avant.includes(empreinte);
      e.ici = [...e.ici.filter((x) => x !== empreinte), empreinte].slice(-ECRITS_MAX);
      garderEcrits(id, e);
      return empreinte;
    } catch {
      return null;
    }
  };
  /** Le serveur a ce dessin : seuls ceux écrits après lui restent sans réponse. */
  const ecritAccepte = (id: string, empreinte: string | null) => {
    const e = ecritsDe(id);
    if (empreinte !== null && !e.ici.includes(empreinte) && e.avant.includes(empreinte)) e.avant = e.avant.slice(e.avant.indexOf(empreinte) + 1);
    else {
      e.avant = [];
      e.ici = empreinte === null ? [] : e.ici.slice(e.ici.indexOf(empreinte) + 1);
    }
    garderEcrits(id, e);
  };
  /** Dessin de la Planche remplacé par celui du serveur, ou Planche retirée : aucun écrit d'avant ne compte plus. */
  const oublierEcrits = (id: string) => {
    ecrits.set(id, { avant: [], ici: [], suite: false });
    d.ecrits?.ecrire(id, []);
  };
  /** La version refusée est-elle un envoi de cet onglet dont la réponse n'a pas été lue ? La rend, sinon `null`. */
  const envoiReconnu = async (id: string, base: number, serveur: PlancheServeur | null) => {
    if (!d.ecrits || !serveur || serveur.version !== base + 1) return null;
    const s = await d.ecrits.lireServeur(id).catch(() => null);
    if (!s || s.version !== serveur.version) return null;
    const empreinte = await d.ecrits.empreinte(s.nom, s.modele).catch(() => null);
    const e = ecritsDe(id);
    if (empreinte !== null) await actualiserAvant(e, s.nom, s.modele, empreinte).catch(() => undefined);
    if (empreinte === null || !(e.ici.includes(empreinte) || (e.suite === true && e.avant.includes(empreinte)))) return null;
    return { serveur: s, empreinte };
  };

  /** Le compte qui a ouvert la Planche n'est plus celui de l'onglet : plus rien ne part, ne s'annonce ni ne s'écrit. */
  const arretee = (): boolean => d.arret?.aborted === true;
  /** La version du compte vient d'être posée ici : elle devient la version connue. Un dessin d'avant (`depasse`) ne part plus. */
  const adopterReprise = async (id: string, r: RepriseCompte, depasse: (suivante: Demande) => boolean, ranger = true) => {
    const v = await lesVersions();
    if (arretee()) return;
    if (ranger) retenues.delete(id);
    else if (!retenues.has(id)) retenues.set(id, v[id] ?? 0);
    v[id] = r.version;
    oublierEcrits(id);
    const suivante = enAttente.get(id);
    if (suivante && depasse(suivante)) enAttente.delete(id);
    derniers.delete(id);
    const etat: EtatServeur = { genre: "enregistre", version: r.version, modifieLe: r.modifieLe, ...(r.incarnation ? { incarnation: r.incarnation } : {}) };
    repris.set(id, { texte: texteDe(r.nom, r.modele), etat });
    if (ranger) await rangerVersions(v);
    if (arretee()) return;
    d.annoncer(id, etat);
    if (enAttente.has(id)) await envoyerUne(id);
  };

  const envoyerUne = async (id: string) => {
    const demande = enAttente.get(id);
    if (arretee() || !demande || bloquees.has(id) || oubliees.has(id)) return;
    enAttente.delete(id);
    const v = await lesVersions();
    if (arretee()) return;
    const base = v[id] ?? 0;
    // Une seule empreinte par dessin : elle dit s'il est déjà sur le serveur, s'il y a été écrit, puis ce qui est accepté.
    const empreinte = await demande.empreinte;
    const deja = repris.get(id);
    repris.delete(id);
    if (arretee()) return;
    if (deja && base > 0 && demande.operations.length === 0 && deja.texte === texteDe(demande.nom, demande.modele)) {
      // Repris du compte sans place pour l'écrire, puis écrit : sa version peut enfin être rangée.
      if (retenues.has(id) && (await demande.range)) {
        if (arretee()) return;
        retenues.delete(id);
        await rangerVersions(v);
      }
      ecritAccepte(id, empreinte);
      return d.annoncer(id, deja.etat);
    }
    // Le serveur a déjà ce dessin, à la version connue ici, sans opération à déclarer : rien ne part (3,3 Mo évités
    // à l'ouverture de P.118 bis). Un dessin plus récent arrivé pendant la vérification part, lui.
    // Vérifié au premier envoi de la Planche dans cette page seulement (l'empreinte relit tout le dessin) : les gestes
    // suivants changent le dessin, il part.
    if (base > 0 && !demande.operations.length && d.dejaSurServeur && !verifiees.has(id)) {
      verifiees.add(id);
      const s = await d.dejaSurServeur(id, demande.nom, demande.modele, empreinte).catch(() => null);
      if (arretee()) return;
      if (s && s.version === base) {
        ecritAccepte(id, empreinte);
        // L'état annoncé est la réponse du serveur au dernier envoi (date et incarnation), jamais une date d'ici.
        if (enAttente.has(id)) await envoyerUne(id);
        else d.annoncer(id, { genre: "enregistre", version: s.version, modifieLe: s.modifieLe, ...(s.incarnation ? { incarnation: s.incarnation } : {}) });
        return;
      }
      if (empreinte !== null && d.prendreDuCompte && !enAttente.has(id) && !oubliees.has(id)) {
        const r = await d.prendreDuCompte(id, demande.modele, empreinte).catch(() => null);
        if (oubliees.has(id) || arretee()) return;
        if (r) return adopterReprise(id, r, (x) => x.modele === demande.modele, r.range);
      }
    }
    d.annoncer(id, { genre: "envoi" });
    if (base === 0 && d.reprendreVierge && d.vierge?.(id, demande.modele)) {
      const r = await d.reprendreVierge(id).catch((): IssueReprise => ({ genre: "hors-ligne" }));
      if (arretee()) return;
      // Un second envoi du même dessin vide a pu arriver pendant la lecture : il ne doit jamais partir sur cette version.
      if (r.genre === "reprise") return adopterReprise(id, r, (x) => !!d.vierge?.(id, x.modele));
      if (r.genre === "hors-ligne") {
        if (!enAttente.has(id)) enAttente.set(id, demande);
        return d.annoncer(id, { genre: "attente" });
      }
      // Dessinée pendant la lecture : son propre enregistrement suit et part normalement ; le dessin vide n'est pas envoyé.
      if (r.genre === "modifiee") {
        if (enAttente.has(id)) await envoyerUne(id);
        else d.annoncer(id, { genre: "inconnu" });
        return;
      }
    }
    const issue = await d.envoyer(id, demande.nom, demande.modele, base, demande.operations);
    if (arretee()) return;
    switch (issue.genre) {
      case "enregistre": {
        const range = await demande.range;
        if (arretee()) return;
        if (range) retenues.delete(id);
        else if (!retenues.has(id)) retenues.set(id, base);
        v[id] = issue.version;
        demande.accepte?.();
        d.envoye?.(id, demande.nom, demande.modele, range ? empreinte : null);
        // L'écrit de l'onglet n'est oublié qu'une fois la version rangée : une page rechargée entre les deux le reconnaît.
        await rangerVersions(v);
        ecritAccepte(id, empreinte);
        // Un dessin plus récent a pu arriver pendant l'envoi : il part maintenant, sur la nouvelle version.
        if (!enAttente.has(id)) d.annoncer(id, { genre: "enregistre", version: issue.version, modifieLe: issue.modifieLe, ...(issue.incarnation ? { incarnation: issue.incarnation } : {}) }, range);
        break;
      }
      case "conflit": {
        const reconnu = await envoiReconnu(id, base, issue.serveur);
        if (oubliees.has(id) || arretee()) return;
        if (reconnu) {
          const s = reconnu.serveur;
          // Le dessin reconnu n'est sur l'appareil que s'il a pu y être écrit.
          const range = reconnu.empreinte === empreinte ? await demande.range : !sansCopie.has(reconnu.empreinte);
          if (arretee()) return;
          if (range) retenues.delete(id);
          else if (!retenues.has(id)) retenues.set(id, base);
          v[id] = s.version;
          // Un dessin plus ancien que le nôtre : le nôtre repart sur cette version, sauf s'il est déjà dépassé.
          if (reconnu.empreinte === empreinte) {
            demande.accepte?.();
            d.envoye?.(id, demande.nom, demande.modele, range ? empreinte : null);
          } else if (!enAttente.has(id)) enAttente.set(id, demande);
          await rangerVersions(v);
          ecritAccepte(id, reconnu.empreinte);
          if (!enAttente.has(id)) d.annoncer(id, { genre: "enregistre", version: s.version, modifieLe: s.modifieLe, ...(s.incarnation ? { incarnation: s.incarnation } : {}) }, range);
          break;
        }
        bloquees.set(id, "conflit");
        enAttente.delete(id);
        d.annoncer(id, { genre: "conflit", serveur: issue.serveur, versionBase: base });
        break;
      }
      case "refus":
        bloquees.set(id, "refus");
        enAttente.delete(id);
        d.annoncer(id, { genre: "refus", champ: issue.champ, operation: issue.operation });
        break;
      case "trop-lourd":
        bloquees.set(id, "refus");
        enAttente.delete(id);
        d.annoncer(id, { genre: "refus", champ: null, operation: null, poids: { octets: issue.octets, limite: issue.limite } });
        break;
      case "limite":
        enAttente.delete(id);
        d.annoncer(id, { genre: "limite" });
        break;
      case "hors-ligne":
        if (!enAttente.has(id)) enAttente.set(id, demande);
        d.annoncer(id, { genre: "attente" });
        return;
    }
    if (enAttente.has(id)) await envoyerUne(id);
  };

  const planifier = (id: string) => {
    file = file.then(() => { enCours = id; return envoyerUne(id); }).catch(() => undefined).then(() => { enCours = null; });
    return file;
  };

  return {
    /**
     * Dessin que la Planche vient d'écrire dans ce navigateur : il part vers le serveur (un refus est rejugé). `range` : son
     * écriture ici, quand elle part en même temps que l'envoi ; `false` si elle a échoué.
     */
    enregistre(id: string, nom: string, modele: Modele, operations: readonly OperationDeclaree[] = [], accepte?: () => void, range: Promise<boolean> = Promise.resolve(true)) {
      if (bloquees.get(id) === "refus") bloquees.delete(id);
      oubliees.delete(id);
      const empreinte = noterEcrit(id, nom, modele);
      const demande: Demande = { nom, modele, operations, empreinte, range, ...(accepte ? { accepte } : {}) };
      void Promise.all([empreinte, range]).then(([e, ecrit]) => {
        if (arretee() || e === null || sansCopie.has(e) === !ecrit) return;
        if (ecrit) sansCopie.delete(e);
        else sansCopie.add(e);
        garderEcrits(id, ecritsDe(id));
      });
      derniers.set(id, demande);
      enAttente.set(id, demande);
      return planifier(id);
    },
    /** Reprend les envois en attente (retour de la connexion). */
    reprendre() {
      for (const id of [...enAttente.keys()]) void planifier(id);
      return file;
    },
    /** Planche supprimée de ce navigateur : plus rien n'est envoyé pour elle ; rend la version connue (0 = aucune). */
    async oublierPlanche(id: string) {
      // Plus rien ne part ; l'envoi déjà en cours se termine d'abord (revue Codex de #568) : la version rendue est celle
      // qu'il a laissée sur le serveur, pour que le retrait vise la bonne version.
      oubliees.add(id);
      enAttente.delete(id);
      await file;
      const v = await lesVersions();
      const avant = v[id] ?? 0;
      enAttente.delete(id);
      derniers.delete(id);
      bloquees.delete(id);
      delete v[id];
      retenues.delete(id);
      oublierEcrits(id);
      await rangerVersions(v);
      return avant;
    },
    /**
     * Attend les envois déjà demandés pour `id` : la version et l'empreinte acceptées sont alors celles de son dernier
     * dessin parti. Rend `false` si le réseau n'a pas répondu en `delaiMs` ; les autres Planches ne font pas attendre.
     */
    async repos(id: string, delaiMs: number): Promise<boolean> {
      if (enCours !== id && !enAttente.has(id)) return true;
      let minuterie: ReturnType<typeof setTimeout> | undefined;
      const delai = new Promise<boolean>((fini) => { minuterie = setTimeout(() => fini(false), delaiMs); });
      const issue = await Promise.race([file.then(() => true), delai]);
      clearTimeout(minuterie);
      return issue;
    },
    /** Version du serveur connue pour `id` (0 = jamais envoyée). */
    async version(id: string) {
      return (await lesVersions())[id] ?? 0;
    },
    /**
     * Adoption d'un résultat du serveur en une seule transition (contre-revue #767, cc55cc88) : dans la file des envois,
     * sans attente entre les deux, `poser` (qui contrôle le dessin ouvert et y pose le résultat) puis l'avancement de la
     * version connue. Un geste antérieur (envoi en attente, conflit, refus) ou un `poser` qui refuse : rien n'avance, la
     * version reste l'ancienne et le prochain envoi tombe en conflit au lieu de remplacer le résultat en silence.
     * `ecrire` range le dessin adopté dans ce navigateur, avant sa version : page coupée entre les deux, il reste le dessin du
     * serveur sur l'ancienne version (au pire un choix à faire), jamais l'ancien dessin sur la nouvelle version, qui la
     * remplacerait sans rien demander. Écriture impossible : la version rangée n'avance pas non plus.
     * `dessin` : la version posée telle quelle ; sans geste, son enregistrement local ne la renvoie pas (comme `resoudre`).
     */
    adopterSi(id: string, version: number, poser: () => boolean, ecrire: () => Promise<void>, dessin?: { readonly nom: string; readonly modele: Modele; readonly etat: EtatServeur }): Promise<boolean> {
      const issue = file.then(async () => {
        const v = await lesVersions();
        if (enAttente.has(id) || bloquees.has(id) || !poser()) return false;
        const ecrit = await ecrire().then(() => true, () => false);
        // Écriture impossible : un autre envoi range toutes les versions, celle-ci y garde l'ancienne.
        if (ecrit) retenues.delete(id);
        else if (!retenues.has(id)) retenues.set(id, v[id] ?? 0);
        v[id] = version;
        if (dessin) repris.set(id, { texte: texteDe(dessin.nom, dessin.modele), etat: dessin.etat });
        oublierEcrits(id);
        if (ecrit) await rangerVersions(v);
        return true;
      });
      file = issue.then(() => undefined, () => undefined);
      return issue;
    },
    /**
     * Fin d'un conflit ou d'un refus. `garderLaMienne` : le dessin local repart sur la version du serveur (il la
     * remplace) ; `adopter` : la version du serveur devient la version connue (la Planche vient de la reprendre) ;
     * `oublier` : la Planche n'a plus de lien au serveur (sa copie partira comme une nouvelle Planche).
     * Avec `repris` (nom, dessin et état de la version adoptée), ce dessin rechargé ici n'est jamais renvoyé tel quel :
     * sans geste, son premier enregistrement local annonce la version adoptée au lieu de repartir sur le serveur (où une
     * écriture d'ailleurs, arrivée entre-temps, le ferait tomber en conflit sans raison).
     */
    async resoudre(id: string, choix: { readonly genre: "garderLaMienne"; readonly version: number } | { readonly genre: "adopter"; readonly version: number; readonly repris?: { readonly nom: string; readonly modele: Modele; readonly etat: EtatServeur } } | { readonly genre: "oublier" }) {
      const v = await lesVersions();
      bloquees.delete(id);
      if (choix.genre === "oublier") delete v[id];
      else v[id] = choix.version;
      retenues.delete(id);
      // La version du serveur est prise : un dessin d'avant encore en attente ne part plus, il la remplacerait.
      if (choix.genre === "adopter") {
        enAttente.delete(id);
        derniers.delete(id);
      }
      if (choix.genre === "adopter" && choix.repris) repris.set(id, { texte: texteDe(choix.repris.nom, choix.repris.modele), etat: choix.repris.etat });
      oublierEcrits(id);
      await rangerVersions(v);
      if (choix.genre === "garderLaMienne") {
        const dernier = derniers.get(id);
        if (dernier) enAttente.set(id, dernier);
        // Ce dessin repart : lui seul compte encore parmi les écrits de l'onglet.
        const empreinte = await dernier?.empreinte;
        if (empreinte && !ecritsDe(id).ici.includes(empreinte)) {
          ecritsDe(id).ici = [empreinte, ...ecritsDe(id).ici];
          garderEcrits(id, ecritsDe(id));
        }
        return planifier(id);
      }
    },
  };
}
