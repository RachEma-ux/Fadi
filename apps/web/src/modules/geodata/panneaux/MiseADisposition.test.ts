/**
 * T12-3 r1 · rendu de la carte d'une couche du jeu de contexte, de la légende du bornage et du masquage à l'export
 * (maquette v2, avis du 22.12.2026). Couches et comptes synthétiques, identifiés comme tels.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { etatCoucheJeu, type CoucheJeu, type GabaritContexte } from "@parcours/geodata-model";
import { LegendeOsm } from "./ContexteOsm";
import { CarteCoucheJeu } from "./MiseADisposition";

const NB = "\u202f";
const rien = () => undefined;
const voirie = { coucheId: "osm-emprise-voirie", versionId: "osm-emprise-voirie-lecture", titre: "Voirie OpenStreetMap à l'emprise", geometrie: "ligne" as const,
  attribution: "© contributeurs OpenStreetMap (ODbL)", proprietes: ["highway"], versionLibelle: "Lue à l'emprise (base OpenStreetMap de chaque maille)" };
const couche: CoucheJeu = { coucheId: voirie.coucheId, versionId: voirie.versionId, plafond: 5000, filtre: null };
const gabarit: GabaritContexte = { id: "g", nom: "Voirie et bâti", description: "", etat: "actif", revision: 1, coteDefautM: 1000, coteMaxM: 2000,
  couches: [{ propriete: "highway", geometrie: "ligne", plafond: 4000 }] };
const z = [6.6, 46.5, 6.63, 46.53] as const;
const rendre = (x: Partial<Parameters<typeof CarteCoucheJeu>[0]>) => renderToStaticMarkup(createElement(CarteCoucheJeu, {
  candidate: voirie, coucheId: voirie.coucheId, couche, etat: null, gabarit, plafondTexte: null, filtreOuvert: false, lectureZones: false,
  onBasculer: rien, onPlafond: rien, onFiltre: rien, onGeste: rien, onLireZones: rien, ...x,
}));

describe("T12-3 r1 · carte d'une couche", () => {
  it("non évaluée avec zones : « 2 zones non lues », bouton « Lire les zones » et son texte, jamais zéro", () => {
    const html = rendre({ etat: etatCoucheJeu(couche, { etat: "non-evalue", motif: "maille-non-lue", zones: [z, z] }) });
    expect(html).toContain("Non évalué · 2 zones non lues");
    expect(html).toContain("data-gd-jeu-lire-zones");
    expect(html).toContain("Le nombre d&#x27;objets n&#x27;est pas connu tant que ces zones ne sont pas lues. Jamais compté comme zéro.");
    expect(html).not.toMatch(/>0</);
  });
  it("détail : plafond du gabarit, limite du serveur, version, droits et attribution ; alerte de dépassement dans le détail", () => {
    const html = rendre({ etat: etatCoucheJeu({ plafond: 5000 }, { etat: "compte", nombre: 6412, auDela: false }) });
    expect(html).toContain(`<dt>Plafond du gabarit</dt><dd>4${NB}000</dd>`);
    expect(html).toContain("<dt>Droits</dt><dd>consultation et export autorisés</dd>");
    // Visa du 22.12.2026 : le libellé de version de la fiche, jamais l'identifiant de version.
    expect(html).toContain(`<dt>Version</dt><dd translate="no">Lue à l&#x27;emprise (base OpenStreetMap de chaque maille)</dd>`);
    expect(html).not.toContain(voirie.versionId);
    expect(html).toContain("<dt>Attribution</dt>");
    const details = html.slice(html.indexOf("<details>"), html.indexOf("</details>"));
    expect(details).toContain("data-gd-jeu-depassement");
    expect(details).toContain(`Dépassement : 6${NB}412 objets disponibles pour un plafond de 5${NB}000.`);
  });
  it("une couche retenue qui n'est plus candidate reste visible, avec son motif, et cochée pour pouvoir la décocher", () => {
    const html = rendre({ candidate: null, coucheId: "ancienne-couche" });
    expect(html).toContain('data-gd-jeu-etat="hors-catalogue"');
    expect(html).toContain("Plus proposée : non importée");
    // Visa du 22.12.2026 : jamais d'identifiant brut à l'écran ; le jeu n'enregistre pas de nom de couche.
    expect(html).toContain("Couche retirée du catalogue");
    expect(html.replace(/data-gd-jeu-couche="[^"]*"/, "")).not.toContain("ancienne-couche");
    expect(html).toMatch(/<input type="checkbox" aria-label="Retenir la couche « Couche retirée du catalogue »" checked=""/);
  });
  it("T12-7 · couche vraiment retirée : le nom gardé à l'enregistrement du jeu, sans identifiant brut", () => {
    const html = rendre({ candidate: null, coucheId: "ancienne-couche", titreRetire: "Routes 2025" });
    expect(html).toContain('data-gd-jeu-etat="hors-catalogue"');
    expect(html).toContain("Routes 2025 · retirée du catalogue");
    expect(html).toMatch(/aria-label="Retenir la couche « Routes 2025 · retirée du catalogue »"/);
    expect(html.replace(/data-gd-jeu-couche="[^"]*"/, "")).not.toContain("ancienne-couche");
    // Une candidate garde son titre courant, même si un nom enregistré était fourni.
    expect(rendre({ titreRetire: "Routes 2025" })).not.toContain("Routes 2025");
  });
  it("plafond retenu invalide : signalé, le plafond enregistré est dit", () => {
    const html = rendre({ plafondTexte: "abc" });
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain(`Le plafond enregistré reste 5${NB}000.`);
  });
});

describe("T12-3 r1 · légende du bornage (maquette v2)", () => {
  it("« Bornage du jeu », « Zone non lue · Non évalué », attribution seulement avec une couche OSM", () => {
    // Attribution et liens de la fiche de source rendus par une lecture (GEO-OSM P3-1 : aucune valeur de repli dans le code).
    const fiche = { attribution: "© contributeurs OpenStreetMap (ODbL)", liens: { copyright: "https://www.openstreetmap.org/copyright", correction: "https://www.openstreetmap.org/fixthemap" } };
    const avec = renderToStaticMarkup(createElement(LegendeOsm, { voirie: false, bati: false, nonEvaluees: false, bornage: { zonesNonLues: true, osm: true }, ...fiche }));
    expect(avec).toContain("Bornage du jeu");
    expect(avec).toContain("Zone non lue · Non évalué");
    expect(avec).toContain("data-gd-attribution-osm");
    // Sans fiche rendue par une lecture : aucune attribution inventée.
    expect(renderToStaticMarkup(createElement(LegendeOsm, { voirie: false, bati: false, nonEvaluees: false, bornage: { zonesNonLues: true, osm: true } }))).not.toContain("data-gd-attribution-osm");
    const sans = renderToStaticMarkup(createElement(LegendeOsm, { voirie: false, bati: false, nonEvaluees: false, bornage: { zonesNonLues: false, osm: false }, ...fiche }));
    expect(sans).toContain("Bornage du jeu");
    expect(sans).not.toContain("Zone non lue");
    expect(sans).not.toContain("data-gd-attribution-osm");
    expect(renderToStaticMarkup(createElement(LegendeOsm, { voirie: false, bati: false, nonEvaluees: false, bornage: null }))).toBe("");
  });
});

describe("T12-3 r1 · bornage masqué à l'export, sans fenêtre étroite", () => {
  const moteur = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "carte", "moteur-maplibre.ts"), "utf8");
  it("trait et zones du bornage dans la liste masquée ; nés masqués pendant un export ; étiquette hors de l'image et cachée", () => {
    expect(moteur).toMatch(/CALQUE_TAMPON, CALQUE_BORNAGE, CALQUE_BORNAGE_ZONES,/);
    expect(moteur.match(/layout: \{ visibility: masqueExport \? "none" : "visible" \}/g)?.length).toBe(2);
    expect(moteur).toMatch(/masquerTerritoire\(masque, sitePrive = null, altitude = false\) \{\n\s+masqueExport = masque;\n\s+etiquetteBornage\?\.getElement\(\)\.style\.setProperty\("visibility", masque \? "hidden" : "visible"\);/);
    expect(moteur).toMatch(/new Marker\(\{ element: el, anchor: "bottom-left" \}\)/);
  });
});
