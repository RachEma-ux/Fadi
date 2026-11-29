/**
 * Section « Bibliothèque d'éléments de la Planche » de l'onglet Administration (écart 8 de l'audit des extensions,
 * 28.11.2026 ; maquette `analyses/conformite-extensions/bibliotheque/maquette-bib-3-administration.png`). Un fichier CSV
 * sourcé est d'abord jugé par le serveur sans rien écrire (mêmes règles que la Planche) ; rien n'est ajouté avant
 * l'accord de l'administrateur. Les fichiers importés restent archivés tels quels et se téléchargent.
 */
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BORNES_BIBLIOTHEQUE } from "@parcours/sandbox-planche-model";
import { bibliothequeAdminApi, enBase64, refusFichier, type EssaiBibliotheque } from "../../lib/bibliotheque-admin";
import { LANGUE_INTERFACE, t, type CleMessage } from "../../modules/sandbox/messages";

export const CLE_BIBLIOTHEQUE_ADMIN = ["bibliotheque-admin"] as const;

type Dialogue =
  | { readonly genre: "essai"; readonly nom: string; readonly taille: number; readonly contenu: string; readonly essai: EssaiBibliotheque }
  | { readonly genre: "refus"; readonly nom: string; readonly motif: string; readonly detail: string };

const dateHeure = (iso: string): string => new Date(iso).toLocaleString(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-CH", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const ko = (octets: number): string => (octets < 1024 ? t("extensions.fichier.taille.octets", { n: String(octets) }) : t("extensions.fichier.taille.ko", { n: String(Math.round(octets / 102.4) / 10).replace(".", LANGUE_INTERFACE === "en" ? "." : ",") }));

export function AdministrationBibliotheque({ online }: { online: boolean }) {
  const client = useQueryClient();
  const q = useQuery({ queryKey: CLE_BIBLIOTHEQUE_ADMIN, queryFn: bibliothequeAdminApi.fichiers });
  const choisir = useRef<HTMLInputElement | null>(null);
  const [dialogue, setDialogue] = useState<Dialogue | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [bilan, setBilan] = useState<string | null>(null);
  const importer = useMutation({
    mutationFn: (d: { nom: string; contenu: string }) => bibliothequeAdminApi.importer(d.nom, d.contenu),
    onSuccess: (r) => {
      setBilan(t("extensions.bibliotheque.importe", { n: String(r.ajoutes), fichier: r.fichier.nom }));
      void client.invalidateQueries({ queryKey: CLE_BIBLIOTHEQUE_ADMIN });
    },
    onError: () => setErreur(t("extensions.bibliotheque.erreur.import")),
  });

  const presenter = async (f: File) => {
    setErreur(null);
    setBilan(null);
    const nom = f.name.replace(/[\\/\u0000-\u001f]/g, "_").replace(/^\./, "_").slice(0, 80) || "bibliotheque.csv";
    try {
      const contenu = await enBase64(f);
      const essai = await bibliothequeAdminApi.essayer(nom, contenu);
      setDialogue({ genre: "essai", nom, taille: f.size, contenu, essai });
    } catch (e) {
      const r = refusFichier(e);
      if (r) setDialogue({ genre: "refus", nom, motif: r.motif, detail: r.detail });
      else setErreur(t("extensions.bibliotheque.erreur.lecture"));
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
  const total = q.data?.reduce((n, f) => n + f.elements, 0) ?? 0;

  return (
    <section className="extensions-bibliotheque" data-admin-bibliotheque>
      <h2>{t("extensions.bibliotheque.titre")}</h2>
      <p className="h7-muted">{t("extensions.bibliotheque.intro")}</p>
      <div className="extensions-admin-tete">
        <button type="button" className="button-secondary" disabled={!online || importer.isPending} onClick={() => choisir.current?.click()} data-admin-bibliotheque-importer>{t("extensions.bibliotheque.importer")}</button>
        <input ref={choisir} type="file" accept=".csv,text/csv,text/plain" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void presenter(f); }} data-admin-bibliotheque-fichier />
        {q.data && <span className="h7-muted extensions-admin-bilan" data-admin-bibliotheque-bilan>{t("extensions.bibliotheque.bilan", { n: String(total), f: String(q.data.length) })}</span>}
      </div>
      {q.isError && <p role="alert" className="form-error">{t("extensions.bibliotheque.erreur.lecture")}</p>}
      {erreur && <p role="alert" className="form-error" data-admin-bibliotheque-erreur>{erreur}</p>}
      {bilan && <p role="status" className="extensions-conforme" data-admin-bibliotheque-importe>✓ {bilan}</p>}
      {q.data && q.data.length > 0 && (
        <div className="extensions-table-cadre">
          <table className="extensions-table" data-admin-bibliotheque-fichiers>
            <thead>
              <tr>
                <th scope="col">{t("extensions.bibliotheque.col.fichier")}</th><th scope="col">{t("extensions.bibliotheque.col.importe")}</th><th scope="col">{t("extensions.bibliotheque.col.elements")}</th><th scope="col">{t("extensions.admin.col.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((f) => (
                <tr key={f.id} data-admin-bibliotheque-ligne={f.nom}>
                  <td><b>{f.nom}</b></td>
                  <td>{dateHeure(f.importeLe)}</td>
                  <td>{f.elements}</td>
                  <td><button type="button" className="button-secondary" disabled={!online} onClick={() => void telecharger(f.id, f.nom)} data-admin-bibliotheque-telecharger>{t("extensions.bibliotheque.telecharger")}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {dialogue && (
        <div className="extensions-voile">
          {dialogue.genre === "essai" && (
            <div role="dialog" aria-modal="true" aria-labelledby="bibliotheque-dialogue-titre" className="extensions-dialogue" data-admin-dialogue="bibliotheque">
              <h2 id="bibliotheque-dialogue-titre">{t("extensions.bibliotheque.essai.titre")}</h2>
              <p className="h7-muted">{t("extensions.bibliotheque.essai.fichier", { fichier: dialogue.nom, taille: ko(dialogue.taille), n: String(dialogue.essai.nouveaux.length + dialogue.essai.deja.length + dialogue.essai.refus.length + dialogue.essai.versions.length) })}</p>
              <p className="extensions-conforme" data-admin-bibliotheque-nouveaux={dialogue.essai.nouveaux.length}>✓ {t("extensions.bibliotheque.essai.bilan", { n: String(dialogue.essai.nouveaux.length), d: String(dialogue.essai.deja.length) })}</p>
              {dialogue.essai.nouveaux.length > 0 && (
                <div className="extensions-table-cadre">
                  <table className="extensions-table">
                    <thead>
                      <tr><th scope="col">{t("extensions.bibliotheque.col.element")}</th><th scope="col">{t("extensions.bibliotheque.col.genre")}</th><th scope="col">{t("extensions.admin.col.version")}</th><th scope="col">{t("extensions.bibliotheque.col.source")}</th></tr>
                    </thead>
                    <tbody>
                      {dialogue.essai.nouveaux.map((e) => (
                        <tr key={`${e.id}@${e.version}`} data-admin-bibliotheque-nouveau={e.id}><td>{e.nom}</td><td>{t(`planche.bibliotheque.genre.${e.genre}` as CleMessage)}</td><td>{e.version}</td><td>{e.source}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {(dialogue.essai.refus.length > 0 || dialogue.essai.versions.length > 0) && (
                <div className="extensions-refus" data-admin-bibliotheque-refus={dialogue.essai.refus.length + dialogue.essai.versions.length}>
                  <b>{t("extensions.bibliotheque.essai.refus", { n: String(dialogue.essai.refus.length + dialogue.essai.versions.length) })}</b>
                  <ul>
                    {dialogue.essai.refus.map((r) => <li key={`l${r.ligne}`}>{t("extensions.bibliotheque.essai.ligne", { ligne: String(r.ligne), motif: t(`extensions.bibliotheque.motif.${r.motif}` as CleMessage) })}</li>)}
                    {dialogue.essai.versions.map((v) => <li key={`v${v.id}@${v.version}`}>{t("extensions.bibliotheque.essai.version", { id: v.id, version: String(v.version) })}</li>)}
                  </ul>
                </div>
              )}
              <p className="h7-muted">{t("extensions.bibliotheque.essai.accord")}</p>
              <div className="extensions-actions">
                <button type="button" className="button-secondary" onClick={fermer} data-admin-annuler>{t("extensions.admin.annuler")}</button>
                <button type="button" className="button-primary" disabled={dialogue.essai.nouveaux.length === 0 || importer.isPending} onClick={() => { const d = dialogue; fermer(); importer.mutate({ nom: d.nom, contenu: d.contenu }); }} data-admin-bibliotheque-ajouter>
                  {t("extensions.bibliotheque.essai.ajouter", { n: String(dialogue.essai.nouveaux.length) })}
                </button>
              </div>
            </div>
          )}
          {dialogue.genre === "refus" && (
            <div role="alertdialog" aria-modal="true" aria-labelledby="bibliotheque-dialogue-titre" className="extensions-dialogue" data-admin-dialogue="bibliotheque-refus">
              <h2 id="bibliotheque-dialogue-titre">{t("extensions.bibliotheque.refus.titre")}</h2>
              <p className="h7-muted">{dialogue.nom}</p>
              <div className="extensions-refus" data-admin-bibliotheque-motif={dialogue.motif}>
                <b>{t(`extensions.bibliotheque.fichier.${["vide", "en-tete", "trop-de-lignes", "aucun-element"].includes(dialogue.motif) ? dialogue.motif : "illisible"}` as CleMessage)}</b>
                <br />
                <small translate="no">{dialogue.detail}</small>
              </div>
              <p className="h7-muted">{t("extensions.bibliotheque.refus.aide", { max: String(BORNES_BIBLIOTHEQUE.lignes) })}</p>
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
