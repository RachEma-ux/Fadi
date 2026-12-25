/** Le courriel de suppression dit exactement la liste de l'écran, en français et en anglais. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderMail } from "./templates.js";

const web = (chemin: string) => readFileSync(new URL(`../../../../web/src/${chemin}`, import.meta.url), "utf8");
const ecran = [...web("components/comptes/ListeEffacement.tsx").matchAll(/<(li|strong)>(.*?)<\//g)].map((m) => ({ puce: m[1] === "li", texte: m[2]! }));
const anglais = JSON.parse(web("lib/i18n/en.json")) as Record<string, string>;
const DONNEES = { link: "https://fadi.test/annuler#jeton=x", deletionAt: "21 janvier 2027" };

describe("courriel de suppression programmée", () => {
  it.each(["fr", "en"] as const)("reprend la liste de l'écran (%s)", (langue) => {
    expect(ecran.length).toBeGreaterThan(10);
    const attendu = ecran.map(({ puce, texte }) => `${puce ? "- " : ""}${langue === "fr" ? texte : anglais[texte]}`).join("\n");
    const mail = renderMail("deletion_scheduled", { ...DONNEES, effacement: "complet" }, langue);
    expect(mail.text.replaceAll("\u00a0", " ")).toContain(attendu);
    // Aucun signe double ne peut passer seul à la ligne ; pas d'espace devant en anglais.
    expect(mail.text).not.toMatch(/ [;:!?»]|« /);
    expect(mail.html).not.toMatch(/ [;!?»]|« /);
    if (langue === "en") expect(mail.text).toMatch(/Cancel the deletion: https/);
    expect(mail.text).toContain(DONNEES.link);
    expect(mail.text).toContain(langue === "fr" ? "Exporter toutes mes données (ZIP)" : anglais["Exporter toutes mes données (ZIP)"]);
  });
  it("sans effacement complet, ne promet que l'anonymisation ; dit qui a demandé", () => {
    const sans = renderMail("deletion_scheduled", DONNEES, "fr").text;
    expect(sans).toContain("anonymisées");
    expect(sans).not.toContain("Sera effacé");
    expect(sans).not.toContain("administrateur");
    expect(renderMail("deletion_scheduled", { ...DONNEES, demandeur: "administrateur" }, "fr").text).toContain("Un administrateur de Fadi a programmé");
  });
});
