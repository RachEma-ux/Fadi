import { afterEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("../../../lib/api", async importer => ({ ...await importer<typeof import("../../../lib/api")>(), ...api }));
import { IntentionComparaisonSchema } from "@parcours/domain-model";
import { ApiError } from "../../../lib/api";
import { resumeContraintes } from "./ContraintesDures";
import { CONTROLE_SEUIL, contrainteVide, intentionDeSaisie, ligneVide, mesurerConservees, METHODE_PART_COUVERTE, ouvrirSaisie, revisionDesMesures, saisieModifiee, saisieValide } from "./saisie-criteres";
import {
  controlerVariantes, definitionDeCouche, lancerMesures, mesuresDe, placerVariante, varianteDeZone, variantesActuelles, zoneEtudeDe, type MesureRefusee, type SourcesVariantes,
} from "./variantes-client";
import { resumeVariantes } from "./VariantesEtude";

const zone = (id: string, revision = 1) => ({ id, revision, nom: `Zone ${id}` });
const couche = { id: "c1", titre: "Couche d’exemple", version: "v1", libelle: "2025", empreinte: "a".repeat(64), couverte: true, source: null, licence: null };
const sources: SourcesVariantes = { zones: [zone("va"), zone("vb", 3)], couches: [couche], methodes: [METHODE_PART_COUVERTE] };
const perimetre = { id: "p", revision: 2 };
const saisie = {
  ...ouvrirSaisie(null), variantes: sources.zones.map(varianteDeZone),
  lignes: [{ ...ligneVide("k"), intitule: "Critère d’exemple", mesure: true, definition: definitionDeCouche(couche), sens: "maximiser", bas: "0", haut: "100" } as const],
};

afterEach(() => vi.clearAllMocks());

it("écrit les variantes et la mesure dans une intention valide, et la relit à l'identique", () => {
  const intention = intentionDeSaisie(saisie)!;
  expect(IntentionComparaisonSchema.parse(intention)).toEqual(intention);
  expect(intention.variantes[1]!.scenario).toEqual({ id: "vb", revision: "3" });
  expect(intention.criteres[0]!.repere).toEqual({ bas: 0, haut: 100, unite: "%", sens: "maximiser" });
  const relue = ouvrirSaisie(intention);
  expect(relue.lignes[0]).toMatchObject({ mesure: true, definition: definitionDeCouche(couche) });
  expect(saisieModifiee(relue)).toBe(false);
  expect(saisieModifiee({ ...relue, variantes: [...relue.variantes].reverse() })).toBe(true);
});

it("exige un intitulé et une couche pour un critère mesuré", () => {
  const { definition: _, ...sansCouche } = saisie.lignes[0]!;
  expect(saisieValide({ ...saisie, lignes: [sansCouche] })).toBe(false);
  expect(saisieValide({ ...saisie, lignes: [{ ...saisie.lignes[0]!, intitule: " " }] })).toBe(false);
  expect(saisieValide(saisie)).toBe(true);
});

it("signale une zone révisée, absente, choisie deux fois ou hors de la zone d'étude, sans rien remplacer", () => {
  const [a, b] = saisie.variantes;
  const refus = [{
    critereId: "k", methode: "1", code: "variant_outside_study", motif: "m",
    entrees: { perimetre, variante: { id: "va", revision: 1 }, couche: { id: "c1", version: "v1", empreinte: couche.empreinte } },
  }] satisfies MesureRefusee[];
  expect(controlerVariantes([a!, b!, null], sources.zones)).toEqual([null, null, { motif: "vide" }]);
  expect(controlerVariantes([a!, a!], sources.zones)).toEqual([null, { motif: "doublon" }]);
  expect(controlerVariantes([a!, b!], [zone("va", 2)])).toEqual([{ motif: "revisee", courante: 2 }, { motif: "absente" }]);
  expect(controlerVariantes([a!, b!], sources.zones, refus, perimetre)).toEqual([{ motif: "dehors" }, null]);
  // Une autre révision de la zone d'étude rend le refus caduc ; des zones non lues ne signalent rien.
  expect(controlerVariantes([a!], sources.zones, refus, { ...perimetre, revision: 3 })).toEqual([null]);
  expect(controlerVariantes([a!], null)).toEqual([null]);
});

it("reprend la révision courante des seules zones révisées, et rien si autre chose est à corriger", () => {
  const zones = [zone("va", 2), zone("vb", 3)];
  const reprendre = (liste: typeof zones) =>
    variantesActuelles(saisie.variantes, controlerVariantes(saisie.variantes, liste), liste);
  expect(reprendre(zones)).toEqual({ revisees: 1, variantes: zones.map(varianteDeZone) });
  expect(reprendre([...sources.zones])).toBeNull();
  expect(reprendre([zone("va", 2)])).toBeNull();
});

it("résume ce qui manque avant le nombre de variantes", () => {
  expect(resumeVariantes([], [], perimetre)).toBe("Aucune variante choisie");
  expect(resumeVariantes(saisie.variantes, [null, null], null)).toBe("Zone d’étude non choisie");
  expect(resumeVariantes(saisie.variantes, [null, { motif: "absente" }], perimetre)).toBe("À corriger : 1");
  const revisee = { motif: "revisee", courante: 2 } as const;
  expect(resumeVariantes(saisie.variantes, [revisee, null], perimetre)).toBe("Zone révisée : 1");
  expect(resumeVariantes(saisie.variantes, [revisee, revisee], perimetre)).toBe("Zones révisées : 2");
  expect(resumeVariantes(saisie.variantes, [revisee, { motif: "absente" }], perimetre)).toBe("À corriger : 1");
  expect(resumeVariantes(saisie.variantes, [null, null], perimetre)).toBe("2 choisies, 3 au plus");
});

it("demande une mesure par critère relié et par variante, seulement avec une méthode admise et une zone d'étude", () => {
  const intention = intentionDeSaisie(saisie);
  expect(mesuresDe(intention, perimetre, sources).map(m => m.entrees)).toEqual([
    { perimetre, variante: { id: "va", revision: 1 }, couche: { id: "c1", version: "v1", empreinte: couche.empreinte } },
    { perimetre, variante: { id: "vb", revision: 3 }, couche: { id: "c1", version: "v1", empreinte: couche.empreinte } },
  ]);
  expect(mesuresDe(intention, perimetre, { ...sources, methodes: [] })).toEqual([]);
  expect(mesuresDe(intention, null, sources)).toEqual([]);
  expect(mesuresDe(intention, perimetre, { ...sources, couches: [{ ...couche, empreinte: "b".repeat(64) }] })).toEqual([]);
});

it("garde le motif de chaque refus et lance les mesures suivantes", async () => {
  api.apiRequest.mockRejectedValueOnce(new ApiError(409, "variant_outside_study", "La variante sort de la zone d’étude."))
    .mockRejectedValueOnce(new TypeError("réseau"));
  const mesures = mesuresDe(intentionDeSaisie(saisie), perimetre, sources);
  const refus = await lancerMesures({ id: "7", revision: 4 }, mesures, new AbortController().signal);
  expect(refus.map(({ code, motif }) => [code, motif])).toEqual([
    ["variant_outside_study", "La variante sort de la zone d’étude."], [null, "La mesure n’a pas pu être lancée."],
  ]);
  expect(api.apiRequest).toHaveBeenCalledTimes(2);
  expect(api.apiRequest.mock.calls[0]![0]).toBe("/studio05/api/studies/7/versions/4/mesures-variantes");
});

const contrainte = { ...contrainteVide("s"), definition: definitionDeCouche(couche), condition: "<=", seuil: "30" } as const;

it("mesure une contrainte une fois son contrôle admis, sans relancer la mesure d'un critère sur la même couche", async () => {
  const intention = intentionDeSaisie({ ...saisie, contraintes: [contrainte] });
  expect(mesuresDe(intention, perimetre, sources).every(m => m.critereId === "k")).toBe(true);
  const mesures = mesuresDe(intention, perimetre, { ...sources, methodes: [METHODE_PART_COUVERTE, CONTROLE_SEUIL] });
  expect(mesures.map(m => m.critereId ?? m.contrainteId)).toEqual(["k", "k", "s", "s"]);
  api.apiRequest.mockResolvedValueOnce({}).mockRejectedValueOnce(new ApiError(409, "variant_outside_study", "Dehors."));
  const refus = await lancerMesures({ id: "7", revision: 4 }, mesures, new AbortController().signal);
  expect(api.apiRequest).toHaveBeenCalledTimes(2);
  expect(refus.map(r => [r.critereId ?? r.contrainteId, r.entrees.variante.id, r.motif])).toEqual([["k", "vb", "Dehors."], ["s", "vb", "Dehors."]]);
});

it("résume d'abord les contraintes à corriger, puis ce qui n'est pas respecté", () => {
  const lecture = (...etats: ("echouee" | "non_evaluee" | "satisfaite")[]) => new Map([["s", { etats, changees: etats.map(() => false), resultats: [], couverte: true }]]);
  expect(resumeContraintes([], new Map())).toBe("Aucune contrainte saisie");
  expect(resumeContraintes([{ ...contrainte, retire: true }], new Map())).toBe("Aucune contrainte saisie");
  expect(resumeContraintes([contrainte, contrainteVide("v")], lecture("echouee"))).toBe("À corriger : 1");
  expect(resumeContraintes([contrainte], new Map())).toBe("Non évaluées : 1");
  expect(resumeContraintes([contrainte], lecture("satisfaite", "echouee", "satisfaite"))).toBe("Non respectées : 1 · Respectées : 2");
  expect(resumeContraintes([contrainte], lecture("satisfaite", "echouee", "non_evaluee"))).toBe("Non respectées : 1 · Non évaluées : 1");
});

it("lit la zone d'étude retenue, jamais une autre zone du contexte", () => {
  const selection = (role: string) => ({ zones: [{ role, zone: { id: "p", revision: "2" } }] }) as unknown as Parameters<typeof zoneEtudeDe>[0];
  expect(zoneEtudeDe(selection("zone-etude"))).toEqual(perimetre);
  expect(zoneEtudeDe(selection("contexte"))).toBeNull();
  expect(zoneEtudeDe(null)).toBeNull();
});

it("mesure une révision gardée avec l'étude par la révision 2 de la méthode, pour tous les critères, une fois admise", async () => {
  const depart = { ...saisie, contraintes: [contrainte] };
  const deux = ["emprise-couche-sur-variante/2", "seuil-emprise-couche-sur-variante/2"];
  expect(mesurerConservees(depart, [METHODE_PART_COUVERTE, CONTROLE_SEUIL])).toBeNull();
  // Sans le contrôle de seuil, la contrainte ne se mesurerait plus : le geste n'est pas offert.
  expect(mesurerConservees(depart, deux.slice(0, 1))).toBeNull();
  expect(mesurerConservees({ ...saisie, lignes: [] }, deux)).toBeNull();
  const passee = mesurerConservees(depart, deux)!;
  expect([revisionDesMesures(depart), revisionDesMesures(passee)]).toEqual(["1", "2"]);
  expect(passee.lignes[0]!.definition).toEqual({ id: "emprise-couche-sur-variante/2:c1", revision: couche.empreinte });

  const revisees = [zone("va", 2), zone("vb", 3)];
  expect(controlerVariantes(passee.variantes, revisees, [], perimetre, true)).toEqual([null, null]);
  const mesures = mesuresDe(intentionDeSaisie(passee), perimetre, { ...sources, methodes: deux });
  expect(mesures.map(m => [m.methode, m.entrees.variante])).toEqual(Array(2).fill([["2", { id: "va", revision: 1 }], ["2", { id: "vb", revision: 3 }]]).flat());
  api.apiRequest.mockResolvedValueOnce({}).mockRejectedValueOnce(new ApiError(409, "contour_non_conserve", "Absent."));
  const refus = await lancerMesures({ id: "7", revision: 4 }, mesures.slice(0, 2), new AbortController().signal);
  expect(JSON.parse(api.apiRequest.mock.calls[0]![1].body)).toMatchObject({ methode: "2" });
  expect(controlerVariantes(passee.variantes, revisees, refus, perimetre, true)).toEqual([null, { motif: "nonConservee" }]);
});

it("place une variante dessinée sur la ligne encore vide", () => {
  const [a, b] = saisie.variantes;
  expect(placerVariante([a!, null], b!)).toEqual([a, b]);
  expect(placerVariante([a!], b!)).toEqual([a, b]);
});
