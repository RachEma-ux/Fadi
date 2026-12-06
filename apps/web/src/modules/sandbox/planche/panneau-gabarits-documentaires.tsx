import { useState } from "react";
import { GABARITS_DOCUMENTAIRES, estIdGabaritDocumentaire, etatsGabaritDocumentaire, fenetrePourRole,
  type CompositionFeuille, type Feuille, type IdGabaritDocumentaire, type RoleDocumentaire } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

const TITRES = {
  pc2: "PC2", pc3: "PC3", pc5: "PC5", modificatif: "planche.d7.modificatif",
  cloisonnement: "planche.d7.cloisonnement", reservations: "planche.d7.reservations",
  metre: "planche.d7.metre", site: "planche.d7.site", ensoleillement: "planche.d7.ensoleillement",
} as const;
const ROLES = {
  implantation: "planche.d7.implantation", coupe: "planche.d7.coupe", comparatif: "planche.d7.comparatif",
  cloisonnement: "planche.d7.cloisonnement", reservations: "planche.d7.reservations",
  metre: "planche.d7.metre", site: "planche.d7.site", ensoleillement: "planche.d7.ensoleillement",
} as const;
const nomModele = (id: IdGabaritDocumentaire) => {
  const n = TITRES[id];
  return n.startsWith("planche.") ? t(n as Exclude<typeof n, "PC2" | "PC3" | "PC5">) : n;
};
const nomRole = (id: RoleDocumentaire) => id in ROLES ? t(ROLES[id as keyof typeof ROLES])
  : t("planche.d7.facade", { n: id.slice(-1) });

export function PanneauGabaritsDocumentaires({ feuille, composition, lecture, creer, lier, choisir }: {
  feuille: Feuille | null; composition: CompositionFeuille | null; lecture: boolean;
  creer: (id: IdGabaritDocumentaire, nom: string, echelle: number) => void;
  lier: (role: RoleDocumentaire, id: string | null) => void; choisir: (id: string) => void;
}) {
  const [type, setType] = useState<IdGabaritDocumentaire>("pc2");
  const [echelle, setEchelle] = useState("100");
  const g = feuille?.gabaritDocumentaire;
  return <details data-planche-gabarit>
    <summary>{t("planche.d7.titre")}</summary>
    {!lecture && <fieldset>
      <legend>{t("planche.d7.creer")}</legend>
      <label>{t("planche.d7.modele")} <select value={type} onChange={e => {
        if (estIdGabaritDocumentaire(e.currentTarget.value)) setType(e.currentTarget.value);
      }}>{(Object.keys(GABARITS_DOCUMENTAIRES) as IdGabaritDocumentaire[]).map(id => <option key={id} value={id}>{nomModele(id)}</option>)}</select></label>
      <label>{t("planche.feuilles.echelle")} <select value={echelle} onChange={e => setEchelle(e.currentTarget.value)}>
        {[20, 50, 100, 200, 500, 1000].map(x => <option key={x} value={x}>1:{x}</option>)}</select></label>
      {type === "modificatif" && <p>{t("planche.d7.modificatif-meme-feuille")}</p>}
      <button type="button" disabled={type === "modificatif" && (!feuille || feuille.gabaritDocumentaire?.type === "modificatif")}
        onClick={() => creer(type, nomModele(type), Number(echelle))}>{t("planche.d7.brouillon")}</button>
    </fieldset>}
    {g && feuille && <fieldset>
      <legend>{nomModele(g.type)} · 1:{g.echelle}</legend>
      <p>{feuille.cartouche.projet || t("planche.d7.sans-projet")} · {feuille.indice || t("planche.d7.non-emis")}</p>
      <p>{t("planche.d7.non-attestation")}</p>
      {etatsGabaritDocumentaire(feuille, composition?.fenetres ?? []).map(({ role, fenetre, etat }) => {
        const candidats = feuille.fenetres.filter(w => w.echelle === g.echelle && fenetrePourRole(role, w));
        return <div key={role} data-gabarit-role={role} data-etat={etat}>
          <label>{nomRole(role)} <select disabled={lecture} value={fenetre ?? ""} onChange={e => lier(role, e.currentTarget.value || null)}>
            <option value="">{t("planche.d7.a-lier")}</option>
            {fenetre && !candidats.some(w => w.id === fenetre) && <option value={fenetre}>{fenetre} · {t("planche.d7.perimee")}</option>}
            {candidats.map(w => <option key={w.id} value={w.id}>{composition?.fenetres.find(x => x.id === w.id)?.titre || w.id} ({w.id})</option>)}
          </select></label>
          <span> {role === "site" && composition?.fenetres.find(x => x.id === fenetre)?.versionsSite?.length
            ? t("planche.d7.verification-serveur") : t(`planche.d7.${etat}`)}</span>
          {!lecture && fenetre && etat === "perimee" && feuille.fenetres.some(w => w.id === fenetre) &&
            <button type="button" onClick={() => choisir(fenetre)}>{t("planche.d7.actualiser")}</button>}
          {!lecture && role === "site" && fenetre && candidats.some(x => x.id === fenetre) &&
            <button type="button" onClick={() => lier("site", fenetre)}>{t("planche.d7.relier-source")}</button>}
        </div>;
      })}
    </fieldset>}
  </details>;
}
