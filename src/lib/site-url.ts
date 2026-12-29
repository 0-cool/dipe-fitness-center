/**
 * The public address of the site, for shared links and search engines. Netlify
 * provides it at build time as URL; set NEXT_PUBLIC_SITE_URL to override it.
 */
export const siteUrl = () => process.env.NEXT_PUBLIC_SITE_URL || process.env.URL || undefined;
