/**
 * T11 (plan §9, maquette visée le 21.12.2026) : Paramètres, « Fond fourni par Fadi ». Témoin du rendu, avec et sans
 * fond fourni (sans : l'écran d'avant), et des textes traduits (D-163).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FournisseursCarte } from "./FournisseursCarte";
import { MaptilerSettings } from "./ParametresPage";
import { MapTilerKeyDialog } from "../modules/parcours/MapTilerCard";
import type { FournisseurFourni } from "../lib/fonds-fournis";

const ici = dirname(fileURLToPath(import.meta.url));
const en = JSON.parse(readFileSync(join(ici, "../lib/i18n/en.json"), "utf8")) as Record<string, string>;
const texte = (html: string) => html.replace(/<[^>]+>/g, "\n").split("\n").map((t) => t.trim()).filter(Boolean);
const FOURNIS: FournisseurFourni[] = [
  { id: "maptiler", nom: "MapTiler", styles: ["Satellite", "Rues", "Topo"], mode: "cle-derivee", attribution: "MapTiler, contributeurs OpenStreetMap" },
  { id: "exemple", nom: "Fournisseur d’exemple", styles: ["Orthophoto"], mode: "relais", attribution: "attribution du fournisseur" },
];

describe("Conserver la clé MapTiler : avis de poste partagé (F5-023)", () => {
  const AVIS = "Poste partagé : ne cochez pas. La clé resterait dans ce navigateur après votre déconnexion, à la portée des autres personnes. Pour l’effacer : Paramètres, « Oublier la clé ».";
  it.each([["Paramètres", <MaptilerSettings fourni={false} />], ["Parcours", <MapTilerKeyDialog onClose={() => {}} onReady={() => {}} />]])("%s : avis sous la case, relié à elle, avant tout enregistrement", (_n, ecran) => {
    const html = renderToStaticMarkup(ecran);
    const id = /type="checkbox"[^>]*aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`<p id="${id}" class="cle-poste-partage"`);
    expect(texte(html)).toContain(AVIS);
    expect(html.indexOf(AVIS)).toBeLessThan(html.indexOf("Utiliser cette clé"));
  });
  it("existe en anglais", () => expect(en[AVIS]).toMatch(/^Shared computer: do not tick\./));
});

describe("Connexion MapTiler : fond fourni par Fadi", () => {
  it("fourni : encadré avec l'icône cloud-check, puis la clé personnelle en repli (formulaire conservé)", () => {
    const html = renderToStaticMarkup(<MaptilerSettings fourni />);
    expect(html).toMatch(/<div class="settings-fourni" data-maptiler-fourni="true"><svg[^>]*data-icone-fournisseurs="fourni"/);
    expect(html).toContain("<strong>Fond fourni par Fadi</strong>");
    expect(html).toContain("<h3 class=\"settings-sous-titre\">Clé personnelle, en repli</h3>");
    expect(html).toContain("Aucune clé personnelle.");
    expect(html).toContain('id="settings-maptiler-key"');
    expect(html).toContain("Utiliser cette clé");
    expect(html).not.toContain("·");
  });
  it("non fourni : l'écran d'avant, inchangé", () => {
    const html = renderToStaticMarkup(<MaptilerSettings fourni={false} />);
    expect(html).not.toContain("data-maptiler-fourni");
    expect(html).not.toContain("Clé personnelle, en repli");
    expect(html).toContain('class="settings-state" data-key-state="absente"');
  });
});

describe("Fournisseurs de fonds de carte : groupe « Fournis par Fadi »", () => {
  it("en tête, en lecture seule (ni case ni champ de clé), puis vos fournisseurs ; MapTiler titré clé personnelle", () => {
    const html = renderToStaticMarkup(<FournisseursCarte maptilerFourni fournisInitiaux={FOURNIS} />);
    const groupe = html.slice(html.indexOf("data-fournis-par-fadi"), html.indexOf("Vos fournisseurs (dans ce navigateur)"));
    expect(groupe).not.toMatch(/<input|<button/);
    expect(groupe.match(/<span class="settings-badge">Fourni par Fadi<\/span>/g)).toHaveLength(2);
    expect(groupe).toContain('<span translate="no">Satellite, Rues, Topo</span>, <span>clé fournie par la plateforme</span>, <span translate="no">MapTiler, contributeurs OpenStreetMap</span>');
    expect(groupe).toContain('<span translate="no">Orthophoto</span>, <span>relais par Fadi, sans clé au navigateur</span>, ');
    expect(html.indexOf("Fournis par Fadi")).toBeLessThan(html.indexOf("Vos fournisseurs (dans ce navigateur)"));
    expect(html).toContain("Aucune case, aucun champ de clé : l’admin les gère dans la page Fournisseurs de cartes de l’administration.");
    expect(html).toContain('<strong><span translate="no">MapTiler</span> (clé personnelle)</strong>');
    expect(html).toMatch(/data-maptiler-repli="true"><span translate="no">[^<]+<\/span>, <span>sert seulement en repli du fond fourni<\/span>/);
    expect(html).not.toContain("·");
  });
  it("aucun fond fourni : l'écran d'avant, inchangé", () => {
    const html = renderToStaticMarkup(<FournisseursCarte />);
    expect(html).not.toContain("Fournis par Fadi");
    expect(html).not.toContain("(clé personnelle)");
    expect(html).toContain("MapTiler est intégré et utilise la clé de « Connexion MapTiler »");
  });
  it("chaque texte français nouveau a sa traduction anglaise (D-163)", () => {
    const html = renderToStaticMarkup(<><MaptilerSettings fourni /><FournisseursCarte maptilerFourni fournisInitiaux={FOURNIS} /></>);
    const donnees = new Set(["MapTiler", "Satellite, Rues, Topo", "MapTiler, contributeurs OpenStreetMap", "Fournisseur d’exemple", "Orthophoto", "attribution du fournisseur", "Satellite, Satellite et noms, Plan, Topographique"]);
    const manquants = texte(html.replace(/&#x27;/g, "'")).filter((t) => !donnees.has(t) && !(t in en) && !/^[,\s]+$/.test(t));
    expect(manquants).toEqual([]);
  });
});
