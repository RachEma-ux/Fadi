/**
 * Section « Exigences BIM de la Planche » de l'onglet Administration (famille F16, lot 5, point 87 validé le 30.11.2026 ;
 * maquette `analyses/familles/F16-BIM/maquettes/f16-lot-5a-administration.png`). Aucune exigence dans le code :
 * l'administrateur donne le nom, l'édition et la source, choisit le fichier CSV (classe ; jeu ; propriété ; table exigée) ;
 * le serveur le juge sans rien écrire (mêmes règles que la Planche), puis range l'ensemble après accord et archive le
 * fichier tel quel. Un ensemble rangé (nom + édition) ne change plus. L'IDS de buildingSMART viendra plus tard.
 */
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BORNES_EXIGENCES } from "@parcours/sandbox-planche-model";
import { enBase64, refusFichier } from "../../lib/bibliotheque-admin";
import { exigencesAdminApi, type EssaiEnsemble, type SaisieEnsemble } from "../../lib/exigences-admin";
import { LANGUE_INTERFACE, t, type CleMessage } from "../../modules/sandbox/messages";

export const CLE_EXIGENCES_ADMIN = ["exigences-admin"] as const;

type Etat = { readonly genre: "essai"; readonly saisie: SaisieEnsemble; readonly essai: EssaiEnsemble } | { readonly genre: "refus"; readonly fichier: string; readonly motif: string; readonly detail: string };

const MOTIFS_FICHIER = ["vide", "en-tete", "trop-de-lignes", "aucune-exigence", "ensemble-existant"];
const dateHeure = (iso: string): string => new Date(iso).toLocaleString(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-CH", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function AdministrationExigences({ online }: { online: boolean }) {
  const client = useQueryClient();
  const q = useQuery({ queryKey: CLE_EXIGENCES_ADMIN, queryFn: exigencesAdminApi.ensembles });
  const choisir = useRef<HTMLInputElement | null>(null);
  const [nom, setNom] = useState("");
  const [edition, setEdition] = useState("");
  const [source, setSource] = useState("");
  const [etat, setEtat] = useState<Etat | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [bilan, setBilan] = useState<string | null>(null);
  const ranger = useMutation({
    mutationFn: (s: SaisieEnsemble) => exigencesAdminApi.importer(s),
    onSuccess: (r) => {
      setBilan(t("extensions.exigences.range", { n: String(r.ensemble.exigences), ensemble: `${r.ensemble.nom} ${r.ensemble.edition}` }));
      setNom("");
      setEdition("");
      setSource("");
      void client.invalidateQueries({ queryKey: CLE_EXIGENCES_ADMIN });
    },
    onError: (e) => {
      const r = refusFichier(e);
      if (r) setEtat({ genre: "refus", fichier: "", motif: r.motif, detail: r.detail });
      else setErreur(t("extensions.exigences.erreur.import"));
    },
  });
  const pret = nom.trim() !== "" && edition.trim() !== "" && source.trim() !== "";

  const essayer = async (f: File) => {
    setErreur(null);
    setBilan(null);
    setEtat(null);
    const fichier = f.name.replace(/[\\/\u0000-\u001f]/g, "_").replace(/^\./, "_").slice(0, 80) || "exigences.csv";
    try {
      const saisie: SaisieEnsemble = { ensemble: nom.trim(), edition: edition.trim(), source: source.trim(), fichier, contenu: await enBase64(f) };
      setEtat({ genre: "essai", saisie, essai: await exigencesAdminApi.essayer(saisie) });
    } catch (e) {
      const r = refusFichier(e);
      if (r) setEtat({ genre: "refus", fichier, motif: r.motif, detail: r.detail });
      else setErreur(t("extensions.exigences.erreur.lecture"));
    }
  };
  const telecharger = async (id: string, nom: string) => {
    const f = await exigencesAdminApi.ensemble(id);
    const octets = Uint8Array.from(atob(f.contenu), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([octets], { type: "text/csv" }));
    const lien = document.createElement("a");
    lien.href = url;
    lien.download = nom;
    lien.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="extensions-bibliotheque" data-admin-exigences>
      <h2>{t("extensions.exigences.titre")}</h2>
      <p className="h7-muted">{t("extensions.exigences.intro")}</p>
      <div className="extensions-editeur-volet extensions-exigences-volet">
        <h3>{t("extensions.exigences.importer")}</h3>
        <div className="extensions-champs trois">
          <label className="extensions-champ">
            {t("extensions.exigences.nom")}
            <input value={nom} maxLength={BORNES_EXIGENCES.nom} disabled={!online} onChange={(e) => setNom(e.target.value)} data-admin-exigences-nom />
          </label>
          <label className="extensions-champ">
            {t("extensions.exigences.edition")}
            <input value={edition} maxLength={BORNES_EXIGENCES.edition} disabled={!online} onChange={(e) => setEdition(e.target.value)} data-admin-exigences-edition />
          </label>
          <label className="extensions-champ">
            {t("extensions.exigences.source")}
            <input value={source} maxLength={BORNES_EXIGENCES.source} disabled={!online} onChange={(e) => setSource(e.target.value)} data-admin-exigences-source />
          </label>
        </div>
        <button type="button" className="button-secondary" disabled={!online || !pret || ranger.isPending} onClick={() => choisir.current?.click()} data-admin-exigences-choisir>{t("extensions.exigences.choisir")}</button>
        <input ref={choisir} type="file" accept=".csv,text/csv,text/plain" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void essayer(f); }} data-admin-exigences-fichier />
        {!pret && <p className="h7-muted">{t("extensions.exigences.aide")}</p>}
        {etat?.genre === "essai" && (
          <>
            <p className="extensions-conforme" data-admin-exigences-essai={etat.essai.exigences}>{t("extensions.exigences.essai", { n: String(etat.essai.exigences), classes: String(etat.essai.classes) })}</p>
            {etat.essai.refus.length > 0 && (
              <div className="extensions-refus" data-admin-exigences-refus={etat.essai.refus.length}>
                {t("extensions.exigences.refus", { n: String(etat.essai.refus.length), liste: etat.essai.refus.slice(0, 20).map((r) => t("extensions.exigences.refus.ligne", { ligne: String(r.ligne), classe: r.classe, motif: t(`extensions.exigences.motif.${r.motif}` as CleMessage) })).join(" ; ") })}
                {etat.essai.refus.length > 20 && <p>{t("extensions.exigences.refus.suite", { n: String(etat.essai.refus.length - 20) })}</p>}
              </div>
            )}
            <div className="extensions-actions">
              <button type="button" className="button-secondary" onClick={() => setEtat(null)} data-admin-annuler>{t("extensions.admin.annuler")}</button>
              <button type="button" className="button-primary" disabled={ranger.isPending} onClick={() => { const s = etat.saisie; setEtat(null); ranger.mutate(s); }} data-admin-exigences-ranger>
                {t("extensions.exigences.ranger", { n: String(etat.essai.exigences) })}
              </button>
            </div>
          </>
        )}
        {etat?.genre === "refus" && (
          <div className="extensions-refus" role="alert" data-admin-exigences-motif={etat.motif}>
            <b>{t(`extensions.exigences.fichier.${MOTIFS_FICHIER.includes(etat.motif) ? etat.motif : "illisible"}` as CleMessage)}</b>
            <br />
            <small translate="no">{etat.detail}</small>
          </div>
        )}
        {erreur && <p role="alert" className="form-error" data-admin-exigences-erreur>{erreur}</p>}
        {bilan && <p role="status" className="extensions-conforme" data-admin-exigences-range>{bilan}</p>}
      </div>
      {q.isError && <p role="alert" className="form-error">{t("extensions.exigences.erreur.lecture")}</p>}
      {q.data && q.data.length > 0 && (
        <div className="extensions-table-cadre">
          <table className="extensions-table" data-admin-exigences-ensembles>
            <thead>
              <tr>
                <th scope="col">{t("extensions.exigences.col.ensemble")}</th><th scope="col">{t("extensions.exigences.col.edition")}</th><th scope="col">{t("extensions.exigences.col.source")}</th>
                <th scope="col">{t("extensions.exigences.col.exigences")}</th><th scope="col">{t("extensions.exigences.col.importe")}</th><th scope="col">{t("extensions.exigences.col.fichier")}</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((x) => (
                <tr key={x.id} data-admin-exigences-ligne={`${x.nom} ${x.edition}`}>
                  <td><b>{x.nom}</b></td>
                  <td>{x.edition}</td>
                  <td>{x.source}</td>
                  <td>{x.exigences}</td>
                  <td>{dateHeure(x.importeLe)}</td>
                  <td><button type="button" className="button-secondary" disabled={!online} title={t("extensions.exigences.telecharger")} onClick={() => void telecharger(x.id, x.fichier)} data-admin-exigences-telecharger>{x.fichier}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
