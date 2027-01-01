/**
 * Calculs simultanés de l'application dans le navigateur (Compute Engine V3, §10.4). Chaque outil a son travailleur et
 * sa propre borne ; ce compte commun limite ceux qui calculent en même temps, noyaux exacts compris, pour que l'écran
 * et les gestes gardent un processeur.
 *
 * - Une place est prise au début d'un calcul et rendue à sa fin, quelle que soit l'issue. Un travailleur au repos n'en
 *   occupe aucune. Le délai d'un calcul part quand il commence, pas pendant l'attente.
 * - Les demandes passent dans leur ordre ; un travail de fond (contrôle que personne n'attend) passe après les autres.
 * - Hors budget : les scripts et les extensions, qui ont leurs propres bornes et attendent des réponses de l'application,
 *   et le chargement du noyau de l'Atelier, qui attend surtout le réseau. Une tâche de Studio lancée avant que son noyau
 *   soit chargé attend ce chargement en gardant sa place.
 *
 * Ni React ni DOM.
 */

/** Bornes de sûreté choisies par Fadi, pas des mesures. */
export const PLACES_NAVIGATEUR_MIN = 1;
export const PLACES_NAVIGATEUR_MAX = 3;
/** Places quand le navigateur ne dit pas combien de processeurs il a. */
export const PLACES_NAVIGATEUR_INCONNU = 2;

/** Un processeur reste à l'écran. */
export function placesNavigateur(processeurs: number | undefined): number {
  if (!processeurs || !Number.isFinite(processeurs)) return PLACES_NAVIGATEUR_INCONNU;
  return Math.min(PLACES_NAVIGATEUR_MAX, Math.max(PLACES_NAVIGATEUR_MIN, Math.floor(processeurs) - 1));
}

interface Demande { readonly fond: boolean; readonly entrer: (rendre: () => void) => void }

export class BudgetCalcul {
  private prises = 0;
  private readonly attente: Demande[] = [];

  constructor(private nombre: number) {}

  get places(): number { return this.nombre; }
  /** Fixe les places ; un calcul déjà commencé garde la sienne. */
  regler(places: number): void {
    this.nombre = places;
    this.servir();
  }

  get enCours(): number { return this.prises; }
  get enAttente(): number { return this.attente.length; }

  /** Appelle `entrer` dès qu'une place est libre, tout de suite s'il y en a une ; il reçoit de quoi la rendre. Rend de quoi renoncer à l'attente. */
  prendre(entrer: (rendre: () => void) => void, fond = false): () => void {
    const demande: Demande = { fond, entrer };
    this.attente.push(demande);
    this.servir();
    return () => {
      const i = this.attente.indexOf(demande);
      if (i >= 0) this.attente.splice(i, 1);
    };
  }

  /** Fait un calcul à son tour et rend toujours sa place ; `signal` met fin à l'attente, pas au calcul commencé. */
  executer<T>(faire: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    return new Promise((resoudre, rejeter) => {
      const abandonner = () => { renoncer(); rejeter(signal!.reason); };
      signal?.addEventListener("abort", abandonner, { once: true });
      const renoncer = this.prendre((rendre) => {
        signal?.removeEventListener("abort", abandonner);
        let calcul: Promise<T>;
        try { calcul = faire(); } catch (e) { calcul = Promise.reject(e); }
        resoudre(calcul.finally(rendre));
      });
    });
  }

  private servir(): void {
    while (this.prises < this.places && this.attente.length) {
      const attendue = this.attente.findIndex((d) => !d.fond);
      const [demande] = this.attente.splice(Math.max(0, attendue), 1);
      this.prises += 1;
      let rendue = false;
      demande!.entrer(() => {
        if (rendue) return;
        rendue = true;
        this.prises -= 1;
        this.servir();
      });
    }
  }
}

/** Budget de la page, partagé par tous les modules ; l'entrée du site le règle sur les processeurs de l'appareil. */
export const budgetNavigateur = new BudgetCalcul(PLACES_NAVIGATEUR_INCONNU);

/** Noyaux exacts de la page : chacun garde plusieurs dizaines de mégaoctets une fois chargé. */
const noyaux = new Map<string, () => void>();

/** `libererAuRepos` arrête ce noyau s'il ne calcule pas ; il se recharge à la demande suivante. */
export function declarerNoyau(nom: string, libererAuRepos: () => void): void { noyaux.set(nom, libererAuRepos); }

/** Un noyau démarre : les autres, s'ils sont au repos, rendent leur mémoire. */
export function noyauDemarre(nom: string): void {
  for (const [autre, liberer] of noyaux) if (autre !== nom) liberer();
}
