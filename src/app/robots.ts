import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

/** The admin is not mentioned here on purpose: this file is public. It asks not to be indexed by itself. */
export default function robots(): MetadataRoute.Robots {
  const site = siteUrl();
  return { rules: { userAgent: "*", allow: "/" }, sitemap: site && `${site}/sitemap.xml` };
}
