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

/** Contenu écrit toujours de la même façon : clés d'objet triées, fichier décrit par son nom, sa taille, son type et sa date. */
function empreinte(contenu: unknown): string {
  return JSON.stringify(contenu, (_cle, v: unknown) => {
    if (v instanceof File) return { fichier: v.name, taille: v.size, type: v.type, date: v.lastModified };
    if (v === null || typeof v !== "object" || Array.isArray(v)) return v;
    return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  }) ?? "";
}
export const memeContenu: Egal<unknown> = (a, b) => Object.is(a, b) || empreinte(a) === empreinte(b);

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
export const valeurAttendue = <T>(e: EtatSaisie<T>): T => {
  // La présence d'un envoi, pas sa valeur : `null` est une valeur envoyée comme une autre (nombre vidé).
  const dernier = e.envois.at(-1);
  return dernier ? dernier.attendu : e.base;
};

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
  if (i < 0) return e;
  const n = confirmer(e, i, serveur, egal);
  // Une autre valeur lue pendant l'envoi reste connue : elle a pu être écrite juste après la nôtre. Elle remplace un
  // champ intact, comme toute valeur du serveur ; sinon elle reste montrée. Une relecture de la nôtre l'efface.
  if (!e.autre || egal(e.autre.valeur, serveur)) return n;
  return n.envois.length === 0 && egal(n.saisie, n.base) ? ouvrirSaisie(e.autre.valeur) : { ...n, autre: e.autre };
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
  // Refus d'un envoi ancien par une valeur dont un envoi plus récent tient déjà compte : rien de nouveau à montrer.
  const dejaPrise = i < e.envois.length - 1 && egal(actuel, e.base);
  return { ...e, envois: e.envois.filter((x) => x.id !== id), autre: dejaPrise ? e.autre : { valeur: actuel }, echec: false };
}

/**
 * Formulaire à champs indépendants : une valeur changée ailleurs dans un champ que la personne n'a pas touché y est
 * reprise ; seuls les champs changés des deux côtés restent un écart. Valider n'efface donc pas ce qu'elle n'a pas écrit.
 * Pendant un envoi, rien ne bouge : sa réponse dira ce que porte le serveur. `lue` : la valeur montrée avant celle-ci.
 */
export function fusionnerChamps<T extends object>(e: EtatSaisie<T>, lue: T | null): EtatSaisie<T> {
  if (!e.autre || e.envois.length > 0) return e;
  const { valeur } = e.autre;
  const saisie = { ...e.saisie };
  for (const k of Object.keys(valeur) as (keyof T)[]) {
    if (memeContenu(saisie[k], e.base[k]) || (lue && memeContenu(saisie[k], lue[k]))) saisie[k] = valeur[k];
  }
  const ecart = (Object.keys(valeur) as (keyof T)[]).some((k) => !memeContenu(valeur[k], e.base[k]) && !memeContenu(valeur[k], saisie[k]));
  return ecart ? { ...e, saisie } : { ...e, saisie, base: valeur, autre: null };
}

/** À lever par une fonction d'envoi quand le serveur porte autre chose que la valeur lue. */
export class EcartServeur<T> extends Error {
  constructor(readonly actuel: T, readonly consigne = false) {
    super("Valeur modifiée sur le serveur depuis sa lecture");
  }
}

/**
 * Relecture juste avant d'écrire, là où l'API n'a pas de contrôle de version : refuse si le serveur porte autre chose que
 * la valeur lue. `voulue` : s'il porte déjà la valeur à écrire (réponse d'un premier envoi perdue), ce n'est pas un écart.
 */
export function exigerValeurLue<T>(lue: T, actuelle: T, voulue: T, egal: Egal<T> = Object.is): void {
  if (!egal(lue, actuelle) && !egal(voulue, actuelle)) throw new EcartServeur(actuelle);
}

/** Ce que l'écran dit quand le serveur porte autre chose que la valeur lue ; `saisie` : ce que le champ montre. */
export const avisEcart = (libelle: string, actuelle: string, saisie: string): string =>
  saisie.trim() === "" && actuelle !== ""
    ? `${libelle} : modifié entre-temps. La fiche contient maintenant « ${actuelle} ». Vous l’aviez laissé vide ; enregistrez pour effacer cette valeur.`
    : `${libelle} : modifié entre-temps. La fiche contient maintenant « ${actuelle === "" ? "vide" : actuelle} ». Votre saisie est gardée ; enregistrez pour la remplacer.`;

/** Le même avis pour un champ sans bouton, enregistré quand on le quitte. */
export const avisEcartChamp = (libelle: string, actuelle: string, saisie: string): string =>
  saisie.trim() === "" && actuelle !== ""
    ? `${libelle} : modifié entre-temps. La fiche contient maintenant « ${actuelle} ». Vous l’aviez laissé vide ; pour effacer cette valeur, revenez dans le champ, puis quittez-le.`
    : `${libelle} : modifié entre-temps. La fiche contient maintenant « ${actuelle === "" ? "vide" : actuelle} ». Votre saisie est gardée ; pour remplacer cette valeur, revenez dans le champ, puis quittez-le.`;

/** Le même avis pour ce qui ne s'écrit pas en une valeur (liste, cases à cocher). */
export const avisEcartSansValeur = (libelle: string): string => `${libelle} : modifié entre-temps. Votre saisie est gardée ; enregistrez pour la remplacer.`;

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
  /** Change quand la saisie est oubliée (`fermer`) : ce qui attendait encore son tour ne part plus. */
  private epoque = 0;
  /** Envois confiés à une file qui survit au rechargement. */
  private readonly durables = new Set<number>();
  /** Saisie dont l'appareil garde une copie (`saisie-sur-appareil.ts`). */
  private copiee: { readonly saisie: T } | null = null;
  private confiee: { saisie: T } | null = null;
  private chaine: Promise<void> = Promise.resolve();
  private readonly ecouteurs = new Set<() => void>();

  /** `champs` : formulaire dont chaque champ se reprend séparément (`fusionnerChamps`). */
  constructor(valeur: T, private readonly egal: Egal<T> = Object.is, private readonly champs = false) {
    this.courant = ouvrirSaisie(valeur);
    this.vue = valeur;
  }

  readonly etat = (): EtatSaisie<T> => this.courant;
  readonly abonner = (f: () => void): (() => void) => { this.ecouteurs.add(f); return () => { this.ecouteurs.delete(f); }; };

  private poser(e: EtatSaisie<T>) {
    if (e === this.courant) return;
    const lue = this.courant.autre?.valeur ?? null;
    this.courant = this.champs && e.autre && e.autre !== this.courant.autre ? fusionnerChamps(e as EtatSaisie<T & object>, lue as (T & object) | null) : e;
    for (const f of [...this.ecouteurs, ...suivis]) f();
  }

  /** Rien à garder : ni envoi, ni texte différent du serveur. */
  propre(): boolean {
    return this.courant.envois.length === 0 && this.egal(this.courant.saisie, this.courant.base);
  }

  /** Recharger ou fermer la page perdrait quelque chose : texte pas encore envoyé, ou envoi que rien ne reprendrait. */
  enDanger(): boolean {
    if (this.confiee && this.egal(this.courant.saisie, this.confiee.saisie)) return false;
    const dernier = this.courant.envois.at(-1);
    const surAppareil = this.copiee !== null && this.egal(this.courant.saisie, this.copiee.saisie);
    return (!surAppareil && !this.egal(this.courant.saisie, dernier ? dernier.saisie : this.courant.base)) || this.courant.envois.some((x) => !this.durables.has(x.id));
  }

  /** L'appareil garde cette saisie : recharger la rendra. Une frappe de plus la remet en danger jusqu'à sa propre copie. */
  noterCopie(saisie: T) { this.copiee = { saisie }; }
  /** Le texte tel qu'il est maintenant est dans une file qui survit au rechargement ; `false` : elle l'a rendu. */
  confier(oui: boolean) { this.confiee = oui ? { saisie: this.courant.saisie } : null; }

  affichee(): boolean { return this.ecouteurs.size > 0; }
  /** Repart de la valeur donnée, sans rien garder. */
  reprendre(valeur: T) { this.vue = valeur; this.poser(ouvrirSaisie(valeur)); }
  /**
   * Fiche enregistrée par l'écran lui-même, sans `soumettre` : `recue` devient la valeur du serveur, et ce qui a changé
   * depuis l'envoi reste à enregistrer. La valeur affichée peut retarder : elle a déjà été vue (`recevoir`).
   */
  enregistree(envoyee: T, recue: T) {
    const { saisie } = this.courant;
    const suite = this.egal(saisie, envoyee) ? recue
      : this.champs ? { ...recue, ...Object.fromEntries(Object.entries(saisie as object).filter(([k, v]) => !memeContenu(v, envoyee[k as keyof T]))) } : saisie;
    this.poser({ ...ouvrirSaisie(recue), saisie: suite });
  }
  /** Oublie le texte pas encore envoyé ; un envoi en cours va jusqu'au bout. */
  abandonnerTexte() { this.taper(this.courant.envois.at(-1)?.saisie ?? this.courant.base); }
  /** Déconnexion ou changement de compte : les envois encore en attente derrière un autre ne partent pas sous le compte suivant. */
  fermer() { this.epoque++; }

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
   * Valider alors que `autre` est montrée est une décision : l'écriture se fonde sur cette autre valeur. Une révision
   * attendue se lit dans `envoi`, au départ : lue à la validation, elle ferait refuser le second envoi en file.
   */
  soumettre(attendu: T, envoi: (base: T) => Promise<T>, { file = false }: OptionsEnvoi = {}): Promise<void> {
    const e = this.courant;
    const base = e.autre ? e.autre.valeur : e.base;
    const dernier = e.envois.at(-1);
    const fondee = dernier ? dernier.attendu : base;
    // Après un échec, on ne sait plus ce que porte le serveur (écriture faite, réponse perdue) : la validation part toujours.
    if (!e.echec && this.egal(attendu, fondee)) {
      // Même valeur écrite autrement (« 1,5 » puis « 1,50 ») : l'envoi en cours vaut pour la saisie telle qu'elle est maintenant.
      this.poser(dernier ? { ...e, envois: [...e.envois.slice(0, -1), { ...dernier, saisie: e.saisie }] } : ouvrirSaisie(base));
      return Promise.resolve();
    }
    const epoque = this.epoque;
    const id = this.suivant++;
    if (file) this.durables.add(id);
    this.poser({ saisie: e.saisie, base, envois: [...e.envois, { id, saisie: e.saisie, attendu }], autre: null, echec: false });
    const partir = async () => {
      if (epoque !== this.epoque) return;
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
export function saisiePour<T>(cle: string, valeur: T, egal?: Egal<T>, champs = false): SaisieGardee<T> {
  const connue = gardees.get(cle) as SaisieGardee<T> | undefined;
  if (connue) {
    // Rien à garder et plus aucun écran dessus : elle repart de la valeur du serveur. Jamais remplacée par une autre :
    // un second affichage de la même clé partage la même saisie.
    if (connue.propre() && !connue.affichee()) connue.reprendre(valeur);
    return connue;
  }
  const s = new SaisieGardee(valeur, egal, champs);
  gardees.set(cle, s as SaisieGardee<unknown>);
  return s;
}
/**
 * Une saisie que l'application retrouverait encore serait perdue par un rechargement. Un écran qui ne la retrouve pas à
 * son retour l'abandonne en se fermant (`abandonnerTexte`) : la question ne porte que sur ce qui peut encore être sauvé.
 */
export const saisieEnDanger = (): boolean => [...gardees].some(([cle, s]) => !estReglage(cle) && s.enDanger());
/**
 * Recharger, fermer l'onglet, quitter le site ou changer de langue : le navigateur demande confirmation tant qu'une saisie
 * serait perdue. Une fois pour toute l'application (`main.tsx`) ; changer d'écran dans Fadi garde la saisie et ne demande rien.
 */
export function prevenirAvantDePerdre(fenetre: Pick<Window, "addEventListener">): void {
  fenetre.addEventListener("beforeunload", (e) => {
    if (!saisieEnDanger()) return;
    e.preventDefault();
    e.returnValue = "";
  });
}

/** Saisies que le serveur n'a pas encore (texte pas envoyé, ou envoi sans réponse), avec la valeur du serveur dont elles partent. */
export const saisiesNonEnvoyees = (): { cle: string; saisie: unknown; base: unknown }[] =>
  [...gardees].filter(([cle, s]) => !estReglage(cle) && !s.propre()).map(([cle, s]) => ({ cle, saisie: s.etat().saisie, base: s.etat().base }));

/**
 * Brouillon d'un texte que le serveur ne connaît pas encore (commentaire, réponse, message, invitation, revue) : gardé
 * sous sa clé quand l'écran est quitté puis rouvert, comme toute saisie, et effacé une fois envoyé. Le premier élément
 * de la clé est toujours l'objet dont l'accès commande le brouillon (projet, paquet de revue).
 */
export const cleBrouillonGarde = (objet: string, ...suite: readonly (string | number | null)[]): string => ["brouillon", objet, ...suite.map((x) => x ?? "")].join(":");
/**
 * Réglage d'un panneau que rien n'envoie (cartouche d'une feuille à télécharger, coordonnées à tracer) : retrouvé quand le
 * panneau est rouvert et oublié comme les autres, mais ni compté comme une saisie à reprendre, ni défendu au rechargement.
 */
export const cleReglageGarde = (objet: string, ...suite: readonly (string | number | null)[]): string => ["reglage", objet, ...suite.map((x) => x ?? "")].join(":");
const estReglage = (cle: string): boolean => cle.startsWith("reglage:");
/** Un texte commencé attend sous cette clé : l'écran rouvre le formulaire où il a été écrit. */
export const brouillonGarde = (cle: string): boolean => { const s = gardees.get(cle); return !!s && !s.propre(); };
/**
 * Après un envoi accepté, l'écran affiché ou non : le brouillon est effacé s'il est encore ce qui a été envoyé. Rend
 * `false` s'il a changé depuis (le texte suivant reste).
 */
export function viderBrouillonGarde<T>(cle: string, envoye: (courant: T) => boolean): boolean {
  const s = gardees.get(cle) as SaisieGardee<T> | undefined;
  s?.confier(false);
  if (!s || s.propre()) return true;
  if (!envoye(s.etat().saisie)) return false;
  s.abandonnerTexte();
  return true;
}
/** Brouillon confié à la file des envois (il reste à l'écran jusqu'à l'accord du serveur), ou rendu par elle. */
export const confierBrouillonGarde = (cle: string, oui: boolean): void => gardees.get(cle)?.confier(oui);

/** La clé nomme cet objet (projet) : `etape:<projet>:<étape>:<champ>`, `brouillon:<projet>:…`. */
export const cleDe = (cle: string, objet: string): boolean => cle.split(":").includes(objet);
/** Projet devenu inaccessible : ses saisies ne peuvent plus partir. */
export function oublierSaisiesDe(objet: string): void {
  for (const [cle, s] of [...gardees]) if (cleDe(cle, objet)) { s.fermer(); s.abandonnerTexte(); gardees.delete(cle); }
}

/** Prévenu quand une saisie gardée change (compte des saisies à reprendre). */
const suivis = new Set<() => void>();
export const suivreSaisies = (f: () => void): (() => void) => { suivis.add(f); return () => { suivis.delete(f); }; };

/** Demande de création restée sans réponse : son contenu et sa clé. */
export interface MemoireDemande { demande: { contenu: string; cle: string } | null }
/** Par bouton : un panneau fermé puis rouvert après un échec renvoie la même demande, sans créer un second objet. */
const demandes = new Map<string, MemoireDemande>();
export function demandePour(bouton: string): MemoireDemande {
  let m = demandes.get(bouton);
  if (!m) demandes.set(bouton, m = { demande: null });
  return m;
}
/**
 * Clé à joindre à une demande de création : la même tant que le même contenu n'a pas été accepté, écran quitté ou non, pour
 * que le serveur la reconnaisse. À oublier une fois la demande acceptée (`demandePour(bouton).demande = null`).
 */
export function cleDeDemande(bouton: string, contenu: unknown, nouvelleCle: () => string = () => crypto.randomUUID()): string {
  const m = demandePour(bouton), texte = empreinte(contenu);
  if (m.demande?.contenu !== texte) m.demande = { contenu: texte, cle: nouvelleCle() };
  return m.demande.cle;
}
/** À la déconnexion et au changement de compte. */
export function oublierSaisies() {
  for (const s of gardees.values()) s.fermer();
  gardees.clear();
  for (const m of demandes.values()) m.demande = null;
}

/**
 * Champ vidé après un envoi accepté (commentaire, note) : seulement s'il contient encore ce qui a été envoyé.
 * S'emploie dans un `setState` : `setTexte(viderSiInchange(envoye))`.
 */
export const viderSiInchange = (envoye: string) => (courant: string): string => (courant.trim() === envoye.trim() ? "" : courant);

/** Même règle pour un formulaire repris de la réponse : `setSaisie(reprendreSiInchange(envoyee, recue))`. */
export const reprendreSiInchange = <T>(envoyee: T, recue: T, egal: Egal<T> = memeContenu) => (courante: T): T => (egal(courante, envoyee) ? recue : courante);

/**
 * Un seul envoi à la fois pour un bouton qui crée. Le blocage est immédiat (un double clic arrive avant le nouvel
 * affichage) ; un appel pendant l'envoi ne fait rien et rend `undefined`. `cle` identifie la demande (son contenu) : la même
 * demande renvoyée après un échec garde sa clé. Cela n'évite un doublon que si la route du serveur la reconnaît.
 */
export class UnSeulEnvoi {
  private occupe = false;
  /** `memoire` : demande sans réponse, partagée par les affichages successifs du même bouton (`demandePour`). */
  constructor(private readonly surChangement: (enCours: boolean) => void = () => undefined, private readonly nouvelleCle: () => string = () => crypto.randomUUID(), private readonly memoire: MemoireDemande = { demande: null }) {}

  readonly lancer = async <R>(contenu: unknown, envoi: (cle: string) => Promise<R>): Promise<R | undefined> => {
    if (this.occupe) return undefined;
    this.occupe = true;
    try {
      this.surChangement(true);
      const texte = empreinte(contenu);
      const demande = this.memoire.demande?.contenu === texte ? this.memoire.demande : { contenu: texte, cle: this.nouvelleCle() };
      this.memoire.demande = demande;
      const r = await envoi(demande.cle);
      // Remplacée entre-temps par une autre demande (panneau rouvert) : celle-ci reste gardée.
      if (this.memoire.demande === demande) this.memoire.demande = null;
      return r;
    } finally {
      this.occupe = false;
      this.surChangement(false);
    }
  };
}
