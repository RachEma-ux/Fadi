/**
 * Cartes de la Console : sept cartes, dans l'ordre demandé, aux libellés exacts ; « 00 » mène au module Sandbox (`/sandbox`) ;
 * « 01 » à « 04 » ouvrent l'outil de leur domaine sans projet (aucun identifiant de projet, d'étude ni de variante).
 */
import { describe, expect, it } from "vitest";
import { DOMAINES_STUDIO } from "../domaines/definitions";
import { lireRouteStudio } from "../routes-studio";
import { CARTES_CONSOLE } from "./cartes";
import { contexteConsole } from "./contexte-console";

const lire = (chemin: string) => {
  const [p, q = ""] = chemin.split("?");
  return lireRouteStudio(p!, q ? `?${q}` : "");
};

describe("cartes de la Console", () => {
  it("préserve les six cartes et ajoute l'analyse économique en 06", () => {
    expect(CARTES_CONSOLE.map((c) => `${c.numero} ${c.libelleFR}`)).toEqual([
      "00 Sandbox", "01 Dessin et modélisation", "02 BIM et coordination", "03 Visualisation, rendu et immersion", "04 Documentation, métrés et collaboration", "05 Analyse de sites de projets", "06 Analyse Économique",
    ]);
  });

  it("la carte 00 est un simple lien vers le module Sandbox (/sandbox), jamais un outil de domaine ni une page du Studio", () => {
    expect(CARTES_CONSOLE[0]!.chemin).toBe("/sandbox");
    expect(lire(CARTES_CONSOLE[0]!.chemin).vue).toBe("inconnue");
  });

  it("chaque carte de domaine ouvre l'outil de son domaine, sans charger de projet", () => {
    const domaines = CARTES_CONSOLE.filter(c => DOMAINES_STUDIO.some(domaine => domaine.id === c.id));
    expect(domaines.map((c) => c.id)).toEqual(DOMAINES_STUDIO.map((d) => d.id));
    for (const c of domaines) {
      const r = lire(c.chemin);
      expect(r, c.id).toMatchObject({ vue: "console-outil", domaine: c.id });
      expect(c.chemin).not.toMatch(/projets|etudes|variantes/);
    }
  });

  it("le contexte local est neuf à chaque ouverture : document vide, écriture au brouillon seulement, rien de partagé", () => {
    const a = contexteConsole(), b = contexteConsole();
    expect(a.canWrite).toBe(true);
    expect(a.revision.document.objects).toEqual([]);
    expect(a.revision.document).not.toBe(b.revision.document);
  });
});

describe("Studio 06 autonome", () => {
  it("ouvre la route économique sans identifiant et refuse les paramètres", () => {
    const carte = CARTES_CONSOLE.find(c => c.id === "analyse-economique");
    expect(carte?.chemin).toBe("/studio/analyse-economique");
    expect(lire(carte!.chemin)).toEqual({ vue: "analyse-economique", etude: null });
    for (const suffixe of ["?projectId=p1", "?onglet=analyser", "/p1"]) {
      expect(lire(carte!.chemin + suffixe).vue).toBe("inconnue");
    }
  });
});

describe("Studio 05 autonome", () => {
  it("ouvre une étude sur Globe-Map sans identifiant de projet", () => {
    expect(lire(CARTES_CONSOLE[5]!.chemin)).toEqual({ vue: "analyse-sites", onglet: "globe-map" });
  });
  it("respecte les liens profonds et refuse les adresses ambiguës", () => {
    expect(lire("/studio/analyse-sites?onglet=presenter")).toEqual({ vue:"analyse-sites", onglet:"presenter" });
    for (const suffixe of ["?onglet=autre","?onglet=cadrer&onglet=livrer","?projet=x","/autre"]) {
      expect(lire("/studio/analyse-sites"+suffixe).vue).toBe("inconnue");
    }
  });
});
