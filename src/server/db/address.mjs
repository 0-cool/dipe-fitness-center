// @ts-check

/**
 * How to connect to the database at an address. The traffic is always encrypted
 * unless the database is on this same computer. The server's certificate is
 * checked whenever the address asks for encryption ("sslmode=require", as Neon's
 * and Netlify's do); when it says nothing, as Supabase's, which signs its own,
 * the connection is encrypted without that check.
 *
 * @param {string} address
 */
export function connectionOptions(address) {
  const url = new URL(address);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const mode = url.searchParams.get("sslmode");
  // What the driver does today with these, said outright so an update cannot loosen it.
  if (mode === "require" || mode === "prefer" || mode === "verify-ca") url.searchParams.set("sslmode", "verify-full");
  return { connectionString: url.href, ...(mode === null && !local ? { ssl: { rejectUnauthorized: false } } : {}) };
}
