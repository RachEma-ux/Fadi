import { expect, it, vi } from "vitest";
import { assemblerLectureSite, constituerEnveloppeSite, constituerReferenceSite } from "@parcours/geodata-model";
import { FORMAT_K1, UNITES_K1 } from "./contrat-geodata-k1";
import { comparerSiteK1, type RepereDessinK1 } from "./comparaison-k1";
import { ouvrirK1 } from "./lecture-k1";

const maintenant = new Date("2026-11-27T10:00:00Z");
const origine = { lon: 0, lat: 33 };
const lecture = assemblerLectureSite({
  entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: origine, rayonM: 500 },
  maintenant, unites: null, fiche: null, prix: null, terrain: null, services: null,
});
const e = constituerEnveloppeSite(constituerReferenceSite(lecture, [], maintenant));
if (!e.ok) throw new Error(e.erreur);
const site = e.enveloppe;
const repere = { origine, nord: 0, zero: null, systemeVertical: null, crs: "EPSG:4326", axes: "lon-lat", unites: UNITES_K1 };
const contrat = { format: FORMAT_K1, site, contexte: [], repere, terrain: null };
const portee = { empreinteSite: site.empreinte, versionsAutorisees: [] };
const dessin = { longitude: 0, latitude: 33, nord: 0, zero: null, systemeVertical: null };
it("relit le site sans relief, indépendamment de l’ordre des clés, sans transmettre les champs ajoutés", async () => {
  const appel = vi.fn(async () => ({ contrat, portee, recu: null, qualification: null }));
  const ouvrir = (brut: unknown) => ouvrirK1(brut, new AbortController().signal, appel, dessin);
  expect(await ouvrir({ ...contrat, repere: { nord: 0, ...Object.fromEntries(Object.entries(repere)) } }))
    .toMatchObject({ motif: "terrain-absent", tuiles: null });
  await expect(ouvrir({ ...contrat, recu: "intrus" })).rejects.toThrow();
  await expect(ouvrir({ ...contrat, repere: { ...repere, nord: 10 } })).rejects.toThrow();
  expect(appel).toHaveBeenNthCalledWith(2, { site, nord: 0, zero: null, terrain: null }, expect.any(AbortSignal));
});

it("refuse un document invalide sans accès réseau et un retrait de droits sans repli", async () => {
  const appel = vi.fn(async () => { throw new Error("Version numérique non attestée"); });
  const ouvrir = (brut: unknown) => ouvrirK1(brut, new AbortController().signal, appel, dessin);
  await expect(ouvrir(null)).rejects.toThrow();
  expect(appel).not.toHaveBeenCalled();
  await expect(ouvrir(contrat)).rejects.toThrow("Version numérique non attestée");
  expect(appel).toHaveBeenCalledTimes(1);
});

it("sans relief : un autre site ou aucun emplacement est dit avant tout", async () => {
  const appel = async () => ({ contrat, portee, recu: null, qualification: null });
  const ouvrir = (d: typeof dessin | null) => ouvrirK1(contrat, new AbortController().signal, appel, d);
  expect(await ouvrir(null)).toMatchObject({ etat: "site-non-compare", manques: ["emplacement"], tuiles: null });
  expect(await ouvrir({ ...dessin, latitude: 34 })).toMatchObject({ etat: "site-different", ecarts: [{ nature: "emplacement" }], tuiles: null });
});

it("compare emplacement, nord, ±0,00 et système vertical, sans valeur par défaut", () => {
  const document = { ...repere, crs: "EPSG:4326", axes: "lon-lat", nord: 359.995, zero: 12, systemeVertical: "EPSG:5728" } as const;
  const relief = { nomsVerticaux: ["EPSG:5728", "NF02 (altitudes)"] };
  const plan: RepereDessinK1 = { ...dessin, zero: 12, systemeVertical: "nf02 (altitudes)" };
  const comparer = (d: Partial<RepereDessinK1> = {}) => comparerSiteK1(document, { ...plan, ...d }, relief);
  expect(comparer()).toEqual({ etat: "conforme" });
  expect(comparer({ latitude: 33.000005 })).toEqual({ etat: "conforme" });
  expect(comparer({ latitude: 33.00002 })).toMatchObject({ etat: "site-different", ecarts: [{ nature: "emplacement" }] });
  expect(comparer({ nord: 180 })).toMatchObject({ etat: "site-different", ecarts: [{ nature: "nord" }] });
  expect(comparer({ zero: 12.02 })).toMatchObject({ etat: "site-different", ecarts: [{ nature: "zero" }] });
  expect(comparer({ zero: null })).toEqual({ etat: "site-non-compare", manques: ["zero"] });
  expect(comparer({ nord: null })).toEqual({ etat: "site-non-compare", manques: ["nord"] });
  expect(comparer({ systemeVertical: "EPSG:5720" })).toEqual({ etat: "site-different", ecarts: [{ nature: "systeme-vertical" }] });
  expect(comparer({ systemeVertical: "NF02 (altitudes) (EPSG:5728)" })).toEqual({ etat: "conforme" });
  expect(comparer({ systemeVertical: "NF02 (altitudes) (EPSG:5720)" })).toMatchObject({ etat: "site-different" });
  expect(comparer({ systemeVertical: null })).toEqual({ etat: "site-non-compare", manques: ["systeme-vertical"] });
  // Un écart l'emporte sur une valeur manquante.
  expect(comparer({ zero: null, latitude: 0 })).toMatchObject({ etat: "site-different" });
  expect(comparerSiteK1(document, { ...plan, longitude: 360 }, relief)).toEqual({ etat: "conforme" });
});
