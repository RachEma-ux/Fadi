import { lireDroits } from "@parcours/geodata-model";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CoucheRecue } from "../client";
import { TableAttributs } from "./consultation";

const couche: CoucheRecue = {
  id: "couche-test", titre: "Couche synthétique", description: "", typeGeometrie: "point", niveau: null,
  proprietesExposees: ["categorie"], styleDefaut: { mode: "simple", couleur: "#000000" },
  nombreObjets: 1, emprise: null, indicateurs: [], raster: null,
  version: {
    id: "version-test", libelle: "Version synthétique", empreinte: "", urlSource: null, recupereLe: null,
    periode: null, licence: "", attribution: "", droits: lireDroits({ consultation: "autorise" }),
    crsSource: "", precision: null, transformations: [], synthetique: true, etat: "publiee", publieeLe: null, privee: false,
    source: { id: "source-test", titre: "Source synthétique", producteur: "", theme: "", couverture: "", description: "" },
  },
};

const renduSource = {
  entete: createElement("p", null, "Provenance synthétique"),
  rendreIndicateur: vi.fn(),
  rendreValeur: vi.fn(),
};

describe("Table des attributs partagée par Cartes et Source", () => {
  it("garde le titre natif, le filtre contrôlé et la commande de fermeture dans Cartes", () => {
    const html = renderToStaticMarkup(createElement(TableAttributs, {
      couche, filtreActif: { propriete: "categorie", operateur: "egal", valeur: "classe-test" },
      onFermer: vi.fn(), onFiltre: vi.fn(), onSelection: vi.fn(),
    }));

    expect(html).toContain('aria-label="Table des attributs" data-gd-table="couche-test"');
    expect(html).toContain('<h3 translate="no">Couche synthétique</h3><button type="button">Fermer la table</button>');
    expect(html).toContain('<option value="categorie" translate="no" selected="">categorie</option>');
    expect(html).toContain('<option value="egal" selected="">est égal à</option>');
    expect(html).toContain('<input value="classe-test"/>');
    expect(html).toContain("Retirer le filtre");
    expect(html).toContain('<p role="status">Chargement de la table…</p>');
    expect(html).not.toContain("Provenance synthétique");
  });

  it("place le contexte Source sous le titre et initialise un filtre local sans action fictive", () => {
    const html = renderToStaticMarkup(createElement(TableAttributs, {
      couche, renduSource, zone: { id: "zone-test", nom: "Zone synthétique" },
    }));

    expect(html).toContain('<h3 translate="no">Couche synthétique</h3></div><p>Provenance synthétique</p>');
    expect(html).toContain('data-gd-table-zone="zone-test"');
    expect(html).toContain('<option value="nom" selected="">nom</option>');
    expect(html).toContain("Filtrer");
    expect(html).toContain('<p role="status">Chargement de la table…</p>');
    expect(html).not.toContain("Fermer la table");
    expect(html).not.toContain("Retirer le filtre");
    expect(renduSource.rendreValeur).not.toHaveBeenCalled();
  });
});
