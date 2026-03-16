import type { MetadataRoute } from "next";

import { products as demoProducts } from "@/lib/demo-data";
import { prisma } from "@/lib/prisma";
import { siteConfig } from "@/lib/site";

function isDatabaseUnavailable(error: unknown) {
  if (typeof error === "object" && error !== null && "code" in error) {
    return error.code === "P1001";
  }

  return (
    error instanceof Error &&
    (error.message.includes("Can't reach database server") || error.message.includes("max clients reached"))
  );
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticPages = ["", "/catalogo", "/carrito", "/checkout", "/nosotros", "/envios", "/medios-de-pago", "/cambios-y-devoluciones", "/contacto", "/faq", "/privacidad", "/colecciones"];
  let products: Array<{ slug: string; updatedAt: Date }>;

  try {
    products = await prisma.product.findMany({
      where: { status: "PUBLISHED" },
      select: { slug: true, updatedAt: true },
    });
  } catch (error) {
    if (!isDatabaseUnavailable(error)) {
      throw error;
    }

    console.warn("Sitemap database unavailable, using demo product entries.");
    products = demoProducts.map((product) => ({
      slug: product.slug,
      updatedAt: new Date(),
    }));
  }

  return [
    ...staticPages.map((path) => ({
      url: `${siteConfig.url}${path}`,
      lastModified: new Date(),
    })),
    ...products.map((product) => ({
      url: `${siteConfig.url}/producto/${product.slug}`,
      lastModified: product.updatedAt,
    })),
  ];
}
