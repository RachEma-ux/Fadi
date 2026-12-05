const objet = (x: unknown): Record<string, unknown> => {
  if (!x || typeof x !== "object" || Array.isArray(x)) throw new Error("objet attendu");
  return x as Record<string, unknown>;
};
const liste = (x: unknown): unknown[] => { if (!Array.isArray(x)) throw new Error("liste attendue"); return x; };
const chaine = (x: unknown): string => { if (typeof x !== "string" || !x.trim()) throw new Error("texte attendu"); return x; };
/** Validation de métadonnées seulement, jamais une autorisation. */
export function lireRegistreDocumentaire(x: unknown): Record<string, unknown> {
  const r = objet(x);
  if (r.schema !== "fadi-geodata/source-registry-seed/2") throw new Error("schema inconnu");
  const t = objet(r.taxonomie), domaines = objet(t.domaines), familles = objet(t.familles);
  for (const [code, nom] of Object.entries(domaines)) { chaine(nom); if (!/^[A-Z]$/.test(code)) throw new Error("domaine invalide"); }
  for (const [code, nom] of Object.entries(familles)) { chaine(nom); if (!/^[A-Z][0-9]{2}$/.test(code) || !(code[0]! in domaines)) throw new Error("famille invalide"); }
  const sous = new Map<string, Set<string>>();
  for (const item of liste(t.sous_familles)) {
    const s = objet(item), code = chaine(s.code), famille = chaine(s.famille); chaine(s.nom);
    if (sous.has(code) || !(famille in familles) || !code.startsWith(famille + ".")) throw new Error("sous-famille invalide");
    const ids = liste(s.pistes_ordonnees).map(chaine);
    if (new Set(ids).size !== ids.length) throw new Error("association dupliquée");
    sous.set(code, new Set(ids));
  }
  const sources = new Map<string, Set<string>>();
  for (const item of liste(r.sources)) {
    const s = objet(item), id = chaine(s.id);
    if (sources.has(id) || s.autorisation_exploitation !== false) throw new Error("source invalide ou activée");
    for (const k of ["producteur", "jeu_ou_service", "territoire_declare", "niveau_preuve", "preuve", "acces", "formats", "licence_indicative", "limites", "statut", "verification_connecteur", "couverture_effective", "stockage_effectif"]) chaine(s[k]);
    objet(s.droits); liste(s.politique_candidate).forEach(chaine);
    const codes = liste(s.taxonomie).map(chaine);
    if (!codes.length || new Set(codes).size !== codes.length || codes.some(c => !sous.get(c)?.has(id))) throw new Error("rattachement invalide");
    sources.set(id, new Set(codes));
  }
  for (const [code, ids] of sous) for (const id of ids) if (!sources.get(id)?.has(code)) throw new Error("lien inverse absent");
  return r;
}
