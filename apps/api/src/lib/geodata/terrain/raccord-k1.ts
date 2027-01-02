import { z } from "zod";
import { FORMAT_K1, lireEnveloppeSite, type EnveloppeSiteGeoData } from "@parcours/geodata-model";
import { empreinteAltitude, exigerUsage, lireProfilVerifie, projectionLocale, ServiceRefuse, sourcePubliee, transformer, verifierVersionProfil, type Executeur, type SourceTerrain } from "./services.js";
import type { StockageTerrain } from "./stockage.js";

const choix = z.strictObject({
  produit: z.enum(["MNT", "MNS"]), versionId: z.string().min(1).max(256),
  empreinte: z.string().regex(/^[a-f0-9]{64}$/), systemeVertical: z.string().trim().min(1).max(256),
});
const parametres = z.strictObject({
  site: z.unknown(), nord: z.number().min(0).lt(360), zero: z.number().nullable(), terrain: choix.nullable(),
});
function verifier(condition: unknown): asserts condition {
  if (!condition) throw new ServiceRefuse(422, "k1_incompatible", "Référence de site ou terrain non vérifiable.");
}

function qualifier(s: SourceTerrain, systeme: string) {
  for (const usage of ["consultation", "calcul", "stockage", "partage", "export", "telechargement"] as const) exigerUsage(s, usage);
  const v = s.referenceVerticale;
  verifier(v.statut === "declaree" && (v.code ?? v.libelle) === systeme);
  verifier(Number.isFinite(s.pas) && s.pas > 0);
}

/** X-015 : raison de chaque lacune. La grille entière du relevé s'étend jusqu'au point (« sans donnée ») ou non (« hors
 * emprise ») ; null si les bornes de la grille sont inconnues. */
export function absencesK1(bornes: SourceTerrain["bornes"] | undefined, natifs: readonly (readonly [number, number])[], valeurs: readonly unknown[]) {
  if (!bornes || bornes.length !== 4 || !bornes.every(Number.isFinite)) return null;
  const [ouest, sud, est, nord] = bornes;
  let horsEmprise = 0, sansDonnee = 0;
  natifs.forEach(([x, y], i) => {
    if (valeurs[i] !== null) return;
    if (x >= ouest && x <= est && y >= sud && y <= nord) sansDonnee++; else horsEmprise++;
  });
  return { horsEmprise, sansDonnee };
}

/** Le relief lu au point fait partie des versions du site : il se vérifie dans le registre des reliefs, pas dans celui des couches. */
export async function autoriserReliefsSite(ex: Executeur, sources: EnveloppeSiteGeoData["sources"]): Promise<void> {
  for (const r of sources.filter((x) => x.rubrique === "terrain")) {
    const s = await sourcePubliee(ex, r.versionId).catch((e: unknown) => {
      if (e instanceof ServiceRefuse && e.statut === 404) return null;
      throw e;
    });
    if (!s || await empreinteAltitude(ex, s) !== r.empreinteVersion) throw new ServiceRefuse(403, "k1_indisponible", "Une version du site n’est plus transmissible.");
    for (const usage of ["partage", "export"] as const) exigerUsage(s, usage);
  }
}

/** L'hôte vérifie la portée du compte. Ni les cotes, ni la grille, ni les droits du document
 * ne sont des entrées de calcul. Une seule ouverture hors cache pour tous les rangs. */
export async function resoudreK1(ex: Executeur, stockage: StockageTerrain | null, brut: unknown,
  autoriser: (site: EnveloppeSiteGeoData) => Promise<void>) {
  const demande = parametres.safeParse(brut);
  verifier(demande.success);
  const { nord, zero, terrain } = demande.data;
  const lecture = lireEnveloppeSite(demande.data.site);
  verifier(lecture.ok);
  const site = lecture.enveloppe;
  const { point, rayonM, nature } = site.reference.entree;
  verifier(nature === "point" && point && Math.abs(point.lat) < 90 && site.sources.length <= 500);
  await autoriser(site);
  const repere = { crs: "EPSG:4326", axes: "lon-lat", origine: { lon: point.lon, lat: point.lat }, nord, zero,
    systemeVertical: terrain?.systemeVertical ?? null,
    unites: { position: "deg", nord: "deg", dessin: "m", altitude: "m" } };
  const base = { format: FORMAT_K1, site, repere,
    contexte: site.sources.flatMap((s,i) => s.rubrique === "terrain" ? [] : [i]) };
  const portee = { empreinteSite: site.empreinte, versionsAutorisees: site.sources.map(({ versionId, empreinteVersion }) => ({ versionId, empreinteVersion })) };
  if (!terrain) {
    verifier(zero === null);
    return { contrat: { ...base, terrain: null }, portee, recu: null, qualification: null };
  }
  verifier(zero !== null && rayonM && rayonM > 0 && rayonM <= 10000);
  const s = await verifierVersionProfil(ex, terrain, terrain.produit);
  qualifier(s, terrain.systemeVertical);
  // Échantillonnage centré, sans suréchantillonner la source. Au plus 199 x 199 points.
  const demi = Math.min(99, Math.floor(rayonM / s.pas));
  verifier(demi >= 1);
  const cote = 2 * demi + 1, pas = rayonM / demi;
  const metriques = Array.from({ length: cote * cote }, (_,i): [number,number] =>
    [(i % cote - demi) * pas, (Math.floor(i / cote) - demi) * pas]);
  const projection = projectionLocale(point.lon,point.lat);
  const positions = await transformer(ex, metriques, projection, 4326);
  verifier(positions.every(([x,y]) => Math.abs(x - point.lon) < 180 && Math.abs(y) < 90));
  const natifs = await transformer(ex, metriques, projection, s.srid);
  const valeurs = await lireProfilVerifie(stockage, s, terrain.empreinte, natifs);
  verifier(valeurs.length === positions.length);
  const profils = Array.from({ length: cote }, (_,i) => positions.slice(i*cote,(i+1)*cote).map(([lon,lat],j) => {
    const valeur = valeurs[i*cote+j];
    verifier(valeur === null || (valeur && Number.isFinite(valeur.valeur)));
    return { lon, lat, altitude: valeur?.valeur ?? null };
  }));
  // Une lacune, même d'un rang entier, reste une lacune : ce qui est couvert se charge, le reste est dit hors couverture.
  verifier(profils.some(rang => rang.some(p => p.altitude !== null)));
  await autoriser(site);
  const finale = await verifierVersionProfil(ex,terrain,terrain.produit);
  qualifier(finale,terrain.systemeVertical);
  verifier(finale.srid === s.srid && finale.pas === s.pas && finale.altitude === s.altitude && finale.nodata === s.nodata);
  const v = finale.referenceVerticale;
  const version = { versionId: finale.id, empreinteVersion: terrain.empreinte, produit: terrain.produit, systemeVertical: terrain.systemeVertical };
  const couverture = profils.map(rang => rang.map(({lon,lat,altitude}) => ({ lon, lat, couverte: altitude !== null })));
  return {
    contrat: { ...base, terrain: { ...version, profils: couverture } },
    portee: { ...portee, versionsAutorisees: [...portee.versionsAutorisees, version] },
    recu: { ...version, empreinteSite: site.empreinte, profils },
    qualification: { ...version, empreinteSite: site.empreinte, source: finale.titre, attribution: finale.attribution,
      pasNatifMetres: finale.pas, precisionMetres: finale.precisionMesuree,
      nomsVerticaux: v.statut === "declaree" ? [v.code, v.libelle].filter((n): n is string => !!n) : [],
      couverture: [valeurs.filter(x => x !== null).length, valeurs.length].join(" / "),
      absences: absencesK1(s.bornes, natifs, valeurs) },
  };
}
