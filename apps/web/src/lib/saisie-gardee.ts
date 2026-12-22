/**
 * Saisie gardée pendant l'enregistrement : le seul mécanisme de l'application pour un champ (ou un formulaire) dont la
 * valeur vient du serveur et que la personne modifie. Sans React ni réseau.
 *
 * Règles :
 * 1. la valeur du serveur ne remplace la saisie que si la personne n'y a rien changé depuis l'envoi ;
 * 2. ce qui est validé pendant un envoi part ensuite, dans l'ordre, fondé sur ce que l'envoi précédent a écrit ;
 * 3. une valeur du serveur que cette saisie n'a pas écrite (autre membre, autre appareil) est rendue dans `autre` :
 *    l'écran la montre, la saisie reste ;
 * 4. un envoi en échec garde la saisie et lève `echec` : l'écran le dit, et valider de nouveau renvoie.
 *
 * `T` est une chaîne pour un champ, un objet pour un formulaire (passer alors `egal: memeContenu`).
 */

export type Egal<T> = (a: T, b: T) => boolean;
export const memeContenu: Egal<unknown> = (a, b) => Object.is(a, b) || JSON.stringify(a) === JSON.stringify(b);

/** Un envoi sans réponse : le texte tel qu'il était à l'envoi, et la valeur attendue du serveur (« 1,50 » → « 1.5 »). */
interface Envoi<T> { id: number; saisie: T; attendu: T }

export interface EtatSaisie<T> {
  /** Ce que la personne voit et modifie. */
  readonly saisie: T;
  /** Dernière valeur du serveur dont la saisie tient compte. */
  readonly base: T;
  readonly envois: readonly Envoi<T>[];
  /** Valeur différente trouvée sur le serveur, à montrer ; la saisie est restée. */
  readonly autre: { readonly valeur: T } | null;
  /** Le dernier envoi n'a pas abouti ; la saisie est restée. */
  readonly echec: boolean;
}

export const ouvrirSaisie = <T>(valeur: T): EtatSaisie<T> => ({ saisie: valeur, base: valeur, envois: [], autre: null, echec: false });

/** Ce que le serveur portera une fois les envois en cours aboutis. */
export const valeurAttendue = <T>(e: EtatSaisie<T>): T => e.envois.at(-1)?.attendu ?? e.base;

/** Une réponse (ou une relecture) porte la valeur de l'envoi `i` : la saisie ne la suit que si elle n'a pas changé depuis. */
function confirmer<T>(e: EtatSaisie<T>, i: number, serveur: T, egal: Egal<T>): EtatSaisie<T> {
  const envoi = e.envois[i]!;
  const intacte = i === e.envois.length - 1 && egal(e.saisie, envoi.saisie);
  return { saisie: intacte ? serveur : e.saisie, base: serveur, envois: e.envois.slice(i + 1), autre: null, echec: false };
}

/** Valeur du serveur relue, quelle qu'en soit la raison (réponse, relecture, autre membre). */
export function recevoir<T>(e: EtatSaisie<T>, serveur: T, egal: Egal<T> = Object.is): EtatSaisie<T> {
  const echo = e.envois.findIndex((x) => egal(x.attendu, serveur));
  if (echo >= 0) return confirmer(e, echo, serveur, egal);
  if (egal(serveur, e.base)) return e.autre ? { ...e, autre: null } : e;
  if (e.envois.length === 0 && (egal(e.saisie, e.base) || egal(e.saisie, serveur))) return ouvrirSaisie(serveur);
  return { ...e, autre: { valeur: serveur } };
}

export function reussir<T>(e: EtatSaisie<T>, id: number, serveur: T, egal: Egal<T> = Object.is): EtatSaisie<T> {
  const i = e.envois.findIndex((x) => x.id === id);
  // Déjà confirmé par une relecture : la réponse n'apprend rien de plus.
  return i < 0 ? e : confirmer(e, i, serveur, egal);
}

export function echouer<T>(e: EtatSaisie<T>, id: number): EtatSaisie<T> {
  return { ...e, envois: e.envois.filter((x) => x.id !== id), echec: true };
}

/**
 * Le serveur a refusé : il porte une valeur que la personne n'avait pas lue. `consigne` : la saisie refusée est déjà
 * gardée et montrée ailleurs (bandeau de conflit) ; le champ reprend alors le serveur s'il n'a pas changé depuis l'envoi.
 */
export function refuser<T>(e: EtatSaisie<T>, id: number, actuel: T, consigne: boolean, egal: Egal<T> = Object.is): EtatSaisie<T> {
  const i = e.envois.findIndex((x) => x.id === id);
  if (i < 0) return e;
  if (consigne && i === e.envois.length - 1 && egal(e.saisie, e.envois[i]!.saisie)) return ouvrirSaisie(actuel);
  return { ...e, envois: e.envois.filter((x) => x.id !== id), autre: { valeur: actuel }, echec: false };
}

/** À lever par une fonction d'envoi quand le serveur porte autre chose que la valeur lue. */
export class EcartServeur<T> extends Error {
  constructor(readonly actuel: T, readonly consigne = false) {
    super("Valeur modifiée sur le serveur depuis sa lecture");
  }
}

export interface OptionsEnvoi {
  /**
   * Les envois partent aussitôt vers une file qui garde elle-même l'ordre et survit au rechargement (mutations à
   * `scope`). Sinon, l'envoi suivant attend ici la fin du précédent.
   */
  file?: boolean;
}

/** L'état d'une saisie et ses envois ; vit hors du composant, un envoi continue donc si l'écran est quitté. */
export class SaisieGardee<T> {
  private courant: EtatSaisie<T>;
  private vue: T;
  private suivant = 1;
  private chaine: Promise<void> = Promise.resolve();
  private readonly ecouteurs = new Set<() => void>();

  constructor(valeur: T, private readonly egal: Egal<T> = Object.is) {
    this.courant = ouvrirSaisie(valeur);
    this.vue = valeur;
  }

  readonly etat = (): EtatSaisie<T> => this.courant;
  readonly abonner = (f: () => void): (() => void) => { this.ecouteurs.add(f); return () => { this.ecouteurs.delete(f); }; };

  private poser(e: EtatSaisie<T>) {
    if (e === this.courant) return;
    this.courant = e;
    for (const f of [...this.ecouteurs]) f();
  }

  /** Rien à garder : ni envoi, ni texte différent du serveur. */
  propre(): boolean {
    return this.courant.envois.length === 0 && this.egal(this.courant.saisie, this.courant.base);
  }

  taper(saisie: T) { this.poser({ ...this.courant, saisie }); }
  /** À appeler à chaque affichage : une valeur déjà vue est sans effet (l'écran peut retarder sur une réponse reçue). */
  recevoir(serveur: T) {
    if (this.egal(serveur, this.vue)) return;
    this.vue = serveur;
    this.poser(recevoir(this.courant, serveur, this.egal));
  }

  /**
   * Envoie la saisie courante si elle diffère de ce que le serveur porte ou va porter. `envoi` reçoit la valeur sur
   * laquelle l'écriture se fonde et rend celle que le serveur a enregistrée ; il lève `EcartServeur` sur un refus.
   * Valider alors que `autre` est montrée est une décision : l'écriture se fonde sur cette autre valeur.
   */
  soumettre(attendu: T, envoi: (base: T) => Promise<T>, { file = false }: OptionsEnvoi = {}): Promise<void> {
    const e = this.courant;
    // Dans une file, le serveur compare et le refus montre les deux valeurs : la base reste celle qui a été lue.
    const base = !file && e.autre ? e.autre.valeur : e.base;
    if (this.egal(attendu, e.envois.at(-1)?.attendu ?? base)) {
      if (e.envois.length === 0) this.poser(ouvrirSaisie(base));
      return Promise.resolve();
    }
    const fondee = file ? valeurAttendue(e) : base;
    const id = this.suivant++;
    this.poser({ saisie: e.saisie, base, envois: [...e.envois, { id, saisie: e.saisie, attendu }], autre: null, echec: false });
    const partir = async () => {
      try {
        const serveur = await envoi(file ? fondee : this.courant.base);
        this.poser(reussir(this.courant, id, serveur, this.egal));
      } catch (err) {
        if (err instanceof EcartServeur) this.poser(refuser(this.courant, id, err.actuel as T, err.consigne, this.egal));
        else this.poser(echouer(this.courant, id));
      }
    };
    if (file) return partir();
    this.chaine = this.chaine.then(partir);
    return this.chaine;
  }
}

/** Saisies non enregistrées gardées quand l'écran est quitté puis rouvert (même clé), jusqu'à la déconnexion. */
const gardees = new Map<string, SaisieGardee<unknown>>();
export function saisiePour<T>(cle: string, valeur: T, egal?: Egal<T>): SaisieGardee<T> {
  const connue = gardees.get(cle) as SaisieGardee<T> | undefined;
  if (connue && !connue.propre()) return connue;
  const s = new SaisieGardee(valeur, egal);
  gardees.set(cle, s as SaisieGardee<unknown>);
  return s;
}
export const oublierSaisies = () => gardees.clear();

/**
 * Champ vidé après un envoi accepté (commentaire, note) : seulement s'il contient encore ce qui a été envoyé.
 * S'emploie dans un `setState` : `setTexte(viderSiInchange(envoye))`.
 */
export const viderSiInchange = (envoye: string) => (courant: string): string => (courant.trim() === envoye.trim() ? "" : courant);

/**
 * Un seul envoi à la fois pour un bouton qui crée. Le blocage est immédiat (un double clic arrive avant le nouvel
 * affichage) ; un appel pendant l'envoi ne fait rien et rend `undefined`. `cle(contenu)` identifie la demande : la même
 * demande renvoyée après un échec garde sa clé, le serveur peut donc reconnaître l'objet déjà créé.
 */
export class UnSeulEnvoi {
  private occupe = false;
  private demande: { contenu: string; cle: string } | null = null;
  constructor(private readonly surChangement: (enCours: boolean) => void = () => undefined, private readonly nouvelleCle: () => string = () => crypto.randomUUID()) {}

  readonly lancer = async <R>(contenu: unknown, envoi: (cle: string) => Promise<R>): Promise<R | undefined> => {
    if (this.occupe) return undefined;
    this.occupe = true;
    this.surChangement(true);
    const texte = JSON.stringify(contenu) ?? "";
    if (this.demande?.contenu !== texte) this.demande = { contenu: texte, cle: this.nouvelleCle() };
    try {
      const r = await envoi(this.demande.cle);
      this.demande = null;
      return r;
    } finally {
      this.occupe = false;
      this.surChangement(false);
    }
  };
}
