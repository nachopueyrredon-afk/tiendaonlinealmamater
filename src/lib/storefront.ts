import { ProductLine, ProductStatus, type Prisma } from "@prisma/client";

import {
  categories as demoCategories,
  collections as demoCollections,
  devotions as demoDevotions,
  materials as demoMaterials,
  products as demoProducts,
} from "@/lib/demo-data";
import { prisma } from "@/lib/prisma";
import type { StoreProduct } from "@/types/store";

const productInclude = {
  images: {
    orderBy: { sortOrder: "asc" },
  },
  variants: {
    orderBy: [{ sortOrder: "asc" }],
    include: {
      material: true,
      devotion: true,
    },
  },
  categories: {
    include: { category: true },
  },
  collections: {
    include: { collection: true },
  },
  materials: {
    include: { material: true },
  },
  devotions: {
    include: { devotion: true },
  },
} satisfies Prisma.ProductInclude;

type ProductRecord = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

function isDatabaseUnavailable(error: unknown) {
  if (typeof error === "object" && error !== null && "code" in error) {
    return error.code === "P1001";
  }

  return (
    error instanceof Error &&
    (error.message.includes("Can't reach database server") || error.message.includes("max clients reached"))
  );
}

async function withStorefrontFallback<T>(query: () => Promise<T>, fallback: () => T | Promise<T>) {
  try {
    return await query();
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      console.warn("Storefront database unavailable, using demo data fallback.");
      return await fallback();
    }

    throw error;
  }
}

function filterDemoProducts(
  products: StoreProduct[],
  params: {
    q?: string;
    categoria?: string;
    linea?: string;
    advocacion?: string;
    material?: string;
    precio?: string;
    stock?: string;
  }
) {
  return products.filter((product) => {
    if (params.q) {
      const query = params.q.toLowerCase();
      const matchesQuery =
        product.name.toLowerCase().includes(query) ||
        product.description.toLowerCase().includes(query) ||
        product.collections.some((collection) => collection.toLowerCase().includes(query));

      if (!matchesQuery) return false;
    }

    if (params.categoria && !product.categories.includes(params.categoria)) {
      return false;
    }

    if (params.linea && Object.values(ProductLine).includes(params.linea as ProductLine) && product.line !== params.linea) {
      return false;
    }

    if (params.advocacion && !product.devotions.includes(params.advocacion)) {
      return false;
    }

    if (params.material) {
      const matchesMaterial =
        product.materials.includes(params.material) || product.variants.some((variant) => variant.material === params.material);

      if (!matchesMaterial) return false;
    }

    if (params.precio === "0-90000" && product.transferPrice > 90000) {
      return false;
    }

    if (params.precio === "90000-150000" && (product.transferPrice <= 90000 || product.transferPrice > 150000)) {
      return false;
    }

    if (params.precio === "150000+" && product.transferPrice <= 150000) {
      return false;
    }

    if (params.stock === "disponible" && product.stock <= 0) {
      return false;
    }

    return true;
  });
}

function getFallbackCategoryRecords() {
  const now = new Date();

  return demoCategories.map((category) => ({
    ...category,
    description: category.description,
    seoTitle: null,
    seoDescription: null,
    createdAt: now,
    updatedAt: now,
    parentId: null,
  }));
}

function getFallbackCollectionRecords() {
  const now = new Date();

  return demoCollections.map((collection) => ({
    ...collection,
    description: collection.description,
    seoTitle: null,
    seoDescription: null,
    isFeatured: collection.featured ?? false,
    createdAt: now,
    updatedAt: now,
  }));
}

function fallbackImages(product: ProductRecord) {
  if (product.images.length > 0) {
    return product.images.map((image) => ({
      url: image.url,
      alt: image.alt,
      isPrimary: image.isPrimary,
    }));
  }

  return [
    {
      url: "https://images.unsplash.com/photo-1518998053901-5348d3961a04?auto=format&fit=crop&w=1200&q=80",
      alt: product.name,
      isPrimary: true,
    },
  ];
}

function mapProduct(product: ProductRecord): StoreProduct {
  const totalVariantStock = product.variants.reduce((sum, variant) => sum + variant.stock, 0);
  const stock = product.variants.length > 0 ? totalVariantStock : product.baseStock;

  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    subtitle: product.subtitle ?? undefined,
    description: product.description,
    line: product.line,
    sku: product.sku,
    regularPrice: product.regularPrice,
    transferPrice: product.transferPrice,
    stock,
    installmentsText: product.installmentsText ?? undefined,
    dimensions: product.dimensions ?? undefined,
    weightGrams: product.weightGrams ?? undefined,
    careInstructions: product.careInstructions ?? undefined,
    categories: product.categories.map((entry) => entry.category.name),
    collections: product.collections.map((entry) => entry.collection.name),
    materials: product.materials.map((entry) => entry.material.name),
    devotions: product.devotions.map((entry) => entry.devotion.name),
    featured: product.isFeatured,
    tags: [
      ...(product.isFeatured ? ["destacado"] : []),
      ...(product.createdAt >= new Date(Date.now() - 1000 * 60 * 60 * 24 * 45) ? ["nuevo"] : []),
      ...(stock === 0 ? ["sin stock"] : []),
      ...(product.transferPrice < product.regularPrice ? ["descuento transferencia"] : []),
    ],
    images: fallbackImages(product),
    variants: product.variants.map((variant) => ({
      id: variant.id,
      name: variant.name,
      sku: variant.sku,
      regularPrice: variant.regularPrice,
      transferPrice: variant.transferPrice,
      stock: variant.stock,
      material: variant.material?.name,
      devotion: variant.devotion?.name,
      sizeLabel: variant.sizeLabel ?? undefined,
      finishLabel: variant.finishLabel ?? undefined,
      isDefault: variant.isDefault,
    })),
  };
}

export async function getPublishedProducts() {
  return withStorefrontFallback(
    async () => {
      const products = await prisma.product.findMany({
        where: { status: ProductStatus.PUBLISHED },
        include: productInclude,
        orderBy: [{ isFeatured: "desc" }, { createdAt: "desc" }],
      });

      return products.map(mapProduct);
    },
    () => demoProducts
  );
}

export async function getFeaturedProducts(limit = 4) {
  return withStorefrontFallback(
    async () => {
      const products = await prisma.product.findMany({
        where: { status: ProductStatus.PUBLISHED, isFeatured: true },
        include: productInclude,
        orderBy: [{ createdAt: "desc" }],
        take: limit,
      });

      return products.map(mapProduct);
    },
    () => demoProducts.filter((product) => product.featured).slice(0, limit)
  );
}

export async function getProductBySlug(slug: string) {
  return withStorefrontFallback(
    async () => {
      const product = await prisma.product.findUnique({
        where: { slug },
        include: productInclude,
      });

      if (!product || product.status !== ProductStatus.PUBLISHED) {
        return null;
      }

      return mapProduct(product);
    },
    () => demoProducts.find((product) => product.slug === slug) ?? null
  );
}

export async function getRelatedProducts(slug: string, limit = 3) {
  const product = await getProductBySlug(slug);
  if (!product) return [];

  const allProducts = await getPublishedProducts();

  return allProducts
    .filter(
      (item) =>
        item.slug !== slug &&
        (item.line === product.line || item.collections.some((collection) => product.collections.includes(collection)))
    )
    .slice(0, limit);
}

export async function filterProducts(params: {
  q?: string;
  categoria?: string;
  linea?: string;
  advocacion?: string;
  material?: string;
  precio?: string;
  stock?: string;
}) {
  const where: Prisma.ProductWhereInput = {
    status: ProductStatus.PUBLISHED,
  };

  if (params.q) {
    where.OR = [
      { name: { contains: params.q, mode: "insensitive" } },
      { description: { contains: params.q, mode: "insensitive" } },
      { collections: { some: { collection: { name: { contains: params.q, mode: "insensitive" } } } } },
    ];
  }

  if (params.categoria) {
    where.categories = { some: { category: { name: params.categoria } } };
  }

  if (params.linea && Object.values(ProductLine).includes(params.linea as ProductLine)) {
    where.line = params.linea as ProductLine;
  }

  if (params.advocacion) {
    where.devotions = { some: { devotion: { name: params.advocacion } } };
  }

  if (params.material) {
    where.OR = [
      ...(where.OR ?? []),
      { materials: { some: { material: { name: params.material } } } },
      { variants: { some: { material: { name: params.material } } } },
    ];
  }

  if (params.precio === "0-90000") {
    where.transferPrice = { lte: 90000 };
  }

  if (params.precio === "90000-150000") {
    where.transferPrice = { gt: 90000, lte: 150000 };
  }

  if (params.precio === "150000+") {
    where.transferPrice = { gt: 150000 };
  }

  if (params.stock === "disponible") {
    where.OR = [
      ...(where.OR ?? []),
      { variants: { some: { stock: { gt: 0 } } } },
      { AND: [{ variants: { none: {} } }, { baseStock: { gt: 0 } }] },
    ];
  }

  return withStorefrontFallback(
    async () => {
      const products = await prisma.product.findMany({
        where,
        include: productInclude,
        orderBy: [{ isFeatured: "desc" }, { createdAt: "desc" }],
      });

      return products.map(mapProduct);
    },
    () => filterDemoProducts(demoProducts, params)
  );
}

export async function getCatalogFilters() {
  return withStorefrontFallback(async () => {
    const [categories, collections, materials, devotions] = await Promise.all([
      prisma.category.findMany({ orderBy: { name: "asc" } }),
      prisma.collection.findMany({ orderBy: { name: "asc" } }),
      prisma.material.findMany({ orderBy: { name: "asc" } }),
      prisma.devotion.findMany({ orderBy: { name: "asc" } }),
    ]);

    return {
      categories,
      collections,
      materials: materials.map((item) => item.name),
      devotions: devotions.map((item) => item.name),
      priceRanges: [
        { label: "Hasta $90.000", min: 0, max: 90000 },
        { label: "$90.000 - $150.000", min: 90000, max: 150000 },
        { label: "$150.000+", min: 150000 },
      ],
    };
  }, () => ({
    categories: getFallbackCategoryRecords(),
    collections: getFallbackCollectionRecords(),
    materials: demoMaterials,
    devotions: demoDevotions,
    priceRanges: [
      { label: "Hasta $90.000", min: 0, max: 90000 },
      { label: "$90.000 - $150.000", min: 90000, max: 150000 },
      { label: "$150.000+", min: 150000 },
    ],
  }));
}

export async function getCollections() {
  return withStorefrontFallback(
    () => prisma.collection.findMany({ orderBy: [{ isFeatured: "desc" }, { name: "asc" }] }),
    () => getFallbackCollectionRecords()
  );
}

export async function getHomeBlocks() {
  return withStorefrontFallback(
    () => prisma.homeBlock.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }),
    () => []
  );
}

export async function getHomeBlockByKey(key: string) {
  return withStorefrontFallback(
    () => prisma.homeBlock.findUnique({ where: { key } }),
    () => null
  );
}
