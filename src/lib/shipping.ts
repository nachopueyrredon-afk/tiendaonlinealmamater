import { ShippingCarrier } from "@prisma/client";

import { prisma } from "@/lib/prisma";

type StoreShippingMethod = {
  id: string;
  slug: string;
  name: string;
  carrier: ShippingCarrier;
  basePrice: number;
  isActive: boolean;
};

const fallbackShippingMethods: StoreShippingMethod[] = [
  {
    id: "fallback-shipping-delivery",
    slug: "envio-fijo",
    name: "Envio fijo a domicilio",
    carrier: ShippingCarrier.CUSTOM,
    basePrice: 6400,
    isActive: true,
  },
  {
    id: "fallback-shipping-pickup",
    slug: "retiro-showroom-cordoba",
    name: "Retiro en showroom Cordoba",
    carrier: ShippingCarrier.PICKUP,
    basePrice: 0,
    isActive: true,
  },
];

function isDatabaseUnavailable(error: unknown) {
  if (typeof error === "object" && error !== null && "code" in error) {
    return error.code === "P1001";
  }

  return (
    error instanceof Error &&
    (error.message.includes("Can't reach database server") || error.message.includes("max clients reached"))
  );
}

async function withShippingFallback<T>(query: () => Promise<T>, fallback: () => T | Promise<T>) {
  try {
    return await query();
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      console.warn("Shipping settings database unavailable, using fallback methods.");
      return await fallback();
    }

    throw error;
  }
}

export async function getStoreShippingMethods() {
  return withShippingFallback(
    async () => {
      const methods = await prisma.shippingMethod.findMany({
        where: { isActive: true },
        orderBy: [{ basePrice: "asc" }, { createdAt: "asc" }],
      });

      return methods.length > 0 ? methods : fallbackShippingMethods;
    },
    () => fallbackShippingMethods
  );
}

export async function getAdminShippingMethods() {
  return prisma.shippingMethod.findMany({ orderBy: [{ basePrice: "asc" }, { createdAt: "asc" }] });
}

export async function getShippingMethodBySlug(slug: string) {
  return withShippingFallback(
    () => prisma.shippingMethod.findUnique({ where: { slug } }),
    () => fallbackShippingMethods.find((method) => method.slug === slug) ?? null
  );
}

export async function getDefaultDeliveryShippingMethod() {
  const methods = await getStoreShippingMethods();

  return methods.find((method) => method.carrier !== ShippingCarrier.PICKUP) ?? methods[0] ?? null;
}
