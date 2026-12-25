import { useEffect, useRef, useState } from "react";
import { etatsGabaritDocumentaire, sha256Hex, visibleRevisionTravaux, type ComparaisonRevision, type Modele, type NuageRevision, type CompositionFeuille, type FiltreRevisionTravaux } from "@parcours/sandbox-planche-model";
import { t, type CleMessage } from "../messages";
import { empreinteDessin } from "./empreinte-dessin";
import { adresseCourante, adresseEdition, adresseOrganisationsEdition, baseEditions, lirePlancheServeur, requeteEdition, type EditionFeuilleServeur } from "./planches-client";

type SuffixeEdition<T> = T extends `planche.editions.${infer C}` ? C : never;
const msg = (cle: SuffixeEdition<CleMessage>, params?: Record<string, string>) => t(`planche.editions.${cle}`, params);
type Comparaison = { comparaison: ComparaisonRevision; indiceAvant: string; indiceApres: string;
  largeur: number; hauteur: number; nuages: NuageRevision[] };

export function PanneauEditionsFeuilles({ planche, feuille, indice, modele, lecture, composition }: {
  planche: string; feuille: string; indice: string; modele: Modele; lecture: boolean; composition: CompositionFeuille | null;
}) {
  const base = baseEditions(planche, feuille);
  const courant = modele.annotations?.feuilles?.[feuille];
  const [travaux, setTravaux] = useState<FiltreRevisionTravaux | "">("");
  const [ouvert, setOuvert] = useState(false);
  const [editions, setEditions] = useState<EditionFeuilleServeur[]>([]);
  const [organisations, setOrganisations] = useState<{ id: string; nom: string }[]>([]);
  const [organisation, setOrganisation] = useState("");
  // Indication d’édition disponible ; seule la transaction serveur contrôle l’indice et la portée destinataire.
  const baseModificativePossible = courant?.gabaritDocumentaire?.type === "modificatif" && editions.some(x => !x.revoqueLe && x.indice !== indice.trim());
  const gabaritIncomplet = !!courant && etatsGabaritDocumentaire(courant, composition?.fenetres.map(w => courant.gabaritDocumentaire?.liens.site === w.id && w.versionsSite?.length
      ? { ...w, roleDocumentaireVerifie: "site" as const } : w) ?? [],
    baseModificativePossible ? new Set(["comparatif"]) : undefined).some(r => r.etat !== "prete");
  const [confirmer, setConfirmer] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState("");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [comparaison, setComparaison] = useState<Comparaison | null>(null);
  const actif = useRef(true);
  const d = useRef({ modele, indice });
  d.current = { modele, indice };
  useEffect(() => { actif.current = true; return () => { actif.current = false; }; }, []);
  useEffect(() => {
    if (!ouvert) return;
    const ctrl = new AbortController();
    void Promise.all([requeteEdition(base + "/editions", { signal: ctrl.signal }), requeteEdition(adresseOrganisationsEdition, { signal: ctrl.signal })]).then(async ([e, o]) => {
      if (!e.ok || !o.ok) throw new Error();
      const es = (await e.json() as { editions: EditionFeuilleServeur[] }).editions;
      const orgs = (await o.json() as { organisations: { id: string; nom: string }[] }).organisations;
      if (!ctrl.signal.aborted) { setEditions(es); setOrganisations(orgs); }
    }).catch(() => { if (!ctrl.signal.aborted) setMessage(msg("indisponible")); });
    return () => ctrl.abort();
  }, [base, ouvert]);

  const emettre = async () => {
    if (occupe || lecture || !confirmer || gabaritIncomplet) return;
    setOccupe(true);
    setConfirmer(false);
    setMessage("");
    const local = d.current;
    const indiceEmis = local.indice.trim().normalize("NFC");
    try {
      const s = await lirePlancheServeur(planche);
      const empreinte = await empreinteDessin(local.modele);
      if (!s || s.modele.annotations?.feuilles?.[feuille]?.indice.trim().normalize("NFC") !== indiceEmis ||
          empreinte !== await empreinteDessin(s.modele) || d.current.modele !== local.modele) {
        if (actif.current) setMessage(msg("brouillon"));
        return;
      }
      if (!actif.current) return;
      // La même version et la même portée redonnent la même tentative sur un autre appareil.
      const tentative = sha256Hex(JSON.stringify([planche, feuille, indiceEmis, organisation, s.version, empreinte]));
      if (!actif.current) return;
      const r = await requeteEdition(base + "/editions", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ indice: indiceEmis, version: s.version, tentative, organisation: organisation || null }) });
      if (!actif.current) return;
      if (r.status === 422) {
        const e = (await r.clone().json().catch(() => null))?.error;
        if (e === "gabarit_incomplet") { setMessage(t("planche.d7.incomplet")); return; }
        if (e === "pv_source_indisponible") { setMessage(t("planche.d8.pv-refus")); return; }
      }
      if (r.status === 409) { setMessage(msg("collision")); return; }
      if (!r.ok) throw new Error();
      const edition = await r.json() as EditionFeuilleServeur;
      if (!actif.current) return;
      setEditions((xs) => xs.some((x) => x.jeton === edition.jeton) ? xs : [edition, ...xs]);
      setMessage(msg("emise"));
    } catch { if (actif.current) setMessage(msg("indisponible")); }
    finally { if (actif.current) setOccupe(false); }
  };

  const comparer = async () => {
    setComparaison(null);
    if (!a || !b || a === b) return;
    try {
      const r = await requeteEdition(base + "/comparaison?" + new URLSearchParams({ a, b }));
      if (!r.ok) throw new Error();
      const c = await r.json() as Comparaison;
      if (actif.current) setComparaison(c);
    } catch { if (actif.current) setMessage(msg("indisponible")); }
  };

  const revoquer = async (e: EditionFeuilleServeur) => {
    if (lecture || !window.confirm(msg("confirmer-revocation"))) return;
    try {
      const r = await requeteEdition(adresseEdition(e.jeton) + "/revoquer", { method: "POST" });
      if (!r.ok) throw new Error();
      if (actif.current) { setEditions((xs) => xs.map((x) => x.jeton === e.jeton ? { ...x, revoqueLe: new Date().toISOString() } : x)); setComparaison(null); }
    } catch { if (actif.current) setMessage(msg("indisponible")); }
  };

  const actives = editions.filter((e) => !e.revoqueLe);
  return <details onToggle={(e) => setOuvert(e.currentTarget.open)} data-planche-editions>
    <summary>{msg("titre")}</summary>
    {ouvert && <>
      <p>{indice.trim() ? msg("brouillon-indice", { indice }) : msg("introduire-indice")}</p>
      {!lecture && <div>
        {gabaritIncomplet && <p role="status">{t("planche.d7.incomplet")}</p>}
        <label>{msg("partage")} <select value={organisation} disabled={occupe} onChange={(e) => { setOrganisation(e.target.value); setConfirmer(false); }}>
          <option value="">{msg("moi")}</option>
          {organisations.map((o) => <option value={o.id} key={o.id} translate="no">{o.nom}</option>)}
        </select></label>
        {!confirmer ? <button type="button" disabled={!indice.trim() || occupe || gabaritIncomplet} onClick={() => setConfirmer(true)}>{msg("emettre")}</button> :
          <div role="group" aria-label={msg("confirmer")}>
            <p>{msg("avertissement")}</p>
            <button type="button" onClick={() => void emettre()}>{msg("confirmer")}</button>
            <button type="button" onClick={() => setConfirmer(false)}>{msg("annuler")}</button>
          </div>}
      </div>}
      <p role="status">{message}</p>
      {composition && <div>
        <label>{msg("travaux")} <select value={travaux} onChange={(e) => {
          const v = e.target.value;
          setTravaux(v === "existant" || v === "demoli" || v === "construit" ? v : "");
        }}>
          <option value="">—</option>
          <option value="existant">{msg("existant")}</option>
          <option value="demoli">{msg("demoli")}</option>
          <option value="construit">{msg("construit")}</option>
        </select></label>
        {travaux && <svg viewBox={`0 0 ${composition.largeur} ${composition.hauteur}`} role="img"
          aria-label={msg(travaux)} style={{ width: "100%", background: "#fff" }}>
          {composition.primitives.flatMap((p, i) => {
            if ((p.genre !== "trait" && p.genre !== "poche") || p.calque === "habillage" || (p.genre === "trait" && p.classe === "cote")) return [];
            if (!visibleRevisionTravaux(p.statut, travaux)) return [];
            if (p.genre === "poche") return [<path key={i} d={p.boucles.filter((b) => b.length).map((b) =>
              "M" + b.map(({ x, y }) => x + "," + y).join("L") + "Z").join("")} fill="#ddd" fillRule="evenodd" />];
            const couleur = p.statut === "a-demolir" ? "#ad2424" : p.statut === "projete" ? "#156347" : "#171717";
            return [<line key={i} x1={p.a.x} y1={p.a.y} x2={p.b.x} y2={p.b.y}
              stroke={couleur} strokeDasharray={p.statut === "a-demolir" ? "2 1" : p.tirets?.join(" ")} strokeWidth={p.epaisseur} />];
          })}
        </svg>}
      </div>}

      <ul>{editions.map((e) => <li key={e.jeton}>
        {e.revoqueLe ? <>{e.indice} · {msg("revoquee")}</> :
          <><a href={"/feuille-emise/" + e.jeton} target="_blank" rel="noreferrer">{e.indice} · {msg("lien-fige")}</a>{" · "}
          <a href={adresseCourante(e.courant) + "/qr"} target="_blank" rel="noreferrer">{msg("qr")}</a>{" "}
          {!lecture && <button type="button" onClick={() => void revoquer(e)}>{msg("revoquer")}</button>}</>}
      </li>)}</ul>
      {actives.length > 1 && <fieldset>
        <legend>{msg("comparer")}</legend>
        <label>{msg("avant")} <select value={a} onChange={(e) => { setA(e.target.value); setComparaison(null); }}><option value="">—</option>{actives.map((e) => <option value={e.jeton} key={e.jeton}>{e.indice}</option>)}</select></label>
        <label>{msg("apres")} <select value={b} onChange={(e) => { setB(e.target.value); setComparaison(null); }}><option value="">—</option>{actives.map((e) => <option value={e.jeton} key={e.jeton}>{e.indice}</option>)}</select></label>
        <button type="button" disabled={!a || !b || a === b} onClick={() => void comparer()}>{msg("comparer")}</button>
        {comparaison && (comparaison.comparaison.genre !== "compare" ? <p role="status">{msg("incomparable")}</p> :
          <div><p role="status">{msg("ecarts", { n: String(comparaison.comparaison.ecarts.length) })}</p>
            <svg viewBox={`0 0 ${comparaison.largeur} ${comparaison.hauteur}`} role="img" aria-label={msg("ecarts-carte")} style={{ width: "100%", background: "#fff" }}>
              {comparaison.nuages.map((n) => <rect key={n.id} x={n.cadre[0]} y={n.cadre[1]} width={n.cadre[2] - n.cadre[0]} height={n.cadre[3] - n.cadre[1]}
                fill="none" stroke={n.genre === "suppression" ? "#ad2424" : n.genre === "ajout" ? "#156347" : "#1c4ca3"} strokeWidth="1">
                <title>{n.indice + " · " + msg(n.genre)}</title>
              </rect>)}
            </svg>
          </div>)}
      </fieldset>}
    </>}
  </details>;
}
