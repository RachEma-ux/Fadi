import { beforeEach, describe, expect, it, vi } from "vitest";
import { ajouterRectangle, modeleVide, v3 } from "@parcours/sandbox-planche-model";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("../db/client.js", () => ({ pool: { query } }));
import { gestionnairesMcpPlanche } from "./sandbox-agents.js";
import { lirePng } from "./studio-png.js";

/** PLA-039 : l'aperçu ne modifie rien et n'est rendu qu'au jeton qui a proposé. */
const modele = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
const face = Object.keys(modele.racine.faces)[0]!;
let version = 1;
const agent = (proprietaireId: string, jetonId: string) => gestionnairesMcpPlanche({ proprietaireId, jetonId, portee: null });
const lot = { versionBase: 1, demande: "Déplacer", portee: { genre: "selection", ids: [face, ...Object.keys(modele.racine.aretes)] }, proposition: { contrat: "planche-actions/1", nom: "Déplacer", actions: [{ action: "deplacer", params: { elements: face, vecteur: [2, 0, 0] } }] } };
const script = { versionBase: 1, demande: "Déplacer", portee: lot.portee, nom: "Script", script: `planche.deplacer(${JSON.stringify(face)}, [0,0,1]);` };
const proposer = async (compte: string, outil: "planche_proposer" | "planche_proposer_script", l: object) => {
  const r = (await agent(compte, "j1").appelerOutil(outil, { plancheId: "p", lot: l })).contenu as { etat: string; propositionId: string };
  expect(r.etat).toBe("attente");
  return r.propositionId;
};
const apercu = (compte: string, jeton: string, propositionId: string) => agent(compte, jeton).appelerOutil("planche_apercu_proposition", { plancheId: "p", propositionId });

beforeEach(() => {
  version = 1;
  query.mockReset().mockImplementation(async (sql: string) => (sql.startsWith("INSERT INTO sandbox_agents_journal") ? { rows: [] } : { rows: [{ version, modele, nom_jeton: "Agent", incarnation: "i1" }] }));
});

describe("PLA-039 · aperçu d'une proposition Planche", () => {
  it("[+] image du lot proposé, sans aucune écriture que le journal ; la proposition reste en attente", async () => {
    const id = await proposer("A", "planche_proposer", lot);
    query.mockClear();
    const r = await apercu("A", "j1", id);
    expect(r.contenu).toMatchObject({ etat: "evalue", vue: "dessus", propositionId: id, versionBase: 1, crees: [], supprimes: [] });
    const png = lirePng(Buffer.from(r.imagePng!, "base64"));
    expect([png.largeur, png.hauteur]).toEqual([1024, 768]);
    // De l'orange (place proposée) et du brun (place d'avant).
    const vus = new Set<string>();
    for (let k = 0; k < png.rgba.length; k += 4) vus.add(`${png.rgba[k]},${png.rgba[k + 1]},${png.rgba[k + 2]}`);
    expect(vus.has("210,120,0") && vus.has("150,110,60")).toBe(true);
    expect(query.mock.calls.map(([sql]) => /^\s*(\w+(?: INTO \w+)?)/.exec(sql as string)![1])).toEqual(["SELECT", "INSERT INTO sandbox_agents_journal"]);
    expect((await agent("A", "j1").appelerOutil("planche_proposition_etat", { plancheId: "p", propositionId: id })).contenu).toEqual({ etat: "attente" });
  });
  it("[−] ni un autre compte, ni un autre jeton du même compte ne reçoivent l'aperçu", async () => {
    const id = await proposer("B", "planche_proposer", lot);
    for (const [compte, jeton] of [["C", "j1"], ["B", "j2"]] as const) expect(await apercu(compte, jeton, id)).toEqual({ contenu: { etat: "indisponible" }, erreur: false });
  });
  it("[−] script : aucun geste calculé avant l'accord ; version avancée depuis : pas d'aperçu", async () => {
    const s = await proposer("D", "planche_proposer_script", script);
    expect(await apercu("D", "j1", s)).toEqual({ contenu: { etat: "non_evalue", propositionId: s, motif: "script" }, erreur: false });
    const id = await proposer("D", "planche_proposer", lot);
    version = 2;
    expect((await apercu("D", "j1", id)).contenu).toMatchObject({ etat: "non_evalue", motif: "perimee" });
  });
});
