import { describe, expect, it } from "vitest";
import { FORMAT_PUBLICATION, LIMITE_PUBLICATION, ambiancePubliee, controlerPublication, echeanceValide, octetsBase64, resumePublication, tailleHorsLigne, taillePublication } from "./publication-presentation.js";

const b64 = (n: number) => Buffer.alloc(n, 7).toString("base64");
const son = { nom: "vent.wav", type: "audio/wav" as const, donnees: `data:audio/wav;base64,${b64(30)}`, taille: 30, origine: "fichiers" as const };
const pub = (o: Record<string, unknown> = {}) => ({ format: FORMAT_PUBLICATION, nom: "Maison", scenes: { complete: b64(100), allegee: b64(40) }, ambiance: ambiancePubliee({ halo: false }), sons: { arrivee: son }, soleil: null, ...o });

describe("publication de la présentation", () => {
  it("accepte une publication complète et compte ses octets", () => {
    expect(controlerPublication(pub())).toBeNull();
    expect(octetsBase64(b64(100))).toBe(100);
    expect(octetsBase64(b64(41))).toBe(41);
    expect(taillePublication(pub())).toBe(170);
    expect(tailleHorsLigne(pub(), 1000)).toBe(1000 + Math.ceil((170 * 4) / 3) + 4096);
  });
  it("refuse chaque champ fautif avec son motif", () => {
    expect(controlerPublication(null)).toBe("format");
    expect(controlerPublication(pub({ format: "autre" }))).toBe("format");
    expect(controlerPublication(pub({ nom: "  " }))).toBe("nom");
    expect(controlerPublication(pub({ scenes: { complete: "pas du base64!", allegee: b64(4) } }))).toBe("scenes");
    expect(controlerPublication(pub({ ambiance: { halo: true } }))).toBe("ambiance");
    expect(controlerPublication(pub({ sons: { a: { ...son, origine: "bibliotheque" } } }))).toBe("sons");
    expect(controlerPublication(pub({ soleil: { x: 0, y: 0 } }))).toBe("soleil");
    expect(controlerPublication(pub({ soleil: { x: 0, y: 0.2, z: 1 } }))).toBeNull();
  });
  it("refuse au-delà du plafond", () => {
    const gros = "A".repeat(Math.ceil((LIMITE_PUBLICATION + 3) / 3) * 4);
    expect(controlerPublication(pub({ scenes: { complete: gros, allegee: b64(4) } }))).toBe("taille");
  });
  it("résume interrupteurs et sons ; échéance réelle", () => {
    const a = ambiancePubliee({ halo: false, son: false });
    expect(a).toEqual({ environnement: true, halo: false, etalonnage: true, etiquettes: true, son: false });
    expect(resumePublication({ plans: 3, sautes: 1, ambiance: a, sons: { arrivee: son } })).toEqual({ plans: 3, sautes: 1, allumes: 3, interrupteurs: 5, sons: 1, octetsSons: 30 });
    expect(echeanceValide(null)).toBe(true);
    expect(echeanceValide("2026-12-31")).toBe(true);
    expect(echeanceValide("2026-02-31")).toBe(false);
  });
});

describe("fichier hors ligne", () => {
  it("embarque lecteur, feuille et publication sans qu'un texte ferme sa balise", async () => {
    const { htmlPresentationHorsLigne } = await import("./publication-presentation.js");
    const p = pub({ nom: "Maison <b>&</b>" }) as Parameters<typeof htmlPresentationHorsLigne>[0]["publication"];
    const h = htmlPresentationHorsLigne({ publication: p, script: 'var a="</script><img>";', feuille: "a{}</style>", langue: "fr" });
    expect(h.startsWith("<!doctype html>")).toBe(true);
    expect(h).toContain("<title>Maison &lt;b&gt;&amp;&lt;/b&gt;</title>");
    expect(h.match(/<\/script>/g)).toHaveLength(2);
    expect(h.match(/<\/style>/g)).toHaveLength(1);
    expect(h).not.toMatch(/https?:\/\//);
    const json = /<script type="application\/json" id="fadi-publication">([^]*?)<\/script>/.exec(h)![1]!;
    expect(JSON.parse(json)).toEqual(p);
  });
});
