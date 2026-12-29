import { inWords, type Standing } from "@/lib/membership";
import { pesos } from "@/lib/money";
import { toneOf } from "./tone";

/** "Vence en 3 días, debe RD$500" */
export const StandingWords = ({ standing, balance = 0 }: { standing: Standing; balance?: number }) => (
  <span className="standing number" data-tone={toneOf(standing.state)}>
    {inWords(standing)}
    {balance < 0 && (
      <>
        , <span className="owes">debe {pesos(-balance)}</span>
      </>
    )}
    {balance > 0 && (
      <>
        , <span className="fund">{pesos(balance)} en su fondo</span>
      </>
    )}
  </span>
);
