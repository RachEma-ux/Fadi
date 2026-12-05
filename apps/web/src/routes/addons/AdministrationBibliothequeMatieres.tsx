/**
 * Section « Bibliothèque de matières de la Planche » de l'onglet Administration (famille F12, lot 2, validation #93 du
 * 4.12.2026 ; maquette `analyses/familles/F12-Matieres/maquettes/f12-lot2b-administration.png`). Même marche que la
 * bibliothèque d'éléments : un fichier CSV sourcé est d'abord jugé par le serveur sans rien écrire (mêmes règles que la
 * Planche) ; rien n'est ajouté avant l'accord de l'administrateur. Les fichiers restent archivés tels quels et se
 * téléchargent. Aucune matière n'est fournie par Fadi.
 */
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BORNES_MATIERES } from "@parcours/sandbox-planche-model";
import { bibliothequeAdminApi, enBase64, matieresAdminApi, refusFichier, type EssaiMatieres } from "../../lib/bibliotheque-admin";
import { LANGUE_INTERFACE, t, type CleMessage } from "../../modules/sandbox/messages";

export const CLE_MATIERES_ADMIN = ["bibliotheque-matieres-admin"] as const;

type Dialogue =
  | { readonly genre: "essai"; readonly nom: string; readonly taille: number; readonly contenu: string; readonly essai: EssaiMatieres }
  | { readonly genre: "refus"; readonly nom: string; readonly motif: string; readonly detail: string };

const dateHeure = (iso: string): string => new Date(iso).toLocaleString(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-CH", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const ko = (octets: number): string => (octets < 1024 ? t("extensions.fichier.taille.octets", { n: String(octets) }) : t("extensions.fichier.taille.ko", { n: String(Math.round(octets / 102.4) / 10).replace(".", LANGUE_INTERFACE === "en" ? "." : ",") }));

export function AdministrationBibliothequeMatieres({ online }: { online: boolean }) {
  const client = useQueryClient();
  const q = useQuery({ queryKey: CLE_MATIERES_ADMIN, queryFn: matieresAdminApi.fichiers });
  const choisir = useRef<HTMLInputElement | null>(null);
  const [dialogue, setDialogue] = useState<Dialogue | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [bilan, setBilan] = useState<string | null>(null);
  const importer = useMutation({
    mutationFn: (d: { nom: string; contenu: string }) => matieresAdminApi.importer(d.nom, d.contenu),
    onSuccess: (r) => {
      setBilan(t("extensions.matieres.importe", { n: String(r.ajoutees), fichier: r.fichier.nom }));
      void client.invalidateQueries({ queryKey: CLE_MATIERES_ADMIN });
    },
    onError: () => setErreur(t("extensions.matieres.erreur.import")),
  });

  const presenter = async (f: File) => {
    setErreur(null);
    setBilan(null);
    const nom = f.name.replace(/[\\/\u0000-\u001f]/g, "_").replace(/^\./, "_").slice(0, 80) || "matieres.csv";
    try {
      const contenu = await enBase64(f);
      const essai = await matieresAdminApi.essayer(nom, contenu);
      setDialogue({ genre: "essai", nom, taille: f.size, contenu, essai });
    } catch (e) {
      const r = refusFichier(e);
      if (r) setDialogue({ genre: "refus", nom, motif: r.motif, detail: r.detail });
      else setErreur(t("extensions.matieres.erreur.lecture"));
    }
  };
  const telecharger = async (id: string, nom: string) => {
    const f = await bibliothequeAdminApi.fichier(id);
    const octets = Uint8Array.from(atob(f.contenu), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([octets], { type: "text/csv" }));
    const lien = document.createElement("a");
    lien.href = url;
    lien.download = nom;
    lien.click();
    URL.revokeObjectURL(url);
  };
  const fermer = () => setDialogue(null);
  const total = q.data?.reduce((n, f) => n + f.matieres, 0) ?? 0;

  return (
    <section className="extensions-bibliotheque extensions-matieres" data-admin-matieres>
      <h2>{t("extensions.matieres.titre")}</h2>
      <p className="h7-muted">{t("extensions.matieres.intro")}</p>
      <div className="extensions-admin-tete">
        <button type="button" className="button-secondary" disabled={!online || importer.isPending} onClick={() => choisir.current?.click()} data-admin-matieres-importer>{t("extensions.matieres.importer")}</button>
        <input ref={choisir} type="file" accept=".csv,text/csv,text/plain" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void presenter(f); }} data-admin-matieres-fichier />
        {q.data && <span className="h7-muted extensions-admin-bilan" data-admin-matieres-bilan>{t("extensions.matieres.bilan", { n: String(total), f: String(q.data.length) })}</span>}
      </div>
      {q.isError && <p role="alert" className="form-error">{t("extensions.matieres.erreur.lecture")}</p>}
      {erreur && <p role="alert" className="form-error" data-admin-matieres-erreur>{erreur}</p>}
      {bilan && <p role="status" className="extensions-conforme" data-admin-matieres-importe>✓ {bilan}</p>}
      {q.data && q.data.length > 0 && (
        <div className="extensions-table-cadre">
          <table className="extensions-table" data-admin-matieres-fichiers>
            <thead>
              <tr>
                <th scope="col">{t("extensions.matieres.col.fichier")}</th><th scope="col">{t("extensions.matieres.col.importe")}</th><th scope="col">{t("extensions.matieres.col.matieres")}</th><th scope="col">{t("extensions.admin.col.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((f) => (
                <tr key={f.id} data-admin-matieres-ligne={f.nom}>
                  <td><b>{f.nom}</b></td>
                  <td>{dateHeure(f.importeLe)}</td>
                  <td>{f.matieres}</td>
                  <td><button type="button" className="button-secondary" disabled={!online} onClick={() => void telecharger(f.id, f.nom)} data-admin-matieres-telecharger>{t("extensions.matieres.telecharger")}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {dialogue && (
        <div className="extensions-voile">
          {dialogue.genre === "essai" && (
            <div role="dialog" aria-modal="true" aria-labelledby="matieres-dialogue-titre" className="extensions-dialogue" data-admin-dialogue="matieres">
              <h2 id="matieres-dialogue-titre">{t("extensions.matieres.essai.titre")}</h2>
              <p className="h7-muted">{t("extensions.matieres.essai.fichier", { fichier: dialogue.nom, taille: ko(dialogue.taille), n: String(dialogue.essai.nouvelles.length + dialogue.essai.deja.length + dialogue.essai.refus.length + dialogue.essai.versions.length) })}</p>
              <p className="extensions-conforme" data-admin-matieres-nouveaux={dialogue.essai.nouvelles.length}>✓ {t("extensions.matieres.essai.bilan", { n: String(dialogue.essai.nouvelles.length), d: String(dialogue.essai.deja.length) })}</p>
              {dialogue.essai.nouvelles.length > 0 && (
                <div className="extensions-table-cadre">
                  <table className="extensions-table">
                    <thead>
                      <tr><th scope="col">{t("extensions.matieres.col.matiere")}</th><th scope="col">{t("extensions.matieres.col.categorie")}</th><th scope="col">{t("extensions.matieres.col.couleur")}</th><th scope="col">{t("extensions.admin.col.version")}</th><th scope="col">{t("extensions.matieres.col.source")}</th></tr>
                    </thead>
                    <tbody>
                      {dialogue.essai.nouvelles.map((e) => (
                        <tr key={`${e.id}@${e.version}`} data-admin-matieres-nouveau={e.id}><td>{e.nom}</td><td>{e.categorie}</td><td><span style={{ display: "inline-block", width: 14, height: 14, borderRadius: 3, verticalAlign: -2, border: "1px solid rgba(0, 0, 0, 0.25)", background: e.couleur }} aria-hidden="true" /> <code>{e.couleur}</code></td><td>{e.version}</td><td>{e.source}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {(dialogue.essai.refus.length > 0 || dialogue.essai.versions.length > 0) && (
                <div className="extensions-refus" data-admin-matieres-refus={dialogue.essai.refus.length + dialogue.essai.versions.length}>
                  <b>{t("extensions.matieres.essai.refus", { n: String(dialogue.essai.refus.length + dialogue.essai.versions.length) })}</b>
                  <ul>
                    {dialogue.essai.refus.map((r) => <li key={`l${r.ligne}`}>{t("extensions.matieres.essai.ligne", { ligne: String(r.ligne), motif: t(`extensions.matieres.motif.${r.motif}` as CleMessage) })}</li>)}
                    {dialogue.essai.versions.map((v) => <li key={`v${v.id}@${v.version}`}>{t("extensions.matieres.essai.version", { id: v.id, version: String(v.version) })}</li>)}
                  </ul>
                </div>
              )}
              <p className="h7-muted">{t("extensions.matieres.essai.accord")}</p>
              <div className="extensions-actions">
                <button type="button" className="button-secondary" onClick={fermer} data-admin-annuler>{t("extensions.admin.annuler")}</button>
                <button type="button" className="button-primary" disabled={dialogue.essai.nouvelles.length === 0 || importer.isPending} onClick={() => { const d = dialogue; fermer(); importer.mutate({ nom: d.nom, contenu: d.contenu }); }} data-admin-matieres-ajouter>
                  {t("extensions.matieres.essai.ajouter", { n: String(dialogue.essai.nouvelles.length) })}
                </button>
              </div>
            </div>
          )}
          {dialogue.genre === "refus" && (
            <div role="alertdialog" aria-modal="true" aria-labelledby="matieres-dialogue-titre" className="extensions-dialogue" data-admin-dialogue="matieres-refus">
              <h2 id="matieres-dialogue-titre">{t("extensions.matieres.refus.titre")}</h2>
              <p className="h7-muted">{dialogue.nom}</p>
              <div className="extensions-refus" data-admin-matieres-motif={dialogue.motif}>
                <b>{t(`extensions.matieres.fichier.${["vide", "en-tete", "trop-de-lignes", "aucune-matiere"].includes(dialogue.motif) ? dialogue.motif : "illisible"}` as CleMessage)}</b>
                <br />
                <small translate="no">{dialogue.detail}</small>
              </div>
              <p className="h7-muted">{t("extensions.matieres.refus.aide", { max: String(BORNES_MATIERES.lignes) })}</p>
              <div className="extensions-actions">
                <button type="button" className="button-secondary" onClick={fermer} data-admin-fermer>{t("extensions.admin.fermer")}</button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
