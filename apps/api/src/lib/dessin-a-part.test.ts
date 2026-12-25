import type { Request, Response } from "express";
import { Writable } from "node:stream";
import { EventEmitter } from "node:events";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { ambiancePubliee, FORMAT_PUBLICATION, modeleVide } from "@parcours/sandbox-planche-model";
import { DessinOccupe, finDesTravaux, lireDessin, lireOctetsDessin } from "./dessin-a-part.js";
import { departSession, dessinFige, envoyerAvecDessin, ENVOIS_PAR_COMPTE, placeEnvoi } from "./dessin-garde.js";

const requete = (body: unknown) => ({ body }) as Request;
const envoi = { nom: " Rez ", versionBase: 3, operations: [], modele: { ...modeleVide(), champInconnu: 1 } };

describe("dessin d'une Planche lu sur place ou dans un processus séparé", () => {
  it("même réponse, léger ou lourd ; le poids est celui du dessin écrit", async () => {
    const leger = await lireDessin(requete(envoi), { genre: "enregistrement" });
    const req = requete(Buffer.from(JSON.stringify(envoi)));
    const lourd = await lireDessin(req, { genre: "enregistrement" });
    expect(leger.ok).toBe(true);
    expect(lourd).toEqual(leger);
    expect(leger.ok && leger.dessin.octets).toBe(leger.ok && Buffer.byteLength(leger.dessin.texte));
    // Le corps est rendu à la mémoire dès la lecture.
    expect(req.body).toBeUndefined();
    expect(await lireDessin(requete(Buffer.from('{"nom":"x","versionBase":0}')), { genre: "enregistrement" })).toEqual({ ok: false, champ: "modele" });
  });
  it("corps lourd illisible : même refus qu'un corps léger", async () => {
    await expect(lireDessin(requete(Buffer.from("{")), { genre: "consultation" })).rejects.toMatchObject({ type: "entity.parse.failed" });
    await expect(lireDessin(requete(Buffer.from("3")), { genre: "session" })).rejects.toMatchObject({ type: "entity.parse.failed" });
  });
  it("présentation : contrôlée et décodée à part comme sur place", async () => {
    const publication = { format: FORMAT_PUBLICATION, nom: " Visite ", scenes: { complete: "AQID", allegee: "BAU=" }, ambiance: ambiancePubliee(undefined), sons: {}, soleil: null };
    const sur = await lireDessin(requete({ publication, echeance: null }), { genre: "publication" });
    const aPart = await lireDessin(requete(Buffer.from(JSON.stringify({ publication, echeance: null }))), { genre: "publication" });
    for (const { echeance, lue } of [sur, aPart]) {
      if (lue.motif !== null) throw new Error(lue.motif);
      expect([echeance, lue.nom, lue.taille, [...lue.complete], [...lue.allegee]]).toEqual([null, "Visite", 5, [1, 2, 3], [4, 5]]);
      expect(JSON.parse(lue.reglages)).toEqual({ ambiance: publication.ambiance, sons: {}, soleil: null });
    }
    expect(await lireDessin(requete(Buffer.from('{"publication":3,"echeance":"x"}')), { genre: "publication" })).toEqual({ echeance: "x", lue: { motif: "format" } });
  });
  it("lien et session : dessin absent ou illisible rendu comme tel, le reste de la demande gardé", async () => {
    expect(await lireDessin(requete({ nom: "a", modele: 3 }), { genre: "consultation" })).toEqual({ reste: { nom: "a" }, dessin: null });
    const s = await lireDessin(requete({ nom: "a", modele: modeleVide() }), { genre: "session" });
    expect(s.reste).toEqual({ nom: "a" });
    expect(s.dessin).not.toBeNull();
  });
});

/** Lecteurs lancés par cet essai, encore vivants. */
const lecteurs = () => readdirSync("/proc").filter((p) => /^\d+$/.test(p)).map(Number).filter((p) => {
  try {
    return new RegExp(`PPid:\\s+${process.pid}\\b`).test(readFileSync(`/proc/${p}/status`, "latin1")) && readFileSync(`/proc/${p}/cmdline`, "latin1").includes("dessin-a-part.worker");
  } catch {
    return false;
  }
});

describe.runIf(process.platform === "linux")("lecteur arrêté avant sa réponse", () => {
  const partie = () => {
    const res = Object.assign(new EventEmitter(), { destroyed: false, writableFinished: false });
    return { req: { body: Buffer.from(JSON.stringify(envoi)), res } as unknown as Request, res };
  };
  it("client parti : le lecteur s'arrête, et la fin des travaux l'attend", async () => {
    const { req, res } = partie();
    const lue = lireDessin(req, { genre: "enregistrement" }).then(() => "lue", (e: unknown) => e);
    await vi.waitFor(() => expect(lecteurs()).toHaveLength(1), { interval: 2 });
    let finie = false;
    const fin = finDesTravaux(req).then(() => { finie = true; });
    expect(finie).toBe(false);
    res.destroyed = true;
    res.emit("close");
    await fin;
    expect(lecteurs()).toEqual([]);
    expect(await lue).toBeInstanceOf(DessinOccupe);
    // Déjà parti : aucun lecteur n'est lancé.
    const tard = partie();
    tard.res.destroyed = true;
    await expect(lireDessin(tard.req, { genre: "enregistrement" })).rejects.toBeInstanceOf(DessinOccupe);
    expect(lecteurs()).toEqual([]);
  });
  it("lecteur arrêté du dehors ou trop lent : à refaire, jamais « trop lourd »", async () => {
    const tue = lireDessin(partie().req, { genre: "enregistrement" });
    const refus = expect(tue).rejects.toBeInstanceOf(DessinOccupe);
    await vi.waitFor(() => expect(lecteurs()).toHaveLength(1), { interval: 2 });
    process.kill(lecteurs()[0]!, "SIGKILL");
    await refus;
    const octets = Buffer.from(JSON.stringify(envoi));
    await expect(lireOctetsDessin({ genre: "enregistrement" }, octets, undefined, { delai: 1 })).rejects.toBeInstanceOf(DessinOccupe);
  });
  it("lecteur à court de sa propre mémoire : le dessin est trop lourd", async () => {
    const gros = Buffer.from(JSON.stringify({ ...envoi, reste: Array.from({ length: 400_000 }, (_, i) => ({ i })) }));
    await expect(lireOctetsDessin({ genre: "enregistrement" }, gros, undefined, { memoireMo: { objets: 24, processus: 1536 } })).rejects.toMatchObject({ type: "entity.too.large" });
  });
});

describe("dessin servi à plusieurs", () => {
  it("des entrées ensemble ne le lisent qu'une fois ; une lecture manquée est refaite", async () => {
    let lectures = 0;
    const lire = async () => { if (++lectures === 1) throw new Error("coupure"); return JSON.stringify(modeleVide()); };
    await expect(departSession("s1", null, lire)).rejects.toThrow("coupure");
    const tous = await Promise.all(Array.from({ length: 6 }, () => departSession("s1", null, lire)));
    expect(lectures).toBe(2);
    expect(new Set(tous.map((d) => d.octets)).size).toBe(1);
    expect(tous[0]!.modele()).toEqual(JSON.parse(tous[0]!.octets.toString("utf8")));
  });
  it("lien inconnu ou dessin illisible : rien", async () => {
    expect(await dessinFige("j1", async () => undefined)).toBeNull();
    expect(await dessinFige("j2", async () => "3")).toBeNull();
    expect(await dessinFige("j2", async () => JSON.stringify(modeleVide()))).not.toBeNull();
  });
  it("la réponse assemblée est le JSON attendu, avec sa longueur exacte", async () => {
    const recu: Buffer[] = [], tetes: Record<string, unknown> = {};
    const res = Object.assign(new Writable({ write: (c: Buffer, _e, f) => { recu.push(c); f(); } }), {
      type: () => res, setHeader: (k: string, v: unknown) => { tetes[k] = v; return res; }, setTimeout: () => res,
    }) as unknown as Response;
    envoyerAvecDessin(res, { nom: "é", n: 1 }, "modele", Buffer.from('{"a":2}'));
    await new Promise((f) => res.once("finish", f));
    const tout = Buffer.concat(recu);
    expect(JSON.parse(tout.toString("utf8"))).toEqual({ nom: "é", n: 1, modele: { a: 2 } });
    expect(tetes["Content-Length"]).toBe(tout.length);
  });
  it("les envois lourds d'un compte sont comptés, chaque place est rendue", () => {
    const reponses = Array.from({ length: ENVOIS_PAR_COMPTE + 1 }, () => new Writable() as unknown as Response);
    expect(reponses.map((r) => placeEnvoi("a", r))).toEqual([...Array<boolean>(ENVOIS_PAR_COMPTE).fill(true), false]);
    expect(placeEnvoi("b", new Writable() as unknown as Response)).toBe(true);
    reponses[0]!.emit("close");
    expect(placeEnvoi("a", reponses[ENVOIS_PAR_COMPTE]!)).toBe(true);
  });
});
