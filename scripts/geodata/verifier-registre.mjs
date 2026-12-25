#!/usr/bin/env node
// Contrôle du registre documentaire GeoData (schéma fadi-geodata/source-registry-seed/2), sans dépendance.
// Reprend les invariants du validateur de l'API (registre-documentaire.ts, PR #688) et ajoute :
// droits par usage ∈ {autorise, refuse, inconnu} sur les huit usages, cohérence niveau de preuve ↔ statut,
// URL de preuve en https, empreinte parente au format SHA-256 et comptages exacts.
// Usage : node scripts/geodata/verifier-registre.mjs [chemin du registre]
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const USAGES = ["consultation", "stockage", "calcul", "tuiles", "commercial", "partage", "telechargement", "export"];
export const VALEURS_DROITS = new Set(["autorise", "refuse", "inconnu"]);
const STATUT_PAR_NIVEAU = {
  D: "documentee_a_qualifier",
  C: "candidate",
  R: "reference_a_requalifier",
  V: "voie_privée",
  X: "derive",
};
const TEXTES_REQUIS = ["producteur", "jeu_ou_service", "territoire_declare", "niveau_preuve", "preuve", "acces", "formats",
  "licence_indicative", "limites", "statut", "verification_connecteur", "couverture_effective", "stockage_effectif"];

const estObjet = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const estTexte = (x) => typeof x === "string" && x.trim().length > 0;

/** Renvoie la liste des écarts (vide si le registre est conforme) et les comptages recalculés. */
export function verifierRegistre(r) {
  const ecarts = [];
  const e = (m) => ecarts.push(m);
  if (!estObjet(r)) return { ecarts: ["racine : objet attendu"], calcules: null };
  if (r.schema !== "fadi-geodata/source-registry-seed/2") e(`schema inconnu : ${r.schema}`);
  if (!/^[0-9a-f]{64}$/.test(r.revision_parent_sha256 ?? "")) e("revision_parent_sha256 : SHA-256 hexadécimal attendu");

  const t = estObjet(r.taxonomie) ? r.taxonomie : (e("taxonomie : objet attendu"), {});
  const domaines = estObjet(t.domaines) ? t.domaines : (e("taxonomie.domaines : objet attendu"), {});
  const familles = estObjet(t.familles) ? t.familles : (e("taxonomie.familles : objet attendu"), {});
  for (const [code, nom] of Object.entries(domaines)) {
    if (!estTexte(nom) || !/^[A-Z]$/.test(code)) e(`domaine invalide : ${code}`);
  }
  for (const [code, nom] of Object.entries(familles)) {
    if (!estTexte(nom) || !/^[A-Z][0-9]{2}$/.test(code) || !(code[0] in domaines)) e(`famille invalide : ${code}`);
  }
  const sous = new Map();
  for (const s of Array.isArray(t.sous_familles) ? t.sous_familles : (e("taxonomie.sous_familles : liste attendue"), [])) {
    if (!estObjet(s) || !estTexte(s.code) || !estTexte(s.famille) || !estTexte(s.nom)) { e("sous-famille : champs requis"); continue; }
    if (sous.has(s.code) || !(s.famille in familles) || !s.code.startsWith(s.famille + ".")) e(`sous-famille invalide : ${s.code}`);
    const ids = Array.isArray(s.pistes_ordonnees) ? s.pistes_ordonnees : (e(`${s.code} : pistes_ordonnees liste attendue`), []);
    if (!ids.every(estTexte)) e(`${s.code} : piste vide`);
    if (new Set(ids).size !== ids.length) e(`${s.code} : association dupliquée`);
    sous.set(s.code, new Set(ids));
  }

  const sources = new Map();
  const niveaux = {};
  let liens = 0;
  for (const s of Array.isArray(r.sources) ? r.sources : (e("sources : liste attendue"), [])) {
    if (!estObjet(s) || !estTexte(s.id)) { e("source sans identifiant"); continue; }
    const id = s.id;
    if (sources.has(id)) e(`${id} : identifiant dupliqué`);
    if (s.autorisation_exploitation !== false) e(`${id} : autorisation_exploitation doit rester false`);
    for (const k of TEXTES_REQUIS) if (!estTexte(s[k])) e(`${id} : ${k} texte non vide attendu`);
    if (!Array.isArray(s.politique_candidate) || !s.politique_candidate.every(estTexte)) e(`${id} : politique_candidate invalide`);
    if (!estObjet(s.droits)) e(`${id} : droits objet attendu`);
    else {
      const cles = Object.keys(s.droits).sort().join(",");
      if (cles !== [...USAGES].sort().join(",")) e(`${id} : droits doivent couvrir exactement ${USAGES.join(", ")}`);
      for (const [u, v] of Object.entries(s.droits)) if (!VALEURS_DROITS.has(v)) e(`${id} : droits.${u} = ${v} hors {autorise, refuse, inconnu}`);
    }
    const attendu = STATUT_PAR_NIVEAU[s.niveau_preuve];
    if (!attendu) e(`${id} : niveau_preuve inconnu ${s.niveau_preuve}`);
    else if (s.statut !== attendu) e(`${id} : statut ${s.statut} incohérent avec le niveau ${s.niveau_preuve} (${attendu})`);
    if (s.verification_connecteur !== "non_testee") e(`${id} : verification_connecteur modifiée (${s.verification_connecteur})`);
    if (s.couverture_effective !== "inconnue") e(`${id} : couverture_effective modifiée (${s.couverture_effective})`);
    for (const k of ["preuve_licence_url", "url_preuve_p1", "preuve_acces_url"]) {
      if (k in s && !(typeof s[k] === "string" && /^https:\/\/\S+$/.test(s[k]))) e(`${id} : ${k} URL https attendue`);
    }
    if ("revue_su2" in s) {
      const v = s.revue_su2;
      if (!estObjet(v) || !estTexte(v.decision) || !Array.isArray(v.urls) || !v.urls.length || !v.urls.every((u) => /^https:\/\/\S+$/.test(u))) {
        e(`${id} : revue_su2 incomplète (decision, urls https)`);
      }
    }
    // E58 : toute référence documentaire a sa page de licence lue, ou le motif et l'adresse de la page qui ne la donne pas.
    const url = (x) => typeof x === "string" && /^https:\/\/\S+$/.test(x);
    const jour = (x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);
    if ("DRC".includes(s.niveau_preuve) && !s.preuve_licence_url && !s.revue_e58) e(`${id} : ni page de licence, ni motif`);
    if ("revue_e58" in s) {
      const v = estObjet(s.revue_e58) ? s.revue_e58 : {};
      if (!jour(v.date) || !url(v.url)) e(`${id} : revue_e58 incomplète (date, url https)`);
      if (v.licence === "lue") {
        if (!estTexte(v.citation) || !estTexte(v.droits_motif) || s.preuve_licence_url !== v.url) e(`${id} : licence lue sans citation, motif des droits ou page`);
      } else if (v.licence === "non_publiee" || v.licence === "non_lue") {
        if (!estTexte(v.motif) || s.preuve_licence_url) e(`${id} : licence ${v.licence} sans motif, ou avec une page de licence`);
        if (Object.values(estObjet(s.droits) ? s.droits : {}).some((d) => d !== "inconnu")) e(`${id} : droit qualifié sans licence lue`);
      } else e(`${id} : revue_e58.licence inconnue ${v.licence}`);
    }
    const m = estObjet(s.millesime) ? s.millesime : {};
    if (m.etat === "affiche") {
      if (!estTexte(m.valeur) || !estTexte(m.citation) || !url(m.url) || !jour(m.lu_le)) e(`${id} : millésime sans valeur, citation, page ou date de lecture`);
    } else if ("valeur" in m || !(m.etat === "non_affiche" ? url(m.url) && jour(m.lu_le) : m.etat === "non_evalue" && estTexte(m.motif))) e(`${id} : millésime ${m.etat ?? "absent"} mal renseigné`);
    const codes = Array.isArray(s.taxonomie) ? s.taxonomie : (e(`${id} : taxonomie liste attendue`), []);
    if (!codes.length) e(`${id} : aucun rattachement`);
    if (new Set(codes).size !== codes.length) e(`${id} : rattachement dupliqué`);
    for (const c of codes) if (!sous.get(c)?.has(id)) e(`${id} : rattachement ${c} sans piste réciproque`);
    sources.set(id, new Set(codes));
    niveaux[s.niveau_preuve] = (niveaux[s.niveau_preuve] ?? 0) + 1;
    liens += codes.length;
  }
  for (const [code, ids] of sous) for (const id of ids) if (!sources.get(id)?.has(code)) e(`${code} : lien inverse absent pour ${id}`);

  const calcules = {
    entrees: sources.size,
    niveaux_preuve: niveaux,
    domaines: Object.keys(domaines).length,
    familles: Object.keys(familles).length,
    sous_familles: sous.size,
    liens,
  };
  const c = estObjet(r.comptages) ? r.comptages : (e("comptages : objet attendu"), {});
  for (const k of ["entrees", "domaines", "familles", "sous_familles", "liens"]) {
    if (c[k] !== calcules[k]) e(`comptages.${k} = ${c[k]}, recalculé ${calcules[k]}`);
  }
  const declares = estObjet(c.niveaux_preuve) ? c.niveaux_preuve : {};
  for (const n of new Set([...Object.keys(declares), ...Object.keys(niveaux)])) {
    if ((declares[n] ?? 0) !== (niveaux[n] ?? 0)) e(`comptages.niveaux_preuve.${n} = ${declares[n] ?? 0}, recalculé ${niveaux[n] ?? 0}`);
  }
  return { ecarts, calcules };
}

/** Synthèse des droits : nombre d'entrées par usage et par valeur. */
export function syntheseDroits(r) {
  const out = Object.fromEntries(USAGES.map((u) => [u, { autorise: 0, refuse: 0, inconnu: 0 }]));
  for (const s of r.sources ?? []) for (const u of USAGES) { const v = s.droits?.[u]; if (v in out[u]) out[u][v] += 1; }
  return out;
}

const ici = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === ici) {
  const racine = path.resolve(path.dirname(ici), "..", "..");
  const chemin = process.argv[2] ?? path.join(racine, "docs/geodata/sources/registre/registre-universel-v2.json");
  const registre = JSON.parse(readFileSync(chemin, "utf8"));
  const { ecarts, calcules } = verifierRegistre(registre);
  console.log(`Registre : ${path.relative(process.cwd(), chemin)}`);
  console.log(`Comptages recalculés : ${JSON.stringify(calcules)}`);
  const d = syntheseDroits(registre);
  const avecAutorise = (registre.sources ?? []).filter((s) => USAGES.some((u) => s.droits?.[u] === "autorise")).length;
  const avecRefuse = (registre.sources ?? []).filter((s) => USAGES.some((u) => s.droits?.[u] === "refuse")).length;
  console.log(`Entrées avec au moins un usage autorisé : ${avecAutorise} ; avec au moins un refus : ${avecRefuse}`);
  for (const u of USAGES) console.log(`  ${u.padEnd(15)} autorise ${d[u].autorise}  refuse ${d[u].refuse}  inconnu ${d[u].inconnu}`);
  if (ecarts.length) {
    console.error(`${ecarts.length} écart(s) :`);
    for (const m of ecarts) console.error(`  - ${m}`);
    process.exit(1);
  }
  console.log("Registre conforme : aucun écart.");
}
