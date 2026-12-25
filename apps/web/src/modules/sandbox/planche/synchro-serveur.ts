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
export type IssueReprise =
  | { readonly genre: "reprise"; readonly nom: string; readonly modele: Modele; readonly version: number; readonly modifieLe: string; readonly incarnation?: string }
  | { readonly genre: "absente" }
  | { readonly genre: "modifiee" }
  | { readonly genre: "hors-ligne" };

export interface DependancesSynchro {
  readonly envoyer: (id: string, nom: string, modele: Modele, versionBase: number, operations: readonly OperationDeclaree[]) => Promise<IssueEnvoi>;
  readonly lireVersions: () => Promise<Readonly<Record<string, number>>>;
  readonly ecrireVersions: (v: Readonly<Record<string, number>>) => Promise<void>;
  readonly annoncer: (id: string, etat: EtatServeur) => void;
  /** (F19, lot 1) Nom et dessin acceptés par le serveur : la Planche en garde l'empreinte (ouverture d'une version plus récente). */
  readonly envoye?: (id: string, nom: string, modele: Modele) => void;
  /** Dessin vide jamais modifié : rien à garder. */
  readonly vierge?: (id: string, modele: Modele) => boolean;
  /** Lit la Planche du compte et la pose ici à la place de la Planche vierge ; n'écrit rien sur le serveur. */
  readonly reprendreVierge?: (id: string) => Promise<IssueReprise>;
  /**
   * Réponse du serveur au dernier envoi accepté (version, date, incarnation) si le dessin `modele` nommé `nom` est
   * exactement celui qu'il a déjà, sinon `null`. Un tel dessin ne repart pas (ouverture de la Planche).
   */
  readonly dejaSurServeur?: (id: string, nom: string, modele: Modele) => Promise<{ readonly version: number; readonly modifieLe: string; readonly incarnation?: string } | null>;
}

interface Demande {
  readonly nom: string;
  readonly modele: Modele;
  readonly operations: readonly OperationDeclaree[];
  readonly accepte?: () => void;
}

export function creerSynchroServeur(dependances: DependancesSynchro) {
  /** Dernier état annoncé de chaque Planche : lisible tout de suite, sans attendre un rendu de l'interface. */
  const etats = new Map<string, EtatServeur>();
  const d: DependancesSynchro = { ...dependances, annoncer: (id, etat) => { etats.set(id, etat); dependances.annoncer(id, etat); } };
  let versions: Record<string, number> | null = null;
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
  const lesVersions = async () => (versions ??= { ...(await d.lireVersions().catch(() => ({}))) });

  const envoyerUne = async (id: string) => {
    const demande = enAttente.get(id);
    if (!demande || bloquees.has(id) || oubliees.has(id)) return;
    enAttente.delete(id);
    const v = await lesVersions();
    const base = v[id] ?? 0;
    const deja = repris.get(id);
    repris.delete(id);
    if (deja && base > 0 && demande.operations.length === 0 && deja.texte === texteDe(demande.nom, demande.modele)) return d.annoncer(id, deja.etat);
    // Le serveur a déjà ce dessin, à la version connue ici, sans opération à déclarer : rien ne part (3,3 Mo évités
    // à l'ouverture de P.118 bis). Un dessin plus récent arrivé pendant la vérification part, lui.
    // Vérifié au premier envoi de la Planche dans cette page seulement (l'empreinte relit tout le dessin) : les gestes
    // suivants changent le dessin, il part.
    if (base > 0 && !demande.operations.length && d.dejaSurServeur && !verifiees.has(id)) {
      verifiees.add(id);
      const s = await d.dejaSurServeur(id, demande.nom, demande.modele).catch(() => null);
      if (s && s.version === base) {
        // L'état annoncé est la réponse du serveur au dernier envoi (date et incarnation), jamais une date d'ici.
        if (enAttente.has(id)) await envoyerUne(id);
        else d.annoncer(id, { genre: "enregistre", version: s.version, modifieLe: s.modifieLe, ...(s.incarnation ? { incarnation: s.incarnation } : {}) });
        return;
      }
    }
    d.annoncer(id, { genre: "envoi" });
    if (base === 0 && d.reprendreVierge && d.vierge?.(id, demande.modele)) {
      const r = await d.reprendreVierge(id).catch((): IssueReprise => ({ genre: "hors-ligne" }));
      if (r.genre === "reprise") {
        v[id] = r.version;
        // Un second envoi du même dessin vide a pu arriver pendant la lecture : il ne doit jamais partir sur cette version.
        const suivante = enAttente.get(id);
        if (suivante && d.vierge(id, suivante.modele)) enAttente.delete(id);
        derniers.delete(id);
        await d.ecrireVersions(v).catch(() => undefined);
        const etat: EtatServeur = { genre: "enregistre", version: r.version, modifieLe: r.modifieLe, ...(r.incarnation ? { incarnation: r.incarnation } : {}) };
        repris.set(id, { texte: texteDe(r.nom, r.modele), etat });
        d.annoncer(id, etat);
        if (enAttente.has(id)) await envoyerUne(id);
        return;
      }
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
    switch (issue.genre) {
      case "enregistre":
        v[id] = issue.version;
        demande.accepte?.();
        d.envoye?.(id, demande.nom, demande.modele);
        await d.ecrireVersions(v).catch(() => undefined);
        // Un dessin plus récent a pu arriver pendant l'envoi : il part maintenant, sur la nouvelle version.
        if (!enAttente.has(id)) d.annoncer(id, { genre: "enregistre", version: issue.version, modifieLe: issue.modifieLe, ...(issue.incarnation ? { incarnation: issue.incarnation } : {}) });
        break;
      case "conflit":
        bloquees.set(id, "conflit");
        enAttente.delete(id);
        d.annoncer(id, { genre: "conflit", serveur: issue.serveur, versionBase: base });
        break;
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
    file = file.then(() => envoyerUne(id)).catch(() => undefined);
    return file;
  };

  return {
    /** Dessin que la Planche vient d'écrire dans ce navigateur : il part vers le serveur (un refus est rejugé). */
    enregistre(id: string, nom: string, modele: Modele, operations: readonly OperationDeclaree[] = [], accepte?: () => void) {
      if (bloquees.get(id) === "refus") bloquees.delete(id);
      oubliees.delete(id);
      const demande: Demande = { nom, modele, operations, ...(accepte ? { accepte } : {}) };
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
      await d.ecrireVersions(v).catch(() => undefined);
      return avant;
    },
    /** Dernier état connu de l'enregistrement de `id`. */
    etat(id: string): EtatServeur {
      return etats.get(id) ?? { genre: "inconnu" };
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
     */
    adopterSi(id: string, version: number, poser: () => boolean): Promise<boolean> {
      const issue = file.then(async () => {
        const v = await lesVersions();
        if (enAttente.has(id) || bloquees.has(id) || !poser()) return false;
        v[id] = version;
        await d.ecrireVersions(v).catch(() => undefined);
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
      if (choix.genre === "adopter" && choix.repris) repris.set(id, { texte: texteDe(choix.repris.nom, choix.repris.modele), etat: choix.repris.etat });
      await d.ecrireVersions(v).catch(() => undefined);
      if (choix.genre === "garderLaMienne") {
        const dernier = derniers.get(id);
        if (dernier) enAttente.set(id, dernier);
        return planifier(id);
      }
      return file;
    },
  };
}
