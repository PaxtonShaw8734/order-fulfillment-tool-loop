import assert from "node:assert/strict";
import test from "node:test";
import { OrderTools } from "../src/order_tools.js";

test("checkout cannot skip directly to fulfillment", () => {
  const tools = new OrderTools();
  tools.add({
    orderId: "order_test",
    customerEmail: "buyer@example.com",
    totalCents: 2500,
    shippingAddress: "8 Test Avenue"
  });

  assert.throws(
    () => tools.execute("create_fulfillment", JSON.stringify({ orderId: "order_test", trackingNumber: "TRACK-1" })),
    /must be paid before fulfilled/
  );
  assert.equal(tools.get("order_test").status, "pending");
});
