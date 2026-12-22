/**
 * Démarrage de la langue de l'interface (D-163) : en anglais, le dictionnaire est chargé à la demande, puis la
 * traduction de l'affichage démarre avant le premier rendu (aucun texte français n'apparaît d'abord). Les boîtes
 * de dialogue du navigateur (alert, confirm, prompt) sont traduites de même ; ouvertes depuis la Planche (élément actif
 * sous `ZONE_CATALOGUE_ANGLAIS`), leur texte déjà écrit par le catalogue anglais reste tel quel.
 */
import { definirTraducteurInterface, LANGUE, TEXTES_ANGLAIS, ZONE_CATALOGUE_ANGLAIS } from "./index";

export async function demarrerLangue(): Promise<void> {
  document.documentElement.lang = LANGUE;
  if (LANGUE !== "en") return;
  const [{ Traducteur }, { demarrerTraductionDom }, dico] = await Promise.all([import("./traduire"), import("./dom"), import("./en.json")]);
  const t = new Traducteur((dico as { default: Record<string, string> }).default, TEXTES_ANGLAIS);
  definirTraducteurInterface(t);
  demarrerTraductionDom(t, document.body);
  const { alert: a, confirm: c, prompt: p } = window;
  const zone = () => !!document.activeElement?.closest(`[${ZONE_CATALOGUE_ANGLAIS}]`);
  window.alert = (m?: unknown) => a.call(window, typeof m === "string" ? t.traduire(m, zone()) : m);
  window.confirm = (m?: string) => c.call(window, typeof m === "string" ? t.traduire(m, zone()) : m);
  window.prompt = (m?: string, d?: string) => p.call(window, typeof m === "string" ? t.traduire(m, zone()) : m, d);
}
