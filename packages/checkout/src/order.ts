import type { Product } from "./catalog.ts"

export type OrderItem = { productId: string; quantity: number }
export type OrderInput = { items: OrderItem[]; couponCode?: string }
export type Order = {
  id: string
  createdAt: string
  items: (OrderItem & Pick<Product, "name" | "unitPriceCents">)[]
  couponCode: string | null
  subtotalCents: number
  discountCents: number
  shippingCents: number
  totalCents: number
}

export class OrderError extends Error {
  constructor(publicCode: string, message: string) {
    super(message)
    this.code = publicCode
  }

  readonly code: string
}

export function calculateOrder({ items, couponCode }: OrderInput, products: Product[]) {
  const pricedItems = items.map(({ productId, quantity }) => {
    const product = products.find(({ id }) => id === productId)
    if (!product) throw new OrderError("PRODUCT_NOT_FOUND", "Produto não encontrado.")
    return { productId, quantity, name: product.name, unitPriceCents: product.unitPriceCents }
  })
  const subtotalCents = pricedItems.reduce((subtotal, item) => subtotal + item.unitPriceCents * item.quantity, 0)
  const coupon = couponCode?.trim().toUpperCase() || null

  if (coupon && coupon !== "TREINO30") {
    throw new OrderError("COUPON_INVALID", "Cupom inválido.")
  }

  const discountCents = coupon ? Math.min(3000, subtotalCents) : 0
  const discountedSubtotal = subtotalCents - discountCents
  const shippingCents = discountedSubtotal >= 10000 ? 0 : 1000

  return {
    items: pricedItems,
    couponCode: coupon,
    subtotalCents,
    discountCents,
    shippingCents,
    totalCents: discountedSubtotal + shippingCents,
  }
}
