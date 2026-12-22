/**
 * D-163, T11-6 : chaque texte de l'écran « Fournisseurs de cartes » (page, lien de la navigation, résultats d'essai) et
 * chaque refus que l'API peut y afficher a sa traduction anglaise ; les textes composés passent par leur motif.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import en from "../../lib/i18n/en.json";
import { Traducteur } from "../../lib/i18n/traduire";
import { TEXTE_ESSAI } from "../../lib/fournisseurs-carte-admin";

const dico = en as Record<string, string>;
const tr = new Traducteur(dico);
const lire = (chemin: string) => readFileSync(new URL(chemin, import.meta.url), "utf8");
const PAGE = lire("./AdminFournisseursPage.tsx");
const NAV = lire("./AdminNav.tsx");
const MODELE = lire("../../../../api/src/lib/fournisseurs-carte/modele.ts");
const ROUTE = lire("../../../../api/src/routes/admin/fournisseurs-carte.ts");

/** Textes JSX littéraux (entre deux balises) et attributs lisibles d'une source. */
function textesStatiques(src: string): string[] {
  const t = new Set<string>();
  for (const m of src.matchAll(/>([^<>{}\n]*[A-Za-zÀ-ÿ]{2}[^<>{}\n]*)</g)) t.add(m[1]!.trim());
  for (const m of src.matchAll(/(?:aria-label|placeholder|title)="([^"]+)"/g)) t.add(m[1]!);
  return [...t].filter((x) => x !== "Promise" && !/===|=>/.test(x) && (x && !/^[\w-]+$/.test(x) || /^[A-ZÀ-Ý]/.test(x)));
}

describe("D-163 — écran Fournisseurs de cartes", () => {
  it("chaque texte littéral de la page et de la navigation est au dictionnaire", () => {
    const manquants = [...textesStatiques(PAGE), "Fournisseurs de cartes"].filter((x) => !dico[x]);
    expect(manquants).toEqual([]);
    expect(NAV).toContain(">Fournisseurs de cartes</NavLink>");
    // revue de A (P1) : les notes du panneau de clé, écrites entre accolades selon le mode
    const notes = [...PAGE.matchAll(/\? "(Remise au navigateur[^"]+)"\s*: "(Utilisée par le serveur[^"]+)"/g)].flatMap((m) => [m[1]!, m[2]!]);
    expect(notes).toHaveLength(2);
    expect(notes.filter((x) => !dico[x])).toEqual([]);
  });
  it("textes composés : motifs traduits, valeurs capturées comprises", () => {
    expect(tr.traduire("Essai du 21.12.2026 à 22:41 : tuile reçue.")).toBe("Test on 21.12.2026 at 22:41: tile received.");
    expect(tr.traduire("Posée le ")).toBe("Set on ");
    expect(tr.traduire("1 style : ")).toBe("1 style: ");
    expect(tr.traduire("Essai du 21.12.2026 à 22:41 : clé refusée.")).toBe("Test on 21.12.2026 at 22:41: key refused.");
    expect(tr.traduire("Clé posée le 21.12.2026 à 10:05.")).toBe("Key set on 21.12.2026 at 10:05.");
    expect(tr.traduire("Révision 3, modifiée le 21.12.2026.")).toBe("Revision 3, modified on 21.12.2026.");
    expect(tr.traduire("Modifier : MapTiler")).toBe("Edit: MapTiler");
    expect(tr.traduire("Clé navigateur : MapTiler")).toBe("Browser key: MapTiler");
    expect(tr.traduire("Clé serveur : Fournisseur d’exemple")).toBe("Server key: Fournisseur d’exemple");
    expect(tr.traduire("Clé posée le 21.12.2026 à 22:39, origine confirmée.")).toBe("Key set on 21.12.2026 at 22:39, origin confirmed.");
    expect(tr.traduire("Adresse de tuiles : le paramètre « key » ne peut valoir que {cle} ; la clé se pose à part.")).toBe("Tile address: the “key” parameter can only be {cle}; the key is set separately.");
    expect(tr.traduire("Adresse de tuiles : hôte non approuvé pour ce fournisseur (admis : api.maptiler.com).")).toBe("Tile address: host not approved for this provider (allowed: api.maptiler.com).");
    expect(tr.traduire("2 styles")).toBe("2 styles");
    expect(tr.traduire("Fournisseur « MapTiler » enregistré.")).toBe("Provider “MapTiler” saved.");
    for (const texte of Object.values(TEXTE_ESSAI)) expect(tr.traduire(`Essai du 01.02.2027 à 09:05 : ${texte}`), texte).toBe(`Test on 01.02.2027 at 09:05: ${dico[texte]}`);
  });
  it("chaque refus de l'API affichable sur l'écran est au dictionnaire", () => {
    const refus = [...MODELE.matchAll(/(?:push|erreur:)\(?\s*"([^"]+)"/g), ...ROUTE.matchAll(/message: "([^"]+)"/g), ...ROUTE.matchAll(/erreurs: \["([^"]+)"\]/g)].map((m) => m[1]!);
    expect(refus.length).toBeGreaterThan(20);
    expect(refus.filter((x) => !dico[x])).toEqual([]);
    expect(tr.traduire("Style en double : satellite.")).toBe("Duplicate style: satellite.");
  });
});
