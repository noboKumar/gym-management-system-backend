import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type { InventoryMovementType, PaymentMethod } from "../../common/types/domain.js";
import { generateOpaqueToken } from "../../common/utils/crypto.js";
import { toDecimal, toNumber } from "../../common/utils/money.js";
import { db } from "../../config/database.js";

export async function listProducts(tenantId: string, lowStockOnly = false) {
  const products = await db.orm.public.SupplementProduct.where({
    tenantId,
    isActive: true,
  }).all();

  if (lowStockOnly) {
    return products.filter((p) => p.stockQty <= p.lowStockThreshold);
  }
  return products;
}

export async function createProduct(
  tenantId: string,
  input: {
    sku: string;
    name: string;
    category: string;
    unitPriceBdt: number;
    costPriceBdt: number;
    stockQty: number;
    lowStockThreshold: number;
  }
) {
  const existing = await db.orm.public.SupplementProduct.where({
    tenantId,
    sku: input.sku,
  }).first();
  if (existing) {
    throw new AppError(409, ERROR_CODES.CONFLICT, "Product SKU already exists");
  }

  return db.orm.public.SupplementProduct.create({
    tenantId,
    sku: input.sku,
    name: input.name,
    category: input.category,
    unitPriceBdt: toDecimal(input.unitPriceBdt),
    costPriceBdt: toDecimal(input.costPriceBdt),
    stockQty: input.stockQty,
    lowStockThreshold: input.lowStockThreshold,
    isActive: true,
  });
}

export async function recordStockMovement(
  tenantId: string,
  actorId: string,
  productId: string,
  input: {
    type: InventoryMovementType;
    quantity: number;
    unitPriceBdt?: number;
    memberId?: string;
    paymentMethod: PaymentMethod;
    notes?: string;
  }
) {
  const product = await db.orm.public.SupplementProduct.where({
    id: productId,
    tenantId,
  }).first();
  if (!product || !product.isActive) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Product not found");
  }

  const unitPrice =
    input.unitPriceBdt ??
    (input.type === "PURCHASE" ? toNumber(product.costPriceBdt) : toNumber(product.unitPriceBdt));
  const totalAmount = unitPrice * input.quantity;

  return db.transaction(async (tx) => {
    let nextStock = product.stockQty;
    if (input.type === "PURCHASE") {
      nextStock += input.quantity;
    } else if (input.type === "SALE") {
      if (product.stockQty < input.quantity) {
        throw new AppError(400, ERROR_CODES.BAD_REQUEST, "Insufficient product stock");
      }
      nextStock -= input.quantity;
    } else {
      nextStock = input.quantity;
    }

    let paymentId: string | null = null;
    if (input.type === "SALE" && totalAmount > 0) {
      const payment = await tx.orm.public.Payment.create({
        tenantId,
        memberId: input.memberId ?? null,
        purpose: "SUPPLEMENT",
        method: input.paymentMethod,
        amountBdt: toDecimal(totalAmount),
        refundedAmountBdt: toDecimal(0),
        verificationStatus: "VERIFIED",
        verifiedById: actorId,
        verifiedAt: new Date(),
        receiptNumber: `SUP-${Date.now().toString().slice(-6)}-${generateOpaqueToken(2).toUpperCase()}`,
        notes: input.notes ?? `Sale of ${product.name} x${input.quantity}`,
      });
      paymentId = payment.id;
    }

    const updatedProduct = await tx.orm.public.SupplementProduct.where({
      id: product.id,
    }).updateFirst({ stockQty: nextStock });

    const movement = await tx.orm.public.SupplementMovement.create({
      tenantId,
      productId: product.id,
      type: input.type,
      quantity: input.quantity,
      unitPriceBdt: toDecimal(unitPrice),
      totalAmountBdt: toDecimal(totalAmount),
      memberId: input.memberId ?? null,
      paymentId,
      recordedById: actorId,
      notes: input.notes ?? null,
    });

    return { product: updatedProduct, movement };
  });
}
