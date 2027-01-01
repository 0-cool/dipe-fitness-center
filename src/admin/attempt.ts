import { unstable_rethrow } from "next/navigation";
import { Rule } from "@/server/gym/rule";

export type Failed = { error: string };

/**
 * Runs something asked for with a button, and says what went wrong in words. On
 * the server it turns rules into messages. In the browser it does the same with
 * a lost connection, so whatever was on the screen is still there to try again.
 */
export async function attempt<T>(work: () => Promise<T>): Promise<T | Failed> {
  try {
    return await work();
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof Rule) return { error: error.message };
    console.error(error);
    return { error: "No se pudo guardar. Revisa la conexión y prueba otra vez." };
  }
}
