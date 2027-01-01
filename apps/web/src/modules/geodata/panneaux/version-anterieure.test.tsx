import { COMPOSITION_INITIALE, type Composition } from "@parcours/geodata-model";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CoucheRecue, Disponibilite } from "../client";
import { PanneauCouches } from "./consultation";

/** Une carte qui garde une version antérieure des limites le dit, couche par couche ; elle ne change jamais de version seule. */
const afficher = (niveau: string | null, versionPlusRecente: boolean) => {
  const composition = {
    ...COMPOSITION_INITIALE,
    couches: [{ coucheId: "limites", versionId: "v1", visible: true, opacite: 1, filtre: null, style: { mode: "simple", couleur: "#2b8cbe" } }],
  } as Composition;
  const couche = { id: "limites", titre: "Limites d'exemple", niveau, raster: null, typeGeometrie: "polygone", colonnes: [], version: { id: "v1", source: { titre: "Édition d'exemple" } } } as unknown as CoucheRecue;
  const disponibilite = { limites: { etat: "disponible", versionPlusRecente } } as unknown as Record<string, Disponibilite>;
  const rien = vi.fn();
  return renderToStaticMarkup(<PanneauCouches composition={composition} couches={new Map([["limites", couche]])} disponibilite={disponibilite} palette={[]}
    onVisibilite={rien} onOpacite={rien} onEtiquettes={rien} onDeplacer={rien} onRetirer={rien} onPalette={rien} onLegende={rien} onStyle={rien} onTable={rien} onDessin={rien} onStyleGarde={rien} onAnnonce={rien} />);
};

describe("Version antérieure des limites gardée par une carte (GWS-038)", () => {
  it("limites administratives : avertissement annoncé, avec la version gardée et le geste à faire", () => {
    const html = afficher("commune", true);
    expect(html).toMatch(/<p role="status" class="gd-alerte" data-gd-version-anterieure="limites">Contours d&#x27;une version antérieure/);
    expect(html).toContain("Retirez cette couche puis ajoutez-la depuis le Catalogue");
    expect(html).toMatch(/data-gd-version-composition="true">v1</);
  });
  it("autre couche : information simple, sans parler de limites", () => {
    const html = afficher(null, true);
    expect(html).not.toContain("data-gd-version-anterieure");
    expect(html).toContain("Une version plus récente de cette source est publiée ; la carte garde la version enregistrée.");
  });
  it("version publiée : aucun avis", () => {
    const html = afficher("commune", false);
    expect(html).not.toContain("version antérieure");
    expect(html).not.toContain("version plus récente");
  });
});
