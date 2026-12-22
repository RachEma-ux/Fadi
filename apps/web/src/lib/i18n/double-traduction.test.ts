// Aucun texte de la Planche traduit deux fois : son catalogue anglais est déjà dans la langue de l'écran, et beaucoup de ses
// mots sont aussi des clés françaises du dictionnaire (« Location » → « Rental », « Close » → « Closed », « Sort » → …).
// L'essai lit tout le catalogue, seul, composé (« Location · Rabat ») et suivi de son raccourci (« Close (Alt+J) »).
import { describe, expect, it } from "vitest";
import { CATALOGUE, t, type CleMessage } from "../../modules/sandbox/messages";
import dico from "./en.json";
import { Traducteur } from "./traduire";

const EN = CATALOGUE.en;
const DICO = dico as Record<string, string>;
/** Seuls les milliers peuvent changer d'écriture : « 2 000 » et « 2,000 » se comparent égaux. */
const mots = (s: string) => s.replace(/[\u202f\u00a0]/g, " ").replace(/(\d),(?=\d{3})/g, "$1 ");
const planche = () => new Traducteur(DICO, new Set(Object.values(EN).map((x) => x.trim())));

describe("double traduction", () => {
  it("tout texte anglais de la Planche s'affiche mot pour mot, seul ou composé, avec ses valeurs", () => {
    const tr = planche();
    const fautes: string[] = [];
    for (const cle of Object.keys(EN) as CleMessage[]) {
      const x = t(cle, Object.fromEntries([...EN[cle].matchAll(/\{(\w+)/g)].map((m) => [m[1]!, "2"])), "en");
      for (const y of [x, `${x} · Zed`, `${x} (Alt+J)`]) {
        const lu = tr.traduire(y, true);
        if (mots(lu) !== mots(y)) fautes.push(`${cle} : ${y} → ${lu}`);
      }
    }
    expect(fautes).toEqual([]);
  }, 120_000);

  it("un texte français affiché dans la Planche se traduit toujours, sauf s'il est aussi un texte de son catalogue anglais", () => {
    const zone = planche(), page = new Traducteur(DICO);
    const anglais = new Set(Object.values(EN).map((x) => x.trim()));
    // Mêmes mots dans les deux langues : le catalogue anglais les écrit aussi (« {nombre} occurrences »).
    const communs = new Set(["2 contour", "2 contours", "2 occurrences"]);
    const restes: string[] = [];
    for (const cle of Object.keys(DICO)) {
      const x = cle.replace(/\{\d+\}/g, "2");
      if (anglais.has(x.trim()) || communs.has(x) || cle.endsWith("]")) continue;
      const attendu = page.traduire(x);
      if (attendu !== x && zone.traduire(x, true) === x) restes.push(`${x} → ${attendu}`);
    }
    expect(restes).toEqual([]);
  }, 120_000);

  it("« Location » dans la Planche, « Rental » dans GeoData ; un nom saisi composé avec lui reste tel quel", () => {
    const tr = planche();
    expect(tr.traduire("Location · Rabat", true)).toBe("Location · Rabat");
    expect(tr.traduire("Close (Échap)", true)).toBe("Close (Échap)");
    expect(tr.traduire("Location · Rabat")).toBe("Rental · Rabat");
    // Le même texte lu d'abord hors de la Planche ne fige pas sa réponse dans la Planche.
    expect(tr.traduire("Location · Rabat", true)).toBe("Location · Rabat");
  });
});
