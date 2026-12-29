import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The local database loads files of its own. The real site never uses it.
  serverExternalPackages: ["@electric-sql/pglite"],
  headers: async () => [
    { source: "/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }] },
    {
      source: "/admin/:path*",
      headers: [
        // Asks search engines to stay out, without naming this address in robots.txt, which anyone can read.
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
        // No other site may show the admin inside its own page, or learn which client was open.
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'" },
        { key: "Referrer-Policy", value: "same-origin" },
      ],
    },
  ],
};

export default nextConfig;
