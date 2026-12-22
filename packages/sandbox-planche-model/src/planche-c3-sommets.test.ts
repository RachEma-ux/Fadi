import { expect, it } from "vitest";
import { csvSommets, limiteLoinDuSite, lireSommetsColles } from "./planche-c3-sommets.js";

const lu = (t: string) => { const r = lireSommetsColles(t); if (!r.ok) throw Error(`${r.motif} ${r.ligne}`); return r.sommets; };
const refus = (t: string) => { const r = lireSommetsColles(t); return r.ok ? null : [r.motif, r.ligne]; };

it("lit matricule, E et N : tableur, point-virgule et espaces, virgule ou point décimal", () => {
  const attendu = [{ matricule: "S1", e: "1000,40", n: "2000,20" }, { matricule: "S2", e: "1032.15", n: "2000,02" }, { matricule: "S3", e: "1036,90", n: "2031,75" }];
  expect(lu("S1\t1 000,40\t2 000,20\r\nS2\t1032.15\t2000,02\r\n\r\nS3\t1036,90\t2031,75\r\n")).toEqual(attendu);
  expect(lu("S1; 1\u00a0000,40; 2\u202f000,20\nS2;1032.15;2000,02;\nS3;1036,90;2031,75")).toEqual(attendu);
  expect(lu("S1 1000,40 2000,20\nS2 1032.15 2000,02\nS3   1036,90 2031,75")).toEqual(attendu);
  expect(lu("0;0\n8;0\n8;3").map((s) => s.matricule)).toEqual([null, null, null]);
});
it("suit l'ordre écrit dans les en-têtes, jamais un ordre deviné", () => {
  expect(lu("Point;N (m);E (m)\nA;20;10\nB;20;18\nC;23;18")[0]).toEqual({ matricule: "A", e: "10", n: "20" });
  expect(lu("X;Y\n10;20\n18;20\n18;23")[0]).toMatchObject({ e: "10", n: "20" });
  expect(refus("E;N;Z\n10;20;5\n18;20;5\n18;23;5")).toEqual(["colonnes", 1]);
});
it("refuse tout le collage et nomme la ligne en cause", () => {
  expect(refus(" \n")).toEqual(["vide", null]);
  expect(refus("A;1;2\nB;3\nC;x;4")).toEqual(["nombre", 2]);
  expect(refus("A;1;2\nB;3;quatre\nC;5;6")).toEqual(["nombre", 2]);
  expect(refus("A;1;2;3\nB;3;4;3\nC;5;6;3")).toEqual(["colonnes", 1]);
  // Milliers séparés par une espace ordinaire dans un texte à espaces : ambigu, donc refusé.
  expect(refus("S1 1 000,40 2 000,20\nS2 1 032,15 2 000,02\nS3 1 036,90 2 031,75")).toEqual(["colonnes", 1]);
  expect(refus("A;1;2\nB;3;4\nA;5;6")).toEqual(["matricule-double", 3]);
  expect(refus("A;1;2\nB;3;4")).toEqual(["sommets", null]);
});
it("un contour refermé sur son premier sommet garde ses vrais sommets", () => {
  expect(lu("A;0;0\nB;8;0\nC;8;3\nA;0;0")).toHaveLength(3);
});
it("le CSV exporté se recolle à l'identique et n'écrit jamais une formule", () => {
  const s = lu("S1;1000,40;2000,20\nS2;1032,15;2000,02\nS3;1036,90;2031,75");
  const csv = csvSommets(s, "EPSG:2154", "système non précisé");
  expect(csv).toContain("Matricule;E (EPSG:2154);N (EPSG:2154)\r\nS1;1000,40;2000,20\r\n");
  expect(lu(csv)).toEqual(s);
  expect(csvSommets([{ matricule: "=1+1", e: "-1,5", n: "abc" }], "EPSG:2154", "système non précisé")).toContain("\r\n'=1+1;-1,5;\r\n");
});
it("un système inconnu est écrit « non précisé », jamais supposé", () => {
  expect(csvSommets(lu("0;0\n8;0\n8;3"), " ", "système non précisé")).toContain("E (système non précisé);N (système non précisé)");
});
it("avertit d'un contour loin du site, et dit si Est et Nord semblent échangés", () => {
  const site = [500000, 300000] as const;
  expect(limiteLoinDuSite([[500000, 300000], [500008, 300003]], site)).toBeNull();
  expect(limiteLoinDuSite([[300000, 500000], [300003, 500008]], site)).toMatchObject({ inversees: true });
  expect(limiteLoinDuSite([[100000, 100000]], site)).toMatchObject({ inversees: false });
  expect(limiteLoinDuSite([[100000, 100000]], null)).toBeNull();
});
