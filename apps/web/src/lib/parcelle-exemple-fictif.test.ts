/** Exemple fictif de l'outil Parcelle : aucune position de la parcelle 118 dans le document, aucune voie déduite d'une forme. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
// @ts-expect-error module .mjs du script d'extraction, sans déclaration de types
import { adapterExempleFictif, EXEMPLE_FICTIF, REMPLACEMENTS_EXEMPLE_FICTIF } from "../../scripts/parcelle-exemple-fictif.mjs";
// @ts-expect-error module .mjs du script d'extraction, sans déclaration de types
import { resumesParcelle } from "../../scripts/parcelle-resumes.mjs";

const lire = (chemin: string) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../..", chemin), "utf8");
const html = lire("public/parcelle/index.html");

/** Empreintes des bornes à écarter, arrondies au mètre : le témoin ne les recopie pas. */
const ECARTEES = new Set([
  "39966edf9d2882f8", "4d8e5e10d51f9d9e", "4cb0343c14b2909d", "39f0552607d7f299",
  "3fe09672e3f44186",
]);
const empreinte = (x: string, y: string) =>
  createHash("sha256").update(`borne ${Math.round(Number(x))} ${Math.round(Number(y))}`).digest("hex").slice(0, 16);
/** Couples de nombres de six chiffres qui se suivent, comme dans un tableau, un objet ou un CSV à virgule décimale. */
function positionsEcartees(texte: string): number {
  const nombres = [...texte.matchAll(/(?<![\d.])\d{6}(?:[.,]\d{1,6})?(?!\d)/g)].map(([n]) => n.replace(",", "."));
  return nombres.slice(1).filter((y, i) => ECARTEES.has(empreinte(nombres[i]!, y))).length;
}

interface Voie { id: string; edge: string[]; regulatory: { axis: number | null } }
interface Parcelle { source: string; points: unknown[]; provenance: { kind: string }; frontage: { roads: Voie[] } }
const outil: { ParcelFileData?: { clean(donnees: unknown): Parcelle; voieAConfirmer(voie: Voie): boolean }; DesignParcel: { cleanInput(v: unknown): unknown } } =
  { DesignParcel: { cleanInput: v => v ?? {} } };
runInNewContext(/<script data-source="file-data\.js">([\s\S]*?)<\/script>/.exec(html)![1]!, outil);
const relire = (donnees: object) => outil.ParcelFileData!.clean({ name: "Parcelle", crs: "EPSG:26191", ...donnees });

/** Les deux contours que l'outil reconnaissait à leur forme, posés ailleurs. */
const poser = (forme: [string, number, number][], bruit = 0) =>
  forme.map(([id, x, y], i) => ({ id, x: 300000 + x + (i % 2 ? bruit : -bruit), y: 400000 + y }));
const S01: [string, number, number][] = [["B.266", 0, 0], ["B.267", 7.29, 31.5], ["B.268", 49.02, 2.37], ["B.265", 31.86, -22.21]];
const IMPORTE: [string, number, number][] = [["1", 0, 0], ["2", 16.847693, 23.181306], ["3", -24.838223, 53.623282], ["4", -32.127246, 22.092358]];
const importee = { source: "google-earth", provenance: { kind: "file", filename: "parcelle.kmz" } };

describe("exemple fictif de l'outil Parcelle", () => {
  it("le document et le script d'adaptation ne portent aucune borne de la parcelle 118", () => {
    expect(positionsEcartees(html)).toBe(0);
    expect(positionsEcartees(lire("scripts/parcelle-exemple-fictif.mjs"))).toBe(0);
    // Ni commune écrite pour une parcelle, ni numéro de titre, ni nom d'une pièce d'origine.
    expect(/["']?commune["']?:["'](?!design-commune)[^"']|\bT\d{4,6}\b|P\d{3}_Site/.test(html)).toBe(false);
  });

  it("le témoin sait trouver une borne, au point ou à la virgule", () => {
    const { x, y } = EXEMPLE_FICTIF.points[1];
    ECARTEES.add(empreinte(String(x), String(y)));
    expect(positionsEcartees(`{x:${x}.2,y:${y}.4}`)).toBe(1);
    expect(positionsEcartees(`E.2;${x},2;${y},4`)).toBe(1);
  });

  it("l'exemple annonce la surface de ses bornes", () => {
    const p: { x: number; y: number }[] = EXEMPLE_FICTIF.points;
    const aire = Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a.x * b.y - b.x * a.y; }, 0)) / 2;
    expect(html.includes(`<b>${new Intl.NumberFormat("fr-FR").format(aire).replace(/\s/g, " ")} m²</b>`)).toBe(true);
    expect(html.includes(JSON.stringify(EXEMPLE_FICTIF))).toBe(true);
  });

  it("garde sa provenance une fois enregistré, sans voie ni marque de la parcelle 118", () => {
    const lue = relire({ ...EXEMPLE_FICTIF, source: "manual", provenance: { kind: "fictif" } });
    expect(lue).toMatchObject({ source: "manual", provenance: { kind: "fictif" }, frontage: { roads: [] } });
  });

  it("n'attribue ni voie ni distance réglementaire à une parcelle importée, quelle que soit sa forme", () => {
    for (const bruit of [0, 0.015]) {
      expect(relire({ ...importee, points: poser(S01, bruit) }).frontage).toMatchObject({ roads: [], customDistances: [] });
      const points = poser(IMPORTE, bruit);
      for (let depart = 0; depart < 4; depart++) {
        const tournes = [...points.slice(depart), ...points.slice(0, depart)];
        for (const ordre of [tournes, [...tournes].reverse()]) {
          for (const frontage of [undefined, { roads: [], customDistances: [] }]) {
            expect(relire({ ...importee, points: ordre, frontage }).frontage.roads).toEqual([]);
          }
        }
      }
    }
    expect(relire({ source: "manual", points: poser(IMPORTE) }).frontage.roads).toEqual([]);
  });

  it("la voirie et les distances d'une parcelle importée de même forme s'affichent « Non évalué »", () => {
    for (const forme of [S01, IMPORTE]) {
      const resumes = resumesParcelle({ parcelle: relire({ ...importee, points: poser(forme) }), mesures: null, site: undefined, nombreParcelles: 1, exemple: false });
      expect(resumes).toMatchObject({ "fold-frontage": "Non évalué", "fold-regulatory": "Non évalué" });
    }
  });

  it("garde la voie que la personne a saisie sur une parcelle importée", () => {
    const voie = { id: "voie-saisie", name: "Voie saisie", edge: [S01[2]![0], S01[3]![0]], anchor: null, regulatory: { axis: 7, alignment: null },
      profile: { sidewalk: 1.5, parking: 0, separator: 0, cycle: 0, carriageway: 6 } };
    expect(relire({ ...importee, points: poser(S01), frontage: { version: 4, roads: [voie], customDistances: [] } }).frontage.roads)
      .toMatchObject([{ id: "voie-saisie", regulatory: { axis: 7 } }]);
  });

  it("une voie déjà enregistrée que l'outil avait ajoutée seul est gardée, à confirmer par la personne", () => {
    const voie = { name: "Voie enregistrée", edge: [S01[2]![0], S01[3]![0]], anchor: null, regulatory: { axis: 10, alignment: null },
      profile: { sidewalk: 2.5, parking: 2, separator: 0.5, cycle: 1.5, carriageway: 7 } };
    const lue = (extra: object) => relire({ ...importee, points: poser(S01), frontage: { version: 4, roads: [{ ...voie, ...extra }], customDistances: [] } });
    const resume = (p: Parcelle) => resumesParcelle({ parcelle: p, mesures: null, site: undefined, nombreParcelles: 1, exemple: false })["fold-frontage"];
    for (const id of ["frontage-s01", "frontage-imported-118"]) {
      const ancienne = lue({ id }), confirmee = lue({ id, confirmed: true });
      expect(ancienne.frontage.roads).toMatchObject([{ id, regulatory: { axis: 10 } }]);
      expect([outil.ParcelFileData!.voieAConfirmer(ancienne.frontage.roads[0]!), resume(ancienne)]).toEqual([true, "1 voie riveraine · à confirmer"]);
      expect([outil.ParcelFileData!.voieAConfirmer(confirmee.frontage.roads[0]!), resume(confirmee)]).toEqual([false, "1 voie riveraine"]);
    }
    expect(resume(lue({ id: "voie-saisie" }))).toBe("1 voie riveraine");
  });

  it("chaque ancre se trouve une seule fois ; le document adapté ne se réadapte pas", () => {
    expect(REMPLACEMENTS_EXEMPLE_FICTIF.length).toBeGreaterThan(0);
    expect(() => adapterExempleFictif(html)).toThrow(/point d'ancrage absent/);
  });
});
