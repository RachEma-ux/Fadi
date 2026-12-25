import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import en from "../../lib/i18n/en.json";
import { Traducteur } from "../../lib/i18n/traduire";
import { AvertissementDernierAdministrateur } from "./AvertissementDernierAdministrateur";

const rendu = (etat: boolean | null, soi: boolean) => renderToStaticMarkup(createElement(AvertissementDernierAdministrateur, { etat, soi }));
const texte = (h: string) => h.replace(/<[^>]*>/g, "");

it("averti seulement quand c'est vrai ; vérification échouée dite, jamais tue", () => {
  expect(rendu(false, true)).toBe("");
  expect(texte(rendu(true, true))).toMatch(/^Vous êtes le dernier administrateur GeoData\..*ou continuer\.$/);
  expect(texte(rendu(true, false))).toMatch(/^Ce compte est le dernier administrateur GeoData\..*Vous pouvez continuer\.$/);
  expect(texte(rendu(null, true))).toContain("Non évalué");
});

it("textes en anglais", () => {
  const t = new Traducteur(en as Record<string, string>);
  for (const h of [rendu(true, true), rendu(true, false), rendu(null, true)]) expect(t.traduire(texte(h))).toMatch(/GeoData administrator/);
});

it("l'avertissement est dans les confirmations de fermeture, de suspension et de suppression", () => {
  const routes = join(dirname(fileURLToPath(import.meta.url)), "../../routes");
  expect(readFileSync(join(routes, "MonCompte.tsx"), "utf8")).toMatch(/Supprimer votre compte \?[\s\S]*<AvertissementDernierAdministrateur[\s\S]*<\/ConfirmDialog>/);
  const admin = readFileSync(join(routes, "admin/AdminUsersPage.tsx"), "utf8");
  for (const geste of ["suspend", "delete"]) expect(admin).toContain(`kind: "${geste}", user: u, geodataLastAdmin: q.data.geodataLastAdmin`);
  // L'API n'apprend « averti » que si l'avertissement était à l'écran ; sinon elle refuse et la boîte le montre.
  for (const appel of ["adminSuspend", "adminDelete"]) expect(admin).toContain(`accountApi.${appel}(a.user.id, a.geodataLastAdmin === true)`);
  expect(admin).toContain('err.code === "geodata_last_admin") { setAction({ ...a, geodataLastAdmin: true })');
  expect(readFileSync(join(routes, "MonCompte.tsx"), "utf8")).toContain("deleteAccount(password, effets.data?.geodataLastAdmin === true)");
  expect(admin).toMatch(/action\.kind === "suspend" \|\| action\.kind === "delete"\) && <AvertissementDernierAdministrateur/);
});
