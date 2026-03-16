import type { Metadata } from "next";

import { prisma } from "@/lib/prisma";
import { siteConfig } from "@/lib/site";

const fallbackSitePages = [
  {
    slug: "nosotros",
    title: "Nosotros",
    body: "ALMA MATER nace para dar forma a objetos religiosos contemporaneos, sobrios y significativos. La marca trabaja el cruce entre espiritualidad, diseno, materialidad y experiencia de regalo con una sensibilidad editorial, sin estetica barroca ni lenguaje de marketplace.",
    seoTitle: null,
    seoDescription: "La marca combina espiritualidad, diseno contemporaneo y valor de objeto.",
  },
  {
    slug: "envios",
    title: "Envios",
    body: "El checkout queda preparado para cotizar envios por codigo postal y guardar carrier, metodo, costo y tracking. La integracion esta modelada para OCA y Correo Argentino, con opcion adicional de retiro acordado cuando corresponda.",
    seoTitle: null,
    seoDescription: "Integracion preparada para OCA y Correo Argentino con cotizacion por codigo postal.",
  },
  {
    slug: "medios-de-pago",
    title: "Medios de pago",
    body: "Cada producto comunica precio regular y precio con descuento por transferencia. La plataforma queda preparada para Mercado Pago, cuotas y registro del medio elegido en la orden. El admin tambien puede registrar pagos manuales cuando la operatoria lo requiera.",
    seoTitle: null,
    seoDescription: "Doble precio, ahorro por transferencia y preparacion para Mercado Pago.",
  },
  {
    slug: "cambios-y-devoluciones",
    title: "Cambios y devoluciones",
    body: "La tienda queda preparada para publicar politicas claras sobre cambios, devoluciones y piezas danadas en el traslado. Se prioriza una comunicacion sobria, simple y confiable, alineada con el tono general de la marca.",
    seoTitle: null,
    seoDescription: "Politica clara para resolver cambios o incidencias con confianza.",
  },
  {
    slug: "contacto",
    title: "Contacto",
    body: "La experiencia contempla un canal claro para consultas sobre producto, medios de pago, envios, tracking y compras mayoristas o institucionales. Se puede extender con formulario, WhatsApp y respuestas operativas desde admin o email transaccional.",
    seoTitle: null,
    seoDescription: "Canales de contacto claros para consultas comerciales y seguimiento.",
  },
  {
    slug: "faq",
    title: "FAQ",
    body: "Como se informa el precio? Cada ficha muestra precio regular y precio con descuento por transferencia, con ahorro visible.\n\nPuedo pagar en cuotas? Si. La tienda queda preparada para Mercado Pago y para mostrar cuotas por producto.\n\nSe puede cotizar envio antes de pagar? Si. El checkout contempla cotizacion por codigo postal y seleccion de metodo.\n\nComo se controla el stock? La operacion contempla stock por producto o por variante, segun el tipo de pieza.",
    seoTitle: null,
    seoDescription: "Preguntas frecuentes sobre stock, pagos, envios y cuidados de producto.",
  },
  {
    slug: "privacidad",
    title: "Politica de privacidad y terminos",
    body: "La tienda queda preparada para publicar bases de tratamiento de datos, terminos comerciales, tiempos de despacho, uso de cookies y responsabilidades sobre integraciones de pago y envio. Esta pagina debe completarse con el texto legal definitivo antes de salir a produccion.",
    seoTitle: null,
    seoDescription: "Politica de privacidad, uso de datos y terminos generales.",
  },
] as const;

function getFallbackSitePages() {
  const now = new Date();

  return fallbackSitePages.map((page, index) => ({
    id: `fallback-site-page-${index + 1}`,
    createdAt: now,
    updatedAt: now,
    ...page,
  }));
}

function isDatabaseUnavailable(error: unknown) {
  if (typeof error === "object" && error !== null && "code" in error) {
    return error.code === "P1001";
  }

  return (
    error instanceof Error &&
    (error.message.includes("Can't reach database server") || error.message.includes("max clients reached"))
  );
}

async function withSitePageFallback<T>(query: () => Promise<T>, fallback: () => T | Promise<T>) {
  try {
    return await query();
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      console.warn("Site pages database unavailable, using fallback content.");
      return await fallback();
    }

    throw error;
  }
}

export async function getSitePages() {
  return withSitePageFallback(
    () => prisma.sitePage.findMany({ orderBy: { title: "asc" } }),
    () => getFallbackSitePages().sort((a, b) => a.title.localeCompare(b.title))
  );
}

export async function getSitePageBySlug(slug: string) {
  return withSitePageFallback(
    () => prisma.sitePage.findUnique({ where: { slug } }),
    () => getFallbackSitePages().find((page) => page.slug === slug) ?? null
  );
}

export async function getSitePageMetadata(slug: string): Promise<Metadata> {
  const page = await getSitePageBySlug(slug);
  if (!page) {
    return {
      title: siteConfig.name,
      description: siteConfig.description,
    };
  }

  return {
    title: page.seoTitle || page.title,
    description: page.seoDescription || page.body.slice(0, 160),
    openGraph: {
      title: `${page.seoTitle || page.title} | ${siteConfig.name}`,
      description: page.seoDescription || page.body.slice(0, 160),
      url: `${siteConfig.url}/${page.slug}`,
      siteName: siteConfig.name,
      locale: siteConfig.locale,
      type: "website",
    },
  };
}
