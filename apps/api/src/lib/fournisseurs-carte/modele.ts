/**
 * Fournisseurs de fonds de carte administrés par la plateforme (T11-1, plan du 21.12.2026). Pur : validation de la
 * saisie de l'administrateur et fiche rendue par l'API, sans jamais une valeur de secret.
 *
 * Arbitrages du 21.12.2026 :
 * - aucun accord de relais avec MapTiler : MapTiler n'est admis qu'en `cle-derivee` (clé restreinte posée à la main) ;
 * - `relais` seulement pour un fournisseur XYZ dont les conditions l'autorisent (référence déclarée par l'admin) ;
 * - seuls MapTiler et les fournisseurs déjà présents au catalogue GeoData (`registre/fournisseurs.json`) sont admis.
 *
 * Revue de A (P1, arbitrage du 21.12.2026) : deux natures de secret, jamais confondues.
 * - `cle-api` : clé **serveur**, du mode `relais` seulement ; jamais rendue au navigateur.
 * - `jeton-navigateur` : clé restreinte du mode `cle-derivee`, la seule qui puisse être remise au navigateur, et
 *   seulement si l'admin a confirmé à la pose qu'elle est restreinte à l'adresse de Fadi chez le fournisseur.
 * Changer de mode ne réutilise jamais le secret de l'autre nature : il faut en poser un.
 * Revue de A (P2) : chaque fournisseur a une liste fermée d'hôtes exacts (`HOTES_FOURNISSEURS`), vérifiée à la saisie
 * et avant toute résolution (relais, essai) ; un modèle d'adresse ne porte aucune donnée d'authentification en clair.
 */
import { validerModele } from "@parcours/geodata-model";

export const TYPES_FOURNISSEUR = ["maptiler", "xyz"] as const;
export const MODES_FOURNISSEUR = ["relais", "cle-derivee"] as const;
export const NATURES_SECRET = ["cle-api", "jeton-navigateur"] as const;
export type TypeFournisseur = (typeof TYPES_FOURNISSEUR)[number];
export type ModeFournisseur = (typeof MODES_FOURNISSEUR)[number];
export type NatureSecret = (typeof NATURES_SECRET)[number];
export const estNatureSecret = (x: unknown): x is NatureSecret => (NATURES_SECRET as readonly unknown[]).includes(x);

export const ID_MAPTILER = "maptiler";

/** Nature du secret qu'exige un mode : la clé serveur pour le relais, le jeton navigateur pour la clé dérivée. */
export const natureDuMode = (mode: ModeFournisseur): NatureSecret => (mode === "relais" ? "cle-api" : "jeton-navigateur");

/**
 * Hôtes exacts approuvés par fournisseur (revue de A, P2). Liste fermée, changée seulement par une revue de code : un
 * fournisseur du catalogue sans entrée ici n'a aucun hôte approuvé, et ses modèles sont refusés.
 */
export const HOTES_FOURNISSEURS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  [ID_MAPTILER]: Object.freeze(["api.maptiler.com"]),
});
export const hotesApprouves = (id: string): readonly string[] => (Object.hasOwn(HOTES_FOURNISSEURS, id) ? HOTES_FOURNISSEURS[id]! : []);

/**
 * Modèles d'adresse admis par fournisseur (revue de A, P2 ; arbitrage du coordinateur : modèles fermés). Chemin, style,
 * format et paramètres sont fixés ; l'authentification n'a qu'une place, le paramètre prévu, qui vaut `{cle}`. Liste
 * fermée, changée seulement par une revue de code ; un fournisseur sans entrée n'a aucun modèle admis.
 */
export const MODELES_FOURNISSEURS: Readonly<Record<string, readonly RegExp[]>> = Object.freeze({
  [ID_MAPTILER]: Object.freeze([
    /^https:\/\/api\.maptiler\.com\/maps\/[a-z0-9-]{1,64}(?:\/(?:256|512))?\/\{z\}\/\{x\}\/\{y\}(?:@2x)?\.(?:png|jpg|jpeg|webp)\?key=\{cle\}$/,
    /^https:\/\/api\.maptiler\.com\/tiles\/[a-z0-9-]{1,64}\/\{z\}\/\{x\}\/\{y\}\.(?:png|jpg|jpeg|webp)\?key=\{cle\}$/,
  ]),
});
export const modelesAdmis = (id: string): readonly RegExp[] => (Object.hasOwn(MODELES_FOURNISSEURS, id) ? MODELES_FOURNISSEURS[id]! : []);

/** Paramètres d'adresse qui portent une authentification : leur valeur ne peut être que le jeton `{cle}`. */
const PARAMETRE_SENSIBLE = /^(key|api[_-]?key|apikey|token|access[_-]?token|auth|authorization|signature|sig|secret|client[_-]?secret|password|pass|pwd)$/i;

/**
 * Contrôles propres à T11 sur un modèle d'adresse : modèle de la liste fermée, hôte approuvé, aucune authentification
 * en clair. Contre-revue de A (P2) : la correspondance avec un modèle admis est exigée sur **tous** les chemins, sur le
 * modèle brut, avant et indépendamment des autres contrôles ; un modèle que l'analyse d'adresse refuse est refusé
 * (jamais « zéro erreur »).
 */
export function controlerModeleFournisseur(id: string, modele: string, hotesDe: (id: string) => readonly string[] = hotesApprouves, modelesDe: (id: string) => readonly RegExp[] = modelesAdmis): string[] {
  const erreurs: string[] = [];
  if (!modelesDe(id).some((m) => m.test(modele))) {
    erreurs.push("Adresse de tuiles : modèle non admis pour ce fournisseur (chemin, style, format et paramètres fixés ; la clé seulement dans le paramètre prévu, valant {cle}).");
  }
  let u: URL;
  try { u = new URL(modele); } catch {
    erreurs.push("Adresse de tuiles illisible : refusée.");
    return erreurs;
  }
  if (u.username || u.password) erreurs.push("Adresse de tuiles : aucun identifiant ni mot de passe dans l'adresse ; la clé se pose à part.");
  for (const [nom, valeur] of u.searchParams) {
    if (PARAMETRE_SENSIBLE.test(nom) && valeur !== "{cle}") erreurs.push(`Adresse de tuiles : le paramètre « ${nom} » ne peut valoir que {cle} ; la clé se pose à part.`);
  }
  const hotes = hotesDe(id);
  if (!hotes.length) erreurs.push("Aucun hôte n'est approuvé pour ce fournisseur : la liste fermée des hôtes se change par une revue de code.");
  else if (!hotes.includes(u.hostname.toLowerCase())) erreurs.push(`Adresse de tuiles : hôte non approuvé pour ce fournisseur (admis : ${hotes.join(", ")}).`);
  return erreurs;
}

/**
 * Un modèle conservé est-il encore autorisé (forme GeoData et contrôles T11) ? Vérifié avant toute résolution (relais,
 * essai, remise d'un jeton navigateur) : une fiche enregistrée avant un resserrement de la liste fermée n'est plus servie.
 */
export const modeleAutorise = (id: string, modele: string): boolean => !validerModele(modele).length && !controlerModeleFournisseur(id, modele).length;

export interface StyleCarte { readonly id: string; readonly libelle: string; readonly modele: string }
export interface ConditionsFournisseur {
  /** Les conditions du fournisseur admettent que le serveur de Fadi relaie ses tuiles. */
  readonly relaisAutorise: boolean;
  /** Les conditions admettent l'export d'une composition sur ce fond. */
  readonly exportAutorise: boolean;
  /** Où ces conditions sont écrites (adresse des conditions, référence d'un accord) ; jamais une valeur secrète. */
  readonly reference: string | null;
  readonly justification: string | null;
}

export interface SaisieFournisseur {
  readonly id: string;
  readonly nom: string;
  readonly type: TypeFournisseur;
  readonly mode: ModeFournisseur;
  readonly actif: boolean;
  readonly styles: readonly StyleCarte[];
  readonly attribution: string;
  readonly zoomMax: number | null;
  readonly conditions: ConditionsFournisseur;
}

export type Jugement = { readonly ok: true; readonly valeur: SaisieFournisseur } | { readonly ok: false; readonly erreurs: readonly string[] };

const ID = /^[a-z][a-z0-9-]{1,39}$/;
const ID_STYLE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const texte = (x: unknown) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim() : "");
const texteOuNul = (x: unknown) => (texte(x) ? texte(x) : null);

/** Contexte du jugement : fournisseurs du catalogue GeoData et identifiants déjà pris par `GEODATA_FONDS`. */
export interface ContexteJugement {
  readonly catalogue: ReadonlySet<string>;
  readonly reserves: ReadonlySet<string>;
  /** Hôtes approuvés d'un fournisseur ; `HOTES_FOURNISSEURS` par défaut (remplaçable en test). */
  readonly hotes?: (id: string) => readonly string[];
  /** Modèles d'adresse admis d'un fournisseur ; `MODELES_FOURNISSEURS` par défaut (remplaçable en test). */
  readonly modeles?: (id: string) => readonly RegExp[];
}

/** Saisie complète d'un fournisseur (création ou remplacement). `id` vient de l'adresse pour un remplacement. */
export function jugerFournisseur(corps: unknown, ctx: ContexteJugement, idImpose?: string): Jugement {
  const erreurs: string[] = [];
  const c = (corps && typeof corps === "object" ? corps : {}) as Record<string, unknown>;
  const id = idImpose ?? (typeof c["id"] === "string" ? c["id"] : "");
  const nom = texte(c["nom"]);
  const type = c["type"];
  const mode = c["mode"];
  const attribution = texte(c["attribution"]);
  const z = c["zoomMax"] === null || c["zoomMax"] === undefined ? null : c["zoomMax"];
  const cond = (c["conditions"] && typeof c["conditions"] === "object" ? c["conditions"] : {}) as Record<string, unknown>;

  if (!ID.test(id)) erreurs.push("Identifiant invalide : 2 à 40 caractères, minuscules, chiffres et tirets, commençant par une lettre.");
  else if (ctx.reserves.has(id) || id === "neutre") erreurs.push("Cet identifiant est déjà celui d'un fond configuré sur ce serveur.");
  if (!(TYPES_FOURNISSEUR as readonly unknown[]).includes(type)) erreurs.push("Type : maptiler ou xyz.");
  if (!(MODES_FOURNISSEUR as readonly unknown[]).includes(mode)) erreurs.push("Mode : relais ou cle-derivee.");
  if (type === "maptiler" && id !== ID_MAPTILER) erreurs.push("Le type maptiler est réservé au fournisseur « maptiler ».");
  if (type === "xyz" && ID.test(id) && !ctx.catalogue.has(id)) erreurs.push("Ce fournisseur n'est pas au catalogue GeoData : seuls MapTiler et les fournisseurs du catalogue sont admis.");
  if (type === "xyz" && id === ID_MAPTILER) erreurs.push("« maptiler » est du type maptiler.");
  if (type === "maptiler" && mode === "relais") erreurs.push("MapTiler n'admet pas le relais sans accord écrit : choisissez la clé dérivée.");
  if (typeof c["actif"] !== "boolean") erreurs.push("Actif : vrai ou faux.");
  if (nom.length < 2 || nom.length > 60) erreurs.push("Le nom compte de 2 à 60 caractères.");
  if (attribution.length < 3 || attribution.length > 200) erreurs.push("Attribution obligatoire (conditions du fournisseur), 3 à 200 caractères.");
  if (z !== null && !(typeof z === "number" && Number.isInteger(z) && z >= 1 && z <= 24)) erreurs.push("Zoom maximal : entier de 1 à 24, ou vide.");

  const styles: StyleCarte[] = [];
  const brut = Array.isArray(c["styles"]) ? c["styles"] : [];
  if (brut.length < 1 || brut.length > 10) erreurs.push("De 1 à 10 styles.");
  for (const s of brut.slice(0, 10)) {
    const g = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
    const sid = typeof g["id"] === "string" ? g["id"] : "";
    const libelle = texte(g["libelle"]);
    const modele = typeof g["modele"] === "string" ? g["modele"].trim() : "";
    if (!ID_STYLE.test(sid)) erreurs.push("Identifiant de style invalide.");
    else if (styles.some((x) => x.id === sid)) erreurs.push(`Style en double : ${sid}.`);
    if (libelle.length < 1 || libelle.length > 60) erreurs.push("Le libellé d'un style compte de 1 à 60 caractères.");
    if (modele.length > 500) erreurs.push("Adresse de tuiles trop longue.");
    else {
      erreurs.push(...validerModele(modele));
      // Contre-revue de A (P2) : la liste fermée est jugée même quand la forme GeoData a déjà échoué.
      if (ID.test(id)) erreurs.push(...controlerModeleFournisseur(id, modele, ctx.hotes, ctx.modeles));
      else erreurs.push("Adresse de tuiles : modèle non admis pour ce fournisseur (chemin, style, format et paramètres fixés ; la clé seulement dans le paramètre prévu, valant {cle}).");
    }
    styles.push({ id: sid, libelle, modele });
  }

  const conditions: ConditionsFournisseur = {
    relaisAutorise: cond["relaisAutorise"] === true,
    exportAutorise: cond["exportAutorise"] === true,
    reference: texteOuNul(cond["reference"]),
    justification: texteOuNul(cond["justification"]),
  };
  if (conditions.reference && conditions.reference.length > 300) erreurs.push("Référence des conditions : 300 caractères au plus.");
  if (conditions.justification && conditions.justification.length > 500) erreurs.push("Justification : 500 caractères au plus.");
  if (mode === "relais" && (!conditions.relaisAutorise || !conditions.reference)) {
    erreurs.push("Relais : déclarez que les conditions du fournisseur l'autorisent, avec leur référence.");
  }
  if (conditions.exportAutorise && (!conditions.reference || !conditions.justification)) {
    erreurs.push("Export autorisé : référence des conditions et justification obligatoires.");
  }
  if (erreurs.length) return { ok: false, erreurs: [...new Set(erreurs)] };
  return { ok: true, valeur: { id, nom, type: type as TypeFournisseur, mode: mode as ModeFournisseur, actif: c["actif"] as boolean, styles, attribution, zoomMax: z as number | null, conditions } };
}

/** Le fournisseur exige-t-il une clé (jeton `{cle}` dans un de ses modèles) ? */
export const cleRequise = (styles: readonly StyleCarte[]) => styles.some((s) => s.modele.includes("{cle}"));

/** Lien des données associées d'un secret : le chiffré n'est ouvrable que pour cette ligne. */
export const lienSecret = (fournisseurId: string, nature: NatureSecret) => `fournisseurs_carte_secrets:${fournisseurId}:${nature}`;

/** Valeur d'un secret saisie par l'admin : 1 à 2000 caractères visibles, sans espace ni caractère de contrôle. */
export function jugerValeurSecret(x: unknown): { ok: true; valeur: string } | { ok: false; erreur: string } {
  if (typeof x !== "string" || !x.length) return { ok: false, erreur: "Valeur absente." };
  if (x.length > 2000) return { ok: false, erreur: "Valeur trop longue (2000 caractères au plus)." };
  if (/[\s\p{Cc}]/u.test(x)) return { ok: false, erreur: "La valeur ne doit contenir ni espace ni caractère de contrôle." };
  return { ok: true, valeur: x };
}

export interface LigneFournisseur extends SaisieFournisseur {
  readonly revision: number;
  readonly creeLe: string;
  readonly modifieLe: string;
}
export interface MetaSecret { readonly nature: NatureSecret; readonly poseLe: string; readonly origineConfirmee: boolean }

/** Fiche rendue à l'administrateur : jamais une valeur, un extrait ni une empreinte de secret. */
export function ficheFournisseur(l: LigneFournisseur, secrets: readonly MetaSecret[]) {
  const requise = cleRequise(l.styles);
  const natureCle = natureDuMode(l.mode);
  // Clé dérivée : seul un jeton navigateur dont l'origine a été confirmée à la pose est utilisable.
  const presente = secrets.some((s) => s.nature === natureCle && (natureCle !== "jeton-navigateur" || s.origineConfirmee));
  return {
    id: l.id, nom: l.nom, type: l.type, mode: l.mode, actif: l.actif, styles: l.styles, attribution: l.attribution,
    zoomMax: l.zoomMax, conditions: l.conditions, revision: l.revision, creeLe: l.creeLe, modifieLe: l.modifieLe,
    secrets: NATURES_SECRET.map((nature) => {
      const s = secrets.find((x) => x.nature === nature);
      return { nature, present: !!s, poseLe: s?.poseLe ?? null, origineConfirmee: s?.origineConfirmee ?? false };
    }),
    natureCle,
    cleRequise: requise,
    utilisable: l.actif && (!requise || presente),
  };
}
