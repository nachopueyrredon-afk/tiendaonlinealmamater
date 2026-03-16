import { PaymentMethod, PaymentStatus, ShipmentStatus, ShippingCarrier, type Prisma } from "@prisma/client";
import { nanoid } from "nanoid";
import { z } from "zod";

import type { CartDetailedItem } from "@/types/store";
import { prisma } from "@/lib/prisma";
import { getShippingMethodBySlug } from "@/lib/shipping";

export const checkoutSchema = z.object({
  firstName: z.string().min(2),
  lastName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(6),
  line1: z.string().optional(),
  line2: z.string().optional(),
  city: z.string().optional(),
  province: z.string().optional(),
  postalCode: z.string().optional(),
  shippingMethod: z.string().min(1),
  paymentMethod: z.enum(["mercadopago", "transferencia"]),
  notes: z.string().optional(),
});

function getPickupAddress(payload: z.infer<typeof checkoutSchema>) {
  return {
    firstName: payload.firstName,
    lastName: payload.lastName,
    line1: "Showroom ALMA MATER",
    line2: "Retiro presencial en Cordoba capital",
    city: "Cordoba",
    province: "Cordoba",
    postalCode: "5000",
    phone: payload.phone,
  };
}

function getDeliveryAddress(payload: z.infer<typeof checkoutSchema>) {
  const line1 = payload.line1?.trim() ?? "";
  const city = payload.city?.trim() ?? "";
  const province = payload.province?.trim() ?? "";
  const postalCode = payload.postalCode?.trim() ?? "";

  if (!line1 || !city || !province || !postalCode) {
    throw new Error("Completa direccion, ciudad, provincia y codigo postal para envio a domicilio.");
  }

  return {
    firstName: payload.firstName,
    lastName: payload.lastName,
    line1,
    line2: payload.line2,
    city,
    province,
    postalCode,
    phone: payload.phone,
  };
}

export async function createOrderFromCheckout(input: z.infer<typeof checkoutSchema>, cartItems: CartDetailedItem[]) {
  const payload = checkoutSchema.parse(input);

  if (cartItems.length === 0) {
    throw new Error("El carrito esta vacio");
  }

  const shippingMethod = await getShippingMethodBySlug(payload.shippingMethod);

  if (!shippingMethod || !shippingMethod.isActive) {
    throw new Error("El metodo de envio seleccionado no esta disponible.");
  }

  const shipping = {
    carrier: shippingMethod.carrier,
    name: shippingMethod.name,
    cost: shippingMethod.basePrice,
    shippingMethodId: shippingMethod.id,
  };
  const paymentMethod = payload.paymentMethod === "mercadopago" ? PaymentMethod.MERCADO_PAGO : PaymentMethod.BANK_TRANSFER;
  const subtotal = cartItems.reduce(
    (sum, item) =>
      sum +
      (paymentMethod === PaymentMethod.BANK_TRANSFER ? item.lineTransferTotal : item.lineRegularTotal),
    0
  );
  const transferSavings = cartItems.reduce((sum, item) => sum + (item.lineRegularTotal - item.lineTransferTotal), 0);
  const orderNumber = `AM-${nanoid(8).toUpperCase()}`;

  const addressData = shipping.carrier === ShippingCarrier.PICKUP ? getPickupAddress(payload) : getDeliveryAddress(payload);

  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.upsert({
      where: { email: payload.email },
      update: {
        firstName: payload.firstName,
        lastName: payload.lastName,
        phone: payload.phone,
      },
      create: {
        email: payload.email,
        firstName: payload.firstName,
        lastName: payload.lastName,
        phone: payload.phone,
      },
    });

    const address = await tx.address.create({
      data: {
        customerId: customer.id,
        ...addressData,
      },
    });

    const order = await tx.order.create({
      data: {
        orderNumber,
        customerId: customer.id,
        email: payload.email,
        paymentMethod,
        paymentStatus: paymentMethod === PaymentMethod.BANK_TRANSFER ? PaymentStatus.MANUAL_REVIEW : PaymentStatus.PENDING,
        shippingStatus: ShipmentStatus.QUOTED,
        billingAddressId: address.id,
        shippingAddressId: address.id,
        subtotal,
        shippingTotal: shipping.cost,
        total: subtotal + shipping.cost,
        transferSavings,
        notes: payload.notes,
        items: {
          create: cartItems.map((item) => ({
            productId: item.productId,
            variantId: item.variantId,
            productNameSnapshot: item.productName,
            variantNameSnapshot: item.variantName,
            skuSnapshot: item.sku,
            quantity: item.quantity,
            unitRegularPrice: item.regularPrice,
            unitTransferPrice: item.transferPrice,
            lineTotal: paymentMethod === PaymentMethod.BANK_TRANSFER ? item.lineTransferTotal : item.lineRegularTotal,
          })),
        },
        payments: {
          create: {
            provider: paymentMethod === PaymentMethod.MERCADO_PAGO ? "mercadopago" : "bank-transfer",
            method: paymentMethod,
            status: paymentMethod === PaymentMethod.MERCADO_PAGO ? PaymentStatus.PENDING : PaymentStatus.MANUAL_REVIEW,
            amount: subtotal + shipping.cost,
            metadata: {
              source: "checkout",
              shippingMethodSlug: shippingMethod.slug,
            } as Prisma.JsonObject,
          },
        },
        shipments: {
          create: {
            shippingMethodId: shipping.shippingMethodId,
            carrier: shipping.carrier,
            serviceName: shipping.name,
            cost: shipping.cost,
            postalCode: addressData.postalCode,
            status: ShipmentStatus.QUOTED,
          },
        },
      },
      include: {
        items: true,
        payments: true,
        shipments: true,
      },
    });

    for (const item of cartItems) {
      if (!item.variantId) continue;

      if (item.availableStock < item.quantity) {
        throw new Error(`Stock insuficiente para ${item.productName}`);
      }

      await tx.productVariant.update({
        where: { id: item.variantId },
        data: { stock: { decrement: item.quantity } },
      });
    }

    for (const item of cartItems) {
      if (item.variantId) continue;

      if (item.availableStock < item.quantity) {
        throw new Error(`Stock insuficiente para ${item.productName}`);
      }

      await tx.product.update({
        where: { id: item.productId },
        data: { baseStock: { decrement: item.quantity } },
      });
    }

    return order;
  }, {
    maxWait: 20000,
    timeout: 20000,
  });
}
