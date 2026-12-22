/**
 * Section « Liens de présentation de provenance non évaluée » de l'onglet Administration (P.118 bis, arbitrage du
 * coordinateur sur la revue B). Une publication antérieure au rattachement des liens à leur Planche, que la migration n'a
 * pu rattacher sans ambiguïté, n'est jamais révoquée d'office : elle est listée ici, et l'administrateur la révoque à la
 * main, après confirmation (la révocation est définitive et journalisée).
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { presentationsAdminApi } from "../../lib/presentations-admin";
import { LANGUE_INTERFACE, t } from "../../modules/sandbox/messages";

export const CLE_PRESENTATIONS_ADMIN = ["presentations-admin", "provenance"] as const;

const date = (iso: string): string => new Date(iso).toLocaleString(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-CH", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function AdministrationPresentations({ online }: { online: boolean }) {
  const client = useQueryClient();
  const q = useQuery({ queryKey: CLE_PRESENTATIONS_ADMIN, queryFn: presentationsAdminApi.provenanceNonEvaluee });
  const liste = q.data?.presentations;
  const [aConfirmer, setAConfirmer] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const revoquer = useMutation({
    mutationFn: (jeton: string) => presentationsAdminApi.revoquer(jeton),
    onSuccess: () => {
      setAConfirmer(null);
      void client.invalidateQueries({ queryKey: CLE_PRESENTATIONS_ADMIN });
    },
    onError: () => setErreur(t("extensions.presentations.erreur.revoquer")),
  });

  return (
    <section className="extensions-bibliotheque" data-admin-presentations>
      <h2>{t("extensions.presentations.titre")}</h2>
      <p className="h7-muted">{t("extensions.presentations.intro")}</p>
      {q.isError && <p role="alert" className="form-error">{t("extensions.presentations.erreur.lecture")}</p>}
      {erreur && <p role="alert" className="form-error" data-admin-presentations-erreur>{erreur}</p>}
      {liste && liste.length === 0 && <p className="h7-muted" data-admin-presentations-vide>{t("extensions.presentations.vide")}</p>}
      {/* Revue de B : la liste est bornée ; au-delà, elle le dit au lieu de paraître complète. */}
      {q.data?.tronquee && <p role="status" className="h7-muted" data-admin-presentations-tronquee>{t("extensions.presentations.tronquee", { n: String(q.data.limite) })}</p>}
      {liste && liste.length > 0 && (
        <div className="extensions-table-cadre">
          <table className="extensions-table" data-admin-presentations-liste={liste.length}>
            <thead>
              <tr>
                <th scope="col">{t("extensions.presentations.col.titre")}</th><th scope="col">{t("extensions.presentations.col.compte")}</th>
                <th scope="col">{t("extensions.presentations.col.publiee")}</th><th scope="col">{t("extensions.presentations.col.echeance")}</th>
                <th scope="col">{t("extensions.presentations.col.action")}</th>
              </tr>
            </thead>
            <tbody>
              {liste.map((p) => (
                <tr key={p.jeton} data-admin-presentations-ligne={p.nom}>
                  <td translate="no"><b>{p.nom}</b></td>
                  <td translate="no">{p.compte.nom ? `${p.compte.nom} · ${p.compte.adresse}` : p.compte.adresse}</td>
                  <td>{date(p.creeLe)}</td>
                  <td>{p.echeance ?? t("extensions.presentations.sans-echeance")}</td>
                  <td>
                    {aConfirmer === p.jeton ? (
                      <span className="extensions-actions">
                        <button type="button" className="button-secondary" onClick={() => setAConfirmer(null)} data-admin-annuler>{t("extensions.admin.annuler")}</button>
                        <button type="button" className="button-primary" disabled={!online || revoquer.isPending} onClick={() => { setErreur(null); revoquer.mutate(p.jeton); }} data-admin-presentations-confirmer>{t("extensions.presentations.confirmer")}</button>
                      </span>
                    ) : (
                      <button type="button" className="button-secondary" disabled={!online} onClick={() => setAConfirmer(p.jeton)} data-admin-presentations-revoquer>{t("extensions.presentations.revoquer")}</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
