/**
 * Section « Nuanciers de la Planche » de l'onglet Administration (famille F12, lot 3, validation 98 du 4.12.2026 ;
 * maquette `analyses/familles/F12-Matieres/maquettes/f12-lot3d-administration.png`). Même marche que la bibliothèque de
 * matières : un fichier CSV sourcé est d'abord jugé par le serveur sans rien écrire (mêmes règles que la Planche) ; rien
 * n'est ajouté avant l'accord de l'administrateur. Les fichiers restent archivés tels quels et se téléchargent. Aucun
 * nuancier n'est fourni par Fadi : RAL et NCS sont sous licence, l'administrateur charge le fichier dont il a les droits.
 */
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BORNES_NUANCIERS } from "@parcours/sandbox-planche-model";
import { bibliothequeAdminApi, enBase64, nuanciersAdminApi, refusFichier, type EssaiNuancier } from "../../lib/bibliotheque-admin";
import { LANGUE_INTERFACE, t, type CleMessage } from "../../modules/sandbox/messages";

export const CLE_NUANCIERS_ADMIN = ["nuanciers-admin"] as const;

type Dialogue =
  | { readonly genre: "essai"; readonly nom: string; readonly taille: number; readonly contenu: string; readonly essai: EssaiNuancier }
  | { readonly genre: "refus"; readonly nom: string; readonly motif: string; readonly detail: string };

const dateHeure = (iso: string): string => new Date(iso).toLocaleString(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-CH", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const ko = (octets: number): string => (octets < 1024 ? t("extensions.fichier.taille.octets", { n: String(octets) }) : t("extensions.fichier.taille.ko", { n: String(Math.round(octets / 102.4) / 10).replace(".", LANGUE_INTERFACE === "en" ? "." : ",") }));

export function AdministrationNuanciers({ online }: { online: boolean }) {
  const client = useQueryClient();
  const q = useQuery({ queryKey: CLE_NUANCIERS_ADMIN, queryFn: nuanciersAdminApi.fichiers });
  const choisir = useRef<HTMLInputElement | null>(null);
  const [dialogue, setDialogue] = useState<Dialogue | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [bilan, setBilan] = useState<string | null>(null);
  const importer = useMutation({
    mutationFn: (d: { nom: string; contenu: string }) => nuanciersAdminApi.importer(d.nom, d.contenu),
    onSuccess: (r) => {
      setBilan(t("extensions.nuanciers.importe", { n: String(r.ajoutees), fichier: r.fichier.nom }));
      void client.invalidateQueries({ queryKey: CLE_NUANCIERS_ADMIN });
    },
    onError: () => setErreur(t("extensions.nuanciers.erreur.import")),
  });

  const presenter = async (f: File) => {
    setErreur(null);
    setBilan(null);
    const nom = f.name.replace(/[\\/\u0000-\u001f]/g, "_").replace(/^\./, "_").slice(0, 80) || "nuancier.csv";
    try {
      const contenu = await enBase64(f);
      const essai = await nuanciersAdminApi.essayer(nom, contenu);
      setDialogue({ genre: "essai", nom, taille: f.size, contenu, essai });
    } catch (e) {
      const r = refusFichier(e);
      if (r) setDialogue({ genre: "refus", nom, motif: r.motif, detail: r.detail });
      else setErreur(t("extensions.nuanciers.erreur.lecture"));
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
  const total = q.data?.reduce((n, f) => n + f.teintes, 0) ?? 0;
  const nuanciers = new Set(q.data?.flatMap((f) => f.nuanciers) ?? []).size;

  return (
    <section className="extensions-bibliotheque extensions-nuanciers" data-admin-nuanciers>
      <h2>{t("extensions.nuanciers.titre")}</h2>
      <p className="h7-muted">{t("extensions.nuanciers.intro")}</p>
      <div className="extensions-admin-tete">
        <button type="button" className="button-secondary" disabled={!online || importer.isPending} onClick={() => choisir.current?.click()} data-admin-nuanciers-importer>{t("extensions.nuanciers.importer")}</button>
        <input ref={choisir} type="file" accept=".csv,text/csv,text/plain" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void presenter(f); }} data-admin-nuanciers-fichier />
        {q.data && <span className="h7-muted extensions-admin-bilan" data-admin-nuanciers-bilan>{t("extensions.nuanciers.bilan", { n: String(total), k: String(nuanciers), f: String(q.data.length) })}</span>}
      </div>
      {q.isError && <p role="alert" className="form-error">{t("extensions.nuanciers.erreur.lecture")}</p>}
      {erreur && <p role="alert" className="form-error" data-admin-nuanciers-erreur>{erreur}</p>}
      {bilan && <p role="status" className="extensions-conforme" data-admin-nuanciers-importe>✓ {bilan}</p>}
      {q.data && q.data.length > 0 && (
        <div className="extensions-table-cadre">
          <table className="extensions-table" data-admin-nuanciers-fichiers>
            <thead>
              <tr>
                <th scope="col">{t("extensions.nuanciers.col.fichier")}</th><th scope="col">{t("extensions.nuanciers.col.importe")}</th><th scope="col">{t("extensions.nuanciers.col.nuanciers")}</th><th scope="col">{t("extensions.nuanciers.col.teintes")}</th><th scope="col">{t("extensions.admin.col.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((f) => (
                <tr key={f.id} data-admin-nuanciers-ligne={f.nom}>
                  <td><b>{f.nom}</b></td>
                  <td>{dateHeure(f.importeLe)}</td>
                  <td>{f.nuanciers.join(", ")}</td>
                  <td>{f.teintes}</td>
                  <td><button type="button" className="button-secondary" disabled={!online} onClick={() => void telecharger(f.id, f.nom)} data-admin-nuanciers-telecharger>{t("extensions.nuanciers.telecharger")}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {dialogue && (
        <div className="extensions-voile">
          {dialogue.genre === "essai" && (
            <div role="dialog" aria-modal="true" aria-labelledby="nuanciers-dialogue-titre" className="extensions-dialogue" data-admin-dialogue="nuanciers">
              <h2 id="nuanciers-dialogue-titre">{t("extensions.nuanciers.essai.titre")}</h2>
              <p className="h7-muted">{t("extensions.nuanciers.essai.fichier", { fichier: dialogue.nom, taille: ko(dialogue.taille), n: String(dialogue.essai.nouvelles.length + dialogue.essai.deja.length + dialogue.essai.refus.length + dialogue.essai.versions.length) })}</p>
              <p className="extensions-conforme" data-admin-nuanciers-nouveaux={dialogue.essai.nouvelles.length}>✓ {t("extensions.nuanciers.essai.bilan", { n: String(dialogue.essai.nouvelles.length), d: String(dialogue.essai.deja.length) })}</p>
              {dialogue.essai.nouvelles.length > 0 && (
                <div className="extensions-table-cadre">
                  <table className="extensions-table">
                    <thead>
                      <tr><th scope="col">{t("extensions.nuanciers.col.nuancier")}</th><th scope="col">{t("extensions.nuanciers.col.code")}</th><th scope="col">{t("extensions.nuanciers.col.nom")}</th><th scope="col">{t("extensions.nuanciers.col.couleur")}</th><th scope="col">{t("extensions.admin.col.version")}</th><th scope="col">{t("extensions.nuanciers.col.source")}</th></tr>
                    </thead>
                    <tbody>
                      {dialogue.essai.nouvelles.map((e) => (
                        <tr key={`${e.nuancier}/${e.code}@${e.version}`} data-admin-nuanciers-nouveau={e.code}><td>{e.nuancier}</td><td>{e.code}</td><td>{e.nom}</td><td><span style={{ display: "inline-block", width: 14, height: 14, borderRadius: 3, verticalAlign: -2, border: "1px solid rgba(0, 0, 0, 0.25)", background: e.couleur }} aria-hidden="true" /> <code>{e.couleur}</code></td><td>{e.version}</td><td>{e.source}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {(dialogue.essai.refus.length > 0 || dialogue.essai.versions.length > 0) && (
                <div className="extensions-refus" data-admin-nuanciers-refus={dialogue.essai.refus.length + dialogue.essai.versions.length}>
                  <b>{t("extensions.nuanciers.essai.refus", { n: String(dialogue.essai.refus.length + dialogue.essai.versions.length) })}</b>
                  <ul>
                    {dialogue.essai.refus.map((r) => <li key={`l${r.ligne}`}>{t("extensions.nuanciers.essai.ligne", { ligne: String(r.ligne), motif: t(`extensions.nuanciers.motif.${r.motif}` as CleMessage) })}</li>)}
                    {dialogue.essai.versions.map((v) => <li key={`v${v.nuancier}/${v.code}@${v.version}`}>{t("extensions.nuanciers.essai.version", { id: `${v.nuancier} ${v.code}`, version: String(v.version) })}</li>)}
                  </ul>
                </div>
              )}
              <p className="h7-muted">{t("extensions.nuanciers.essai.accord")}</p>
              <div className="extensions-actions">
                <button type="button" className="button-secondary" onClick={fermer} data-admin-annuler>{t("extensions.admin.annuler")}</button>
                <button type="button" className="button-primary" disabled={dialogue.essai.nouvelles.length === 0 || importer.isPending} onClick={() => { const d = dialogue; fermer(); importer.mutate({ nom: d.nom, contenu: d.contenu }); }} data-admin-nuanciers-ajouter>
                  {t("extensions.nuanciers.essai.ajouter", { n: String(dialogue.essai.nouvelles.length) })}
                </button>
              </div>
            </div>
          )}
          {dialogue.genre === "refus" && (
            <div role="alertdialog" aria-modal="true" aria-labelledby="nuanciers-dialogue-titre" className="extensions-dialogue" data-admin-dialogue="nuanciers-refus">
              <h2 id="nuanciers-dialogue-titre">{t("extensions.nuanciers.refus.titre")}</h2>
              <p className="h7-muted">{dialogue.nom}</p>
              <div className="extensions-refus" data-admin-nuanciers-motif={dialogue.motif}>
                <b>{t(`extensions.nuanciers.fichier.${["vide", "en-tete", "trop-de-lignes", "aucune-teinte"].includes(dialogue.motif) ? dialogue.motif : "illisible"}` as CleMessage)}</b>
                <br />
                <small translate="no">{dialogue.detail}</small>
              </div>
              <p className="h7-muted">{t("extensions.nuanciers.refus.aide", { max: String(BORNES_NUANCIERS.lignes) })}</p>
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
