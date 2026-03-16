"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAdminPermission } from "@/lib/admin-session";
import { prisma } from "@/lib/prisma";

export async function saveSitePageAction(formData: FormData) {
  await requireAdminPermission("content.manage");
  const id = String(formData.get("id") || "");
  const slug = String(formData.get("slug") || "");
  const title = String(formData.get("title") || "").trim();
  const body = String(formData.get("body") || "").trim();
  const seoTitle = String(formData.get("seoTitle") || "").trim() || null;
  const seoDescription = String(formData.get("seoDescription") || "").trim() || null;

  if (!title || !body || !slug) {
    throw new Error("Slug, titulo y cuerpo son obligatorios.");
  }

  await prisma.sitePage.upsert({
    where: { id: id || "__missing__" },
    update: { slug, title, body, seoTitle, seoDescription },
    create: { slug, title, body, seoTitle, seoDescription },
  }).catch(async () => {
    await prisma.sitePage.upsert({
      where: { slug },
      update: { title, body, seoTitle, seoDescription },
      create: { slug, title, body, seoTitle, seoDescription },
    });
  });

  revalidatePath(`/${slug}`);
  revalidatePath("/admin/contenido");
  redirect("/admin/contenido?feedback=site-page-saved");
}

export async function saveShippingMethodAction(formData: FormData) {
  await requireAdminPermission("content.manage");

  const id = String(formData.get("id") || "");
  const name = String(formData.get("name") || "").trim();
  const basePrice = Math.max(0, Number(formData.get("basePrice") || 0));
  const isActive = String(formData.get("isActive") || "false") === "true";

  if (!id || !name) {
    throw new Error("Metodo de envio invalido.");
  }

  await prisma.shippingMethod.update({
    where: { id },
    data: { name, basePrice, isActive },
  });

  revalidatePath("/carrito");
  revalidatePath("/checkout");
  revalidatePath("/admin/contenido");
  redirect("/admin/contenido?feedback=shipping-method-saved");
}
