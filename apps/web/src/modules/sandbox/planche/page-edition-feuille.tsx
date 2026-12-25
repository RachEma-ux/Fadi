import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { LOCALE } from "../../../lib/i18n";
import { t, type CleMessage } from "../messages";
import { adresseCourante, adresseEdition, requeteEdition, type EditionFeuilleServeur } from "./planches-client";
import "../presentation/page-presentation.css";

type SuffixeEdition<T> = T extends `planche.editions.${infer C}` ? C : never;
const msg = (cle: SuffixeEdition<CleMessage>, params?: Record<string, string>) => t(`planche.editions.${cle}`, params);
interface Visa { auteur: string; decision: "vise" | "a-revoir"; note: string; date: string }
type Etat = { genre: "charge" | "connexion" | "indisponible" } | { genre: "pret"; fiche: EditionFeuilleServeur; visas: Visa[] };

export function PageEditionFeuille({ courant = false }: { courant?: boolean }) {
  const { jeton = "" } = useParams();
  return <EditionProtegee key={String(courant) + ":" + jeton} jeton={jeton} courant={courant} />;
}

function EditionProtegee({ jeton, courant }: { jeton: string; courant: boolean }) {
  const [etat, setEtat] = useState<Etat>({ genre: "charge" });
  const [cycle, setCycle] = useState(0);
  const [decision, setDecision] = useState<Visa["decision"]>("vise");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [occupe, setOccupe] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    const options: RequestInit = { signal: ctrl.signal, cache: "no-store", credentials: "same-origin" };
    const decode = async (r: Response) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    };
    void (async () => {
      const cible = courant ? (await decode(await requeteEdition(adresseCourante(jeton), options)) as { jeton: string }).jeton : jeton;
      const base = adresseEdition(cible);
      const [fiche, v] = await Promise.all([requeteEdition(base + "/fiche", options).then(decode), requeteEdition(base + "/visas", options).then(decode)]);
      if (!ctrl.signal.aborted) setEtat({ genre: "pret", fiche: fiche as EditionFeuilleServeur, visas: (v as { visas: Visa[] }).visas });
    })().catch((e: unknown) => {
      if (!ctrl.signal.aborted) setEtat({ genre: e instanceof Error && e.message === "401" ? "connexion" : "indisponible" });
    });
    return () => ctrl.abort();
  }, [jeton, courant, cycle]);

  const destination = (courant ? "/feuille-en-vigueur/" : "/feuille-emise/") + encodeURIComponent(jeton);
  if (etat.genre !== "pret") return <main className="presentation-page">
    <h1>{msg("consultation")}</h1>
    <p role="status">{msg(etat.genre)}</p>
    {etat.genre === "connexion" && <Link className="presentation-page-bouton" to={"/connexion?returnTo=" + encodeURIComponent(destination)}>{msg("se-connecter")}</Link>}
  </main>;
  const { fiche, visas } = etat;
  const adresserVisa = async () => {
    if (occupe) return;
    setOccupe(true);
    setMessage("");
    try {
      const r = await requeteEdition(adresseEdition(fiche.jeton) + "/visas", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, note }) });
      if (r.status === 409) { setMessage(msg("visa-existe")); return; }
      if (!r.ok) { setEtat({ genre: r.status === 401 ? "connexion" : "indisponible" }); return; }
      setMessage(msg("visa-enregistre"));
      setNote("");
      setCycle((n) => n + 1);
    } catch { setMessage(msg("indisponible")); }
    finally { setOccupe(false); }
  };
  return <main className="presentation-page" data-edition-feuille={fiche.indice}>
    <h1 translate="no">{fiche.nom}</h1>
    <p>{msg((courant ? "indice-actuel" : "brouillon-indice"), { indice: fiche.indice })}</p>
    <a className="presentation-page-bouton" href={adresseEdition(fiche.jeton) + "/pdf"} target="_blank" rel="noreferrer">{msg("pdf")}</a>
    <section aria-label={msg("visa")}>
      <h2>{msg("visa")}</h2>
      <ul>{visas.map((v) => <li key={v.auteur}>{msg(v.decision)} · <time dateTime={v.date}>{new Date(v.date).toLocaleDateString(LOCALE)}</time>{v.note ? " · " + v.note : ""}</li>)}</ul>
      <form onSubmit={(e) => { e.preventDefault(); void adresserVisa(); }}>
        <label>{msg("decision")} <select value={decision} onChange={(e) => setDecision(e.target.value === "a-revoir" ? "a-revoir" : "vise")}>
          <option value="vise">{msg("vise")}</option><option value="a-revoir">{msg("a-revoir")}</option>
        </select></label>
        <label>{msg("note")} <textarea value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></label>
        <button type="submit" disabled={occupe}>{msg("envoyer-visa")}</button>
      </form>
      <p role="status">{message}</p>
    </section>
  </main>;
}
