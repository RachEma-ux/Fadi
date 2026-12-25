/**
 * Site de projet (lot SU-3) — opérations pures de la page : saisie des périmètres déclarés, géométrie du site depuis un
 * tracé, une zone d'étude ou un emplacement, compte rendu d'une lecture KML / KMZ, avertissements de confidentialité.
 * Aucune distance par défaut : un champ vide est « non défini ». Aucun réseau, aucun DOM.
 */
import {
  ECHELLES_PERIMETRE, empriseSite, formatNombre, libelleDistance, type EchellePerimetre, type GeometrieSite, type LectureKmlSite, type PerimetreAnalyse,
} from "@parcours/geodata-model";
import type { PlaceSiteRecue } from "./client";
import { MESSAGES_PLACE_SITE as M } from "./messages";

/** Libellés des échelles (français source, traduits par le dictionnaire). */
export const LIBELLES_ECHELLES: Record<EchellePerimetre, string> = { local: "Local", urbain: "Urbain", territorial: "Territorial", regional: "Régional" };

/** Saisie des quatre rayons (mètres, virgule ou point) → périmètres ; vide = non défini ; la première échelle fautive est nommée. */
export function perimetresDeSaisie(saisies: Readonly<Record<EchellePerimetre, string>>): { ok: true; perimetres: PerimetreAnalyse[] } | { ok: false; echelle: EchellePerimetre } {
  const perimetres: PerimetreAnalyse[] = [];
  for (const echelle of ECHELLES_PERIMETRE) {
    const t = (saisies[echelle] ?? "").trim().replace(/\s/g, "").replace(",", ".");
    if (t === "") { perimetres.push({ echelle, rayonM: null }); continue; }
    const n = Number(t);
    if (!Number.isFinite(n) || n <= 0) return { ok: false, echelle };
    perimetres.push({ echelle, rayonM: n });
  }
  return { ok: true, perimetres };
}

/** Saisie affichée d'un périmètre (vide s'il n'est pas défini). */
export const saisiesDe = (p: readonly PerimetreAnalyse[]): Record<EchellePerimetre, string> =>
  Object.fromEntries(ECHELLES_PERIMETRE.map((e) => { const r = p.find((x) => x.echelle === e)?.rayonM ?? null; return [e, r === null ? "" : String(r).replace(".", ",")]; })) as Record<EchellePerimetre, string>;

/** Polygone fermé depuis les sommets d'un tracé (au moins trois) ; sinon null. */
export function geometrieDeTrace(sommets: readonly (readonly [number, number])[]): GeometrieSite | null {
  if (sommets.length < 3) return null;
  const a = sommets.map((p) => [p[0], p[1]] as const);
  return { repere: "geographic", type: "Polygon", coordinates: [[...a, a[0]!]] };
}

/** Géométrie d'une zone d'étude (Polygon / MultiPolygon WGS 84) ; une annotation ou un autre type : null. */
export function geometrieDeZone(g: { type: string; coordinates: unknown }): GeometrieSite | null {
  if (g.type === "Polygon") return { repere: "geographic", type: "Polygon", coordinates: g.coordinates as never };
  if (g.type === "MultiPolygon") return { repere: "geographic", type: "MultiPolygon", coordinates: g.coordinates as never };
  return null;
}

/** Point d'un emplacement enregistré. */
export const geometrieDEmplacement = (e: { longitude: number; latitude: number }): GeometrieSite => ({ repere: "geographic", type: "Point", coordinates: [e.longitude, e.latitude] });

/**
 * Emprise sur laquelle cadrer la carte quand un site devient visible (fichier KML / KMZ lu, polygones choisis, site
 * activé) : celle de sa géométrie, comme à l'ouverture d'un site ; sans géométrie (aucun polygone retenu), rien : la
 * carte ne bouge pas. Une parcelle de quelques centaines de mètres carrés est invisible tant que la carte n'y est pas.
 */
export const empriseACadrer = (g: GeometrieSite | null): [number, number, number, number] | null => (g ? empriseSite(g) : null);

/**
 * Zoom le plus proche d'un cadrage sur un site (P.118 bis, T10) : celui des tuiles de la carte (18). Le cadrage commun
 * des emprises s'arrête au zoom 13 (un pixel ≈ 13 m à 46° de latitude) : une parcelle de 40 m n'y couvre que quelques
 * pixels, ce qui revient à ne pas cadrer.
 */
export const ZOOM_CADRAGE_SITE = 18;

/** Cible de caméra au retour d'un site ouvert par le menu Sites : emprise ou centre avec zoom. */
export type CibleSiteOuvert =
  | { readonly emprise: readonly [number, number, number, number]; readonly zoomMax: number }
  | { readonly lon: number; readonly lat: number; readonly zoom: number };

/**
 * Site ouvert par le menu « Sites » : sans parcelle cadastrale, sa zone indicative se cadre comme un site privé (jusqu'à
 * ZOOM_CADRAGE_SITE) ; sinon sa position calculée, au zoom 17 ; sans l'une ni l'autre, la carte ne bouge pas.
 */
export function cibleSiteOuvert(s: {
  readonly zone: { readonly anneau: readonly (readonly number[])[] } | null;
  readonly parcelle: unknown;
  readonly position: { readonly longitude: number; readonly latitude: number } | null;
}): CibleSiteOuvert | null {
  const anneau = s.zone?.anneau;
  if (anneau && anneau.length >= 3 && !s.parcelle) {
    const lons = anneau.map((q) => q[0]!), lats = anneau.map((q) => q[1]!);
    return { emprise: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)], zoomMax: ZOOM_CADRAGE_SITE };
  }
  return s.position ? { lon: s.position.longitude, lat: s.position.latitude, zoom: 17 } : null;
}

/** Vue de départ de la page : adresse d'une vue (sa caméra fait foi), restauration en cours, ou libre. */
export type VueInitiale = "attente" | "adresse" | "libre";

/**
 * Premier affichage de la Carte avec un site privé actif : emprise du site, une seule fois, quand le moteur est prêt et
 * que la dernière carte a été rouverte (sa caméra ne repasse pas par-dessus) ; jamais quand une adresse de vue fixe la
 * caméra, ni hors de l'onglet Carte, ni sans site actif confirmé. Quitter la Carte avant ce cadrage y renonce
 * (`cadrageInitialRenonce`) : au retour, la caméra publique de la carte est rétablie telle quelle.
 */
export function empriseCadrageInitial(e: {
  readonly dejaCadre: boolean; readonly vue: VueInitiale; readonly onglet: string; readonly moteurPret: boolean;
  readonly site: { readonly geometrie: GeometrieSite } | null;
  /** X-263 : la personne a déjà déplacé ou zoomé la carte avant l'arrivée du site ; sa vue est gardée. */
  readonly deplaceeParPersonne?: boolean;
}): [number, number, number, number] | null {
  if (e.dejaCadre || e.deplaceeParPersonne || e.vue !== "libre" || e.onglet !== "cartes" || !e.moteurPret || !e.site) return null;
  return empriseSite(e.site.geometrie);
}

/**
 * F9-010 : le premier ajout d'une couche ne cadre sur son étendue que si rien d'autre ne tient la vue : aucun site
 * de projet actif (son cadrage est gardé), aucune vue fixée par l'adresse ni déplacée par la personne.
 */
export function empriseAjoutCouche(e: {
  readonly emprise: [number, number, number, number] | null; readonly premiereCouche: boolean; readonly siteActif: boolean;
  readonly vueTenue: boolean;
}): [number, number, number, number] | null {
  if (!e.emprise || !e.premiereCouche || e.siteActif || e.vueTenue) return null;
  return e.emprise;
}

/** Le cadrage initial ne vaut que pour le premier affichage de la Carte : tout autre onglet y renonce. */
export function cadrageInitialRenonce(onglet: string): boolean {
  return onglet !== "cartes";
}

/** Lignes du compte rendu de lecture : ce qui est retenu, ce qui est écarté (texte source, nombres à part). */
export function compteRenduKml(l: LectureKmlSite): { libelle: string; nombre: number }[] {
  const e = l.ecartes;
  return [
    { libelle: "Polygones lus", nombre: l.polygones.length },
    { libelle: "Lignes écartées", nombre: e.lignes },
    { libelle: "Points écartés", nombre: e.points },
    { libelle: "Superpositions d'images écartées", nombre: e.superpositions },
    { libelle: "Modèles 3D écartés", nombre: e.modeles3d },
    { libelle: "Trajets écartés", nombre: e.trajets },
  ].filter((x, i) => i === 0 || x.nombre > 0);
}

/**
 * Avertissements de confidentialité affichés avec le site : ce qui est garanti (aucune requête du serveur vers un
 * fournisseur), ce qui ne l'est pas (tuiles de fond demandées par le navigateur).
 */
export function avertissementsConfidentialite(c: { actif: boolean; fondExterne: boolean }): string[] {
  const r = ["Le fichier KML / KMZ est lu dans ce navigateur et n'est jamais envoyé : seule la géométrie retenue est enregistrée, dans votre espace privé."];
  r.push(c.actif
    ? "Site privé actif : le serveur ne fait aucune requête vers un fournisseur externe (fond mondial du terrain suspendu)."
    : "Activez le site pour suspendre les requêtes du serveur vers les fournisseurs externes.");
  if (c.fondExterne) r.push("Le fond de carte choisi est demandé par votre navigateur au fournisseur : ses tuiles révèlent la zone affichée. Le fond neutre n'envoie rien.");
  return r;
}

/** A05 : phrase de la place d'un site ; la part et la distance sont arrondies, sans jamais arrondir un écart à rien. */
export function phrasePlaceSite(p: PlaceSiteRecue): string {
  if (p.etat === "sans-zone") return M.sansZone;
  if (p.etat === "dedans") return M.dedans(p.zone.nom);
  if (p.etat === "hors") return M.hors(p.zone.nom, p.distanceM < 1 ? M.distanceSousMetre : libelleDistance(p.distanceM));
  const part = p.partHors * 100;
  return M.partiel(p.zone.nom, part < 1 ? M.partSousUn : part > 99 ? M.partSuperieure : formatNombre(part, 0), p.autresZones);
}

type Cadre = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
/** Hauteur de carte couverte par un volet posé en bas, sur toute sa largeur (téléphone) ; un volet à côté n'en couvre pas. */
export function hauteurMasquee(carte: Cadre | undefined, volet: Cadre | undefined): number {
  if (!carte || !volet || volet.left > carte.left + 1 || volet.right < carte.right - 1 || volet.top <= carte.top) return 0;
  // Au moins 120 px de carte restent au cadrage : une marge plus haute que la carte serait refusée par le moteur.
  return Math.max(0, Math.min(carte.bottom - volet.top, carte.bottom - carte.top - 120));
}
