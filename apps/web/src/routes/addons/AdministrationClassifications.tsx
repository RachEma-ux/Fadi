/**
 * Section « Tables de classification de la Planche » de l'onglet Administration (famille F16, lot 4, point 83 validé le
 * 30.11.2026 ; maquette `analyses/familles/F16-BIM/maquettes/f16-lot-4a-administration.png`). Aucune table dans le code :
 * l'administrateur donne le nom, l'édition et la source, choisit le fichier CSV (code ; libellé ; parent) ; le serveur le
 * juge sans rien écrire (mêmes règles que la Planche), puis range les codes après accord et archive le fichier tel quel.
 * Une table rangée (nom + édition) ne change plus.
 */
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BORNES_CLASSIFICATION } from "@parcours/sandbox-planche-model";
import { enBase64, refusFichier } from "../../lib/bibliotheque-admin";
import { classificationsAdminApi, type EssaiTable, type SaisieTable } from "../../lib/classifications-admin";
import { LANGUE_INTERFACE, t, type CleMessage } from "../../modules/sandbox/messages";

export const CLE_CLASSIFICATIONS_ADMIN = ["classifications-admin"] as const;

type Etat = { readonly genre: "essai"; readonly saisie: SaisieTable; readonly essai: EssaiTable } | { readonly genre: "refus"; readonly fichier: string; readonly motif: string; readonly detail: string };

const MOTIFS_FICHIER = ["vide", "en-tete", "trop-de-lignes", "aucun-code", "table-existante"];
const dateHeure = (iso: string): string => new Date(iso).toLocaleString(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-CH", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function AdministrationClassifications({ online }: { online: boolean }) {
  const client = useQueryClient();
  const q = useQuery({ queryKey: CLE_CLASSIFICATIONS_ADMIN, queryFn: classificationsAdminApi.tables });
  const choisir = useRef<HTMLInputElement | null>(null);
  const [table, setTable] = useState("");
  const [edition, setEdition] = useState("");
  const [source, setSource] = useState("");
  const [etat, setEtat] = useState<Etat | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [bilan, setBilan] = useState<string | null>(null);
  const ranger = useMutation({
    mutationFn: (s: SaisieTable) => classificationsAdminApi.importer(s),
    onSuccess: (r) => {
      setBilan(t("extensions.classifications.range", { n: String(r.table.codes), table: `${r.table.nom} ${r.table.edition}` }));
      setTable("");
      setEdition("");
      setSource("");
      void client.invalidateQueries({ queryKey: CLE_CLASSIFICATIONS_ADMIN });
    },
    onError: (e) => {
      const r = refusFichier(e);
      if (r) setEtat({ genre: "refus", fichier: "", motif: r.motif, detail: r.detail });
      else setErreur(t("extensions.classifications.erreur.import"));
    },
  });
  const pret = table.trim() !== "" && edition.trim() !== "" && source.trim() !== "";

  const essayer = async (f: File) => {
    setErreur(null);
    setBilan(null);
    setEtat(null);
    const fichier = f.name.replace(/[\\/\u0000-\u001f]/g, "_").replace(/^\./, "_").slice(0, 80) || "classification.csv";
    try {
      const saisie: SaisieTable = { table: table.trim(), edition: edition.trim(), source: source.trim(), fichier, contenu: await enBase64(f) };
      setEtat({ genre: "essai", saisie, essai: await classificationsAdminApi.essayer(saisie) });
    } catch (e) {
      const r = refusFichier(e);
      if (r) setEtat({ genre: "refus", fichier, motif: r.motif, detail: r.detail });
      else setErreur(t("extensions.classifications.erreur.lecture"));
    }
  };
  const telecharger = async (id: string, nom: string) => {
    const f = await classificationsAdminApi.table(id);
    const octets = Uint8Array.from(atob(f.contenu), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([octets], { type: "text/csv" }));
    const lien = document.createElement("a");
    lien.href = url;
    lien.download = nom;
    lien.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="extensions-bibliotheque" data-admin-classifications>
      <h2>{t("extensions.classifications.titre")}</h2>
      <p className="h7-muted">{t("extensions.classifications.intro")}</p>
      <div className="extensions-editeur-volet extensions-classifications-volet">
        <h3>{t("extensions.classifications.importer")}</h3>
        <div className="extensions-champs trois">
          <label className="extensions-champ">
            {t("extensions.classifications.nom")}
            <input value={table} maxLength={BORNES_CLASSIFICATION.nom} disabled={!online} onChange={(e) => setTable(e.target.value)} data-admin-classifications-nom />
          </label>
          <label className="extensions-champ">
            {t("extensions.classifications.edition")}
            <input value={edition} maxLength={BORNES_CLASSIFICATION.edition} disabled={!online} onChange={(e) => setEdition(e.target.value)} data-admin-classifications-edition />
          </label>
          <label className="extensions-champ">
            {t("extensions.classifications.source")}
            <input value={source} maxLength={BORNES_CLASSIFICATION.source} disabled={!online} onChange={(e) => setSource(e.target.value)} data-admin-classifications-source />
          </label>
        </div>
        <button type="button" className="button-secondary" disabled={!online || !pret || ranger.isPending} onClick={() => choisir.current?.click()} data-admin-classifications-choisir>{t("extensions.classifications.choisir")}</button>
        <input ref={choisir} type="file" accept=".csv,text/csv,text/plain" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void essayer(f); }} data-admin-classifications-fichier />
        {!pret && <p className="h7-muted">{t("extensions.classifications.aide")}</p>}
        {etat?.genre === "essai" && (
          <>
            <p className="extensions-conforme" data-admin-classifications-essai={etat.essai.codes}>{t("extensions.classifications.essai", { n: String(etat.essai.codes), niveaux: String(etat.essai.niveaux) })}</p>
            {etat.essai.refus.length > 0 && (
              <div className="extensions-refus" data-admin-classifications-refus={etat.essai.refus.length}>
                {t("extensions.classifications.refus", { n: String(etat.essai.refus.length), liste: etat.essai.refus.slice(0, 20).map((r) => t("extensions.classifications.refus.ligne", { ligne: String(r.ligne), code: r.code, motif: t(`extensions.classifications.motif.${r.motif}` as CleMessage) })).join(" ; ") })}
                {etat.essai.refus.length > 20 && <p>{t("extensions.classifications.refus.suite", { n: String(etat.essai.refus.length - 20) })}</p>}
              </div>
            )}
            <div className="extensions-actions">
              <button type="button" className="button-secondary" onClick={() => setEtat(null)} data-admin-annuler>{t("extensions.admin.annuler")}</button>
              <button type="button" className="button-primary" disabled={ranger.isPending} onClick={() => { const s = etat.saisie; setEtat(null); ranger.mutate(s); }} data-admin-classifications-ranger>
                {t("extensions.classifications.ranger", { n: String(etat.essai.codes) })}
              </button>
            </div>
          </>
        )}
        {etat?.genre === "refus" && (
          <div className="extensions-refus" role="alert" data-admin-classifications-motif={etat.motif}>
            <b>{t(`extensions.classifications.fichier.${MOTIFS_FICHIER.includes(etat.motif) ? etat.motif : "illisible"}` as CleMessage)}</b>
            <br />
            <small translate="no">{etat.detail}</small>
          </div>
        )}
        {erreur && <p role="alert" className="form-error" data-admin-classifications-erreur>{erreur}</p>}
        {bilan && <p role="status" className="extensions-conforme" data-admin-classifications-range>{bilan}</p>}
      </div>
      {q.isError && <p role="alert" className="form-error">{t("extensions.classifications.erreur.lecture")}</p>}
      {q.data && q.data.length > 0 && (
        <div className="extensions-table-cadre">
          <table className="extensions-table" data-admin-classifications-tables>
            <thead>
              <tr>
                <th scope="col">{t("extensions.classifications.col.table")}</th><th scope="col">{t("extensions.classifications.col.edition")}</th><th scope="col">{t("extensions.classifications.col.source")}</th>
                <th scope="col">{t("extensions.classifications.col.codes")}</th><th scope="col">{t("extensions.classifications.col.importee")}</th><th scope="col">{t("extensions.classifications.col.fichier")}</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((x) => (
                <tr key={x.id} data-admin-classifications-ligne={`${x.nom} ${x.edition}`}>
                  <td><b>{x.nom}</b></td>
                  <td>{x.edition}</td>
                  <td>{x.source}</td>
                  <td>{x.codes}</td>
                  <td>{dateHeure(x.importeLe)}</td>
                  <td><button type="button" className="button-secondary" disabled={!online} title={t("extensions.classifications.telecharger")} onClick={() => void telecharger(x.id, x.fichier)} data-admin-classifications-telecharger>{x.fichier}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
