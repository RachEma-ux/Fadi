import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ajouterRectangle, modeleVide, pousserTirer } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";
import { ecrireVisionneuse } from "./visionneuse.js";
import { SCRIPT_VISIONNEUSE } from "./visionneuse-script.js";

/**
 * A9 (voie A, décision du 20.12.2026, docs/workstreams/moteur-3d/A9-VISIONNEUSE.md) : la visionneuse hors ligne de la
 * Planche reste autonome et ne converge pas sur lib/moteur-3d. Cette garde tient les quatre conditions de la décision :
 * CSP fermée, aucune ressource ni bibliothèque externe, mêmes octets à chaque écriture, WebGL 1 et script sous plafond.
 */
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:";
/** Script mesuré à 17 101 octets le 20.12.2026 (main 465f026c) ; marge explicite de 3 379 octets, soit 20 Kio. */
const PLAFOND_SCRIPT_OCTETS = 20_480;

const boite = () => {
  const r = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
  return pousserTirer(r, Object.keys(r.racine.faces)[0]!, 1).modele;
};
const options = { nom: "Témoin A9", balises: true, scenes: [], maintenant: new Date("2026-12-20T21:00:00Z") };
/** Images d'un `srcset` : adresse, puis largeur ou densité facultative. Une donnée en ligne garde sa virgule. */
const imagesDe = (valeur: string): string[] => [...valeur.matchAll(/[\s,]*(\S*[^\s,])(?:\s+[^\s,]+)?/g)].map((r) => r[1]!);
/**
 * Toute cible d'attribut, de `url()` ou de `image-set()` du fichier, chaque taille d'une image comprise. Le script n'a pas
 * de balisage : ses attributs ne sont pas lus, ses `url()` le sont.
 */
const cibles = (html: string): string[] => {
  const balisage = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  const lire = (texte: string, motif: RegExp) => [...texte.matchAll(motif)].map((r) => r[1] ?? r[2] ?? r[3] ?? "");
  return [
    ...lire(balisage, /(?<![\w-])(?:src|href|action|formaction|poster|data|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi),
    ...lire(balisage, /(?<![\w-])(?:srcset|imagesrcset)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi).flatMap(imagesDe),
    ...lire(html, /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)/gi),
    ...[...html.matchAll(/image-set\(((?:"[^"]*"|'[^']*'|\([^)]*\)|[^()"'])*)\)/gi)].flatMap((r) => lire(r[1]!.replace(/(?:url|type)\([^)]*\)/gi, ""), /"([^"]*)"|'([^']*)'/g)),
  ].map((c) => c.trim());
};
const EN_LIGNE = /^(data:|#)/i;
const source = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");

describe("A9 : visionneuse autonome gardée", () => {
  it("CSP fermée, posée telle quelle, et aucune ressource externe dans le fichier", () => {
    const { html } = ecrireVisionneuse(boite(), options);
    expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="${CSP}">`);
    expect(html).not.toMatch(/<(link|iframe|object|embed|base)\b/i);
    expect(html).not.toMatch(/<script[^>]*\ssrc=/i);
    expect(html).not.toMatch(/(src|href)\s*=\s*["']?(https?:)?\/\//i);
    expect(html).not.toMatch(/url\(\s*["']?(https?:)?\/\//i);
    // Références relatives aussi (revue A, #850) : toute cible d'attribut ou de url() est une donnée en ligne ou une
    // ancre du document, jamais un chemin, même relatif.
    for (const c of cibles(html)) expect(c, c).toMatch(EN_LIGNE);
  });

  it("chaque taille d'une image est contrôlée, pas seulement la première (G5-007)", () => {
    const refusees = (html: string) => cibles(html).filter((c) => !EN_LIGNE.test(c));
    const donnee = "data:image/png;base64,iVBORw0KGgo=";
    expect(cibles(`<img src="${donnee}" srcset="${donnee} 1x, ${donnee} 2x">`)).toEqual([donnee, donnee, donnee]);
    expect(refusees(`<img srcset="${donnee} 1x, grande.png 2x">`)).toEqual(["grande.png"]);
    expect(refusees(`<img srcset="${donnee}, a.png 480w,b.png 960w, https://exemple.test/c.png 2x">`)).toEqual(["a.png", "b.png", "https://exemple.test/c.png"]);
    expect(refusees(`<source srcset='${donnee} 1x,\n  /grande.webp 2x'>`)).toEqual(["/grande.webp"]);
    expect(refusees(`<link imagesrcset="${donnee} 1x, grande.avif 3x">`)).toEqual(["grande.avif"]);
    expect(refusees(`<style>a{background:image-set(url("${donnee}") 1x, "grande.png" 2x)}</style>`)).toEqual(["grande.png"]);
    expect(refusees(`<style>a{background:image-set("${donnee}" 1x, url(grande.png) 2x)}</style>`)).toEqual(["grande.png"]);
  });

  it("le script n'ouvre aucun chemin vers le réseau ni vers du code chargé ou évalué", () => {
    for (const interdit of ["fetch(", "XMLHttpRequest", "WebSocket", "EventSource", "sendBeacon", "new Worker", "importScripts", "import(", "eval(", "new Function", "createObjectURL"]) {
      expect(SCRIPT_VISIONNEUSE, interdit).not.toContain(interdit);
    }
  });

  it("mêmes octets à chaque écriture du même modèle avec les mêmes options", () => {
    const a = ecrireVisionneuse(boite(), options);
    const b = ecrireVisionneuse(boite(), options);
    expect(b.html).toBe(a.html);
    expect(b.octets).toBe(a.octets);
  });

  it("WebGL 1 sans bibliothèque, et script sous le plafond de la décision", () => {
    expect(SCRIPT_VISIONNEUSE).toContain('getContext("webgl"');
    expect(SCRIPT_VISIONNEUSE).not.toContain('"webgl2"');
    expect(new TextEncoder().encode(SCRIPT_VISIONNEUSE).length).toBeLessThanOrEqual(PLAFOND_SCRIPT_OCTETS);
  });

  it("aucune dépendance vers three ou vers le moteur 3D commun", () => {
    for (const f of ["./visionneuse.ts", "./visionneuse-script.ts"]) {
      const imports = source(f).match(/^import[^;]+;/gm) ?? [];
      for (const i of imports) expect(i, f).not.toMatch(/["'](three|.*moteur-3d.*)["']/);
    }
  });
});
