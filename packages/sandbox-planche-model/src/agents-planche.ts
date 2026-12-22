/**
 * Agents de la Planche, lot 0 (famille F23 « IA et assistants », feuille de route validée par le maître d'ouvrage le
 * 29 novembre 2026) : le **catalogue fermé** des actions qu'un assistant peut proposer, la validation d'une proposition
 * et son **exécution à blanc**. Pur : ni réseau, ni base, ni horloge, ni React.
 *
 * Règles (reprises de Studio et de l'assistant de l'Atelier) :
 *  - l'assistant ne dessine jamais lui-même : il propose un lot d'actions du catalogue ; une action absente du catalogue
 *    est refusée ; chaque action est une fonction de dessin de la Planche, **la même** que celle des scripts personnels
 *    et des extensions (`creerFonctionsPlanche`), donc les mêmes refus nommés ;
 *  - l'exécution à blanc ne modifie jamais le modèle reçu ; au premier refus, rien n'est gardé et le refus nomme
 *    l'action fautive ; sinon elle rend le modèle obtenu et le **bilan** (créés, modifiés, effacés) que la personne voit
 *    avant d'accepter ; l'application, en un seul pas d'annulation, se fait ailleurs (lot 3) et après son accord ;
 *  - une **portée** facultative borne ce que la proposition peut modifier ou effacer (ce qu'elle crée y entre) ; une
 *    écriture hors de la portée refuse toute la proposition ;
 *  - les **hypothèses** de l'assistant (valeurs qu'il a choisies) suivent la proposition jusqu'à l'aperçu ; elles ne
 *    sont jamais des exigences.
 *
 * Une action peut viser le résultat d'une action précédente du même lot par « $n » (n = rang de l'action, à partir
 * de 0) : `boite` puis `grouper { elements: "$0" }`.
 */
import { contexte, type Contexte, type Id, type Modele } from "./geometrie-libre.js";
import { creerFonctionsPlanche, ErreurScript, MAX_COPIES_SCRIPT, type CleErreurScript, type FonctionScript } from "./scripts.js";

import { effetsNatifs, estActionNative, executerActionNative, type IdActionNative } from "./agents-actions-natives.js";
import { suivreMenuiseries } from "./menuiseries-generees.js";
import { suivreSolsPlinthes } from "./sols-plinthes.js";
import { accord } from "@parcours/core-geometry/accord";
type ActionScriptAgent = Extract<FonctionScript, "ligne"|"rectangle"|"boite"|"pousser"|"deplacer"|"copier"|"tourner"|"grouper"|"composant"|"effacer">;
export type IdActionAgent = ActionScriptAgent | IdActionNative;

export const CONTRAT_ACTIONS_AGENT = "planche-actions/1";

/** Bornes d'une proposition. */
export const MAX_ACTIONS_PROPOSITION = 200;
export const MAX_HYPOTHESES_PROPOSITION = 50;
export const MAX_TEXTE_AGENT = 500;
export const MAX_NOM_PROPOSITION = 80;
export const MAX_PORTEE = 10_000;
/** Éléments traités par une proposition, toutes étapes cumulées (copies comprises : éléments × nombre). Mesure du 7.12 :
 * 500 copies de 5 éléments (2 500) prennent 7 s dans le fil de l’API, 1 000 éléments moins d’une seconde. */
export const MAX_TRAVAIL_PROPOSITION = 1_000;
/** Éléments créés par une proposition, toutes définitions comprises, cumulés étape par étape (un élément créé puis
 * effacé compte : le travail a eu lieu). */
export const MAX_ELEMENTS_CREES_PROPOSITION = 1_000;
/** Durée de la simulation entière d'une proposition d'agent (revue de #767) : contrôlée avant et après chaque étape,
 * en plus des bornes de travail ; une étape seule reste bornée par MAX_TRAVAIL_PROPOSITION. */
export const MAX_DUREE_SIMULATION_PROPOSITION_MS = 2_000;

// ————————————————————————————————————————————————————————————— Catalogue

/** Genre d'un paramètre : longueurs et points en mètres, angles en degrés. */
export type GenreParametre = "point" | "vecteur" | "nombre" | "positif" | "entier" | "id" | "ids" | "texte" | "reference-metier";

export interface ParametreAction {
  readonly nom: string;
  readonly genre: GenreParametre;
  readonly requis: boolean;
  readonly description: string;
  /** Unité lue par la Planche (« m », « degrés ») ; absent = sans unité. */
  readonly unite?: "m" | "degrés";
}

export interface ActionAgent {
  /** Identifiant stable de l'action (celui de la fonction de dessin des scripts). */
  readonly id: IdActionAgent;
  readonly titre: string;
  readonly description: string;
  readonly parametres: readonly ParametreAction[];
  /** Ce que l'action rend, réutilisable par « $n ». */
  readonly rend: "ids" | "id" | "rien";
}

const p = (nom: string, genre: GenreParametre, description: string, requis = true, unite?: "m" | "degrés"): ParametreAction => Object.freeze({ nom, genre, requis, description, ...(unite ? { unite } : {}) });
const ELEMENTS = p("elements", "ids", "Identifiant ou liste d'identifiants (faces, arêtes, objets) du contenu ouvert, ou « $n ».");

/**
 * Catalogue fermé, dans l'ordre de l'aide des scripts. Ne contient que des actions qui écrivent : la lecture passe par
 * les outils de lecture du serveur d'agents (lot 2). Une famille qui livre une commande l'ajoute ici dans la même PR
 * (règle adoptée le 29 novembre 2026).
 */
export const CATALOGUE_AGENT: readonly ActionAgent[] = Object.freeze([
  { id: "ligne", titre: "Ligne", rend: "ids", description: "Trace un segment entre deux points ; une face se forme si le segment ferme un contour plan.", parametres: [p("de", "point", "Premier point [x, y, z].", true, "m"), p("a", "point", "Second point [x, y, z].", true, "m")] },
  { id: "rectangle", titre: "Rectangle", rend: "id", description: "Trace un rectangle depuis un coin et deux côtés ; rend sa face.", parametres: [p("coin", "point", "Coin [x, y, z].", true, "m"), p("cote1", "vecteur", "Premier côté [dx, dy, dz].", true, "m"), p("cote2", "vecteur", "Second côté [dx, dy, dz].", true, "m")] },
  { id: "boite", titre: "Boîte", rend: "ids", description: "Rectangle horizontal poussé vers le haut ; rend ses faces et arêtes (à grouper pour en faire un objet).", parametres: [p("coin", "point", "Coin bas [x, y, z].", true, "m"), p("largeur", "positif", "Selon x.", true, "m"), p("profondeur", "positif", "Selon y.", true, "m"), p("hauteur", "positif", "Selon z.", true, "m")] },
  { id: "pousser", titre: "Pousser/Tirer", rend: "ids", description: "Pousse ou tire une face selon sa normale.", parametres: [p("face", "id", "Face, ou « $n » d'un rectangle."), p("distance", "nombre", "Distance signée.", true, "m")] },
  { id: "deplacer", titre: "Déplacer", rend: "rien", description: "Déplace des éléments d'un vecteur.", parametres: [ELEMENTS, p("vecteur", "vecteur", "Déplacement [dx, dy, dz].", true, "m")] },
  { id: "copier", titre: "Copier", rend: "ids", description: "Copie des éléments d'un vecteur, une ou plusieurs fois (réseau).", parametres: [ELEMENTS, p("vecteur", "vecteur", "Décalage entre deux copies [dx, dy, dz].", true, "m"), p("nombre", "entier", `Nombre de copies, 1 à ${MAX_COPIES_SCRIPT} (1 si absent).`, false)] },
  { id: "tourner", titre: "Faire pivoter", rend: "rien", description: "Fait pivoter des éléments autour d'un axe passant par un centre.", parametres: [ELEMENTS, p("centre", "point", "Centre [x, y, z].", true, "m"), p("axe", "vecteur", "Direction de l'axe [dx, dy, dz].", true, "m"), p("degres", "nombre", "Angle signé.", true, "degrés")] },
  { id: "grouper", titre: "Créer un groupe", rend: "id", description: "Groupe des éléments en un objet ; rend l'objet.", parametres: [ELEMENTS, p("nom", "texte", "Nom de l'objet.", false)] },
  { id: "composant", titre: "Créer un composant", rend: "id", description: "Fait des éléments un composant ; rend l'objet.", parametres: [ELEMENTS, p("nom", "texte", "Nom du composant.", false)] },
  { id: "effacer", titre: "Effacer", rend: "rien", description: "Efface des éléments.", parametres: [ELEMENTS] },
  {id:"declarerlocal",titre:"Déclarer un local",rend:"rien",description:"Associe un local à une face horizontale de la portée.",parametres:[p("face","id","Face horizontale racine."),p("numero","texte","Numéro explicite."),p("nom","texte","Nom du local."),p("usage","texte","Usage déclaré.",false)]},
  {id:"rattacherniveau",titre:"Rattacher au niveau",rend:"rien",description:"Rattache l’objet de la portée à un niveau existant, sans déplacer sa géométrie.",parametres:[p("objet","id","Occurrence racine."),p("niveau","reference-metier","Identifiant exact d’un niveau existant, lu seulement.")]},
  {id:"dimensionnerbaie",titre:"Redimensionner une baie",rend:"rien",description:"Régénère le mur natif sélectionné ; les baies et refus de percement restent contrôlés.",parametres:[p("mur","id","Occurrence du mur racine."),p("baie","reference-metier","Identifiant de la baie de ce mur."),p("largeur","positif","Largeur souhaitée.",true,"m"),p("hauteur","positif","Hauteur souhaitée.",true,"m")]},
  {id:"epaissirdalle",titre:"Modifier l’épaisseur d’une dalle",rend:"rien",description:"Régénère la dalle native sélectionnée en conservant ses trémies et son niveau.",parametres:[p("dalle","id","Occurrence de la dalle."),p("epaisseur","positif","Épaisseur souhaitée.",true,"m")]},
  {id:"epaissirtoiture",titre:"Modifier l’épaisseur d’une toiture",rend:"rien",description:"Régénère la toiture native sans changer sa pente ni sa forme.",parametres:[p("toiture","id","Occurrence de la toiture."),p("epaisseur","positif","Épaisseur souhaitée.",true,"m")]},
  {id:"elargirescalier",titre:"Modifier la largeur d’un escalier",rend:"rien",description:"Régénère une volée droite native intacte, en conservant le niveau, la position et l’identité.",parametres:[p("escalier","id","Occurrence de la volée droite native."),p("largeur","positif","Largeur souhaitée.",true,"m")]},
].map((a) => Object.freeze({ ...a, parametres: Object.freeze(a.parametres) })) as ActionAgent[]);

const PAR_ID: ReadonlyMap<string, ActionAgent> = new Map(CATALOGUE_AGENT.map((a) => [a.id, a]));

const SCHEMA_NOMBRE = { type: "number" } as const;
const SCHEMA_TRIPLET = { type: "array", items: SCHEMA_NOMBRE, minItems: 3, maxItems: 3 } as const;
const SCHEMA_REF = { type: "string", minLength: 1, maxLength: 128 } as const;

function schemaParametre(q: ParametreAction): Record<string, unknown> {
  const d = { description: q.unite ? `${q.description} (${q.unite})` : q.description };
  switch (q.genre) {
    case "point":
    case "vecteur": return { ...SCHEMA_TRIPLET, ...d };
    case "nombre": return { ...SCHEMA_NOMBRE, ...d };
    case "positif": return { type: "number", exclusiveMinimum: 0, ...d };
    case "entier": return { type: "integer", minimum: 1, maximum: MAX_COPIES_SCRIPT, ...d };
    case "id": return { ...SCHEMA_REF, ...d };
    case "reference-metier": return {...SCHEMA_REF,pattern:"^[a-zA-Z][a-zA-Z0-9-]{0,79}$",...d};
    case "ids": return { anyOf: [SCHEMA_REF, { type: "array", items: SCHEMA_REF, minItems: 1 }], ...d };
    case "texte": return { type: "string", maxLength: MAX_NOM_PROPOSITION, ...d };
  }
}

/** Schéma JSON des paramètres d'une action (pour la liste d'outils du serveur d'agents, lot 1). */
export function schemaAction(a: ActionAgent): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    properties: Object.fromEntries(a.parametres.map((q) => [q.nom, schemaParametre(q)])),
    required: a.parametres.filter((q) => q.requis).map((q) => q.nom),
  };
}

// ————————————————————————————————————————————————————————————— Proposition

export interface ActionProposee {
  readonly action: IdActionAgent;
  readonly params: Readonly<Record<string, unknown>>;
}

export interface HypotheseAgent {
  readonly texte: string;
  /** Ce qui l'a motivée (valeur absente, convention, demande). */
  readonly motif: string;
}

export interface PropositionAgent {
  readonly contrat: typeof CONTRAT_ACTIONS_AGENT;
  /** Nom de l'opération, montré à la personne et au journal d'annulation. */
  readonly nom: string;
  readonly actions: readonly ActionProposee[];
  readonly hypotheses: readonly HypotheseAgent[];
}

export type ErreurProposition = "forme_invalide" | "contrat_inconnu" | "action_inconnue" | "parametre_inconnu" | "parametre_manquant" | "parametre_invalide" | "trop_d_actions" | "reference_invalide";

export type ValidationProposition =
  | { readonly ok: true; readonly proposition: PropositionAgent }
  | { readonly ok: false; readonly erreur: ErreurProposition; readonly detail: string; /** Rang de l'action fautive. */ readonly action?: number };

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const texteBorne = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;
const MOTIF_REF = /^\$(\d{1,3})$/;
const estTriplet = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && Number.isFinite(x));
const estRef = (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= 128;

function genreValide(g: GenreParametre, v: unknown): boolean {
  switch (g) {
    case "point":
    case "vecteur": return estTriplet(v);
    case "nombre": return typeof v === "number" && Number.isFinite(v);
    case "positif": return typeof v === "number" && Number.isFinite(v) && v > 0;
    case "entier": return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_COPIES_SCRIPT;
    case "id": return estRef(v);
    case "reference-metier": return typeof v==="string" && /^[a-zA-Z][a-zA-Z0-9-]{0,79}$/.test(v);
    case "ids": return estRef(v) || (Array.isArray(v) && v.length > 0 && v.every(estRef));
    case "texte": return typeof v === "string" && v.length <= MAX_NOM_PROPOSITION;
  }
}

/**
 * Juge la forme d'une proposition reçue d'un agent (contrat, actions du catalogue, paramètres typés, références « $n »
 * vers une action **précédente** qui rend quelque chose). Le sens (élément introuvable, face attendue…) est jugé par
 * l'exécution à blanc.
 */
export function validerProposition(v: unknown): ValidationProposition {
  const ko = (erreur: ErreurProposition, detail: string, action?: number): ValidationProposition => ({ ok: false, erreur, detail, ...(action !== undefined ? { action } : {}) });
  if (!estObjet(v)) return ko("forme_invalide", "objet attendu");
  for (const k of Object.keys(v)) if (!["contrat", "nom", "actions", "hypotheses"].includes(k)) return ko("forme_invalide", `champ inconnu « ${k} »`);
  if (v.contrat !== CONTRAT_ACTIONS_AGENT) return ko("contrat_inconnu", `contrat attendu : ${CONTRAT_ACTIONS_AGENT}`);
  if (!texteBorne(v.nom, MAX_NOM_PROPOSITION)) return ko("forme_invalide", `nom : texte de 1 à ${MAX_NOM_PROPOSITION} caractères`);
  if (!Array.isArray(v.actions) || v.actions.length === 0) return ko("forme_invalide", "actions : liste non vide attendue");
  if (v.actions.length > MAX_ACTIONS_PROPOSITION) return ko("trop_d_actions", `au plus ${MAX_ACTIONS_PROPOSITION} actions`);
  const hyp = v.hypotheses ?? [];
  if (!Array.isArray(hyp) || hyp.length > MAX_HYPOTHESES_PROPOSITION) return ko("forme_invalide", `hypotheses : liste d'au plus ${MAX_HYPOTHESES_PROPOSITION} entrées`);
  const hypotheses: HypotheseAgent[] = [];
  for (const h of hyp) {
    if (!estObjet(h) || !texteBorne(h.texte, MAX_TEXTE_AGENT) || !texteBorne(h.motif, MAX_TEXTE_AGENT) || Object.keys(h).some((k) => k !== "texte" && k !== "motif")) return ko("forme_invalide", "hypothèse : { texte, motif } attendus");
    hypotheses.push(Object.freeze({ texte: h.texte, motif: h.motif }));
  }
  const actions: ActionProposee[] = [];
  for (const [i, a] of (v.actions as unknown[]).entries()) {
    if (!estObjet(a) || Object.keys(a).some((k) => k !== "action" && k !== "params")) return ko("forme_invalide", "action : { action, params } attendus", i);
    const def = typeof a.action === "string" ? PAR_ID.get(a.action) : undefined;
    if (!def) return ko("action_inconnue", `« ${String(a.action)} » n'est pas au catalogue`, i);
    const params = a.params ?? {};
    if (!estObjet(params)) return ko("forme_invalide", "params : objet attendu", i);
    for (const k of Object.keys(params)) if (!def.parametres.some((q) => q.nom === k)) return ko("parametre_inconnu", `${def.id} : paramètre « ${k} » inconnu`, i);
    for (const q of def.parametres) {
      const val = params[q.nom];
      if (val === undefined) {
        if (q.requis) return ko("parametre_manquant", `${def.id} : « ${q.nom} » manque`, i);
        continue;
      }
      if (!genreValide(q.genre, val)) return ko("parametre_invalide", `${def.id} : « ${q.nom} » attendu de genre ${q.genre}`, i);
      if (q.genre === "id" || q.genre === "ids") {
        for (const r of typeof val === "string" ? [val] : (val as string[])) {
          const m = MOTIF_REF.exec(r);
          if (!m && r.startsWith("$")) return ko("reference_invalide", `${def.id} : « ${r} » n'est pas une référence « $n »`, i);
          if (!m) continue;
          const n = Number(m[1]);
          if (n >= i || PAR_ID.get(actions[n]!.action)!.rend === "rien") return ko("reference_invalide", `${def.id} : « ${r} » doit viser une action précédente qui rend des éléments`, i);
        }
      }
    }
    actions.push(Object.freeze({ action: def.id, params: Object.freeze({ ...params }) }));
  }
  return { ok: true, proposition: Object.freeze({ contrat: CONTRAT_ACTIONS_AGENT, nom: v.nom.trim(), actions: Object.freeze(actions), hypotheses: Object.freeze(hypotheses) }) };
}

// ————————————————————————————————————————————————————————————— Exécution à blanc

export interface BilanProposition {
  readonly crees: readonly Id[];
  readonly modifies: readonly Id[];
  readonly effaces: readonly Id[];
}

export interface OptionsAblanc {
  /** Occurrence ouverte en édition ; absent = racine. */
  readonly dans?: Id;
  /** Sélection de la personne, lue comme dans un script. */
  readonly selection?: readonly Id[];
  /** Portée : seuls ces éléments (et ceux que la proposition crée) peuvent être modifiés ou effacés. Absent = aucune borne. */
  readonly portee?: readonly Id[];
  /** F23.3 : chaque étape et les cibles qu’elle désigne, et pas seulement le diff final. */
  readonly controlerChaqueEtape?: boolean;
  /** Borne cumulée de travail (revue Codex de #767) : une proposition d'agent est refusée avant de dépasser
   *  MAX_TRAVAIL_PROPOSITION éléments traités ou MAX_ELEMENTS_CREES_PROPOSITION éléments créés, toutes étapes comprises. */
  readonly budget?: boolean;
  /** Horloge en millisecondes pour la borne de durée (défaut : `performance.now`) ; injectable pour les tests. */
  readonly horloge?: () => number;
}

export type RefusAblanc =
  | { readonly genre: "action"; readonly action: number; readonly cle: CleErreurScript | "reference" | "natif"; readonly message: string }
  | { readonly genre: "hors_portee"; readonly elements: readonly Id[]; readonly message: string }
  | { readonly genre: "portee_invalide"; readonly message: string }
  | { readonly genre: "budget"; readonly action: number; readonly message: string };

export type ResultatAblanc =
  | { readonly ok: true; readonly modele: Modele; readonly bilan: BilanProposition; readonly resultats: readonly (Id | readonly Id[] | null)[] }
  | { readonly ok: false; /** Le modèle reçu, à l'identique. */ readonly modele: Modele; readonly refus: RefusAblanc };

/** Empreinte de ce qu'un élément du contexte montre : positions, matières, balises, transformation, nom. */
function empreintes(c: Contexte): Map<Id, string> {
  const pos = (s: Id) => { const q = c.sommets[s]?.position; return q ? [q.x, q.y, q.z] : null; };
  const e = new Map<Id, string>();
  for (const f of Object.values(c.faces)) e.set(f.id, JSON.stringify([f.exterieur.map(pos), f.trous.map((t) => t.map(pos)), f.materiauRecto, f.materiauVerso, f.balise, f.masquee]));
  for (const a of Object.values(c.aretes)) e.set(a.id, JSON.stringify([pos(a.a), pos(a.b), a.adoucie, a.masquee, a.balise, a.courbe]));
  for (const o of Object.values(c.occurrences)) e.set(o.id, JSON.stringify(o));
  return e;
}

/** Bilan entre deux états d'un même contexte, chaque liste triée. */
export function bilanEntre(avant: Contexte, apres: Contexte): BilanProposition {
  const a = empreintes(avant);
  const b = empreintes(apres);
  const crees = [...b.keys()].filter((id) => !a.has(id)).sort();
  const effaces = [...a.keys()].filter((id) => !b.has(id)).sort();
  const modifies = [...b.keys()].filter((id) => a.has(id) && a.get(id) !== b.get(id)).sort();
  return { crees, modifies, effaces };
}

/**
 * Exécute une proposition déjà validée sur une copie de travail du modèle : mêmes fonctions et mêmes refus que les
 * scripts. Le modèle reçu n'est jamais modifié.
 */
export function executerAblanc(proposition: PropositionAgent, modele: Modele, options: OptionsAblanc = {}): ResultatAblanc {
  const dans = options.dans;
  const refuser = (refus: RefusAblanc): ResultatAblanc => ({ ok: false, modele, refus });
  if (options.portee && options.portee.length > MAX_PORTEE) return refuser({ genre: "portee_invalide", message: `Portée : au plus ${MAX_PORTEE} éléments.` });
  const avant = contexte(modele, dans);
  const opts={ ...(dans !== undefined ? { dans } : {}), ...(options.selection ? { selection: options.selection } : {}) };
  let f=creerFonctionsPlanche(modele,opts);
  const effetsMetier=new Set<Id>();
  const derives=new Set<Id>();
  const resultats: (Id | readonly Id[] | null)[] = [];
  const admis=options.controlerChaqueEtape&&options.portee?new Set(options.portee):null;
  const refusPortee=(elements:readonly Id[])=>refuser({genre:"hors_portee",elements:[...new Set(elements)].sort(),
    message:"La proposition touche un élément hors de la portée donnée."});
  let avantEtape=avant;
  // Poids d'un élément : 1, plus le contenu de sa définition pour une occurrence (une copie de groupe recopie tout).
  const tailleContexte=(c:Contexte)=>Object.keys(c.faces).length+Object.keys(c.aretes).length+Object.keys(c.occurrences).length;
  const poids=(m:Modele,ids:readonly Id[])=>{const c=contexte(m,dans);return ids.reduce((n,id)=>{
    const o=c.occurrences[id];const d=o?m.definitions[o.definition]:undefined;return n+1+(d?tailleContexte(d.contenu):0);},0);};
  // Créations comptées par identifiant nouveau à chaque étape, pas par variation nette de taille : une création compensée
  // par une suppression dans le même geste compte aussi (contre-revue #767).
  const cles=(m:Modele)=>{const k=new Set<string>();const ajouter=(p:string,c:Contexte)=>{
    for(const id of Object.keys(c.faces))k.add(`${p}f:${id}`);for(const id of Object.keys(c.aretes))k.add(`${p}a:${id}`);
    for(const id of Object.keys(c.occurrences))k.add(`${p}o:${id}`);};
    ajouter("",m.racine);for(const [d,def] of Object.entries(m.definitions))ajouter(`${d}/`,def.contenu);return k;};
  const horloge=options.horloge??(()=>performance.now());
  const debut=options.budget?horloge():0;
  let travail=0,crees=0;
  const tropLong=()=>options.budget===true&&horloge()-debut>MAX_DUREE_SIMULATION_PROPOSITION_MS;
  const horsBudget=(i:number,quoi:string)=>refuser({genre:"budget",action:i,message:`Proposition trop lourde : ${quoi}.`});
  const resoudre = (v: unknown, i: number): unknown => {
    const un = (r: string): Id | readonly Id[] => {
      const m = MOTIF_REF.exec(r);
      if (!m) return r;
      const res = resultats[Number(m[1])];
      if (res === null || res === undefined || (Array.isArray(res) && res.length === 0)) throw new RefusReference(i, r);
      return res;
    };
    if (typeof v === "string") return un(v);
    if (Array.isArray(v) && v.every((x) => typeof x === "string")) return [...new Set((v as string[]).flatMap((r) => { const x = un(r); return typeof x === "string" ? [x] : [...x]; }))];
    return v;
  };
  for (const [i, a] of proposition.actions.entries()) {
    const def = PAR_ID.get(a.action)!;
    if(tropLong())return horsBudget(i,`plus de ${MAX_DUREE_SIMULATION_PROPOSITION_MS} ms de simulation`);
    const clesAvant=options.budget?cles(f.modele()):null;
    try {
      const args = def.parametres.map((q) => {
        const val = a.params[q.nom];
        if (val === undefined) return undefined;
        const r = q.genre === "id" || q.genre === "ids" ? resoudre(val, i) : val;
        // « face » attend un seul identifiant : une référence vers une liste d'un seul élément est admise.
        if(admis&&(q.genre==="id"||q.genre==="ids")){
          const ids=typeof r==="string"?[r]:Array.isArray(r)?r as Id[]:[];
          if(ids.some(id=>!admis.has(id))){throw new RefusPortee(ids.filter(id=>!admis.has(id)));}
        }
        if (q.genre === "id" && Array.isArray(r)) { if (r.length !== 1) throw new RefusReference(i, String(val)); return r[0]; }
        return r;
      });
      // Paramètre facultatif absent en dernière position : la fonction garde sa valeur par défaut.
      while (args.length > 0 && args[args.length - 1] === undefined) args.pop();
      if(options.budget){
        const ids=def.parametres.flatMap((q,k)=>q.genre==="ids"&&Array.isArray(args[k])?args[k] as Id[]:q.genre==="id"&&typeof args[k]==="string"?[args[k] as Id]:[]);
        const k=def.parametres.findIndex(q=>q.nom==="nombre");
        const fois=k>=0&&typeof args[k]==="number"&&Number.isFinite(args[k])?Math.max(1,Math.trunc(args[k] as number)):1;
        travail+=Math.max(1,poids(f.modele(),ids))*fois;
        if(travail>MAX_TRAVAIL_PROPOSITION)return horsBudget(i,`plus de ${MAX_TRAVAIL_PROPOSITION} éléments traités`);
      }
      let r: unknown;
      let supplement:readonly Id[]=[];
      const id=def.id;
      if(estActionNative(id)){
        if(dans!==undefined)return refuser({genre:"action",action:i,cle:"natif",message:`${id} : contexte racine requis.`});
        const avantNatif=f.modele();
        const x=executerActionNative(id,avantNatif,args);
        if(!x.ok)return refuser({genre:"action",action:i,cle:"natif",message:`${id} : ${x.erreur}.`});
        let modeleNatif=x.modele;
        if(id==="dimensionnerbaie"&&x.modele!==avantNatif){
          // Comme dans la Planche, au même pas : la menuiserie générée puis sol et plinthe suivent la baie. Une pose
          // distante (proposition acceptée côté serveur) ne passe pas par ce suivi local (revue Codex de #767).
          // Ces conséquences automatiques d'un changement admis sont admises avec lui.
          modeleNatif=suivreSolsPlinthes(suivreMenuiseries(x.modele));
          if(modeleNatif!==x.modele){
            const suiviCtx=bilanEntre(contexte(x.modele,dans),contexte(modeleNatif,dans));
            for(const k of [...suiviCtx.modifies,...suiviCtx.effaces,...suiviCtx.crees,...effetsNatifs(x.modele,modeleNatif)])derives.add(k);
            if(admis)for(const k of derives)admis.add(k);
          }
        }
        supplement=effetsNatifs(avantNatif,modeleNatif);
        for(const k of supplement)effetsMetier.add(k);
        f=creerFonctionsPlanche(modeleNatif,opts);
        r=null;
      }else r=f.api[id](...args);
      if(admis){
        const apres=contexte(f.modele(),dans);
        const b=bilanEntre(avantEtape,apres);
        const nouveaux=new Set(b.crees);
        const hors=[...b.modifies,...b.effaces,...supplement].filter(id=>!admis.has(id)&&!nouveaux.has(id));
        if(hors.length)return refusPortee(hors);
        for(const id of b.crees)admis.add(id);
        avantEtape=apres;
      }
      if(options.budget){
        for(const k of cles(f.modele()))if(!clesAvant!.has(k))crees++;
        if(crees>MAX_ELEMENTS_CREES_PROPOSITION)return horsBudget(i,`plus de ${MAX_ELEMENTS_CREES_PROPOSITION} éléments créés`);
        if(tropLong())return horsBudget(i,`plus de ${MAX_DUREE_SIMULATION_PROPOSITION_MS} ms de simulation`);
      }
      resultats.push(def.rend === "rien" ? null : (r as Id | readonly Id[] | null) ?? null);
    } catch (e) {
      if (e instanceof RefusPortee) return refusPortee(e.elements);
      if (e instanceof RefusReference) return refuser({ genre: "action", action: i, cle: "reference", message: `${def.id} : « ${e.ref} » ne vise aucun élément.` });
      if (e instanceof ErreurScript) return refuser({ genre: "action", action: i, cle: e.cle, message: e.message });
      return refuser({ genre: "action", action: i, cle: "execution", message: e instanceof Error ? e.message : String(e) });
    }
  }
  const obtenu = f.modele();
  const ecart=bilanEntre(avant,contexte(obtenu,dans));
  const creesEffaces=new Set([...ecart.crees,...ecart.effaces]);
  const encore=contexte(obtenu,dans);
  const nouveaux=effetsMetier.size?effetsNatifs(modele,obtenu):[];
  const modifies=[...new Set([...ecart.modifies,...nouveaux.filter(k=>effetsMetier.has(k)&&!creesEffaces.has(k)&&
    (Object.hasOwn(encore.occurrences,k)||Object.hasOwn(encore.faces,k)))])].sort();
  const bilan={...ecart,modifies};
  // Le bilan final est compris dans la mesure de durée (contre-revue #767).
  if(tropLong())return horsBudget(Math.max(0,proposition.actions.length-1),`plus de ${MAX_DUREE_SIMULATION_PROPOSITION_MS} ms de simulation`);
  if (options.portee) {
    const admis = new Set<Id>([...options.portee, ...bilan.crees, ...derives]);
    const hors = [...bilan.modifies, ...bilan.effaces].filter((id) => !admis.has(id)).sort();
    if (hors.length > 0) return refuser({ genre: "hors_portee", elements: hors, message: `La proposition touche ${accord(hors.length, "élément hors de la portée donnée.", "éléments hors de la portée donnée.")}` });
  }
  return { ok: true, modele: obtenu, bilan, resultats };
}

class RefusReference extends Error {
  constructor(readonly action: number, readonly ref: string) { super(ref); }
}

class RefusPortee extends Error {
  constructor(readonly elements:readonly Id[]){super("hors_portee");}
}
