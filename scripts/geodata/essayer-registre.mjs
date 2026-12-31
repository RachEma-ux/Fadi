#!/usr/bin/env node
// GWS-510 : essai daté de toutes les sources du registre, une lecture bornée chacune (essayer-connecteur.mjs).
// L'essai porte sur l'adresse d'accès écrite par le registre, sinon sur sa page documentaire ; il dit seulement si
// l'adresse répond ce jour-là. Il ne qualifie rien et ne modifie jamais le registre (chaque source y reste « non testée »).
// Une source sans adresse lisible, ou essayée derrière un proxy qui filtre, reste « non vérifiée » avec son motif.
// Usage : node scripts/geodata/essayer-registre.mjs [--sortie <fichier.json>] [--seulement <id,id>]
// À jouer sur un poste qui peut joindre directement les destinations HTTPS. Un proxy demandé laisse les sources non vérifiées.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { essayerConnecteur } from "./essayer-connecteur.mjs";
import { motifDestination, preparerTransport, proxyDemande, signalEssai } from "./transport-essai.mjs";
export { adressePrivee, cibleLocale } from "./transport-essai.mjs";

const REGISTRE = fileURLToPath(new URL("../../docs/geodata/sources/registre/registre-universel-v2.json", import.meta.url));
const REDIRECTIONS = 3;
const SIMULTANES = 4;

/** Adresse à essayer : la première adresse https écrite dans « accès », sinon la page documentaire. */
export function adresseAEssayer(source) {
  const lisible = (u) => { try { const x = new URL(u); return x.protocol === "https:" && !x.username && !x.password && !x.search ? x.href : null; } catch { return null; } };
  const acces = [...String(source.acces ?? "").matchAll(/https:\/\/[^\s,;()«»"]+/g)].map((m) => m[0].replace(/[.)]+$/, ""));
  for (const [origine, liste] of [["acces", acces], ["documentaire", [source.url_documentaire ?? ""]]]) {
    for (const u of liste) { const a = lisible(u); if (a) return { origine, adresse: a }; }
  }
  const brutes = [...acces, source.url_documentaire ?? ""].filter((u) => u.trim());
  return { origine: null, motif: brutes.length ? "Adresse non https, ou avec identifiant ou paramètres : non essayée." : "Aucune adresse écrite dans le registre." };
}

/** Adresse de redirection telle qu'écrite au rapport : hôte et chemin seuls (un paramètre peut porter un jeton). */
export const sansParametres = (u) => { try { const x = new URL(u); return x.protocol + "//" + x.host + x.pathname; } catch { return null; } };

/** Une source : l'adresse, puis au plus trois redirections https sans paramètre, chacune notée. Une redirection non
 * suivie arrête l'essai : la source reste « non vérifiée » avec le motif, elle n'a rien refusé. Aucune cible locale. */
export async function essayerSource(source, { essayer = essayerConnecteur, sources, derriereProxy = false, resoudre, proxy = false } = {}) {
  const choix = adresseAEssayer(source);
  if (!choix.origine) return { source: source.id, resultat: "non-verifiee", motif: choix.motif };
  let adresse = choix.adresse;
  const chemin = [];
  const arret = (e, motif) => ({ ...e, ...(e.redirection && { redirection: sansParametres(e.redirection) }), origine: choix.origine, chemin, resultat: "non-verifiee", motif });
  for (let i = 0; ; i++) {
    const signal = signalEssai();
    let requete;
    try { requete = await preparerTransport(adresse, { resoudre, signal, proxy }); }
    catch (e) {
      const motif = motifDestination(e.code, i > 0);
      if (!motif) throw e;
      return arret({ source: source.id, adresse }, motif);
    }
    const e = await essayer({ sources, id: source.id, adresse, requete, signal });
    if (e.resultat === "non-verifiee") return arret(e, e.motif);
    chemin.push({ adresse, statutHttp: e.statutHttp ?? null });
    if (e.redirection) {
      if (i >= REDIRECTIONS) return arret(e, `Plus de ${REDIRECTIONS} redirections : non suivie.`);
      const suite = adresseAEssayer({ url_documentaire: e.redirection });
      if (!suite.origine) return arret(e, "Redirigée vers une adresse non https, ou avec identifiant ou paramètres : non suivie.");
      adresse = suite.adresse;
      continue;
    }
    // Derrière un proxy, une adresse injoignable ne prouve rien sur la source : le refus peut venir du proxy.
    if (e.resultat === "injoignable" && derriereProxy)
      return { ...e, origine: choix.origine, chemin, resultat: "non-verifiee", motif: `Réseau de l'essai filtré (proxy) : ${e.motif}.` };
    return { ...e, origine: choix.origine, chemin };
  }
}

export async function essayerRegistre(sources, options = {}) {
  const resultats = new Array(sources.length);
  let suivant = 0;
  await Promise.all(Array.from({ length: Math.min(SIMULTANES, sources.length) }, async () => {
    while (suivant < sources.length) {
      const i = suivant++;
      resultats[i] = await essayerSource(sources[i], { ...options, sources });
    }
  }));
  const compte = resultats.reduce((c, r) => ({ ...c, [r.resultat]: (c[r.resultat] ?? 0) + 1 }), {});
  return { forme: "geodata.essais-connecteurs/1", sources: sources.length, compte, resultats };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (nom) => { const i = process.argv.indexOf(nom); return i > 0 ? process.argv[i + 1] : undefined; };
  const { sources } = JSON.parse(readFileSync(REGISTRE, "utf8"));
  const seulement = arg("--seulement")?.split(",");
  const inconnus = (seulement ?? []).filter((id) => !sources.some((s) => s.id === id));
  if (inconnus.length) { console.error(`Source(s) absente(s) du registre : ${inconnus.join(", ")}.`); process.exit(2); }
  const choisies = seulement ? sources.filter((s) => seulement.includes(s.id)) : sources;
  const derriereProxy = !!(process.env.HTTPS_PROXY || process.env.https_proxy);
  const rapport = { ...(await essayerRegistre(choisies, { derriereProxy, proxy: proxyDemande() })), joueLe: new Date().toISOString(), derriereProxy };
  const sortie = arg("--sortie");
  if (sortie) writeFileSync(sortie, JSON.stringify(rapport, null, 2) + "\n");
  console.log(JSON.stringify({ sources: rapport.sources, compte: rapport.compte, derriereProxy }, null, 2));
}
