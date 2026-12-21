import { useId } from "react";
import { qualification as m } from "./messages";
import "./qualification.css";

interface Props {
  retenue: boolean;
  onRetenir?: () => void;
  motif?: string;
}

export function BoutonRetenir({ retenue, onRetenir, motif }: Props) {
  const id = useId();
  const refus = retenue ? undefined : motif?.trim() || (!onRetenir ? m.indisponible : undefined);
  return <span className="gd-qualification-retenir">
    <button type="button" aria-pressed={retenue} disabled={retenue || !!refus}
      aria-describedby={refus ? id : undefined} onClick={onRetenir}>
      {retenue ? m.retenue : m.retenir}
    </button>
    {refus && <small id={id}>{refus}</small>}
  </span>;
}
