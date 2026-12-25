// Compute Engine, lot B8.2a (CE-08, publication) : banc de la partie synchrone de l'émission C5, telle que la route
// `apps/api/src/lib/planche-c3-c5-emission.ts` la fait dans la requête, sous le verrou du jalon : empreinte de l'archive
// reçue, régénération du lot (`preparerEmissionC5`), comparaison des octets ; puis, en lecture, `lireZip` et empreinte du
// manifeste. Constat seulement (règle B8.2b : file sous bail si la partie synchrone dépasse 1 s à la limite de 5 Mio).
//
// Depuis la racine : npx tsx scripts/bench/planche-c5-emission-bench.mts [--modele m.json …] [--out f.json]
// Sans --modele, jalons synthétiques de 10, 100 et 200 rectangles (la construction est quadratique : un modèle plus
// grand se prépare une fois avec --ecrire-modele n feuilles chemin, puis se relit avec --modele chemin). Près de la
// limite de 5 Mio, --ecrire-grille n feuilles chemin écrit directement n rectangles disjoints en grille, aux cotes non
// rondes (suite pseudo-aléatoire fixe), sans passer par ajouterRectangle (≈ 34 000 rectangles pour ≈ 4,9 Mio).
// Modèles synthétiques propres au banc : aucune donnée de projet.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { execSync } from "node:child_process";
import {
  ajouterRectangle, creerFeuille, lireZip, LIMITE_ARCHIVE_C5, modeleVide, poserJalon, poserRevision, preparerEmissionC5, registreVide, v3,
  type Modele,
} from "../../packages/sandbox-planche-model/src/index.ts";

const REPETITIONS = 7;
const arg = (nom: string) => { const i = process.argv.indexOf(nom); return i > 0 ? process.argv[i + 1] : undefined; };
const tous = (nom: string) => process.argv.flatMap((a, i) => (a === nom && process.argv[i + 1] ? [process.argv[i + 1]!] : []));
const mediane = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const chrono = (f: () => unknown) => {
  f();
  const t = Array.from({ length: REPETITIONS }, () => { const t0 = performance.now(); f(); return performance.now() - t0; });
  return { medianeMs: +mediane(t).toFixed(1), minMs: +Math.min(...t).toFixed(1), maxMs: +Math.max(...t).toFixed(1) };
};

function construire(n: number, feuilles: number): Modele {
  let m = modeleVide();
  for (let i = 0; i < n; i++) m = ajouterRectangle(m, v3(i * 5, 0, 0), v3(i * 5 + 4, 0, 0), v3(i * 5, 3, 0)).modele;
  for (let k = 0; k < feuilles; k++) {
    const r = creerFeuille(m, { numero: `A${100 + k}`, nom: `Feuille ${k}` });
    if (!r.ok) throw new Error("feuille refusée");
    m = r.modele;
  }
  return poserRevision(m, { indice: "A", statut: "Partagé" }).modele;
}

/** n rectangles disjoints écrits directement (sommets, arêtes, face), même forme que ajouterRectangle ; cotes fixes. */
function grille(n: number, feuilles: number): Modele {
  const m = modeleVide();
  const r = m.racine as unknown as { sommets: Record<string, unknown>; aretes: Record<string, unknown>; faces: Record<string, unknown> };
  let id = 1;
  const colonnes = Math.ceil(Math.sqrt(n));
  for (let i = 0; i < n; i++) {
    let g = (i * 2654435761) % 4294967296;
    const alea = () => (g = (g * 1103515245 + 12345) % 2147483648) / 2147483648;
    const x = (i % colonnes) * 6 + alea() * 0.9, y = Math.floor(i / colonnes) * 5 + alea() * 0.9, l = 3 + alea(), h = 2 + alea();
    const s = [[x, y], [x + l, y], [x + l, y + h], [x, y + h]].map(([px, py]) => {
      const k = "s" + id++;
      r.sommets[k] = { id: k, position: { x: px, y: py, z: 0 } };
      return k;
    });
    for (let j = 0; j < 4; j++) { const k = "a" + id++; r.aretes[k] = { id: k, a: s[j], b: s[(j + 1) % 4] }; }
    const k = "f" + id++;
    r.faces[k] = { id: k, exterieur: s, trous: [], normale: { x: 0, y: 0, z: 1 } };
  }
  let mm = { ...m, prochainId: id } as Modele;
  for (let k = 0; k < feuilles; k++) {
    const q = creerFeuille(mm, { numero: `A${100 + k}`, nom: `Feuille ${k}` });
    if (!q.ok) throw new Error("feuille refusée");
    mm = q.modele;
  }
  return poserRevision(mm, { indice: "A", statut: "Partagé" }).modele;
}
const ecrireGrille = process.argv.indexOf("--ecrire-grille");
if (ecrireGrille > 0) {
  const [n, f, chemin] = process.argv.slice(ecrireGrille + 1, ecrireGrille + 4);
  writeFileSync(chemin!, JSON.stringify(grille(Number(n), Number(f))));
  console.log(`modèle écrit : ${chemin}`);
  process.exit(0);
}

const ecrire = process.argv.indexOf("--ecrire-modele");
if (ecrire > 0) {
  const [n, f, chemin] = process.argv.slice(ecrire + 1, ecrire + 4);
  writeFileSync(chemin!, JSON.stringify(construire(Number(n), Number(f))));
  console.log(`modèle écrit : ${chemin}`);
  process.exit(0);
}

const modeles: { nom: string; m: Modele }[] = tous("--modele").length
  ? tous("--modele").map((c) => ({ nom: c.split("/").at(-1)!, m: JSON.parse(readFileSync(c, "utf8")) as Modele }))
  : [[10, 1], [100, 3], [200, 5]].map(([n, f]) => ({ nom: `${n} rectangles, ${f} feuilles`, m: construire(n!, f!) }));

const date = "2026-12-20T09:10:00.000Z";
const sha = (d: Uint8Array) => createHash("sha256").update(d).digest("hex");
const mesures = modeles.map(({ nom, m }) => {
  const j = poserJalon(registreVide(), m, { id: "j1", nom: "Banc", date }).jalon;
  const options = { date, sorties: ["pdf", "dxf", "ifc"] as const, jeu: "Banc", destinataire: "", schema: "IFC4" as const, georef: false };
  const r = preparerEmissionC5(j, m, { ...options, sorties: [...options.sorties] });
  if (!r.ok) return { modele: nom, refus: r.motif };
  const archive = Buffer.from(r.lot.octets);
  const recue = Buffer.from(archive);
  const parts = {
    empreinteArchive: chrono(() => sha(recue)),
    preparerEmissionC5: chrono(() => preparerEmissionC5(j, m, { ...options, sorties: [...options.sorties] })),
    comparaisonOctets: chrono(() => recue.equals(archive)),
    lectureZipEtManifeste: chrono(() => { const f = lireZip(recue)?.find((e) => e.nom === "manifeste.txt"); return f && sha(f.donnees); }),
  };
  const soumission = parts.empreinteArchive.medianeMs + parts.preparerEmissionC5.medianeMs + parts.comparaisonOctets.medianeMs;
  return { modele: nom, archiveOctets: archive.length, partDeLaLimite: +(archive.length / LIMITE_ARCHIVE_C5).toFixed(3), parts,
    soumissionSynchroneMedianeMs: +soumission.toFixed(1) };
});
const commit = (() => { try { return execSync("git rev-parse --short=8 HEAD", { encoding: "utf8" }).trim(); } catch { return null; } })();
const rapport = { banc: "planche-c5-emission", commit, node: process.version, processeurs: cpus().length, processeur: cpus()[0]?.model ?? null,
  repetitions: REPETITIONS, limiteArchiveOctets: LIMITE_ARCHIVE_C5, seuilDecisionMs: 1000, sorties: ["pdf", "dxf", "ifc"], mesures };
console.log(JSON.stringify(rapport, null, 2));
const out = arg("--out");
if (out) writeFileSync(out, `${JSON.stringify(rapport, null, 2)}\n`);
