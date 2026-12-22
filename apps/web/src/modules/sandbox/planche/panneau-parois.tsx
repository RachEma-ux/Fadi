import { useEffect, useMemo, useState } from "react";
import { cleFaceMetre, csvNomenclature, metresParois, type Id, type Modele } from "@parcours/sandbox-planche-model";
import { LANGUE_INTERFACE, t } from "../messages";
import { NOMBRES } from "../../../lib/i18n";

const nombre=new Intl.NumberFormat(NOMBRES,{maximumFractionDigits:3});
const csvNombre=new Intl.NumberFormat(LANGUE_INTERFACE==="fr"?"fr-CH":"en-GB",{useGrouping:false,maximumFractionDigits:3});
const affiche=(v:number|null,unite:string)=>v===null?t("planche.metres.non-evalue"):`${nombre.format(v)} ${unite}`;
const valeur=(v:number|null)=>v===null?t("planche.metres.non-evalue"):csvNombre.format(v);

export function PanneauParois({ onglet, modele, portee, selection, onPortee, onMontrer, onExporter }: {
  onglet:"parois"|"enveloppe"; modele:Modele; portee:"tout"|"selection"; selection:readonly Id[];
  onPortee:(p:"tout"|"selection")=>void; onMontrer:(faces?:readonly string[])=>void; onExporter:(csv:string,nom:string)=>void;
}) {
  const m=useMemo(()=>metresParois(modele,portee==="tout"?undefined:selection),[modele,portee,selection]);
  const [active,setActive]=useState<string|null>(null);
  useEffect(()=>{setActive(null);onMontrer();},[onglet,modele,portee,selection,onMontrer]);
  useEffect(()=>()=>onMontrer(),[onMontrer]);
  const montrer=(id:string,faces:Parameters<typeof cleFaceMetre>[])=>
    active===id?(setActive(null),onMontrer()):(setActive(id),onMontrer(faces.map(([f,p])=>cleFaceMetre(f,p))));
  const mat=(id:Id|null)=>id ? modele.annotations?.materiaux[id]?.nom??t("planche.f11.lot.inconnu") : t("planche.f11.lot.sans-matiere");
  const fin=t("planche.f11.parois.net");
  const entetes=["nom","brut","deduction","net","bim"].map((id)=>t(`planche.f11.parois.${id as "nom"|"brut"|"deduction"|"net"|"bim"}`));
  const lignes=m.parois.map((r)=>[r.nom,valeur(r.brut),valeur(r.net===null||r.brut===null?null:r.brut-r.net),valeur(r.net),r.classifications.map((c)=>c.code).join(" | ")]);
  const ens=m.enveloppe.map((r)=>[mat(r.materiau),t(`planche.f11.parois.secteur.${r.secteur}`),valeur(r.surface)]);
  const rien=onglet==="parois"?!m.parois.length:!m.enveloppe.length;
  const sauver=()=>onExporter(csvNomenclature(onglet==="parois"?entetes:[t("planche.f11.lot.matiere"),t("planche.f11.parois.orientation"),fin],
    onglet==="parois"?lignes:ens),`${onglet}.csv`);
  return <section className="planche-metres planche-nomenclatures" data-planche-f11-parois={onglet}>
    <label>{t("planche.metres.portee")}{" "}<select data-planche-f11-parois-portee value={portee} onChange={(e)=>onPortee(e.target.value==="tout"?"tout":"selection")}>
      <option value="selection">{t("planche.metres.portee.selection",{nombre:String(selection.length)})}</option>
      <option value="tout">{t("planche.metres.portee.tout")}</option>
    </select></label>
    {onglet==="parois" ? <>
      <p className="inspecteur-aide">{t("planche.f11.parois.aide")}</p>
      {rien && <p role="status">{t("planche.f11.parois.vide")}</p>}
      {m.parois.map((w)=><details key={w.id} data-planche-paroi={w.id}>
        <summary><span translate="no">{w.nom}</span> · {affiche(w.net,"m²")}</summary>
        {w.motif && <p role="status">{t(`planche.f11.parois.motif.${w.motif}`)}</p>}
        <dl>
          <div><dt>{t("planche.f11.parois.brut")}</dt><dd>{affiche(w.brut,"m²")}</dd></div>
          <div><dt>{t("planche.f11.parois.deduction")}</dt><dd>{affiche(w.brut===null||w.net===null?null:w.brut-w.net,"m²")}</dd></div>
          <div><dt>{fin}</dt><dd data-planche-paroi-net={w.net ?? "non-evalue"}>{affiche(w.net,"m²")}</dd></div>
        </dl>
        {w.classifications.length>0&&<p>{t("planche.f11.parois.bim")} : {w.classifications.map((c)=>c.code).join(" · ")}</p>}
        {!!w.baies.length&&<><h4>{t("planche.f11.parois.baies")}</h4><ul>{w.baies.map((b)=><li key={b.id}><span translate="no">{b.nom}</span> · {affiche(b.surface,"m²")}</li>)}</ul></>}
        {!!w.parements.length&&<><h4>{t("planche.f11.parois.faces")}</h4><ul>
          {w.parements.map((f)=>{
            const id=cleFaceMetre(f.id,f.chemin);
            return <li key={id}><button type="button" aria-pressed={active===id} onClick={()=>montrer(id,[[f.id,f.chemin]])}>
              {t(`planche.f11.parois.cote.${f.cote}`)} {f.segment+1} · {mat(f.materiau)} · {affiche(f.net,"m²")}{f.exterieur?` · ${t("planche.f11.parois.exterieure")}`:""}
            </button></li>;
          })}
        </ul></>}
        <h4>{t("planche.f11.parois.couches")}</h4>
        {!w.couches.length ? <p>{t("planche.f11.parois.sans-couches")}</p> :
          <div className="planche-table-nomenclature" tabIndex={0} role="region" aria-label={t("planche.f11.parois.couches")}>
            <table className="planche-debit-table"><thead><tr>
              <th scope="col">{t("planche.f11.parois.couche")}</th><th scope="col">{t("planche.f11.parois.epaisseur")}</th>
              <th scope="col">{t("planche.f11.parois.cote.gauche")}</th><th scope="col">{t("planche.f11.parois.cote.droite")}</th>
              <th scope="col">{fin}</th><th scope="col">{t("planche.f11.parois.volume")}</th>
            </tr></thead><tbody>{w.couches.map((c)=><tr key={c.numero} data-planche-paroi-couche={c.numero}>
              <th scope="row">{c.nom??String(c.numero)}</th><td>{affiche(c.epaisseur,"m")}</td>
              <td>{affiche(c.gauche,"m²")}</td><td>{affiche(c.droite,"m²")}</td><td>{affiche(c.net,"m²")}</td><td>{affiche(c.volume,"m³")}</td>
            </tr>)}</tbody></table>
          </div>}
      </details>)}
    </> : <>
      <p>{t(m.nordDeclare?"planche.f11.parois.nord":"planche.f11.parois.sans-nord")}</p>
      {m.nordDeclare&&rien&&<p role="status">{t("planche.f11.parois.enveloppe-non-evaluee")}</p>}
      {!!m.mursExterieursNonEvalues&&<p role="status">{t("planche.f11.parois.partiel",{nombre:String(m.mursExterieursNonEvalues)})}</p>}
      {!!m.enveloppe.length&&<div className="planche-table-nomenclature">
        <table className="planche-debit-table"><thead><tr><th scope="col">{t("planche.f11.lot.matiere")}</th>
          <th scope="col">{t("planche.f11.parois.orientation")}</th><th scope="col">{fin}</th></tr></thead>
          <tbody>{m.enveloppe.map((r)=>{
            const k=JSON.stringify([r.materiau,r.secteur]);
            return <tr key={k} data-planche-paroi-secteur={r.secteur}>
              <th scope="row"><button type="button" aria-pressed={active===k} onClick={()=>montrer(k,r.parements.map((p)=>[p.id,p.chemin]))}>{mat(r.materiau)}</button></th>
              <td>{t(`planche.f11.parois.secteur.${r.secteur}`)}</td><td>{affiche(r.surface,"m²")}</td>
            </tr>;
          })}</tbody></table>
      </div>}
    </>}
    <button type="button" data-planche-parois-csv disabled={rien} onClick={sauver}>{t("planche.metres.csv")}</button>
  </section>;
}
