import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { diagnosticVide } from "@parcours/domain-model";
import { documentDeSaisie, nouvelleSaisieCadre } from "./cadre-etude";
import { DELAI_RETRAIT_MS, DonneesEtude, retraitTropProche, TableSources } from "./DonneesEtude";
import {
  appliquerRefus, droitsAffiches, lireDonneesRetenues, lireSourcesVues, motifSource, noteRetenue, sourceDeDonnee, sourcesDuDocument,
  type SourceVue,
} from "./donnees-etude";

// Libellés de recette : aucune source, licence ni période réelle.
const donnee = {
  cle: "k1", titre: "Source de recette A", fournisseur: "Producteur de recette", version: "Édition 1", periode: "Période de recette",
  licence: "Licence de recette", attribution: "Attribution de recette", droits: { consultation: "autorise", stockage: "autorise", export: "refuse" },
  etat: "consultable", motif: null, source: { id: "v1", revision: "e1" },
};

describe("ECO-L02 : sources de l'étude et données retenues", () => {
  it("reprend une donnée retenue versionnée comme source et l'écrit dans le document", () => {
    const [d] = lireDonneesRetenues({ donnees: [donnee, { cle: "doc", etat: "instruction", motif: "source_documentaire", source: null }, { bruit: 1 }] });
    const source = sourceDeDonnee(d!)!;
    expect(source).toMatchObject({ id: "v1", revision: "e1", titre: "Source de recette A", disponible: true });
    expect(sourceDeDonnee(lireDonneesRetenues({ donnees: [{ ...donnee, source: null }] })[0]!)).toBeNull();
    const doc = documentDeSaisie({ ...nouvelleSaisieCadre(), question: "Q", perimetre: "P" }, "fr", sourcesDuDocument([source]));
    expect(doc.ok && doc.etude.sources).toEqual([{ id: "v1", revision: "e1", titre: "Source de recette A" }]);
  });

  it("ne suppose aucun droit : un usage absent est non qualifié", () => {
    expect(droitsAffiches({ consultation: "autorise" }).map((d) => [d.usage, d.etat])).toEqual([
      ["consultation", "autorise"], ["stockage", "inconnu"], ["calcul", "inconnu"], ["export", "inconnu"],
    ]);
    expect(droitsAffiches(null).every((d) => d.etat === "inconnu")).toBe(true);
    expect(droitsAffiches({ export: "refuse" })[3]!.libelle).toBe("Export : refusé");
  });

  it("garde une source refusée visible avec son motif", () => {
    const sources = lireSourcesVues([{ id: "v1", revision: "e1", disponible: true }, { id: "v2", revision: "e2", disponible: false, motif: "version_retiree" }]);
    expect(motifSource(sources[1]!)).toBe("version retirée");
    const refusees = appliquerRefus(sources, { error: "source_reference_unavailable", sources: [{ id: "v1", motif: "usage_refuse", usage: "stockage" }] });
    expect(refusees[0]).toMatchObject({ disponible: false, motif: "usage_refuse", usage: "stockage" });
    expect(motifSource(refusees[0]!)).toBe("droit de stockage retiré");
    expect(noteRetenue({ ...lireDonneesRetenues({ donnees: [donnee] })[0]!, motif: "version_retiree" })).toBe("Non consultable : version retirée");
  });

  it("affiche les rubriques non évaluées, les sources et l'alerte d'une source indisponible", () => {
    const source: SourceVue = { ...sourceDeDonnee(lireDonneesRetenues({ donnees: [donnee] })[0]!)!, disponible: false, motif: "version_retiree" };
    const html = renderToStaticMarkup(createElement(DonneesEtude, { sources: [source], modifier: vi.fn(), actif: false, diagnostic: diagnosticVide(), modifierDiagnostic: vi.fn() }));
    expect(html).toContain("Source devenue indisponible : version retirée. Retirez-la pour enregistrer une révision.");
    expect(html).toContain('data-studio-etude-source="v1" data-disponible="non"');
    expect(html).toContain("Consultation : autorisé");
    expect(html).toContain("Calcul : non qualifié");
    expect(html.match(/<strong>Non évaluée<\/strong>/g)).toHaveLength(4);
    expect(html).toContain("Programme non rattaché (ECO-L03).");
    expect(html).toContain('href="/geodata/source"');
    const vide = renderToStaticMarkup(createElement(DonneesEtude, { sources: [], modifier: vi.fn(), actif: false, diagnostic: diagnosticVide(), modifierDiagnostic: vi.fn() }));
    expect(vide).toContain("Aucune source retenue pour cette étude.");
    expect(vide).not.toContain("role=\"alert\"");
    expect(html).toContain("data-studio-source-retirer=\"v1\"");
  });

  it("affiche les sources d'une publication sans Retirer, droits relus à l'ouverture (ECO-A17)", () => {
    const source: SourceVue = { ...sourceDeDonnee(lireDonneesRetenues({ donnees: [donnee] })[0]!)!, disponible: false, motif: "version_retiree" };
    const html = renderToStaticMarkup(createElement(TableSources, { sources: [source], titre: "Sources de la publication", colDroits: "Droits d’usage (relus à l’ouverture)" }));
    expect(html).toContain('aria-label="Sources de la publication"');
    expect(html).toContain("Droits d’usage (relus à l’ouverture)");
    expect(html).toContain('data-studio-etude-source="v1" data-disponible="non"');
    expect(html).toContain("Consultation : autorisé");
    expect(html).not.toContain("data-studio-source-retirer");
    expect(html).not.toContain("<td></td>");
  });
});

describe("Données · « Retirer » au double appui", () => {
  it("ignore le second appui rapproché : la ligne suivante, remontée sous le doigt, reste", () => {
    expect(retraitTropProche(null, 1000)).toBe(false);
    expect(retraitTropProche(1000, 1000 + 120)).toBe(true);
    expect(retraitTropProche(1000, 1000 + DELAI_RETRAIT_MS - 1)).toBe(true);
    expect(retraitTropProche(1000, 1000 + DELAI_RETRAIT_MS)).toBe(false);
  });
});
