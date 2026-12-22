import { expect, it, vi } from "vitest";
import { assemblerLectureSite, constituerEnveloppeSite, constituerReferenceSite } from "@parcours/geodata-model";
import { FORMAT_K1, UNITES_K1 } from "./contrat-geodata-k1";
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
it("relit le site sans relief, indépendamment de l’ordre des clés, sans transmettre les champs ajoutés", async () => {
  const appel = vi.fn(async () => ({ contrat, portee, recu: null, qualification: null }));
  const ouvrir = (brut: unknown) => ouvrirK1(brut, new AbortController().signal, appel);
  expect(await ouvrir({ ...contrat, repere: { nord: 0, ...Object.fromEntries(Object.entries(repere)) } }))
    .toMatchObject({ motif: "terrain-absent", tuiles: null });
  await expect(ouvrir({ ...contrat, recu: "intrus" })).rejects.toThrow();
  await expect(ouvrir({ ...contrat, repere: { ...repere, nord: 10 } })).rejects.toThrow();
  expect(appel).toHaveBeenNthCalledWith(2, { site, nord: 0, zero: null, terrain: null }, expect.any(AbortSignal));
});

it("refuse un document invalide sans accès réseau et un retrait de droits sans repli", async () => {
  const appel = vi.fn(async () => { throw new Error("Version numérique non attestée"); });
  const ouvrir = (brut: unknown) => ouvrirK1(brut, new AbortController().signal, appel);
  await expect(ouvrir(null)).rejects.toThrow();
  expect(appel).not.toHaveBeenCalled();
  await expect(ouvrir(contrat)).rejects.toThrow("Version numérique non attestée");
  expect(appel).toHaveBeenCalledTimes(1);
});
