import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

// STU-129 : Inter et Geist Mono sont servies avec Studio 05, sans site tiers, avec leur licence et leur origine.
const ici = (chemin: string) => new URL(chemin, import.meta.url);
const css = readFileSync(ici("./polices.css"), "utf8");
const POLICES = [
  { famille: "Inter", fichier: "inter-400-800.woff2", poids: "400 800", licence: "inter" },
  { famille: "Geist Mono", fichier: "geist-mono-400.woff2", poids: "400", licence: "geist-mono" },
];

describe("polices de Studio 05", () => {
  it("chaque police est déclarée avec un fichier du dépôt, jamais une adresse externe", () => {
    expect(css).not.toMatch(/url\(\s*["']?(?:https?:)?\/\//);
    expect(css).not.toMatch(/@import/);
    for (const p of POLICES) {
      const bloc = css.split("@font-face").find((b) => b.includes(`font-family: "${p.famille}"`));
      expect(bloc, p.famille).toBeDefined();
      expect(bloc).toContain(`font-weight: ${p.poids};`);
      expect(bloc).toContain(`url("./polices/${p.fichier}") format("woff2")`);
      expect(bloc).toMatch(/unicode-range: U\+0020-007E/);
    }
    expect(readFileSync(ici("./AnalyseSites.tsx"), "utf8")).toMatch(/import "\.\/polices\.css";\nimport "\.\/analyse-sites\.css";/);
  });

  it("le fichier servi est celui que la notice décrit, avec sa licence OFL jointe", () => {
    for (const p of POLICES) {
      const fichier = ici(`./polices/${p.fichier}`);
      const octets = readFileSync(fichier);
      expect(octets.subarray(0, 4).toString("latin1")).toBe("wOF2");
      const notice = readFileSync(ici(`../../../../public/licences/${p.licence}/NOTICE.txt`), "utf8");
      expect(notice).toContain(`${createHash("sha256").update(octets).digest("hex")}  ${p.fichier}`);
      expect(notice).toContain(`(${statSync(fichier).size.toLocaleString("fr-FR").replace(/\s/g, " ")} octets)`);
      expect(readFileSync(ici(`../../../../public/licences/${p.licence}/OFL.txt`), "utf8")).toContain("SIL Open Font License, Version 1.1");
    }
  });
});
