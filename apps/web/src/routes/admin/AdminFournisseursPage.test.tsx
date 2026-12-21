/**
 * T11-6 : écran « Fournisseurs de cartes ». Le tableau ne montre que les fournisseurs enregistrés (aucune ligne
 * d'exemple), chaque commande porte son icône Tabler, aucune valeur de clé n'est jamais affichée ni relue.
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AdminFournisseursPage, PanneauCle } from "./AdminFournisseursPage";
import { ICONES_FOURNISSEURS } from "../../components/comptes/icones-fournisseurs";
import type { FicheFournisseur } from "../../lib/fournisseurs-carte-admin";

const ECRAN = readFileSync(new URL("./AdminFournisseursPage.tsx", import.meta.url), "utf8");
const ligne = (attr: string) => ECRAN.split("\n").find((l) => l.includes(attr)) ?? "";

const fiche = (p: Partial<FicheFournisseur>): FicheFournisseur => ({
  id: "maptiler", nom: "MapTiler", type: "maptiler", mode: "cle-derivee", actif: true,
  styles: [{ id: "streets", libelle: "Rues", modele: "https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key={cle}" }, { id: "satellite", libelle: "Satellite", modele: "https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key={cle}" }],
  attribution: "© MapTiler © OpenStreetMap", zoomMax: null,
  conditions: { relaisAutorise: false, exportAutorise: false, reference: "https://www.maptiler.com/terms/", justification: null },
  revision: 3, creeLe: "2026-12-01T10:00:00Z", modifieLe: "2026-12-21T10:00:00Z",
  secrets: [{ nature: "cle-api", present: false, poseLe: null, origineConfirmee: false }, { nature: "jeton-navigateur", present: true, poseLe: "2026-12-21T10:05:00Z", origineConfirmee: true }],
  natureCle: p.mode === "relais" ? "cle-api" : "jeton-navigateur", cleRequise: true, utilisable: true, ...p,
});

const rendu = (fournisseurs: FicheFournisseur[]) => {
  const client = new QueryClient();
  client.setQueryData(["admin", "fournisseurs-carte"], { fournisseurs });
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: ["/admin/cartes"] },
    createElement(QueryClientProvider, { client }, createElement(AdminFournisseursPage))));
};

describe("T11-6 — écran Fournisseurs de cartes", () => {
  it("ne montre que les fournisseurs enregistrés : aucune ligne d'exemple", () => {
    const vide = rendu([]);
    expect(vide).toContain("data-fournisseurs-vide");
    expect(vide).not.toContain("data-fournisseur=");
    expect(vide).not.toContain("OpenStreetMap");
    expect(vide).not.toContain("OpenAerialMap");
    const un = rendu([fiche({})]);
    expect(un.match(/data-fournisseur="/g)).toHaveLength(1);
    expect(un).toContain("MapTiler");
    expect(un).not.toContain("OpenAerialMap");
  });
  it("une ligne dit le mode, la clé et l'état, sans jamais afficher l'adresse de tuiles ni une clé", () => {
    const html = rendu([
      fiche({}),
      fiche({ id: "oam", nom: "Prises de vue", type: "xyz", mode: "relais", styles: [{ id: "mosaique", libelle: "Mosaïque", modele: "https://tiles.example.org/{z}/{x}/{y}.png" }], secrets: [{ nature: "cle-api", present: false, poseLe: null, origineConfirmee: false }], cleRequise: false }),
      fiche({ id: "sans-cle", nom: "Sans clé", secrets: [{ nature: "cle-api", present: true, poseLe: "2026-12-21T10:05:00Z", origineConfirmee: false }], utilisable: false }),
      fiche({ id: "eteint", nom: "Éteint", actif: false, utilisable: false }),
    ]);
    expect(html).toContain("2 styles");
    expect(html).toContain("1 style : <span>mosaïque</span>");
    expect(html).toContain("Clé dérivée");
    expect(html).toContain("Restreinte à l’adresse de Fadi");
    expect(html).toContain("Relais autorisé par les conditions");
    expect(html).toContain("Posée le <span>21.12.2026</span>");
    expect(html).toContain("Non requise");
    expect(html).toContain("Absente");
    expect(html).toContain('data-fournisseur-etat="utilisable"');
    expect(html).toContain('data-fournisseur-etat="inutilisable"');
    expect(html).toContain('data-fournisseur-etat="inactif"');
    expect(html).not.toContain("{cle}");
    expect(html).not.toContain("api.maptiler.com");
    // « Clé » n'est proposée que si le fournisseur exige une clé.
    expect(html.match(/data-fournisseur-cle="true"/g)).toHaveLength(3);
  });
  it("chaque commande porte son icône sur son bouton", () => {
    expect(ligne("data-fournisseur-ajouter")).toContain('<IconeFournisseurs nom="ajouter" />Ajouter un fournisseur</button>');
    expect(ligne("data-fournisseur-essayer")).toContain('<IconeFournisseurs nom="essayer" />Essayer</button>');
    expect(ligne("data-fournisseur-modifier")).toContain('<IconeFournisseurs nom="modifier" />Modifier</button>');
    expect(ligne("data-fournisseur-cle ")).toContain('<IconeFournisseurs nom="cle" />Clé</button>');
    expect(ligne("data-fournisseur-supprimer")).toContain('<IconeFournisseurs nom="supprimer" />Supprimer</button>');
    expect(ligne("data-fournisseur-enregistrer")).toContain('<IconeFournisseurs nom="enregistrer" />Enregistrer</button>');
    expect(ligne("data-fournisseur-cle-enregistrer")).toContain('<IconeFournisseurs nom="enregistrer-cle" />Enregistrer la clé</button>');
    expect(ligne("data-fournisseur-cle-retirer")).toContain('<IconeFournisseurs nom="retirer-cle" />Retirer la clé</button>');
    expect(ECRAN).toContain('<IconeFournisseurs nom="ajouter-style" />Ajouter un style</button>');
    expect(ECRAN).toContain('<IconeFournisseurs nom="retirer-style" taille={18} />');
    expect(ECRAN.split('nom="supprimer"').length - 1).toBe(1);
    // Règle d'or : aucune icône de commande n'est posée sur deux boutons.
    for (const c of ["ajouter", "essayer", "modifier", "supprimer", "enregistrer", "enregistrer-cle", "retirer-cle", "ajouter-style"]) {
      expect(ECRAN.split(`<IconeFournisseurs nom="${c}" />`).length - 1, c).toBe(1);
    }
  });
  it("les icônes sont des dessins Tabler distincts", () => {
    const dessins = Object.values(ICONES_FOURNISSEURS).map((d) => d.join(" "));
    expect(new Set(dessins).size).toBe(dessins.length);
  });
  it("la clé est en écriture seule : champ masqué, oubliée après l'envoi, jamais relue", () => {
    expect(ECRAN).toContain('type="password" name="cle" autoComplete="off"');
    expect(ECRAN).toContain('setValeur("");');
    expect(ECRAN).not.toMatch(/localStorage|sessionStorage|console\./);
    expect(ECRAN).not.toMatch(/[\u2190-\u21ff\u2600-\u27bf\u{1F300}-\u{1FAFF}]/u);
  });
  it("revue de A (P1) : le panneau de clé suit le mode, comme la maquette visée", () => {
    const panneau = (f: FicheFournisseur) => {
      const client = new QueryClient();
      return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(PanneauCle, { fiche: f, online: true, onChange: async () => undefined })));
    };
    const nav = panneau(fiche({}));
    expect(nav).toContain("Clé navigateur : MapTiler");
    expect(nav).toContain("Remise au navigateur des comptes GeoData actifs (fond, altimétrie, Parcelle) ; chaque remise est inscrite au journal, sans la valeur.");
    expect(nav).toContain("Chiffrée sur le serveur, jamais réaffichée.");
    expect(nav).toContain("Clé posée le 21.12.2026 à");
    expect(nav).toContain(", origine confirmée.");
    expect(nav).toContain('type="checkbox" name="origineRestreinte"');
    expect(nav).toContain("Je confirme que cette clé est restreinte à l’adresse de Fadi chez le fournisseur.");
    expect(nav).toContain("Exigé : sans cette confirmation, le serveur refuse la clé.");
    expect(nav).toContain("Pour MapTiler, posez une clé restreinte à l’adresse de Fadi");
    expect(nav).toMatch(/data-fournisseur-cle-enregistrer="true" disabled=""/);
    expect(nav).toContain("data-fournisseur-cle-retirer");
    expect(nav).not.toContain("Clé serveur");
    const serveur = panneau(fiche({ id: "exemple", nom: "Fournisseur d’exemple", type: "xyz", mode: "relais", secrets: [{ nature: "cle-api", present: false, poseLe: null, origineConfirmee: false }, { nature: "jeton-navigateur", present: true, poseLe: "2026-12-21T10:05:00Z", origineConfirmee: true }] }));
    expect(serveur).toContain("Clé serveur : Fournisseur d’exemple");
    expect(serveur).toContain("Utilisée par le serveur de Fadi pour le relais seulement ; jamais remise au navigateur.");
    expect(serveur).not.toContain("origineRestreinte");
    expect(serveur).not.toContain("Pour MapTiler");
    // la clé de l'autre nature n'est jamais reprise : rien de posé, rien à retirer
    expect(serveur).not.toContain("Clé posée");
    expect(serveur).not.toContain("data-fournisseur-cle-retirer");
    // le client d'API vise la nature et transmet la confirmation
    const client = readFileSync(new URL("../../lib/fournisseurs-carte-admin.ts", import.meta.url), "utf8");
    expect(client).toContain("secrets/${nature}");
    expect(client).toContain('nature === "jeton-navigateur" ? { valeur, origineRestreinte } : { valeur }');
    expect(ECRAN).toContain("fournisseursCarteApi.poserCle(fiche.id, nature, valeur, origine)");
    expect(ECRAN).toContain("fournisseursCarteApi.retirerCle(fiche.id, nature)");
    expect(ECRAN).toContain("setOrigine(false);");
  });
});
