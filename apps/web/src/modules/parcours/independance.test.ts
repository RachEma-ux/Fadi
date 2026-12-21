import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const portfolio = readFileSync(new URL("./PortfolioProjet.tsx", import.meta.url), "utf8");
const accueil = readFileSync(new URL("./ParcoursModule.tsx", import.meta.url), "utf8");

it("limite les lectures et écritures du Portfolio au dossier courant", () => {
  expect(portfolio).toContain('"/projects/" + encodeURIComponent(dossier) + "/portfolio"');
  expect(portfolio).toContain('useRelecture<VuePortfolio>(chemin, generation)');
  expect(portfolio).toContain('chemin + "/versions/" + choix.numero');
  expect(portfolio).toContain('chemin + "/validations"');
  expect(portfolio).toContain('await apiRequest<VersionPortfolio>(chemin + "/versions", {');
  expect(portfolio).toContain('method: "POST", cache: "no-store", signal: controle.signal');
  expect(portfolio).toContain('apiRequest<T>(chemin, { cache: "no-store", signal: controle.signal })');
  expect(portfolio.match(/\bapiRequest</g)).toHaveLength(2);
  expect(portfolio).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB)\b/);
});

it("ne monte les lectures qu’après l’ouverture du volet et les isole par compte et dossier", () => {
  expect(portfolio).toContain('ouvert && <PortfolioOuvert dossier={dossier} />');
  expect(portfolio).toContain('key={JSON.stringify([user.id, dossier])}');
  expect(accueil).toContain('project?.id === projectId && !projectQuery.isError ? <PortfolioProjet dossier={projectId} />');
});
