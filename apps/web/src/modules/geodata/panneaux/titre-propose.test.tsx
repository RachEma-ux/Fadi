import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CarteRecue } from "../client";
import { PanneauCollection, type EtatCollection } from "./collection";
import { MesCartes } from "./travail";

/** Premier affichage, sans aucun effet joué : ce que la personne trouve quand elle commence à écrire. */
const champ = (html: string, marque: string) => new RegExp(`<input(?=[^>]*${marque})[^>]*value="([^"]*)"`).exec(html)?.[1];

describe("« Enregistrer sous » : le nom proposé arrive avec le formulaire, jamais sous une saisie commencée", () => {
  it("collection", () => {
    const etat = { ouverte: { id: "c", nom: "Atlas", description: "", cartes: [], revision: 1, modifiee: false, conflit: false }, enCours: false } as unknown as EtatCollection;
    const html = renderToStaticMarkup(<PanneauCollection etat={etat} mode="enregistrer-sous" onMode={vi.fn()} carte={null} onOuvrirCarte={vi.fn()} onAnnonce={vi.fn()} />);
    expect(champ(html, "data-gd-collection-titre-saisie")).toBe("Atlas (copie)");
  });

  it("carte", () => {
    const carte = { id: "k", nom: "Plan", revision: 1, etat: "active", collections: [] } as unknown as CarteRecue;
    const html = renderToStaticMarkup(<MesCartes carte={carte} nouvelle={false} proteger={false} enregistrerSous onReprendre={vi.fn()} onOuvrir={vi.fn()} onNouvelle={vi.fn()} onEnregistrerSous={vi.fn()} onCarteModifiee={vi.fn()} />);
    expect(html).toContain('value="Plan (copie)"');
  });
});
