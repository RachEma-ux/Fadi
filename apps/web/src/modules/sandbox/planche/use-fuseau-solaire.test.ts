import { afterEach, expect, it, vi } from "vitest";
import { decalageServeur, texteMotifDecalage } from "./use-fuseau-solaire";
import { t } from "../messages";

afterEach(() => vi.unstubAllGlobals());

it("image d'une scène avec ombres : un fuseau ambigu d'un ancien dessin est à préciser, un serveur muet se dit non lu", async () => {
  const fetch = vi.fn(() => Promise.reject(new TypeError("réseau coupé")));
  vi.stubGlobal("fetch", fetch);
  const ambigu = await decalageServeur("CST", 2026, 6, 21, 12);
  expect(ambigu).toBe("ambigu");
  expect(fetch).not.toHaveBeenCalled();
  const muet = await decalageServeur("Europe/Zurich", 2026, 6, 21, 12);
  expect(muet).toBe("non-lue");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(t(texteMotifDecalage("ambigu"))).toContain("Fuseau à préciser");
  expect(t(texteMotifDecalage("non-lue"))).toContain("le serveur n'a pas répondu");
  expect(t(texteMotifDecalage("sautee"))).not.toBe(t(texteMotifDecalage("repetee")));
});
