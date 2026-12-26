/**
 * Icônes de l'Atelier : une icône par outil, aucune en double, données à jour, même icône que le Sandbox pour le même outil,
 * et plus aucun caractère Unicode employé comme icône. La Planche de l'Atelier (second lot) garde les siens en attendant :
 * leur nombre, fichier par fichier, ne peut que baisser.
 */
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { REGISTRE_SANDBOX, clePictogramme } from "@parcours/sandbox-planche-model";
import { OUTILS } from "../nouveau/outils";
import { clesUtilisees, texteDonnees } from "./construction";
import { ICONES } from "./donnees";
import { IconeAtelier, IconeOutil } from "./Icone";
import { ICONES_INTERFACE, ICONES_OUTILS, MEMES_OUTILS, type IconeInterface } from "./noms";
import { compterSymboles, SYMBOLES_PLANCHE } from "./symboles";

const ICI = dirname(fileURLToPath(import.meta.url));
const ATELIER = join(ICI, "..");
const MODULES = join(ATELIER, "..");
const tabler = join(dirname(createRequire(import.meta.url).resolve("@tabler/icons/outline/x.svg")), "../..");
const lire = (f: string) => JSON.parse(readFileSync(join(tabler, f), "utf8"));
const dossiers = ["sandbox/pictogrammes/sur-mesure", "atelier/icones/sur-mesure"].map((d) => readdirSync(join(MODULES, d)).map((f) => [f.slice(0, -4), readFileSync(join(MODULES, d, f), "utf8")] as const));

describe("Atelier — icônes", () => {
  it("chaque outil a son icône, aucune n'est partagée par deux outils", () => {
    expect(Object.keys(ICONES_OUTILS).sort()).toEqual(OUTILS.map((o) => o.id).sort());
    const cles = Object.values(ICONES_OUTILS);
    expect(cles.filter((c, i) => cles.indexOf(c) !== i)).toEqual([]);
    // Ni par un outil et une commande de l'interface : l'œil ne voit pas de quelle table vient le dessin.
    const interfaces = Object.entries(ICONES_INTERFACE);
    expect(interfaces.filter(([, c]) => cles.includes(c)).map(([nom, c]) => `${nom} = ${c}`)).toEqual([]);
    const communes = interfaces.map(([, c]) => c);
    expect(communes.filter((c, i) => communes.indexOf(c) !== i)).toEqual([]);
  });

  it("donnees.ts est à jour et ne contient que les icônes employées ; chaque dessin de l'Atelier sert", () => {
    const attendu = texteDonnees(lire("tabler-nodes-outline.json"), Object.fromEntries(dossiers.flat()), lire("package.json").version);
    expect(readFileSync(join(ICI, "donnees.ts"), "utf8"), "relancer : npx tsx apps/web/scripts/generer-icones-atelier.ts").toBe(attendu);
    expect(Object.keys(ICONES).sort()).toEqual(clesUtilisees());
    const sandbox = new Set(dossiers[0]!.map(([nom]) => nom));
    for (const [nom] of dossiers[1]!) {
      expect(ICONES[`fadi:${nom}`], nom).toBeDefined();
      expect(sandbox.has(nom), `${nom} existe déjà au Sandbox`).toBe(false);
    }
  });

  it("un outil présent aussi dans le Sandbox porte la même icône", () => {
    const registre = new Map(REGISTRE_SANDBOX.map((e) => [`${e.nature}:${e.id}`, clePictogramme(e.pictogramme)]));
    for (const [outil, entree] of Object.entries(MEMES_OUTILS)) expect(ICONES_OUTILS[outil], `${outil} = ${entree}`).toBe(registre.get(entree));
    // Même identifiant des deux côtés sans correspondance : outils différents, à déclarer ici avec leur raison.
    // Polygone : sommets libres dans l'Atelier, régulier au Sandbox ; ajuster : raccourcir jusqu'à une limite, découper un volume.
    const differents = ["polygone", "ajuster"];
    const oublis = REGISTRE_SANDBOX.filter((e) => e.nature === "outil" && ICONES_OUTILS[e.id] && !MEMES_OUTILS[e.id]).map((e) => e.id);
    expect(oublis).toEqual(differents);
  });

  it("rendu : un SVG décoratif, sans texte", () => {
    const rendus = [...OUTILS.map((o) => createElement(IconeOutil, { id: o.id })), ...(Object.keys(ICONES_INTERFACE) as IconeInterface[]).map((nom) => createElement(IconeAtelier, { nom }))].map((e) => renderToStaticMarkup(e));
    for (const r of rendus) {
      expect(r).toMatch(/^<svg class="icone-atelier"[^>]*aria-hidden="true"/);
      expect(r.replace(/<[^>]+>/g, "")).toBe("");
    }
  });

  it("plus aucun symbole Unicode ne sert d'icône ; dans la Planche de l'Atelier, leur nombre ne peut que baisser", () => {
    const fichiers = readdirSync(ATELIER, { recursive: true, encoding: "utf8" }).filter((f) => /\.(tsx?|css)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.startsWith("icones"));
    expect(fichiers.length).toBeGreaterThan(50);
    const trouves = Object.fromEntries(fichiers.map((f) => [f, compterSymboles(readFileSync(join(ATELIER, f), "utf8"))] as const).filter(([, n]) => n > 0));
    expect(trouves, "employer IconeAtelier / IconeOutil ; un symbole retiré de la Planche fait baisser son compte dans symboles.ts").toEqual(SYMBOLES_PLANCHE);
    const bandeau = readFileSync(join(MODULES, "parcours/ParcoursModule.tsx"), "utf8").split("export function StageStrip")[1]!.split("\nfunction ")[0]!;
    expect(compterSymboles(bandeau), "bandeau commun au Parcours et à l'Atelier").toBe(0);
  });

  it("le relevé voit un symbole posé en icône, pas une flèche dans une phrase", () => {
    for (const s of ['picto: "▬"', "<span aria-hidden=\"true\">⌕</span>", 'c.gele ? "❄" : "∗"', 'content: " ▾";', '"☰ Fichier"', "← Retour à l’Atelier", "Rapport HTML ↓", '<button type="button">×<span className="sr-only">Retirer</span></button>']) expect(compterSymboles(s), s).toBeGreaterThan(0);
    for (const s of ["Sommets → faces : 3 → 4", 'title="Avancer (↑ ou Z)"', "// « ◈ Harmonie »", 'aide: "3D → Vues enregistrées"', "largeur × hauteur", 'cotes.join(" × ")']) expect(compterSymboles(s), s).toBe(0);
  });
});
