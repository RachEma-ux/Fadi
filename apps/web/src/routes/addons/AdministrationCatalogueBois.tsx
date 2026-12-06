import { useState } from "react";
import type { EntreeCatalogueBois, LectureCatalogueBois, VarianteCatalogueBois } from "@parcours/sandbox-planche-model";
import { apiRequest } from "../../lib/api";
import { enBase64 } from "../../lib/bibliotheque-admin";
import { t } from "../../modules/sandbox/messages";

type Genre = "catalogue" | "variantes";
type Reponse = { readonly ok: boolean; readonly lecture?: LectureCatalogueBois<EntreeCatalogueBois | VarianteCatalogueBois>;
  readonly motif?: string; readonly conflits?: readonly { id:string; version:number }[]; readonly ajoutes?: number };
type Fichier = { readonly genre:Genre; readonly nom:string; readonly contenu:string };
const requete = (f: Fichier, essai: boolean) => apiRequest<Reponse>(`/admin/addons/bibliotheque/bois/${f.genre}${essai ? "?essai=1" : ""}`, {
  method:"POST", body:JSON.stringify({ nom:f.nom, contenu:f.contenu }),
}).catch((err:unknown):Reponse => {
  const corps = (err as { body?: Reponse } | null)?.body;
  return corps?.ok === false ? corps : { ok:false, motif:"lecture" };
});

export function AdministrationCatalogueBois({ online }: { online:boolean }) {
  const [genre, setGenre] = useState<Genre>("catalogue");
  const [fichier, setFichier] = useState<Fichier | null>(null);
  const [apercu, setApercu] = useState<Reponse | null>(null);
  const [bilan, setBilan] = useState<number | null>(null);
  const [occupe, setOccupe] = useState(false);
  const presenter = async (source: File) => {
    setFichier(null); setApercu(null); setBilan(null); setOccupe(true);
    try {
      const nom = source.name.replace(/[\\/\u0000-\u001f]/g,"_").replace(/^\./,"_").slice(0,80);
      const f = { genre, nom, contenu:await enBase64(source) };
      const a = await requete(f,true);
      setFichier(f); setApercu(a);
    } catch { setApercu({ ok:false, motif:"lecture" }); }
    finally { setOccupe(false); }
  };
  const confirmer = async () => {
    if (!fichier || !apercu?.ok || occupe) return;
    setOccupe(true);
    try {
      const r = await requete(fichier,false);
      if (!r.ok) { setApercu(r); return; }
      setFichier(null); setApercu(null); setBilan(r.ajoutes ?? 0);
    } finally { setOccupe(false); }
  };
  const lignes = apercu?.lecture?.ok ? apercu.lecture.lignes : [];
  return <section className="extensions-bibliotheque" data-admin-catalogue-bois>
    <h2>{t("extensions.bois.titre")}</h2>
    <label>{t("extensions.bois.genre")} <select value={genre} disabled={occupe} onChange={e => { setGenre(e.target.value as Genre); setFichier(null); setApercu(null); setBilan(null); }} data-admin-bois-genre>
      <option value="catalogue">{t("extensions.bois.catalogue")}</option>
      <option value="variantes">{t("extensions.bois.variantes")}</option>
    </select></label>
    <label>{t("extensions.bibliotheque.importer")} <input type="file" accept=".csv,text/csv,text/plain" disabled={!online || occupe}
      onChange={e => { const f = e.target.files?.[0]; e.target.value=""; if (f) void presenter(f); }} data-admin-bois-fichier /></label>
    {apercu && <div data-admin-bois-apercu>
      {!apercu.ok && <p role="alert">{t("extensions.bois.refuse")}</p>}
      {lignes.length > 0 && <table className="extensions-table"><tbody>
        {lignes.map(l=><tr key={l.ligne}><th scope="row">{l.ligne}</th>
          {"valeur" in l ? <><td>{l.valeur.nom}</td><td>{l.valeur.version}</td><td>{l.valeur.source}</td></> : <td>{t(`extensions.bois.motif.${l.motif}`)}</td>}
        </tr>)}
      </tbody></table>}
      {apercu.conflits?.map(c => <p key={`${c.id}@${c.version}`}>{t("extensions.bois.version-prise", { id:c.id, version:String(c.version) })}</p>)}
      <button type="button" className="button-secondary" disabled={!online || occupe || !apercu.ok} onClick={()=>void confirmer()} data-admin-bois-confirmer>{t("extensions.bois.ajouter")}</button>
    </div>}
    {bilan !== null && <p role="status" data-admin-bois-importe>{t("extensions.bois.bilan", { n:String(bilan) })}</p>}
  </section>;
}
