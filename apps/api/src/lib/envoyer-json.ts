/**
 * Réponse JSON d'une grosse étude, écrite au fil de l'envoi. `res.json` compose d'un coup le texte entier : cent Mo
 * retiennent toutes les autres demandes près d'une seconde et prennent autant de mémoire une seconde fois. Le texte
 * envoyé est le même.
 */
import type { Response } from "express";
import { poidsJson } from "./journal-lourd.js";
import { cadence } from "./rendre-la-main.js";

/** Texte (Mo) composé d'un seul tenant, et nombres d'une longue liste écrits ensemble. */
const D_UN_TENANT = 0.2, NOMBRES = 20_000;
const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Le texte de `JSON.stringify(v)`, en morceaux. */
export function* morceauxJson(v: unknown): Generator<string, void, void> {
  if (!estObjet(v) || typeof v["toJSON"] === "function" || poidsJson(v) < D_UN_TENANT) {
    yield JSON.stringify(v) ?? "null";
    return;
  }
  if (Array.isArray(v)) {
    yield "[";
    if (typeof v[0] === "number" && typeof v[v.length - 1] === "number") {
      for (let i = 0; i < v.length; i += NOMBRES) yield (i ? "," : "") + JSON.stringify(v.slice(i, i + NOMBRES)).slice(1, -1);
    } else for (let i = 0; i < v.length; i++) {
      if (i) yield ",";
      yield* morceauxJson(v[i]);
    }
    yield "]";
    return;
  }
  let suivant = false;
  yield "{";
  for (const [k, x] of Object.entries(v)) {
    if (x === undefined || typeof x === "function" || typeof x === "symbol") continue;
    yield `${suivant ? "," : ""}${JSON.stringify(k)}:`;
    suivant = true;
    yield* morceauxJson(x);
  }
  yield "}";
}

export async function envoyerJson(res: Response, corps: unknown): Promise<void> {
  // La garde de position relit un corps entier, jamais des morceaux : ce compte reçoit la réponse par `res.json`.
  if (res.locals["positionMasquee"] === true) return void res.json(corps);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  const pause = cadence();
  let tampon = "";
  const ecrire = async () => {
    if (!res.write(tampon) && !res.destroyed) await new Promise<void>((suite) => {
      const fini = () => { res.off("drain", fini); res.off("close", fini); suite(); };
      res.on("drain", fini);
      res.on("close", fini);
    });
    tampon = "";
  };
  for (const m of morceauxJson(corps)) {
    if (res.destroyed) return;
    if ((tampon += m).length > 256_000) await ecrire();
    await pause();
  }
  res.end(tampon);
}
