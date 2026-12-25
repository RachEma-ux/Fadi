import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { abregerValeur, formatNombre, lireValeur, passerEnManuel, REGLAGE_ORIGINE } from "@parcours/geodata-model";
import { colorationIndicateur, entreesRaster } from "./composition-ops";
import { nombreAffiche } from "./champs-ops";
import { langueNombres, nombreSaisiDans } from "./nombres-affiches";
import { formaterEcartPrix, formaterMontantPrix, formaterNombrePrix, formaterTendancePrix } from "./panneaux/prix-ops";
import { VoletSite } from "./panneaux/VoletSite";
import { distanceFr, formaterAltitude, nombreFr } from "./terrain-ops";

afterEach(() => vi.unstubAllGlobals());

describe("nombres de GeoData dans la langue de l'écran (X-404)", () => {
  it("la langue est celle de la page, le français d'office", () => {
    expect(langueNombres()).toBe("fr");
    vi.stubGlobal("document", { documentElement: { lang: "en" } });
    expect(langueNombres()).toBe("en");
    vi.stubGlobal("document", { documentElement: { lang: "fr" } });
    expect(langueNombres()).toBe("fr");
  });
  it("virgule décimale en français, point décimal et virgule des milliers en anglais", () => {
    expect(formatNombre(1234567.891, 2)).toBe("1\u202f234\u202f567,89");
    expect(formatNombre(1234567.891, 2, "en")).toBe("1,234,567.89");
    expect(formatNombre(-0.001, 2, "en")).toBe("0.00");
    expect(formatNombre(999, 0, "en")).toBe("999");
  });
  it("étiquette de carte : zéros de fin retirés, jamais ceux d'un groupe de milliers", () => {
    expect([12.5, 12, 1000, 9000, 12500, 1.2e9].map((x) => abregerValeur(x, null, "en"))).toEqual(["12.5", "12", "1,000", "9,000", "12.5\u202fk", "1.2\u202fbn"]);
    expect([1000, 1e9].map((x) => abregerValeur(x, null))).toEqual(["1\u202f000", "1\u202fMd"]);
    expect(abregerValeur(20, "%", "en")).toBe("20\u202f%");
  });
  it("légende des classes et légende d'une grille dans la même langue", () => {
    const valeurs = new Map([1, 5, 20, 1500].map((v, i) => [String(i), lireValeur(v, null)]));
    const reglage = passerEnManuel(REGLAGE_ORIGINE, "i", [4.5, 1200]);
    const lire = (langue?: "en") => colorationIndicateur(valeurs, "%", "i", reglage, langue)!.entrees.map((e) => e.libelle);
    expect(lire()).toEqual(["< 4,50 %", "4,50 % – < 1\u202f200,00 %", "≥ 1\u202f200,00 %"]);
    expect(lire("en")).toEqual(["< 4.50 %", "4.50 % – < 1,200.00 %", "≥ 1,200.00 %"]);
    const grille = { min: 0, max: 10, unite: "m", palette: ["#000000", "#ffffff"] } as unknown as Parameters<typeof entreesRaster>[0];
    expect(entreesRaster(grille, "en")[1]!.libelle).toBe("2.50 m");
  });
  it("prix immobiliers : montants, effectifs, tendance et écart suivent la langue de la page", () => {
    const lire = () => [formaterNombrePrix(16802), formaterMontantPrix({ valeur: 3300000, approximatif: true, texte: "3,3M DH" }).texte, formaterTendancePrix(-9.8), formaterEcartPrix(12.345)];
    expect(lire()).toEqual(["16\u202f802", "≈ 3\u202f300\u202f000", "−9,8 %", "+12,35 %"]);
    vi.stubGlobal("document", { documentElement: { lang: "en" } });
    expect(lire()).toEqual(["16,802", "≈ 3,300,000", "−9.8 %", "+12.35 %"]);
    expect([formaterNombrePrix(null), formaterTendancePrix(null)]).toEqual(["non publié", "non publiée"]);
  });
  it("volet Site : indicateur, grille, distance et altitude suivent la langue de la page", () => {
    const non = { etat: "non-evaluee", motif: "source-a-qualifier", provenance: [] }, lue = (valeur: unknown) => ({ etat: "evaluee", valeur, provenance: [] });
    const lecture = { lueLe: "2026-12-25T10:00:00Z", unites: non, prix: non, parcelle: non, terrain: lue({ altitude: 1042.84 }),
      indicateurs: lue([{ titre: "Taux", unite: "%", valeur: { valeur: 12.5 } }]), grilles: lue([{ coucheId: "g", titre: "G", grandeur: "h", valeur: 7.25, unite: "m" }]),
      services: lue([{ coucheId: "s", titre: "S", nombre: 1200, plusProche: { nom: "A", distanceM: 1530 } }]) };
    const site = { etat: "ok", lieu: { lon: 1, lat: 2, libelle: "Lieu" }, lecture } as unknown as Parameters<typeof VoletSite>[0]["site"];
    // Les résumés de section passent, eux, par la traduction automatique : seuls les nombres du contenu sont lus ici.
    const lire = () => {
      const t = renderToStaticMarkup(createElement(VoletSite, { capacites: [], ouvertes: ["indicateurs", "services", "grilles", "terrain"], site, rayonM: 500, onLire: () => undefined, onCopierReference: async () => "" }));
      return [...t.matchAll(/translate="no" data-gd-site-nombre="true">([^<]*)</g)].map((m) => m[1]);
    };
    expect(lire()).toEqual(["12,50", "1\u202f200", "1\u202f530 m", "7,25", "1\u202f042,8 m"]);
    vi.stubGlobal("document", { documentElement: { lang: "en" } });
    expect(lire()).toEqual(["12.50", "1,200", "1,530 m", "7.25", "1,042.8 m"]);
  });
  it("terrain et champs : français sans langue donnée, anglais sur demande", () => {
    const source = { qualite: {}, precisionDeclaree: 0.1 } as unknown as Parameters<typeof formaterAltitude>[1];
    expect(nombreFr(-1234.5, 1, "en")).toBe("−1,234.5");
    expect(nombreFr(-1234.5, 1)).toMatch(/^−1\s234,5$/);
    expect([distanceFr(1530), distanceFr(1530, "en")]).toEqual(["1,53 km", "1.53 km"]);
    expect(formaterAltitude(null, source, "en")).toBe("non évaluée");
    expect([nombreAffiche(0.125), nombreAffiche(0.125, "en")]).toEqual(["0,125", "0.125"]);
  });
  it("un seuil affiché puis repris tel quel garde sa valeur, dans les deux langues", () => {
    for (const langue of ["fr", "en"] as const) for (const x of [0.125, 7, 15.2, 1200, 1234567.5, -1500])
      expect(nombreSaisiDans(formatNombre(x, 3, langue), langue)).toBe(x);
    expect(nombreSaisiDans("1,300", "en")).toBe(1300);
    expect(nombreSaisiDans("1,300", "fr")).toBe(1.3);
    expect(nombreSaisiDans("15,2", "en")).toBe(15.2);
    expect(nombreSaisiDans("0,125", "en")).toBe(0.125);
    expect(nombreSaisiDans("1,2,3", "en")).toBeNull();
    expect(nombreSaisiDans("", "en")).toBeNull();
  });
});
