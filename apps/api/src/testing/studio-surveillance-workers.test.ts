/**
 * Boucles de fond branchées sur la surveillance d'exploitation (R.5-03, OPS-08) : chaque boucle démarrée par
 * `startAccountWorkers` est déclarée avec la période du code, chaque succès et chaque échec sont comptés et la règle
 * « worker.echec » passe en alerte dès un échec. Base et envois simulés (aucune socket).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const envoyer = vi.fn<() => Promise<void>>();
const purger = vi.fn();
let suppressionEnEchec = false;
vi.mock("../db/client.js", () => ({
  db: { select: () => ({ from: () => ({ where: () => (suppressionEnEchec ? Promise.reject(new Error("base indisponible")) : Promise.resolve([])) }) }) },
}));
vi.mock("../lib/mailer/outbox.js", () => ({ processMailOutbox: () => envoyer() }));
const reprendre = vi.fn<() => Promise<number>>();
vi.mock("../lib/studio-jobs.js", () => ({ reprendreJobsStudioInterrompus: () => reprendre() }));
vi.mock("../lib/studio-journal-acces.js", () => ({ runStudioAccessRetentionJob: () => purger() }));
vi.mock("../lib/participants-db.js", () => ({ runContactRetentionJob: vi.fn() }));
vi.mock("../lib/project-access-db.js", () => ({ relabelShareInviter: vi.fn(), revokeSharesOfUser: vi.fn() }));
vi.mock("../lib/audit.js", () => ({ audit: vi.fn() }));
vi.mock("../lib/geodata/osm-retention.js", () => ({ purgerOsm: vi.fn(async () => ({ requetes: 0, mailles: 0 })) }));

import { PERIODE_COURRIELS_MS, PERIODE_HORAIRE_MS, startAccountWorkers } from "../lib/account-jobs.js";
import { BAIL_JOB_STUDIO_MS } from "../lib/studio-jobs-bail.js";
import { evaluerAlertes, SurveillanceStudio } from "../lib/studio-surveillance.js";

afterEach(() => { vi.useRealTimers(); suppressionEnEchec = false; });

describe("R.5-03 — boucles de fond déclarées et comptées par la surveillance", () => {
  it("R.5-03 [+] boucles déclarées avec leur période ; échec du courriel et de l'anonymisation comptés et en alerte, succès suivant : retour à la normale", async () => {
    vi.useFakeTimers();
    const s = new SurveillanceStudio();
    envoyer.mockRejectedValueOnce(new Error("smtp injoignable")).mockResolvedValue(undefined);
    purger.mockResolvedValue({ supprimes: 0, limite: new Date() });
    suppressionEnEchec = true;
    const journal: string[] = [];
    const arreter = startAccountWorkers((l) => journal.push(l), s);
    const declares = s.observer().workers;
    expect(declares.map((w) => [w.nom, w.periodeMs])).toEqual([
      ["mail_outbox", PERIODE_COURRIELS_MS], ["studio_jobs_reprise", BAIL_JOB_STUDIO_MS], ["account_deletion_job", PERIODE_HORAIRE_MS], ["studio_access_retention_job", PERIODE_HORAIRE_MS],
      // GEO-OSM : journal des requêtes au fournisseur et cache des mailles (durées fixes, migration 0126).
      ["geodata_osm_retention_job", PERIODE_HORAIRE_MS],
      // D-BD-11 : purge technique active par défaut (30 jours).
      ["retention_technique_job", PERIODE_HORAIRE_MS],
    ]);
    await vi.advanceTimersByTimeAsync(PERIODE_COURRIELS_MS);
    let o = s.observer();
    const w = (nom: string) => o.workers.find((x) => x.nom === nom)!;
    expect(w("mail_outbox")).toMatchObject({ executions: 1, echecs: 1, echecsConsecutifs: 1, dernierEchec: { message: "smtp injoignable" } });
    expect(w("account_deletion_job")).toMatchObject({ echecs: 1, echecsConsecutifs: 1 });
    expect(w("studio_access_retention_job")).toMatchObject({ echecs: 0, executions: 1 });
    const alertes = evaluerAlertes(o).filter((r) => r.etat === "alerte").map((r) => `${r.regle}|${r.objet}`);
    expect(alertes).toEqual(expect.arrayContaining(["worker.echec|mail_outbox", "worker.echec|account_deletion_job"]));
    expect(alertes).not.toContain("worker.echec|studio_access_retention_job");
    expect(journal.some((l) => JSON.parse(l).message === "mail_outbox")).toBe(true);
    // Envoi suivant réussi : la boucle des courriels revient à la normale.
    await vi.advanceTimersByTimeAsync(PERIODE_COURRIELS_MS);
    o = s.observer();
    expect(w("mail_outbox")).toMatchObject({ executions: 2, echecsConsecutifs: 0 });
    expect(evaluerAlertes(o).find((r) => r.regle === "worker.echec" && r.objet === "mail_outbox")?.etat).toBe("normal");
    arreter();
  });

  it("B5-b [+] reprise des jobs Studio interrompus déclarée, comptée et journalisée ; un échec passe en alerte", async () => {
    vi.useFakeTimers();
    const s = new SurveillanceStudio();
    envoyer.mockResolvedValue(undefined);
    purger.mockResolvedValue({ supprimes: 0, limite: new Date() });
    reprendre.mockResolvedValueOnce(2).mockRejectedValueOnce(new Error("base indisponible"));
    const journal: string[] = [];
    const arreter = startAccountWorkers((l) => journal.push(l), s);
    await vi.advanceTimersByTimeAsync(BAIL_JOB_STUDIO_MS);
    const w = () => s.observer().workers.find((x) => x.nom === "studio_jobs_reprise")!;
    expect(w()).toMatchObject({ executions: 1, echecs: 0 });
    expect(journal.map((l) => JSON.parse(l) as { message: string; interrompus?: number }).find((l) => l.message === "studio_jobs_reprise")).toMatchObject({ interrompus: 2 });
    await vi.advanceTimersByTimeAsync(BAIL_JOB_STUDIO_MS);
    expect(w()).toMatchObject({ executions: 2, echecs: 1, echecsConsecutifs: 1 });
    expect(evaluerAlertes(s.observer()).find((r) => r.regle === "worker.echec" && r.objet === "studio_jobs_reprise")?.etat).toBe("alerte");
    arreter();
  });
});
