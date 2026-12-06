import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AnalyseSiteProjet } from "./AnalyseSiteProjet";
import { ConsoleStudio } from "../console/ConsoleStudio";

type EtatEtudes = ComponentProps<typeof AnalyseSiteProjet>["etat"];
function rendre(etat: EtatEtudes) {
  return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(AnalyseSiteProjet, { etat })));
}

describe("S01 : présentation sans G25 et études du seul dossier courant", () => {
  it("conserve les cinq cartes 00–04 et ouvre une entrée indépendante sans projet", () => {
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ConsoleStudio)));
    expect(html.match(/data-studio-console-carte=/g)).toHaveLength(5);
    expect(html).toContain("Analyse du Site de Projet");
    expect(html).not.toContain('href="/studio/projets/');
    expect(rendre({ type: "sans-projet" }).match(/Non évaluée/g)).toHaveLength(4);
  });
  it("lie uniquement les études actives déjà fournies par le dossier vérifié", () => {
    const html = rendre({ type: "prete", projectId: "projetA", etudes: [
      { id: "etude1", name: "Étude active", archived: false },
      { id: "etude2", name: "Étude archivée", archived: true },
    ] });
    expect(html).toContain('href="/studio/projets/projetA/etudes/etude1"');
    expect(html).not.toContain("etude2");
  });
  it("distingue le chargement, le vide et l’indisponibilité sans exposer de lien d’étude", () => {
    expect(rendre({ type: "chargement" })).toContain('role="status"');
    expect(rendre({ type: "indisponible" })).toContain('role="alert"');
    const vide = rendre({ type: "prete", projectId: "projetA", etudes: [] });
    expect(vide).toContain("Aucune étude active");
    for (const html of [rendre({ type: "chargement" }), rendre({ type: "indisponible" }), vide]) {
      expect(html).not.toContain('href="/studio/projets/');
    }
  });
});
