import { inWords, type Standing } from "@/lib/membership";
import { pesos } from "@/lib/money";
import { toneOf } from "./tone";

/** "Vence en 3 días, debe RD$500" */
export const StandingWords = ({ standing, owed = 0 }: { standing: Standing; owed?: number }) => (
  <span className="standing number" data-tone={toneOf(standing.state)}>
    {inWords(standing)}
    {owed > 0 && (
      <>
        , <span className="owes">debe {pesos(owed)}</span>
      </>
    )}
  </span>
);
