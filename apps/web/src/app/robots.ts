import type { MetadataRoute } from "next";

const SITE_URL = "https://lepera-clinic.vercel.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/about", "/contact"],
        disallow: [
          "/admin",
          "/doctor",
          "/reception",
          "/patient",
          "/guardian",
          "/auth",
          "/profile",
          "/reports",
          "/rooms",
          "/notifications",
          "/settings",
          "/explore",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
