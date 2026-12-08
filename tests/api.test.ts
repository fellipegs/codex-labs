import assert from "node:assert/strict"
import { DatabaseSync } from "node:sqlite"
import test from "node:test"
import { startApi } from "./helpers/api.ts"

test("retorna frete grátis para o Kit Clássico sem cupom", async (context) => {
  const api = await startApi(context)
  const { status, body } = await api.order({ items: [{ productId: "kit-classico", quantity: 1 }] })

  assert.equal(status, 201)
  const { subtotalCents, discountCents, shippingCents, totalCents } = body
  assert.deepEqual({ subtotalCents, discountCents, shippingCents, totalCents }, {
    subtotalCents: 10000,
    discountCents: 0,
    shippingCents: 0,
    totalCents: 10000,
  })
})

test("registra pedidos concorrentes, recupera por ID e mantém os valores no SQLite", async (context) => {
  const api = await startApi(context)
  const payload = { items: [{ productId: "kit-completo", quantity: 1 }], couponCode: "TREINO30" }
  const orders = await Promise.all([api.order(payload), api.order(payload)])
  const catalog = await api.get("/api/catalog")

  assert.equal(catalog.status, 200)
  assert.deepEqual(catalog.body.products.map((product: { unitPriceCents: number }) => product.unitPriceCents), [
    9999, 10000, 10001, 12000,
  ])
  assert.notEqual(orders[0].body.id, orders[1].body.id)

  const database = new DatabaseSync(api.database, { readOnly: true })
  try {
    const select = database.prepare("SELECT total_cents, items_json FROM orders WHERE id = ?")
    for (const { status, body } of orders) {
      assert.equal(status, 201)
      assert.equal(body.subtotalCents, 12000)
      assert.equal(body.discountCents, 3000)
      assert.equal(body.shippingCents, 1000)
      assert.equal(body.totalCents, 10000)
      assert.deepEqual(await api.get(`/api/orders/${body.id}`), { status: 200, body })
      assert.equal(select.get(body.id)?.total_cents, body.totalCents)
      assert.deepEqual(JSON.parse(String(select.get(body.id)?.items_json)), body.items)
      assert.ok(api.events.some((event) => event.event === "order.created" && event.orderId === body.id))
    }
  } finally {
    database.close()
  }
})

test("rejeita cupom inválido e carrinho vazio sem persistir pedidos", async (context) => {
  const api = await startApi(context)
  const invalidCoupon = await api.order({ items: [{ productId: "kit-classico", quantity: 1 }], couponCode: "OUTRO" })
  const emptyCart = await api.order({ items: [] })

  assert.equal(invalidCoupon.status, 400)
  assert.equal(invalidCoupon.body.error.code, "COUPON_INVALID")
  assert.equal(emptyCart.status, 400)
  assert.equal(emptyCart.body.error.code, "ITEMS_REQUIRED")

  const database = new DatabaseSync(api.database, { readOnly: true })
  try {
    assert.equal(database.prepare("SELECT count(*) AS count FROM orders").get()?.count, 0)
  } finally {
    database.close()
  }
})
