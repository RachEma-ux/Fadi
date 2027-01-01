import { describe, expect, it } from "vitest";
import type { DemandeIrradiation } from "@parcours/sandbox-planche-model";
import { ExecutionIrradiation, type IssueArchivageMeteo, type IssueExecutionIrradiation, type LancementIrradiation, type LectureMeteo } from "./irradiation-execution";
import type { IssueIrradiationHorsFil } from "./irradiation-hors-fil";

/** Deux fichiers différents, de même nom et de même taille (contenus fictifs). */
const lecture = (octet: number): LectureMeteo => ({ nom: "exemple.epw", texte: String(octet), octets: new Uint8Array([octet, octet]) });
const fini = { genre: "fini", resultat: { fictif: true }, ms: 1 } as unknown as IssueIrradiationHorsFil;
const attendre = () => new Promise((r) => setTimeout(r, 0));

function banc() {
  const envois: { lecture: LectureMeteo; source: string; repondre: (x: IssueArchivageMeteo) => void; rompre: () => void }[] = [];
  const calculs: { demande: DemandeIrradiation; avancer: (f: number, t: number) => void; finir: (x: IssueIrradiationHorsFil | null) => void; arrets: number }[] = [];
  const execution = new ExecutionIrradiation({
    archiver: (l, source) => new Promise((repondre, rejeter) => envois.push({ lecture: l, source, repondre, rompre: () => rejeter(new Error("coupure")) })),
    calculer: (demande, avancer) => {
      let finir!: (x: IssueIrradiationHorsFil | null) => void;
      const issue = new Promise<IssueIrradiationHorsFil | null>((r) => (finir = r));
      const c = { demande, avancer, finir, arrets: 0 };
      calculs.push(c);
      return { issue, annuler: () => { c.arrets++; finir(null); } };
    },
  });
  const journal: string[] = [];
  const issues: IssueExecutionIrradiation[] = [];
  let actuelle = true;
  const demande = (l: LectureMeteo, source = "Source fictive", nom = "A"): LancementIrradiation<LectureMeteo> => ({
    lecture: l,
    source,
    demande: { nom } as unknown as DemandeIrradiation,
    total: 24,
    estActuelle: () => actuelle,
    onArchivage: (x) => journal.push(x ? "archivage" : "archivé"),
    onAvancement: (f, t) => journal.push(`${f}/${t}`),
    onIssue: (i) => issues.push(i),
  });
  return { envois, calculs, execution, journal, issues, demande, perimer: () => (actuelle = false) };
}

const recu: IssueArchivageMeteo = { ok: true, archive: { id: "1" } };

describe("déroulement d'un calcul d'irradiation", () => {
  it("archive le fichier avant de calculer, puis réutilise le reçu de cette lecture", async () => {
    const b = banc();
    const l = lecture(1);
    expect(b.execution.lancer(b.demande(l))).toBe(true);
    expect(b.calculs).toHaveLength(0);
    b.envois[0]!.repondre(recu);
    await attendre();
    b.calculs[0]!.avancer(12, 24);
    b.calculs[0]!.finir(fini);
    await attendre();
    expect(b.journal).toEqual(["archivage", "archivé", "0/24", "12/24"]);
    expect(b.issues).toEqual([fini]);
    b.execution.lancer(b.demande(l));
    await attendre();
    expect(b.envois).toHaveLength(1);
    expect(b.calculs).toHaveLength(2);
  });

  it("n'attribue pas à un fichier de même nom et de même taille le reçu d'un autre", async () => {
    const b = banc();
    b.execution.lancer(b.demande(lecture(1)));
    b.envois[0]!.repondre(recu);
    await attendre();
    b.calculs[0]!.finir(fini);
    await attendre();
    const autre = lecture(2);
    b.execution.lancer(b.demande(autre));
    await attendre();
    expect(b.envois).toHaveLength(2);
    expect(b.envois[1]!.lecture).toBe(autre);
    expect(b.calculs).toHaveLength(1);
  });

  it("range de nouveau le fichier quand sa source change", async () => {
    const b = banc();
    const l = lecture(1);
    b.execution.lancer(b.demande(l));
    b.envois[0]!.repondre(recu);
    await attendre();
    b.calculs[0]!.finir(fini);
    await attendre();
    b.execution.lancer(b.demande(l, "Autre source fictive"));
    expect(b.envois.map((e) => e.source)).toEqual(["Source fictive", "Autre source fictive"]);
  });

  it("refuse un second lancement pendant l'archivage et pendant le calcul", async () => {
    const b = banc();
    const l = lecture(1);
    b.execution.lancer(b.demande(l));
    expect(b.execution.lancer(b.demande(l))).toBe(false);
    b.envois[0]!.repondre(recu);
    await attendre();
    expect(b.execution.lancer(b.demande(l))).toBe(false);
    expect([b.envois.length, b.calculs.length]).toEqual([1, 1]);
  });

  it("ne lance aucun travailleur quand la réponse arrive après l'abandon de l'écran", async () => {
    const b = banc();
    b.execution.lancer(b.demande(lecture(1)));
    b.execution.abandonner();
    b.envois[0]!.repondre(recu);
    await attendre();
    expect(b.calculs).toHaveLength(0);
    expect(b.issues).toEqual([]);
    expect(b.execution.enCours).toBe(false);
  });

  it("arrête le travailleur une seule fois quand l'écran est quitté pendant le calcul", async () => {
    const b = banc();
    b.execution.lancer(b.demande(lecture(1)));
    b.envois[0]!.repondre(recu);
    await attendre();
    b.execution.abandonner();
    b.execution.abandonner();
    await attendre();
    expect(b.calculs[0]!.arrets).toBe(1);
    expect(b.issues).toEqual([]);
  });

  it("ne calcule pas pour un dessin modifié pendant l'archivage", async () => {
    const b = banc();
    b.execution.lancer(b.demande(lecture(1)));
    b.perimer();
    b.envois[0]!.repondre(recu);
    await attendre();
    expect(b.calculs).toHaveLength(0);
    expect(b.issues).toEqual([{ genre: "perime" }]);
  });

  it("repart de zéro après « Annuler », sans renvoyer le fichier ni écouter l'ancien calcul", async () => {
    const b = banc();
    const l = lecture(1);
    b.execution.lancer(b.demande(l));
    b.envois[0]!.repondre(recu);
    await attendre();
    b.calculs[0]!.avancer(20, 24);
    b.execution.arreter("annule");
    b.execution.lancer(b.demande(l));
    await attendre();
    b.calculs[0]!.avancer(21, 24);
    b.calculs[1]!.avancer(1, 24);
    b.calculs[1]!.finir(fini);
    await attendre();
    expect(b.journal).toEqual(["archivage", "archivé", "0/24", "20/24", "0/24", "1/24"]);
    expect(b.issues).toEqual([{ genre: "annule" }, fini]);
    expect(b.envois).toHaveLength(1);
  });

  it("ne calcule rien après un archivage refusé ou coupé, et renvoie les mêmes octets à la reprise", async () => {
    const b = banc();
    const l = lecture(1);
    b.execution.lancer(b.demande(l));
    b.envois[0]!.repondre({ ok: false, motif: "trop_lourd" });
    await attendre();
    b.execution.lancer(b.demande(l));
    b.envois[1]!.rompre();
    await attendre();
    b.execution.lancer(b.demande(l));
    expect(b.calculs).toHaveLength(0);
    expect(b.issues).toEqual([{ genre: "archivage", motif: "trop_lourd" }, { genre: "archivage", motif: "reseau" }]);
    expect(b.envois.map((e) => e.lecture.octets)).toEqual([l.octets, l.octets, l.octets]);
  });

  it("rend une erreur quand le travailleur ne démarre pas, et permet de recommencer", async () => {
    const issues: IssueExecutionIrradiation[] = [];
    const b = banc();
    const execution = new ExecutionIrradiation({ archiver: () => Promise.resolve(recu), calculer: () => { throw new Error("place refusée"); } });
    execution.lancer({ ...b.demande(lecture(1)), onIssue: (i) => issues.push(i) });
    await attendre();
    expect(issues).toEqual([{ genre: "erreur", message: "place refusée" }]);
    expect(execution.enCours).toBe(false);
  });
});
