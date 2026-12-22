import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { capacitesDe } from "@parcours/geodata-model";
import { describe, expect, it } from "vitest";
import en from "../../lib/i18n/en.json";
import { Traducteur } from "../../lib/i18n/traduire";
import { traductionsIncompletes } from "./aide-essai-traduction";
import { adresseSaisie, dernierAdministrateur, effetDon, effetRetrait, resumeComptes, ROLES, type AttributionRecue } from "./administration-roles-ops";
import { VueRoles } from "./panneaux/AdministrationRoles";

const a = (userId: string, role: AttributionRecue["role"], moi = false, actif = true): AttributionRecue => ({ userId, email: `${userId}@exemple.test`, role, attribueLe: "2026-03-04T10:00:00Z", moi, actif });
const rien = () => {};
const vue = (attributions: readonly AttributionRecue[] | null, erreur: string | null = null) =>
  renderToStaticMarkup(createElement(VueRoles, { attributions, erreur, avis: null, onFermer: rien, onFait: rien, onPerimee: rien }));

describe("B7-2 · rôles GeoData", () => {
  it("dernier administrateur : reconnu, et aucun geste ne lui est proposé ; à deux, chacun peut être retiré", () => {
    const seul = [a("un", "administrateur", true), a("deux", "gestionnaire-donnees")];
    expect(seul.map((x) => dernierAdministrateur(seul, x))).toEqual([true, false]);
    const h = vue(seul);
    expect(h.match(/data-gd-retirer/g)).toHaveLength(1);
    expect(h.match(/data-gd-dernier/g)).toHaveLength(1);
    const deux = vue([a("un", "administrateur"), a("trois", "administrateur")]);
    expect(deux.match(/data-gd-retirer/g)).toHaveLength(2);
    expect(deux).not.toContain("data-gd-dernier");
    // Un second administrateur au compte inactif ne protège pas le premier.
    const inactif = vue([a("un", "administrateur"), a("trois", "administrateur", false, false)]);
    expect([inactif.match(/data-gd-retirer/g)?.length, inactif.match(/data-gd-dernier/g)?.length]).toEqual([1, 1]);
    expect(inactif).toContain("Ce compte n&#x27;est pas actif.");
  });
  it("sections pliées, une par rôle et une pour donner ; aucune liste de comptes proposée à la saisie ; aucun nom interne lisible", () => {
    const h = vue([a("un", "administrateur")]);
    expect(h.match(/<details/g)).toHaveLength(ROLES.length + 1);
    expect(h).not.toMatch(/<details[^>]*open|<datalist|data-gd-confirmer/);
    expect(h).toMatch(/autoComplete="off"|autocomplete="off"/);
    expect(h.replace(/<[^>]*>/g, " ")).not.toMatch(/gestionnaire-donnees|responsable-publication/);
  });
  it("adresse exacte : espaces autour ignorées, saisie incomplète refusée avant l'envoi", () => {
    expect(adresseSaisie("  un@exemple.test ")).toBe("un@exemple.test");
    expect(["", "un", "un@", "un deux@exemple.test", `${"x".repeat(250)}@a.test`].map(adresseSaisie)).toEqual([null, null, null, null, null]);
  });
  it("retirer son propre rôle d'administrateur est annoncé", () => {
    expect(effetRetrait(a("un", "administrateur", true)).join()).toContain("vous n'aurez plus accès");
    expect(effetRetrait(a("un", "administrateur")).join()).not.toContain("votre compte");
  });
  it("les descriptions suivent les capacités du modèle ; menu réservé à qui gère les rôles", () => {
    const permet = (r: AttributionRecue["role"]) => ROLES.find((x) => x.role === r)!.permet;
    for (const { role } of ROLES) {
      const c = capacitesDe([role]);
      expect([role, /Publie et retire/.test(permet(role))]).toEqual([role, c.has("publier-version")]);
      expect([role, /Donne et retire les rôles/.test(permet(role))]).toEqual([role, c.has("gerer-roles")]);
      expect([role, /organise le catalogue/.test(permet(role))]).toEqual([role, c.has("organiser-catalogue")]);
      expect([role, /règle les fournisseurs/.test(permet(role))]).toEqual([role, c.has("regler-fournisseurs")]);
    }
    const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "PageGeoData.tsx"), "utf8");
    expect(page).toContain('{administration === "roles" && gereRoles && <AdministrationRoles');
  });
  it("échec de lecture : dit, sans rien inventer", () => {
    const h = vue(null, "Rôle GeoData requis pour cette action.");
    expect(h).toContain("Rôles illisibles");
    expect(h).not.toContain("<details");
  });
});

it("B7-2 · tous les textes de l'écran existent en anglais", () => {
  const t = new Traducteur(en as Record<string, string>);
  const textes = [...new Set([
    ...ROLES.flatMap((r) => [r.nom, ...effetDon(r.role), ...effetRetrait(a("un", r.role, true))]), ...[0, 1, 12].map(resumeComptes),
    "Rôles GeoData", "Réservé à l'administrateur GeoData. Ces rôles ne valent que pour GeoData.", "Rôles illisibles :", "Lecture des rôles…",
    "Donner un rôle", "Adresse e-mail exacte du compte", "Rôle", "Donner ce rôle", "Confirmer l'attribution du rôle", "Rôle donné.", "Ce compte a déjà ce rôle : rien n'a changé.",
    "Rôle donné le 04.03.2026", "Dernier administrateur : donnez d'abord ce rôle à un autre compte pour pouvoir le retirer.", "Retirer ce rôle", "Confirmer le retrait du rôle", "Rôle retiré.",
    "Les rôles ont changé entre-temps : la liste est relue, vérifiez-la avant de recommencer.", "Aucun compte actif n'a cette adresse.", "Ce compte n'est pas actif.", "Motif obligatoire (10 à 500 caractères).",
    "Rôle GeoData inconnu.", "Adresse e-mail du compte obligatoire.", "Ce compte est le dernier administrateur GeoData : donnez d'abord ce rôle à un autre compte.",
  ])];
  // Un texte à moitié traduit est vu, pas seulement un texte oublié.
  expect(traductionsIncompletes(() => "Owner de publication", ["Responsable de publication"])).toHaveLength(1);
  expect(t.traduire("Responsable de publication")).toBe("Publication manager");
  expect(traductionsIncompletes((s) => t.traduire(s), textes)).toEqual([]);
});
