/**
 * Bus de commandes local de l'Atelier typé (cahier des charges §5.7 ; Architecture V4 §2 et §8). Le même
 * réducteur que le serveur donne l'aperçu immédiat ; chaque lot validé localement entre dans une file
 * (Dexie, une entrée par `requestId`) envoyée dans l'ordre dès que le serveur est joignable ; la réponse du
 * serveur fait autorité :
 *
 * - 200 : le lot est « synchronisé », la révision serveur avance (identifiants identiques des deux côtés) ;
 * - 409 révision : l'état serveur est relu, les lots en attente sont rejoués dessus (rebase) puis renvoyés ;
 *   un lot qui ne s'applique plus devient un brouillon « conflit » à traiter explicitement, jamais fusionné ;
 * - 409 précondition / 400 : le lot est « refusé », conservé pour décision, l'état local est réaligné.
 *
 * États visibles par lot : local → synchronisation → synchronisé | conflit | refusé. Les autres membres sont
 * suivis par relecture du journal (`GET /journal?apres=`) ; une entrée d'autrui relit le modèle et rejoue la file.
 */
import { signalDuCompte } from "../../../lib/envois-du-compte";
import { EVENEMENT_POSITION_MASQUEE } from "../../../lib/project-cache-guard";
import {
  allegerCommandeExacte,
  appliquerLot,
  cibleAnnulation,
  cibleRetablissement,
  CONTRAT_COMMANDES,
  empreinteObjet,
  ErreurCommande,
  modeleVide,
  nomSaisi,
  rejouerLots,
  type Commande,
  type Effets,
  type Enveloppe,
  type EntreeJournal,
  type LotEnAttente,
  type ModeleAtelier,
} from "@parcours/atelier-model";
import { ApiError, api, estEtudeOccupee, type AtelierJournalEntry } from "../../../lib/api";
import { localStore, queuePersistenceStore, type LotEntry } from "../../../lib/local-store";
import { reachability } from "../../../lib/reachability";
import { atelierClientExistant, inscrireClientOuvert } from "./clients-ouverts";

export type EtatChargement = "initial" | "chargement" | "pret" | "aucun-modele" | "erreur";

export interface InstantaneClient {
  etat: ModeleAtelier;
  /** Révision locale = révision serveur + lots locaux non encore validés. */
  revision: number;
  revisionServeur: number;
  nativeId: string;
  chargement: EtatChargement;
  erreur: string | null;
  lots: LotEnAttente[];
  journal: EntreeJournal[];
  /** Dernier résultat d'un lot (effets renvoyés par le serveur ou calculés localement). */
  dernierEffets: Effets | null;
  envoiEnCours: boolean;
  readOnly: boolean;
  /** Ouvert depuis le cache local faute de serveur joignable. */
  horsLigne: boolean;
  /** Pourquoi la file attend alors que le serveur répond (projet occupé, enregistrement en échec) ; null sinon. */
  occupee: string | null;
}

/** Panne du serveur sur un lot : il n'est pas renvoyé en boucle, il repart à la prochaine modification ou à la réouverture. */
export const MESSAGE_ECHEC = "Le serveur n'a pas pu enregistrer votre dernière modification. Elle est gardée sur cet appareil et repartira à la prochaine modification. Si cela dure, annulez-la et refaites-la en plusieurs fois.";
/** Projet occupé par une autre écriture : nouvel envoi après cette pause, et ce nombre de fois de suite au plus. */
const PAUSE_OCCUPEE_MS = 10_000;
const REPRISES_OCCUPEE = 30;
export const MESSAGE_OCCUPEE = "Modifications gardées. Une autre écriture est en cours sur ce projet : elles repartent d'elles-mêmes dans quelques secondes.";
export const MESSAGE_OCCUPEE_LONG = "Modifications gardées. Une autre écriture occupe encore ce projet : elles repartiront à la prochaine modification ou à la réouverture.";

type Ecouteur = () => void;

const nouvelId = (): string => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

function versEntree(projectId: string, lot: LotEnAttente, ordre: number, proprietaire: boolean): LotEntry {
  return { id: `${projectId}|${lot.enveloppe.requestId}`, projectId, requestId: lot.enveloppe.requestId, enveloppe: JSON.stringify(lot.enveloppe), label: lot.enveloppe.label, etat: lot.etat, detail: lot.detail ? JSON.stringify(lot.detail) : null, creeA: lot.creeA, ordre, ...(proprietaire ? { proprietaire } : {}), ...(lot.lus ? { lus: JSON.stringify(lot.lus) } : {}) };
}

function depuisEntree(e: LotEntry): LotEnAttente {
  return { enveloppe: JSON.parse(e.enveloppe) as Enveloppe, etat: e.etat, creeA: e.creeA, detail: e.detail ? (JSON.parse(e.detail) as Record<string, unknown>) : null, ...(e.lus ? { lus: JSON.parse(e.lus) as Record<string, string> } : {}) };
}

interface OptionsClient { readOnly?: boolean; proprietaire?: boolean }

export class AtelierClient {
  private instantane: InstantaneClient;
  private readonly ecouteurs = new Set<Ecouteur>();
  private ordre = 0;
  private minuterie: ReturnType<typeof setInterval> | null = null;
  private desabonnerJoignabilite: (() => void) | null = null;
  private envoi: Promise<void> | null = null;
  /** Chargement initial (modèle + file locale) ; les décisions venues de l'en-tête l'attendent. */
  demarrage: Promise<void> = Promise.resolve();
  private relancer = false;
  /** Lots retirés de la file par « Annuler » avant d'avoir été envoyés : « Rétablir » les rejoue (pile vidée par toute nouvelle action). */
  private refaireLocal: { commands: Commande[]; label: string; lus?: LotEnAttente["lus"] }[] = [];
  /** Une reprise échouée retrouve son conflit et sa saisie, sans reprise automatique implicite. */
  private readonly conflitsEnReprise = new Map<string, LotEnAttente>();
  private repriseEnCours = false;
  /** Dernier « Annuler » / « Rétablir » pas encore terminé ; `null` si aucun. */
  private gesteEnFile: Promise<unknown> | null = null;
  /** Nombre d'actions nouvelles : un geste encore en file quand l'une arrive ne doit pas la viser. */
  private actions = 0;
  /** Interrompu quand le compte de l'onglet change : ce client garde la file de l'ancien, il n'envoie ni n'écrit plus rien. */
  private readonly compte = signalDuCompte();
  private reprisesOccupee = 0;
  private minuterieOccupee: ReturnType<typeof setTimeout> | null = null;

  constructor(
    public readonly projectId: string,
    options: OptionsClient = {},
  ) {
    this.proprietaire = options.proprietaire ?? false;
    this.instantane = { etat: modeleVide(), revision: 0, revisionServeur: 0, nativeId: "", chargement: "initial", erreur: null, lots: [], journal: [], dernierEffets: null, envoiEnCours: false, readOnly: options.readOnly ?? false, horsLigne: false, occupee: null };
    this.compte.addEventListener("abort", () => this.arreter(), { once: true });
  }

  /** Rôle du compte dans ce projet, noté sur chaque lot en file (mise de côté après une expiration). */
  proprietaire: boolean;

  get termine(): boolean { return this.compte.aborted; }

  // --- Abonnement (useSyncExternalStore) ---
  subscribe = (fn: Ecouteur): (() => void) => {
    this.ecouteurs.add(fn);
    return () => this.ecouteurs.delete(fn);
  };
  getSnapshot = (): InstantaneClient => this.instantane;
  /** Nom saisi d'un objet du modèle ouvert ; null : sans nom, ou absent. */
  nomObjet(id: string): string | null { const o = this.instantane.etat.objets[id]; return o ? nomSaisi(o) : null; }
  setReadOnly(readOnly: boolean): void { if (this.instantane.readOnly !== readOnly) this.emettre({ readOnly }); }

  private emettre(patch: Partial<InstantaneClient>): void {
    this.instantane = { ...this.instantane, ...patch };
    for (const fn of this.ecouteurs) fn();
  }

  // --- Cycle de vie ---
  relireSansPosition(): Promise<void> {
    this.refaireLocal = [];
    this.etatServeurCache = null;
    this.emettre({ etat: modeleVide(), journal: [], dernierEffets: null });
    this.demarrage = this.demarrer();
    return this.demarrage;
  }

  async demarrer(): Promise<void> {
    this.emettre({ chargement: "chargement", erreur: null });
    let lotsLocaux: LotEnAttente[];
    try { lotsLocaux = (await localStore.lots(this.projectId)).map(depuisEntree); }
    catch { lotsLocaux = localStore.memoryLots(this.projectId).map(depuisEntree); }
    this.ordre = lotsLocaux.length;
    try {
      const reponse = await api.getAtelierModel(this.projectId);
      this.etatServeurCache = reponse.modele;
      void localStore.cacheModel({ projectId: this.projectId, modele: JSON.stringify(reponse.modele), revision: reponse.revision, nativeId: reponse.nativeId, fetchedAt: new Date().toISOString() });
      const valides = await this.lotsDejaValides(lotsLocaux, reponse.revision);
      for (const requestId of valides) await this.retirerLotLocal(requestId);
      const rejeu = rejouerLots(reponse.modele, reponse.revision, lotsLocaux.filter((l) => !valides.has(l.enveloppe.requestId)));
      this.emettre({ etat: rejeu.etat, revisionServeur: reponse.revision, revision: reponse.revision + rejeu.rejoues.length, nativeId: reponse.nativeId, chargement: "pret", lots: [...rejeu.rejoues, ...rejeu.incompatibles.map((i) => i.lot)] });
      await this.persisterLots();
      await this.chargerJournal();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        const rejeu = rejouerLots(modeleVide(), 0, lotsLocaux);
        this.emettre({ etat: rejeu.etat, revisionServeur: 0, revision: rejeu.rejoues.length, chargement: "aucun-modele", lots: [...rejeu.rejoues, ...rejeu.incompatibles.map((i) => i.lot)] });
      } else {
        // Serveur injoignable : on part du dernier modèle mis en cache sur cet appareil, la file locale rejouée dessus ;
        // l'envoi reprend au retour du réseau. Sans cache, le modèle reste vide et l'écran le dit.
        const cache = await localStore.readModelCache(this.projectId);
        const base = cache ? (JSON.parse(cache.modele) as ModeleAtelier) : modeleVide();
        const revision = cache?.revision ?? 0;
        if (cache) this.etatServeurCache = base;
        const rejeu = rejouerLots(base, revision, lotsLocaux);
        this.emettre({ etat: rejeu.etat, revisionServeur: revision, revision: revision + rejeu.rejoues.length, nativeId: cache?.nativeId ?? "", chargement: cache ? "pret" : "erreur", horsLigne: true, erreur: err instanceof Error ? err.message : String(err), lots: [...rejeu.rejoues, ...rejeu.incompatibles.map((i) => i.lot)] });
      }
    }
    if (this.termine) return;
    this.desabonnerJoignabilite = reachability.subscribe(() => {
      if (reachability.get() !== "reachable") return;
      // Retour du réseau : la file part, puis un modèle ouvert depuis le cache est relu sur le serveur.
      void this.envoyer().then(() => (this.instantane.horsLigne ? this.relireServeur() : undefined));
    });
    this.minuterie = setInterval(() => void this.suivreJournal(), 60_000);
    void this.envoyer();
  }

  arreter(): void {
    if (this.minuterie) clearInterval(this.minuterie);
    this.minuterie = null;
    if (this.minuterieOccupee) clearTimeout(this.minuterieOccupee);
    this.minuterieOccupee = null;
    this.desabonnerJoignabilite?.();
    this.desabonnerJoignabilite = null;
  }

  // --- Commandes ---
  /**
   * Applique un lot localement (aperçu immédiat, identifiants déterministes) puis le met en file. Une erreur du
   * réducteur est renvoyée telle quelle (objet, cause, action) : rien n'entre dans la file. `lus` : objets que ce lot ne
   * modifie que s'ils sont restés tels qu'ils sont ici ; changés ailleurs avant l'envoi, le lot devient un conflit.
   */
  async executer(commands: Commande[], label: string, options: { conserverRefaire?: boolean; lus?: readonly string[] } = {}): Promise<{ effets: Effets; requestId: string }> {
    if (this.instantane.readOnly) throw new ErreurCommande("precondition", "", "Projet en lecture seule");
    if (!options.conserverRefaire) this.refaireLocal = [];
    const enveloppe: Enveloppe = { requestId: nouvelId(), baseRevision: this.instantane.revision, contract: CONTRAT_COMMANDES, label, commands };
    const r = appliquerLot(this.instantane.etat, enveloppe);
    if (!options.conserverRefaire) this.actions += 1;
    const lot: LotEnAttente = { enveloppe, etat: "local", creeA: new Date().toISOString(), detail: null, ...(options.lus ? { lus: Object.fromEntries(options.lus.map((id) => [id, empreinteObjet(this.instantane.etat, id)])) } : {}) };
    this.emettre({ etat: r.etat, revision: this.instantane.revision + 1, lots: [...this.instantane.lots, lot], dernierEffets: r.effets });
    if (this.termine) return { effets: r.effets, requestId: enveloppe.requestId };
    try { await localStore.putLot(versEntree(this.projectId, lot, this.ordre++, this.proprietaire)); }
    catch { /* Le lot et l'aperçu restent en mémoire ; queuePersistenceStore expose l'échec et bloque l'envoi. */ }
    void this.envoyer();
    return { effets: r.effets, requestId: enveloppe.requestId };
  }

  /** Exécution à blanc locale (aperçu des effets, sans file). */
  essayer(commands: Commande[], label = "essai"): { ok: true; effets: Effets } | { ok: false; erreur: ErreurCommande } {
    try {
      const r = appliquerLot(this.instantane.etat, { requestId: "essai", baseRevision: this.instantane.revision, contract: CONTRAT_COMMANDES, label, commands });
      return { ok: true, effets: r.effets };
    } catch (err) {
      if (err instanceof ErreurCommande) return { ok: false, erreur: err };
      throw err;
    }
  }

  /** Un « Annuler » ou un « Rétablir » attend encore sa fin : une touche tenue n'en ajoute pas d'autres. */
  get annulationEnCours(): boolean {
    return this.gesteEnFile !== null;
  }

  /** Annuler et rétablir s'exécutent l'un après l'autre : deux clics proches viseraient sinon la même entrée du journal. */
  private aLaSuite(geste: () => Promise<boolean>): Promise<boolean> {
    if (this.instantane.readOnly) return Promise.resolve(false);
    const actions = this.actions;
    // Sans attente si rien n'est en cours : un lot local doit quitter la file avant que l'envoi ne le prenne.
    const resultat = this.gesteEnFile ? this.gesteEnFile.then(() => (this.actions === actions ? geste() : false)) : geste();
    const fin = resultat.then(() => undefined, () => undefined).then(() => { if (this.gesteEnFile === fin) this.gesteEnFile = null; });
    this.gesteEnFile = fin;
    return resultat;
  }

  annuler(): Promise<boolean> { return this.aLaSuite(() => this.annulerUn()); }

  retablir(): Promise<boolean> { return this.aLaSuite(() => this.retablirUn()); }

  /** Annuler : si un lot local n'est pas encore parti, il est retiré de la file ; sinon l'inverse de la dernière entrée du journal est demandé au serveur. */
  private async annulerUn(): Promise<boolean> {
    if (this.instantane.readOnly) return false;
    const dernierLocal = [...this.instantane.lots].reverse().find((l) => l.etat === "local");
    if (dernierLocal) {
      // Retrait immédiat (sans attente) : l'envoi en cours ne doit plus pouvoir prendre ce lot.
      const id = dernierLocal.enveloppe.requestId;
      this.emettre({ lots: this.instantane.lots.filter((l) => l.enveloppe.requestId !== id) });
      this.refaireLocal.push({ commands: dernierLocal.enveloppe.commands, label: dernierLocal.enveloppe.label, lus: dernierLocal.lus });
      await this.retirerLotLocal(id);
      const base = await this.etatServeurLocal();
      const rejeu = rejouerLots(base, this.instantane.revisionServeur, this.instantane.lots);
      this.emettre({ etat: rejeu.etat, revision: this.instantane.revisionServeur + rejeu.rejoues.length, lots: [...rejeu.rejoues, ...rejeu.incompatibles.map((i) => i.lot)] });
      await this.persisterLots();
      return true;
    }
    // Le journal local peut être en retard d'un lot qui vient d'être validé : on finit l'envoi et on le relit
    // avant de choisir la cible, sinon on annulerait une entrée plus ancienne.
    await this.envoyer();
    await this.chargerJournal();
    const cible = cibleAnnulation(this.instantane.journal);
    if (!cible || !cible.inverse) return false;
    return this.inverser("annuler", cible);
  }

  private async retablirUn(): Promise<boolean> {
    if (this.instantane.readOnly) return false;
    const local = this.refaireLocal.pop();
    if (local) {
      try {
        if (local.lus) await this.remettreLot(local.commands, local.label, local.lus);
        else await this.executer(local.commands, local.label, { conserverRefaire: true });
        return true;
      } catch {
        this.refaireLocal = [];
        return false;
      }
    }
    await this.envoyer();
    await this.chargerJournal();
    const cible = cibleRetablissement(this.instantane.journal);
    if (!cible || !cible.inverse) return false;
    return this.inverser("retablir", cible);
  }

  /**
   * Remet dans la file un lot local annulé, avec les objets tels que la personne les avait lus la première fois : changés
   * ailleurs depuis, le lot revient en conflit au lieu d'écraser.
   */
  private async remettreLot(commands: Commande[], label: string, lus: NonNullable<LotEnAttente["lus"]>): Promise<void> {
    const base = await this.etatServeurLocal();
    const lot: LotEnAttente = { enveloppe: { requestId: nouvelId(), baseRevision: this.instantane.revision, contract: CONTRAT_COMMANDES, label, commands }, etat: "local", creeA: new Date().toISOString(), detail: null, lus };
    const rejeu = rejouerLots(base, this.instantane.revisionServeur, [...this.instantane.lots, lot]);
    this.emettre({ etat: rejeu.etat, revision: this.instantane.revisionServeur + rejeu.rejoues.length, lots: [...rejeu.rejoues, ...rejeu.incompatibles.map((i) => i.lot)] });
    await this.persisterLots();
    void this.envoyer();
  }

  private async inverser(mode: "annuler" | "retablir", cible: EntreeJournal): Promise<boolean> {
    if (this.instantane.lots.some((l) => l.etat === "local" || l.etat === "synchronisation")) {
      await this.envoyer();
      if (this.instantane.lots.some((l) => l.etat === "local" || l.etat === "synchronisation")) return false; // hors ligne : l'inverse attend le serveur
    }
    const requestId = nouvelId();
    try {
      const reponse = mode === "annuler" ? await api.postAtelierAnnuler(this.projectId, { requestId, baseRevision: this.instantane.revisionServeur, journalId: cible.id }) : await api.postAtelierRetablir(this.projectId, { requestId, baseRevision: this.instantane.revisionServeur, journalId: cible.id });
      await this.relireServeur(reponse.revision);
      this.emettre({ dernierEffets: reponse.effets });
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        await this.relireServeur();
        return false;
      }
      throw err;
    }
  }

  /** Décision explicite sur un lot en conflit ou refusé : le garder en le rejouant, ou l'abandonner. */
  async decider(requestId: string, decision: "rejouer" | "abandonner"): Promise<void> {
    // Un conflit est affiché dès qu'il est identifié, alors que l'envoi qui
    // l'a détecté peut encore terminer sa relecture et sa sauvegarde locale.
    // Ne pas refuser la décision de l'utilisateur dans cet intervalle :
    // attendre la fin de cet envoi avant de toucher au lot ou à IndexedDB.
    if (this.envoi) await this.envoi;
    if (this.repriseEnCours || this.instantane.envoiEnCours) throw new ErreurCommande("precondition", "", "Attendez le résultat de l’opération en cours dans ce dossier.");
    const lot = this.instantane.lots.find((l) => l.enveloppe.requestId === requestId);
    if (!lot) return;
    if (decision === "abandonner") {
      this.conflitsEnReprise.delete(requestId);
      await this.retirerLotLocal(requestId);
      const base = await this.etatServeurLocal();
      const restants = this.instantane.lots.filter((l) => l.enveloppe.requestId !== requestId);
      const rejeu = rejouerLots(base, this.instantane.revisionServeur, restants);
      this.emettre({ etat: rejeu.etat, revision: this.instantane.revisionServeur + rejeu.rejoues.length, lots: [...rejeu.rejoues, ...rejeu.incompatibles.map((i) => i.lot)] });
      await this.persisterLots();
      return;
    }
    if (this.instantane.readOnly) throw new ErreurCommande("precondition", "", "La reprise exige un accès en écriture à ce projet.");
    if (reachability.get() !== "reachable" || (typeof navigator !== "undefined" && !navigator.onLine)) throw new ErreurCommande("precondition", "", "Rétablissez la connexion avant de reprendre ce conflit.");
    const persistence = queuePersistenceStore.get(this.projectId);
    if (persistence.read !== "ready" || persistence.error || persistence.unsaved > 0) throw new ErreurCommande("precondition", "", "Réessayez la sauvegarde locale avant de reprendre ce conflit.");
    // Une reprise explicite se fonde sur une lecture réussie du serveur.
    // En cas d'erreur, le conflit d'origine n'a pas encore été modifié.
    this.repriseEnCours = true;
    this.emettre({ envoiEnCours: true });
    try {
      const actuel = await api.getAtelierModel(this.projectId);
      // Les droits ou la connexion peuvent avoir changé pendant cette lecture.
      if (this.instantane.readOnly || reachability.get() !== "reachable" || (typeof navigator !== "undefined" && !navigator.onLine)) throw new ErreurCommande("precondition", "", "La reprise exige un accès en écriture et une connexion au serveur.");
      const base = actuel.modele;
      this.etatServeurCache = base;
      this.emettre({ revisionServeur: actuel.revision, nativeId: actuel.nativeId });
      this.conflitsEnReprise.set(requestId, lot);
      const restants = this.instantane.lots.map((l) => (l.enveloppe.requestId === requestId ? { ...l, etat: "local" as const, detail: null, ...(l.lus ? { lus: Object.fromEntries(Object.keys(l.lus).map((id) => [id, empreinteObjet(base, id)])) } : {}) } : l)); // décision fondée sur les objets qui viennent d'être relus
      const rejeu = rejouerLots(base, this.instantane.revisionServeur, restants);
      this.emettre({ etat: rejeu.etat, revision: this.instantane.revisionServeur + rejeu.rejoues.length, lots: [...rejeu.rejoues, ...rejeu.incompatibles.map((i) => i.lot)] });
      await this.persisterLots();
      if (queuePersistenceStore.get(this.projectId).error || queuePersistenceStore.get(this.projectId).unsaved > 0) {
        this.restaurerReprise(requestId);
        await this.persisterLots();
        throw new ErreurCommande("precondition", "", "Réessayez la sauvegarde locale avant de reprendre ce conflit.");
      }
      await this.envoyer();
      // Si l'envoi n'a pas pu partir, la décision ne devient pas une reprise automatique ultérieure.
      if (this.conflitsEnReprise.has(requestId)) {
        this.restaurerReprise(requestId);
        await this.persisterLots();
      }
    } catch (error) {
      if (this.restaurerReprise(requestId)) await this.persisterLots();
      throw error;
    } finally {
      this.repriseEnCours = false;
      this.emettre({ envoiEnCours: false });
    }
  }

  private restaurerReprise(requestId: string): boolean {
    const original = this.conflitsEnReprise.get(requestId);
    if (!original) return false;
    this.majLot(requestId, { ...original, detail: { ...original.detail, message: "La reprise a échoué. Le conflit et votre saisie restent conservés ; réessayez après le rétablissement du service." } });
    this.conflitsEnReprise.delete(requestId);
    // Le brouillon en conflit n'est plus appliqué à l'aperçu comme s'il avait été accepté.
    if (this.etatServeurCache) {
      const rejeu = rejouerLots(this.etatServeurCache, this.instantane.revisionServeur, this.instantane.lots);
      this.emettre({ etat: rejeu.etat, revision: this.instantane.revisionServeur + rejeu.rejoues.length, lots: [...rejeu.rejoues, ...rejeu.incompatibles.map((item) => item.lot)] });
    }
    return true;
  }

  /** Réessaie la même file locale, sans refaire les commandes ni changer leurs identifiants. */
  async reessayerSauvegarde(): Promise<void> {
    const persisted = (await localStore.retryLots(this.projectId)).map(depuisEntree);
    const merged = new Map(persisted.map((lot) => [lot.enveloppe.requestId, lot]));
    for (const lot of this.instantane.lots) merged.set(lot.enveloppe.requestId, lot);
    const base = await this.etatServeurLocal();
    const rejeu = rejouerLots(base, this.instantane.revisionServeur, [...merged.values()]);
    this.emettre({ etat: rejeu.etat, revision: this.instantane.revisionServeur + rejeu.rejoues.length, lots: [...rejeu.rejoues, ...rejeu.incompatibles.map((item) => item.lot)] });
    await this.persisterLots();
  }

  // --- Synchronisation ---
  private etatServeurCache: ModeleAtelier | null = null;

  /** L'état serveur tel que connu localement (dernière relecture), sans les lots en attente. */
  private async etatServeurLocal(): Promise<ModeleAtelier> {
    if (this.etatServeurCache) return this.etatServeurCache;
    try {
      const r = await api.getAtelierModel(this.projectId);
      this.etatServeurCache = r.modele;
      void localStore.cacheModel({ projectId: this.projectId, modele: JSON.stringify(r.modele), revision: r.revision, nativeId: r.nativeId, fetchedAt: new Date().toISOString() });
      this.emettre({ revisionServeur: r.revision, nativeId: r.nativeId });
      return r.modele;
    } catch {
      return modeleVide();
    }
  }

  private async persisterLots(): Promise<void> {
    if (this.termine) return;
    const lots = this.instantane.lots;
    await Promise.allSettled(lots.map((l, i) => localStore.putLot(versEntree(this.projectId, l, i, this.proprietaire))));
    this.ordre = lots.length;
  }

  private async retirerLotLocal(requestId: string): Promise<void> {
    try { await localStore.removeLot(this.projectId, requestId); }
    catch { /* Le retrait reste à réessayer ; un reçu serveur ne devient pas un échec métier. */ }
  }

  async envoyer(): Promise<void> {
    if (this.termine) return;
    // Un lot ajouté pendant la fin d'une séquence d'envoi ne doit pas attendre le prochain déclencheur : on relance.
    if (this.envoi) {
      this.relancer = true;
      return this.envoi;
    }
    this.envoi = (async () => {
      do {
        this.relancer = false;
        await this.envoyerSequence();
      } while (!this.termine && this.relancer && reachability.get() === "reachable");
    })().finally(() => {
      this.envoi = null;
      // Un réveil peut survenir après le dernier test de la boucle mais avant ce nettoyage.
      if (this.relancer && reachability.get() === "reachable") return this.envoyer();
    });
    return this.envoi;
  }

  private async envoyerSequence(): Promise<void> {
    const persistence = queuePersistenceStore.get(this.projectId);
    if (reachability.get() !== "reachable" || (typeof navigator !== "undefined" && !navigator.onLine) || this.instantane.readOnly || persistence.read !== "ready" || persistence.error || persistence.unsaved > 0 || (this.repriseEnCours && this.conflitsEnReprise.size === 0)) return;
    this.emettre({ envoiEnCours: true });
    let valides = 0;
    try {
      let garde = 0;
      while (garde++ < 1000) {
        if (this.termine || this.instantane.readOnly || reachability.get() !== "reachable" || (typeof navigator !== "undefined" && !navigator.onLine) || queuePersistenceStore.get(this.projectId).error || queuePersistenceStore.get(this.projectId).unsaved > 0) break;
        const lot = this.instantane.lots.find((l) => l.etat === "local");
        if (!lot) break;
        this.majLot(lot.enveloppe.requestId, { etat: "synchronisation" });
        const enveloppe: Enveloppe = { ...lot.enveloppe, baseRevision: this.instantane.revisionServeur };
        try {
          // Charge utile : une commande `solideExact.creer` part sans sa géométrie (le serveur la recalcule et n'en lit
          // que l'empreinte) ; le lot local, lui, reste complet (réducteur, cache serveur).
          const reponse = await api.postAtelierCommands(this.projectId, { ...enveloppe, commands: enveloppe.commands.map(allegerCommandeExacte) });
          this.projetLibre();
          await this.retirerLotLocal(lot.enveloppe.requestId);
          this.conflitsEnReprise.delete(lot.enveloppe.requestId);
          // L'état serveur local avance du lot validé : on l'applique au cache serveur.
          const base = await this.etatServeurLocal();
          try {
            // Une relecture croisée a pu déjà le contenir : il n'est pas appliqué deux fois.
            if (reponse.revision > this.instantane.revisionServeur) this.etatServeurCache = appliquerLot(base, enveloppe).etat;
          } catch {
            this.etatServeurCache = null;
          }
          // La file est relue après les attentes : un lot ajouté pendant l'envoi ne doit pas être perdu.
          const restants = this.instantane.lots.filter((l) => l.enveloppe.requestId !== lot.enveloppe.requestId);
          const revision = Math.max(reponse.revision, this.instantane.revisionServeur);
          this.emettre({ revisionServeur: revision, revision: revision + restants.filter((l) => l.etat === "local").length, lots: restants, dernierEffets: reponse.effets });
          valides += 1;
        } catch (err) {
          if (this.termine) break;
          if (err instanceof ApiError && !estEtudeOccupee(err)) this.projetLibre();
          if (err instanceof ApiError && err.status === 409) {
            const corps = err.body as { motif?: string } | null;
            if (corps?.motif === "revision") {
              // Quelqu'un d'autre a validé entre-temps : relire, rejouer la file, réessayer.
              await this.relireServeur();
              continue;
            }
            this.conflitsEnReprise.delete(lot.enveloppe.requestId);
            this.majLot(lot.enveloppe.requestId, { etat: "conflit", detail: (err.body as Record<string, unknown>) ?? { motif: err.serverMessage ?? "conflit" } });
            await this.relireServeur();
            continue;
          }
          // 404 d'une source de référence externe (DA-05-11) : refus définitif, pas une panne réseau.
          const sourceInconnue = err instanceof ApiError && err.status === 404 && ["source-inconnue", "publication-inconnue"].includes(String((err.body as { erreur?: string } | null)?.erreur));
          if (err instanceof ApiError && (err.status === 400 || err.status === 403 || err.status === 413 || err.status === 423 || sourceInconnue)) {
            this.conflitsEnReprise.delete(lot.enveloppe.requestId);
            this.majLot(lot.enveloppe.requestId, { etat: "refuse", detail: (err.body as Record<string, unknown>) ?? { message: err.serverMessage ?? `refusé (${err.status})` } });
            await this.relireServeur();
            continue;
          }
          if (estEtudeOccupee(err)) this.reprendrePlusTard();
          // Le serveur répond mais n'a pas pu enregistrer : le lot attend, et l'écran le dit.
          else if (err instanceof ApiError) this.emettre({ occupee: MESSAGE_ECHEC });
          // Réseau ou projet occupé : le lot repasse « local » et attend la joignabilité.
          if (!this.restaurerReprise(lot.enveloppe.requestId)) this.majLot(lot.enveloppe.requestId, { etat: "local" });
          break;
        }
      }
    } finally {
      await this.persisterLots();
      // Le journal suit les lots validés (annuler / rétablir s'y réfèrent).
      if (valides > 0) await this.chargerJournal();
      this.emettre({ envoiEnCours: this.repriseEnCours });
    }
  }

  private projetLibre(): void {
    this.reprisesOccupee = 0;
    if (this.instantane.occupee) this.emettre({ occupee: null });
  }

  /** Projet occupé : le serveur répond, rien n'est en pause ; la file repart après une courte attente. */
  private reprendrePlusTard(): void {
    const encore = this.reprisesOccupee < REPRISES_OCCUPEE;
    this.reprisesOccupee = encore ? this.reprisesOccupee + 1 : 0;
    this.emettre({ occupee: encore ? MESSAGE_OCCUPEE : MESSAGE_OCCUPEE_LONG });
    if (this.minuterieOccupee) clearTimeout(this.minuterieOccupee);
    this.minuterieOccupee = encore ? setTimeout(() => { this.minuterieOccupee = null; void this.envoyer(); }, PAUSE_OCCUPEE_MS) : null;
  }

  private majLot(requestId: string, patch: Partial<LotEnAttente>): void {
    this.emettre({ lots: this.instantane.lots.map((l) => (l.enveloppe.requestId === requestId ? { ...l, ...patch } : l)) });
  }

  /**
   * Relit l'état serveur et rejoue la file locale dessus (rebase) ; les lots incompatibles deviennent des brouillons
   * « conflit ». La file est lue après la dernière attente : un lot validé ou ajouté pendant la lecture reste à l'écran.
   */
  async relireServeur(revisionAttendue?: number): Promise<void> {
    try {
      for (;;) {
        const connue = this.instantane.revisionServeur;
        const r = await api.getAtelierModel(this.projectId);
        const valides = await this.lotsDejaValides(this.instantane.lots, r.revision);
        // Un lot validé pendant la lecture manque au modèle reçu, et n'est plus dans la file : le modèle est à relire.
        if (this.instantane.revisionServeur !== connue && this.instantane.revisionServeur > r.revision) continue;
        this.etatServeurCache = r.modele;
        void localStore.cacheModel({ projectId: this.projectId, modele: JSON.stringify(r.modele), revision: r.revision, nativeId: r.nativeId, fetchedAt: new Date().toISOString() });
        const rejeu = rejouerLots(r.modele, r.revision, this.instantane.lots.filter((l) => !valides.has(l.enveloppe.requestId)));
        this.emettre({ etat: rejeu.etat, revisionServeur: r.revision, revision: r.revision + rejeu.rejoues.length, nativeId: r.nativeId, chargement: "pret", horsLigne: false, lots: [...rejeu.rejoues, ...rejeu.incompatibles.map((i) => i.lot)] });
        for (const requestId of valides) await this.retirerLotLocal(requestId);
        break;
      }
      await this.persisterLots();
      await this.chargerJournal();
      void revisionAttendue;
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) this.emettre({ chargement: "aucun-modele" });
    }
  }

  /**
   * Lots de la file que le modèle lu à `revision` contient déjà (D-147) : page fermée ou réseau coupé entre la validation
   * et le retrait de la file. Leur `requestId` figure au journal, à cette révision au plus ; ils sont retirés au lieu
   * d'être rejoués sur un modèle qui les contient (le rejeu échouerait et les ferait passer pour des conflits). Un lot
   * validé après cette lecture n'y est pas : il reste rejoué.
   */
  private async lotsDejaValides(lots: LotEnAttente[], revision: number): Promise<Set<string>> {
    if (!lots.length) return new Set();
    try {
      const plusAncien = Math.min(...lots.map((l) => l.enveloppe.baseRevision));
      const j = await api.getAtelierJournal(this.projectId, Math.max(0, plusAncien - 50));
      const valides = new Set(j.entrees.filter((e) => e.resultRevision <= revision).map((e) => e.requestId));
      return new Set(lots.map((l) => l.enveloppe.requestId).filter((id) => valides.has(id)));
    } catch {
      return new Set(); // journal illisible : rejeu ordinaire
    }
  }

  private async chargerJournal(): Promise<void> {
    try {
      const j = await api.getAtelierJournal(this.projectId, Math.max(0, this.instantane.revisionServeur - 200));
      this.emettre({ journal: j.entrees.map(versJournal) });
    } catch {
      /* journal indisponible hors ligne : annuler / rétablir attendent */
    }
  }

  /** Relecture périodique : une entrée d'autrui postérieure à la révision connue déclenche une relecture du modèle. */
  private async suivreJournal(): Promise<void> {
    if (reachability.get() !== "reachable") return;
    try {
      const j = await api.getAtelierJournal(this.projectId, this.instantane.revisionServeur);
      if (j.entrees.length > 0) await this.relireServeur();
    } catch {
      /* silencieux : la joignabilité est suivie ailleurs */
    }
  }
}

function versJournal(e: AtelierJournalEntry): EntreeJournal {
  return { id: e.id, kind: e.kind, requestId: e.requestId, label: e.label, baseRevision: e.baseRevision, resultRevision: e.resultRevision, inverseOf: e.inverseOf, inverse: e.inverse };
}

// Position du terrain retirée à ce compte pendant que l'onglet est ouvert : le modèle en mémoire est vidé puis relu.
if (typeof window !== "undefined") window.addEventListener(EVENEMENT_POSITION_MASQUEE, (e) => void atelierClientExistant((e as CustomEvent<string>).detail)?.relireSansPosition());

export { atelierClientExistant };

/** Un client par projet et par onglet (la file locale est partagée par Dexie). */
export function atelierClient(projectId: string, options: OptionsClient = {}): AtelierClient {
  let c = atelierClientExistant(projectId);
  if (!c || c.termine) {
    c = new AtelierClient(projectId, options);
    inscrireClientOuvert(projectId, c);
    c.demarrage = c.demarrer();
  } else if (options.readOnly !== undefined) c.setReadOnly(options.readOnly);
  if (options.proprietaire !== undefined) c.proprietaire = options.proprietaire;
  return c;
}
