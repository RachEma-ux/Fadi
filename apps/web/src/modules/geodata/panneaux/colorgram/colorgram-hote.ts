/**
 * Colorgram, lot CG-B « branchement » (#692) : logique pure de l'hôte du panneau, hors React, branchée sur la persistance
 * CG-C (`apiColorgram`). Aucune donnée embarquée (D-GD-29) : ambiances et palettes de démonstration viennent du catalogue
 * lu en base ; « vide » est un état normal, affiché comme tel. Trois actions distinctes (décision CG-C du 5 décembre 2026) :
 * « Appliquer » écrit le brouillon de session, « Enregistrer le style avec la carte » passe par la révision de la carte,
 * « Enregistrer la palette » crée ou remplace une palette privée. Aucune valeur inventée : une erreur est dite, jamais
 * remplacée par une valeur de repli.
 */
import {
  COLORGRAM_MOODS, COLORGRAM_ROLES, estPaletteOrigine, rolesIndisponibles2D, createColorgramSession, validateColorgramSession, validatePalette, resolvePalette,
  type Mood, type MoodParameters, type PaletteV1, type Role, type RolesPresents2D, type SessionColorgram,
} from "@parcours/geodata-model";
import type { BrouillonColorgramRecu, CatalogueColorgramRecu, FavoriColorgramRecu, PaletteColorgramRecue } from "../../client";

/** Anti-rebond de l'écriture du brouillon après une modification de session. */
export const DELAI_BROUILLON_MS = 800;
/** Clé de session d'une carte non enregistrée : jamais écrite sur le serveur. */
export const SESSION_LOCALE = "local";

/** Erreur destinée à l'interface : son message (français, traduit par le dictionnaire) est affiché tel quel. */
export class ErreurColorgram extends Error {}

export const MESSAGES = {
  carteNonEnregistree: "Carte non enregistrée : Colorgram fonctionne dans cette page ; l’enregistrement du brouillon et du style nécessite une carte enregistrée.",
  conflitBrouillon: "Le brouillon a été modifié ailleurs : la version enregistrée a été rechargée, rien n’a été écrasé.",
  conflitCarte: "La carte a été modifiée ailleurs : rechargez-la avant d’enregistrer son style. Rien n’a été écrasé.",
  conflitPalette: "La palette a été modifiée ailleurs : la liste a été rechargée, rien n’a été écrasé.",
  nomPris: "Une autre de vos palettes porte déjà ce nom : choisissez-en un autre.",
  paletteIntrouvable: "Palette introuvable : la liste a été rechargée.",
  brouillonIndisponible: "Brouillon indisponible : les modifications restent dans cette page et ne sont pas enregistrées.",
  brouillonIllisible: "Brouillon enregistré illisible : une nouvelle session commence, le brouillon enregistré n’est pas modifié.",
  catalogueIndisponible: "Catalogue Colorgram indisponible.",
  palettesIndisponibles: "Palettes privées indisponibles.",
  brouillonEnregistre: "Brouillon enregistré.",
  styleEnregistre: "Style enregistré avec la carte.",
  styleNatif: "La carte reprend les couleurs natives.",
  editionRefusee: "Modification refusée par le modèle Colorgram.",
} as const;

export type EtatCharge = "chargement" | "chargees" | "vide" | "erreur";
export type PaletteNommee = { id: string; name: string; palette: PaletteV1 };

/** Erreur reçue du client (`ErreurGeoData` ou autre) lue sans importer le client (module pur). */
type ErreurRecue = { statut?: unknown; code?: unknown; message?: unknown; corps?: unknown };
const lire = (e: unknown): ErreurRecue => (typeof e === "object" && e !== null ? e as ErreurRecue : {});
export const estConflit = (e: unknown): boolean => lire(e).statut === 409 && lire(e).code === "revision_conflict";
export const estIntrouvable = (e: unknown): boolean => lire(e).statut === 404;
/** Message clair d'une erreur : celui du serveur ou du réseau, sinon un message générique ; jamais de valeur inventée. */
export function messageErreur(e: unknown): string {
  const m = lire(e).message;
  return typeof m === "string" && m.trim() ? m : "Action impossible. Réessayez.";
}

/** Métadonnées d'une entrée d'historique (identifiant et horodatage injectés pour les tests). */
export type Horloge = { id: () => string; maintenant: () => string };
export const horlogeNavigateur: Horloge = { id: () => crypto.randomUUID(), maintenant: () => new Date().toISOString() };

/** Palette du style enregistré avec la carte (champ `colorgram` de la réponse), validée par le modèle ; sinon null. */
export function paletteDeCarte(carte: unknown): PaletteV1 | null {
  if (typeof carte !== "object" || carte === null) return null;
  const style = (carte as { colorgram?: unknown }).colorgram;
  if (typeof style !== "object" || style === null) return null;
  const v = validatePalette((style as { palette?: unknown }).palette);
  return v.ok ? v.value : null;
}

/** Session neuve : palette d'origine, ou palette enregistrée avec la carte (brouillon = appliqué). */
export function sessionNeuve(cle: string, revisionCarte: string, enregistree: PaletteV1 | null, horloge: Horloge): SessionColorgram {
  const s = createColorgramSession(cle, revisionCarte, { id: horloge.id(), at: horloge.maintenant(), action: "Ouverture" });
  if (!enregistree) return s;
  const history = [{ ...s.history[0]!, snapshot: enregistree }];
  return { ...s, draft: enregistree, applied: enregistree, appliedStyle: resolvePalette(enregistree), history };
}

/** Brouillon reçu, revalidé par le modèle (aucune confiance aveugle dans le serveur). */
export function sessionDuBrouillon(b: BrouillonColorgramRecu): SessionColorgram | null {
  const v = validateColorgramSession(b.session);
  return v.ok ? v.value : null;
}

/** Restauration d'un instantané de l'historique (curseur inclusif) ; curseur hors bornes : session inchangée. */
export function allerA(session: SessionColorgram, cursor: number): SessionColorgram {
  const entree = session.history[cursor];
  return entree ? { ...session, cursor, draft: entree.snapshot } : session;
}

export const estAmbiance = (x: string): x is Mood => (COLORGRAM_MOODS as readonly string[]).includes(x);

/** Catalogue lu en base → paramètres d'ambiance et palettes de démonstration valides ; une entrée invalide est écartée. */
export function adapterCatalogue(c: CatalogueColorgramRecu): {
  parametres: ReadonlyMap<Mood, MoodParameters>; demonstrations: PaletteNommee[]; etats: { ambiances: EtatCharge; palettes: EtatCharge }; ecartees: number;
} {
  const parametres = new Map<Mood, MoodParameters>();
  let ecartees = 0;
  for (const a of c.ambiances) {
    if (estAmbiance(a.id) && [a.hue, a.saturation, a.lightness].every(Number.isFinite)) parametres.set(a.id, { hue: a.hue, saturation: a.saturation, lightness: a.lightness });
    else ecartees++;
  }
  const demonstrations: PaletteNommee[] = [];
  for (const p of c.palettes) {
    const v = validatePalette(p.palette);
    if (v.ok) demonstrations.push({ id: p.id, name: p.nom, palette: v.value });
    else ecartees++;
  }
  return { parametres, demonstrations, etats: { ambiances: c.etats.ambiances, palettes: c.etats.palettes }, ecartees };
}

export function adapterPersonnelles(palettes: readonly PaletteColorgramRecue[]): PaletteNommee[] {
  return palettes.flatMap((p) => {
    const v = validatePalette(p.palette);
    return v.ok ? [{ id: p.id, name: p.nom, palette: v.value }] : [];
  });
}

/** Favoris du compte, séparés par genre : une palette privée et une palette de démonstration n'ont pas la même clé. */
export interface FavorisParGenre { readonly demonstration: readonly string[]; readonly personnelle: readonly string[] }
export const favorisParGenre = (favoris: readonly FavoriColorgramRecu[]): FavorisParGenre => ({
  demonstration: favoris.filter((f) => f.genre === "demonstration").map((f) => f.paletteId),
  personnelle: favoris.filter((f) => f.genre === "personnelle").map((f) => f.paletteId),
});

/**
 * GWS-533 : renommer une palette privée. Révision attendue = celle de la liste ; un nom déjà porté par une autre palette
 * est refusé (l'enregistrement par nom la remplacerait sinon).
 */
export function choixRenommagePalette(id: string, nom: string, palettes: readonly PaletteColorgramRecue[]):
  { ok: true; id: string; revision: number; nom: string } | { ok: false; motif: "nomPris" | "paletteIntrouvable" } {
  const n = nom.trim();
  const cible = palettes.find((p) => p.id === id);
  if (!cible) return { ok: false, motif: "paletteIntrouvable" };
  if (palettes.some((p) => p.id !== id && p.nom.trim().toLocaleLowerCase("fr") === n.toLocaleLowerCase("fr"))) return { ok: false, motif: "nomPris" };
  return { ok: true, id, revision: cible.revision, nom: n };
}

/** Même palette (couleurs, liaisons des rôles, ambiance) : la provenance n'est dite que sur une égalité exacte. */
function memePalette(a: PaletteV1, b: PaletteV1): boolean {
  return a.mood === b.mood && a.colors.length === b.colors.length
    && a.colors.every((c, i) => c.hex.toLowerCase() === b.colors[i]!.hex.toLowerCase())
    && COLORGRAM_ROLES.every((r) => {
      const ca = a.colors.find((c) => c.id === a.bindings[r]), cb = b.colors.find((c) => c.id === b.bindings[r]);
      return (ca?.hex.toLowerCase() ?? null) === (cb?.hex.toLowerCase() ?? null);
    });
}

/**
 * GWS-557 : provenance de la palette appliquée, déduite par égalité exacte avec une palette privée ou de démonstration
 * (toutes celles qui sont identiques sont nommées) ; sinon « composée dans Colorgram » si les deux listes ont été lues,
 * « non évaluée » si l'une d'elles ne l'a pas été (null). Rien n'est supposé.
 */
export function provenancePalette(applique: PaletteV1, privees: readonly PaletteNommee[] | null, demonstrations: readonly PaletteNommee[] | null): string {
  const trouvees = (l: readonly PaletteNommee[] | null) => (l ?? []).filter((p) => memePalette(p.palette, applique)).map((p) => `« ${p.name} »`);
  const privee = trouvees(privees);
  if (privee.length) return `${privee.length > 1 ? "Palettes privées identiques" : "Palette privée"} ${privee.join(", ")}`;
  const demo = trouvees(demonstrations);
  if (demo.length) return `${demo.length > 1 ? "Palettes de démonstration identiques" : "Palette de démonstration"} ${demo.join(", ")}`;
  // Une liste non lue (null) peut contenir la palette : la provenance n'est pas affirmée.
  if (!privees || !demonstrations) return "Provenance de la palette non évaluée";
  return "Palette composée dans Colorgram";
}

/**
 * Bloc Colorgram de l'image exportée : null pour les couleurs natives (rien n'est peint). Un rôle n'est légendé que si
 * la carte exportée montre au moins un de ses objets (`presents`) : contour d'une zone active, par exemple.
 */
export function colorgramExporte(applique: PaletteV1, fond: "neutre" | "image", libelles: Readonly<Record<Role, string>>, privees: readonly PaletteNommee[] | null, demonstrations: readonly PaletteNommee[] | null, presents: RolesPresents2D):
  { provenance: string; style: string; roles: { libelle: string; couleur: string }[] } | null {
  if (estPaletteOrigine(applique)) return null;
  const style = resolvePalette(applique);
  const indisponibles = rolesIndisponibles2D(fond, presents);
  const roles = COLORGRAM_ROLES.filter((r) => applique.bindings[r] !== null && !indisponibles[r]).map((r) => ({ libelle: libelles[r], couleur: style.roles[r] }));
  if (!roles.length) return null;
  return { provenance: provenancePalette(applique, privees, demonstrations), style: style.styleRevision, roles };
}

/** « Enregistrer la palette » : un nom déjà pris par une palette privée la remplace (sous sa révision), sinon création. */
export function choixEnregistrementPalette(nom: string, palettes: readonly PaletteColorgramRecue[]):
  { type: "creer"; nom: string } | { type: "modifier"; id: string; revision: number; nom: string } {
  const n = nom.trim();
  const existante = palettes.find((p) => p.nom.trim().toLocaleLowerCase("fr") === n.toLocaleLowerCase("fr"));
  return existante ? { type: "modifier", id: existante.id, revision: existante.revision, nom: n } : { type: "creer", nom: n };
}

type Minuteur = { setTimeout: (f: () => void, ms: number) => unknown; clearTimeout: (id: unknown) => void };
export type EcrireBrouillon = (cle: string, revisionAttendue: number | null, session: SessionColorgram) => Promise<BrouillonColorgramRecu>;
export interface RappelsSynchro {
  /** Écriture réussie : nouvelle révision. */
  ecrit: (b: BrouillonColorgramRecu) => void;
  /** 409 : brouillon serveur (révision courante) à recharger ; la session locale en attente est abandonnée. */
  conflit: (b: BrouillonColorgramRecu | null) => void;
  /** Autre échec (réseau, plafond…) : la session reste en attente, réécrite à la prochaine modification. */
  erreur: (message: string) => void;
}

/**
 * Écriture du brouillon d'une carte enregistrée, sous révision attendue, avec anti-rebond. Une seule écriture à la fois ;
 * la dernière session programmée gagne. Jamais de dernier écrivain silencieux : un 409 rend la main à l'hôte.
 */
export class SynchroBrouillon {
  private enAttente: SessionColorgram | null = null;
  private minuteur: unknown = null;
  private enCours: Promise<void> | null = null;
  private arretee = false;
  /** Une seule recréation après un 404 : aucune boucle. */
  private recree = false;

  constructor(
    readonly cle: string,
    public revision: number | null,
    private readonly ecrire: EcrireBrouillon,
    private readonly rappels: RappelsSynchro,
    private readonly delai = DELAI_BROUILLON_MS,
    private readonly temps: Minuteur = { setTimeout: (f, ms) => globalThis.setTimeout(f, ms), clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>) },
  ) {}

  get attente(): boolean { return this.enAttente !== null || this.enCours !== null; }

  programmer(session: SessionColorgram): void {
    if (this.arretee) return;
    this.enAttente = session;
    if (this.minuteur !== null) this.temps.clearTimeout(this.minuteur);
    this.minuteur = this.temps.setTimeout(() => { this.minuteur = null; void this.vider(); }, this.delai);
  }

  /** Écrit tout de suite la session en attente (Appliquer, fermeture). */
  async vider(): Promise<void> {
    if (this.minuteur !== null) { this.temps.clearTimeout(this.minuteur); this.minuteur = null; }
    while (this.enCours) await this.enCours;
    const session = this.enAttente;
    if (!session || this.arretee) return;
    this.enAttente = null;
    let recreer = false;
    this.enCours = this.ecrire(this.cle, this.revision, session).then(
      (b) => { if (this.arretee) return; this.revision = b.revision; this.rappels.ecrit(b); },
      (e: unknown) => {
        if (this.arretee) return;
        if (estConflit(e)) {
          const corps = lire(e).corps as { brouillon?: BrouillonColorgramRecu } | undefined;
          const recu = corps?.brouillon ?? null;
          if (recu) this.revision = recu.revision;
          this.enAttente = null;
          this.rappels.conflit(recu);
        } else if (estIntrouvable(e) && this.revision !== null && !this.recree) {
          // Brouillon supprimé ailleurs : il est recréé une seule fois avec la session de cet onglet.
          this.revision = null;
          this.recree = true;
          this.enAttente ??= session;
          recreer = true;
        } else {
          this.enAttente ??= session;
          this.rappels.erreur(messageErreur(e));
        }
      },
    ).finally(() => { this.enCours = null; });
    await this.enCours;
    if (recreer) await this.vider();
  }

  arreter(): void {
    this.arretee = true;
    if (this.minuteur !== null) this.temps.clearTimeout(this.minuteur);
    this.minuteur = null;
    this.enAttente = null;
  }
}
