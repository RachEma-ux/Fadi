#!/usr/bin/env node
// Essai de joignabilité d'une source du registre : une seule requête de lecture, bornée à 1 Kio, résultat daté.
// L'essai ne modifie jamais le registre et n'autorise rien : licence, couverture et qualité restent à qualifier.
// Usage : node scripts/geodata/essayer-connecteur.mjs <identifiant du registre> <adresse https>
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { motifDestination, proxyDemande, requeteVerifiee, signalEssai } from "./transport-essai.mjs";

const REGISTRE = fileURLToPath(new URL("../../docs/geodata/sources/registre/registre-universel-v2.json", import.meta.url));
const OCTETS = 1024;

/** Lit au plus OCTETS octets, même si le serveur ignore la plage demandée. */
async function lireDebut(corps) {
  if (!corps) return 0;
  const lecteur = corps.getReader();
  let lus = 0;
  while (lus < OCTETS) {
    const { done, value } = await lecteur.read();
    if (done) break;
    lus += value.length;
  }
  await lecteur.cancel();
  return Math.min(lus, OCTETS);
}

export async function essayerConnecteur({ sources, id, adresse, requete = requeteVerifiee, maintenant = () => new Date(), signal = signalEssai(), proxy = false }) {
  const source = sources.find((s) => s.id === id);
  if (!source) throw new Error(`Source absente du registre : ${id}`);
  const url = new URL(adresse);
  if (url.protocol !== "https:" || url.username || url.password || url.search) throw new Error("Adresse https attendue, sans identifiant ni paramètre");
  const essai = { source: id, jeu: source.jeu_ou_service, adresse: url.href, essayeLe: maintenant().toISOString() };
  const nonEvalue = ["licence", "couverture", "qualite"];
  try {
    const r = await requete(url.href, { headers: { Range: `bytes=0-${OCTETS - 1}` }, redirect: "manual", signal, proxy });
    const octetsLus = await lireDebut(r.body);
    return {
      ...essai, resultat: (r.status === 200 || r.status === 206) && octetsLus > 0 ? "joignable" : "refuse", statutHttp: r.status, octetsLus,
      type: r.headers.get("content-type"), modifieLe: r.headers.get("last-modified"), nonEvalue,
      ...(r.status >= 300 && r.status < 400 && r.headers.get("location") ? { redirection: new URL(r.headers.get("location"), url).href } : {}),
    };
  } catch (e) {
    const code = e?.cause?.code ?? (typeof e?.code === "string" ? e.code : e?.name);
    const motif = motifDestination(code);
    return { ...essai, resultat: motif ? "non-verifiee" : "injoignable", motif: motif ?? code, nonEvalue };
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [id, adresse] = process.argv.slice(2);
  if (!id || !adresse) {
    console.error("Usage : node scripts/geodata/essayer-connecteur.mjs <identifiant du registre> <adresse https>");
    process.exit(2);
  }
  const { sources } = JSON.parse(readFileSync(REGISTRE, "utf8"));
  const essai = await essayerConnecteur({ sources, id, adresse, proxy: proxyDemande() });
  console.log(JSON.stringify(essai, null, 2));
  process.exitCode = essai.resultat === "joignable" ? 0 : 1;
}
