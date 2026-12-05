import { useEffect, useMemo, useState } from "react";
import { api, type CoucheRecue, type RegistreDocumentaire } from "../client";
const normaliser = (x: string) => x.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const preuves: Record<string, string> = { D: "Documentée", C: "Candidate", R: "Référence Fadi", V: "Voie privée", X: "Production dérivée" };
const lienHttps = (x: string | null) => { try { return x && new URL(x).protocol === "https:" ? x : null; } catch { return null; } };
export function SourcePanel({ couches, erreurCatalogue, territoire, onRechargerCatalogue, onCentrer }: {
  couches: CoucheRecue[] | null; erreurCatalogue: string | null; territoire: string | null;
  onRechargerCatalogue: () => void; onCentrer: (c: CoucheRecue) => void;
}) {
  const [diagnostics,setDiagnostics]=useState<Record<string,string>>({});
  const verifier=(id:string)=>{
    setDiagnostics(d=>({...d,[id]:"…"}));
    api.diagnosticSource(id).then(r=>setDiagnostics(d=>({...d,[id]:r.diagnostic.motifs.join(" · ")}))).catch(()=>setDiagnostics(d=>({...d,[id]:"—"})));
  };
  const [registre, setRegistre] = useState<RegistreDocumentaire | null>(null);
  const [etat, setEtat] = useState<"chargement" | "pret" | "erreur">("chargement");
  const [reessai, setReessai] = useState(0), [mode, setMode] = useState<"registre" | "publie">("registre");
  const [q, setQ] = useState(""), [domaine, setDomaine] = useState(""), [famille, setFamille] = useState(""), [sous, setSous] = useState(""), [preuve, setPreuve] = useState("");
  useEffect(() => {
    let vivant = true; setEtat("chargement");
    api.registreSources().then(r => { if (vivant) { setRegistre(r.registre); setEtat("pret"); } }).catch(() => { if (vivant) setEtat("erreur"); });
    return () => { vivant = false; };
  }, [reessai]);
  const tax = registre?.taxonomie;
  const familles = Object.entries(tax?.familles ?? {}).filter(([code]) => !domaine || code.startsWith(domaine));
  const sousFamilles = (tax?.sous_familles ?? []).filter(s => (!domaine || s.code.startsWith(domaine)) && (!famille || s.famille === famille));
  const sources = useMemo(() => (registre?.sources ?? []).filter(s =>
    (!preuve || s.niveau_preuve === preuve) && (!(sous || famille || domaine) || s.taxonomie.some(c => c.startsWith(sous || famille || domaine))) &&
    normaliser([s.id, s.producteur, s.jeu_ou_service, s.territoire_declare, s.formats, ...s.taxonomie].join(" ")).includes(normaliser(q.trim()))
  ), [registre, preuve, sous, famille, domaine, q]);
  const couchesFiltrees = (couches ?? []).filter(c => normaliser([c.titre, c.version.source.producteur, c.version.source.titre].join(" ")).includes(normaliser(q.trim())));
  return <aside className="gd-source-panel" aria-label="Source" data-gd-source-panel>
    <h2>Source</h2>
    <p><strong>Territoire sélectionné</strong> : <span translate={territoire ? "no" : undefined}>{territoire ?? "Aucun territoire sélectionné"}</span></p>
    <p>Le territoire déclaré ne prouve pas la couverture locale.</p>
    <div className="gd-source-modes"><button type="button" aria-pressed={mode === "registre"} onClick={() => setMode("registre")}>Registre documentaire</button><button type="button" aria-pressed={mode === "publie"} onClick={() => setMode("publie")}>Données publiées</button></div>
    <div className="gd-source-filtres"><label>Rechercher une source<input value={q} onChange={e => setQ(e.target.value)} /></label>
      {mode === "registre" && tax && <>
        <label>Domaine<select value={domaine} onChange={e => { setDomaine(e.target.value); setFamille(""); setSous(""); }}><option value="">Tous les domaines</option>{Object.entries(tax.domaines).map(([c,n]) => <option key={c} value={c} translate="no">{c} — {n}</option>)}</select></label>
        <label>Famille<select value={famille} onChange={e => { setFamille(e.target.value); setSous(""); }}><option value="">Toutes les familles</option>{familles.map(([c,n]) => <option key={c} value={c} translate="no">{c} — {n}</option>)}</select></label>
        <label>Sous-famille<select value={sous} onChange={e => setSous(e.target.value)}><option value="">Toutes les sous-familles</option>{sousFamilles.map(s => <option key={s.code} value={s.code} translate="no">{s.code} — {s.nom}</option>)}</select></label>
        <label>Niveau de preuve<select value={preuve} onChange={e => setPreuve(e.target.value)}><option value="">Toutes les preuves</option>{Object.entries(preuves).map(([c,n]) => <option key={c} value={c}>{n}</option>)}</select></label>
      </>}
    </div>
    {mode === "registre" ? <>
      <p>Le registre n’active aucun connecteur.</p>
      {etat === "chargement" && <p role="status">Chargement du registre…</p>}
      {etat === "erreur" && <div role="alert"><p>Impossible de lire le registre.</p><button type="button" onClick={() => setReessai(n => n+1)}>Réessayer</button></div>}
      {etat === "pret" && !registre && <p>Le registre documentaire n’est pas encore archivé en base.</p>}
      {etat === "pret" && registre && <>
        <p role="status"><strong>{sources.length} / {registre.sources.length}</strong> <span>Références</span></p>
        {!sources.length && <p>Aucune source ne correspond aux filtres.</p>}
        {sources.map(s => <details key={s.id} data-gd-source-id={s.id}><summary><span translate="no">{s.producteur} — {s.jeu_ou_service}</span></summary>
          <p>Source documentaire, sans autorisation d’exploitation.</p><button type="button" onClick={()=>verifier(s.id)}>Vérifier les conditions d’acquisition</button>{diagnostics[s.id] && <p role="status"><strong>Diagnostic d’acquisition</strong> : <span translate="no">{diagnostics[s.id]}</span></p>}
          <dl><dt>Niveau de preuve</dt><dd>{preuves[s.niveau_preuve] ?? s.niveau_preuve}</dd><dt>Territoire déclaré</dt><dd translate="no">{s.territoire_declare}</dd><dt>Preuve documentaire</dt><dd translate="no">{s.preuve}</dd><dt>Accès documentaire</dt><dd translate="no">{s.acces}</dd><dt>Formats</dt><dd translate="no">{s.formats}</dd><dt>Licence indicative</dt><dd translate="no">{s.licence_indicative}</dd><dt>Couverture effective</dt><dd>Couverture effective non vérifiée</dd><dt>Vérification du connecteur</dt><dd translate="no">{s.verification_connecteur}</dd><dt>Stockage effectif</dt><dd translate="no">{s.stockage_effectif}</dd><dt>Politique candidate</dt><dd translate="no">{s.politique_candidate.join(", ")}</dd><dt>Droits par usage</dt><dd translate="no">{Object.entries(s.droits).map(([k,v]) => k + ": " + v).join(" ; ")}</dd><dt>Limites</dt><dd translate="no">{s.limites}</dd><dt>Sous-famille</dt><dd translate="no">{s.taxonomie.join(", ")}</dd></dl>
          {lienHttps(s.url_documentaire) && <a href={lienHttps(s.url_documentaire)!} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Voir la documentation</a>}
        </details>)}
      </>}
    </> : <>
      <h3>Couches accessibles par le catalogue serveur</h3><p>Aucune couverture déduite du catalogue.</p>
      {erreurCatalogue && <div role="alert"><p>Catalogue indisponible</p><p>{erreurCatalogue}</p><button type="button" onClick={onRechargerCatalogue}>Réessayer</button></div>}
      {!erreurCatalogue && !couches && <p>Chargement du catalogue…</p>}
      {!erreurCatalogue && couches && !couchesFiltrees.length && <p>Aucune couche publiée accessible.</p>}
      {!erreurCatalogue && couchesFiltrees.map(c => <details key={c.id}><summary translate="no">{c.titre}</summary><dl><dt>Producteur</dt><dd translate="no">{c.version.source.producteur}</dd><dt>Version de données</dt><dd translate="no">{c.version.libelle}</dd><dt>Licence</dt><dd translate="no">{c.version.licence}</dd><dt>Couverture</dt><dd translate="no">{c.version.source.couverture}</dd><dt>Droits par usage</dt><dd translate="no">{Object.entries(c.version.droits).map(([k,v]) => k + ": " + v).join(" ; ")}</dd></dl><button type="button" disabled={!c.emprise} onClick={() => onCentrer(c)}>Centrer sur l’emprise</button></details>)}
    </>}
  </aside>;
}
