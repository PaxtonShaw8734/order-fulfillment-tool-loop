import { z } from "zod";

export const orderRequestSchema = z.object({
  orderId: z.string().min(1),
  customerEmail: z.string().email(),
  totalCents: z.number().int().positive(),
  shippingAddress: z.string().min(8)
}).strict();

export type OrderRequest = z.infer<typeof orderRequestSchema>;
export type OrderStatus = "pending" | "paid" | "fulfilled" | "receipt_sent" | "customer_updated";

export interface OrderRecord extends OrderRequest {
  status: OrderStatus;
  trackingNumber?: string;
}

const checkoutArgs = z.object({ orderId: z.string() }).strict();
const fulfillmentArgs = z.object({ orderId: z.string(), trackingNumber: z.string().min(3) }).strict();
const orderIdArgs = z.object({ orderId: z.string() }).strict();

export const toolDefinitions = [
  {
    type: "function" as const,
    function: {
      name: "capture_checkout",
      description: "Mark a pending checkout as paid.",
      parameters: { type: "object", properties: { orderId: { type: "string" } }, required: ["orderId"], additionalProperties: false }
    }
  },
  {
    type: "function" as const,
    function: {
      name: "create_fulfillment",
      description: "Fulfill a paid order with a tracking number.",
      parameters: { type: "object", properties: { orderId: { type: "string" }, trackingNumber: { type: "string" } }, required: ["orderId", "trackingNumber"], additionalProperties: false }
    }
  },
  {
    type: "function" as const,
    function: {
      name: "send_receipt",
      description: "Record that a receipt was sent for a fulfilled order.",
      parameters: { type: "object", properties: { orderId: { type: "string" } }, required: ["orderId"], additionalProperties: false }
    }
  },
  {
    type: "function" as const,
    function: {
      name: "update_customer",
      description: "Record the final customer order update after the receipt.",
      parameters: { type: "object", properties: { orderId: { type: "string" } }, required: ["orderId"], additionalProperties: false }
    }
  }
];

export class OrderTools {
  private readonly orders = new Map<string, OrderRecord>();

  add(input: OrderRequest): OrderRecord {
    const order = { ...input, status: "pending" as const };
    this.orders.set(order.orderId, order);
    return order;
  }

  get(orderId: string): OrderRecord {
    const order = this.orders.get(orderId);
    if (!order) throw new Error(`Order ${orderId} was not found`);
    return order;
  }

  execute(name: string, rawArguments: string): OrderRecord {
    const raw: unknown = JSON.parse(rawArguments);
    if (name === "capture_checkout") {
      const { orderId } = checkoutArgs.parse(raw);
      return this.transition(orderId, "pending", "paid");
    }
    if (name === "create_fulfillment") {
      const { orderId, trackingNumber } = fulfillmentArgs.parse(raw);
      const order = this.transition(orderId, "paid", "fulfilled");
      order.trackingNumber = trackingNumber;
      return order;
    }
    if (name === "send_receipt") {
      const { orderId } = orderIdArgs.parse(raw);
      return this.transition(orderId, "fulfilled", "receipt_sent");
    }
    if (name === "update_customer") {
      const { orderId } = orderIdArgs.parse(raw);
      return this.transition(orderId, "receipt_sent", "customer_updated");
    }
    throw new Error(`Unknown tool: ${name}`);
  }

  private transition(orderId: string, expected: OrderStatus, next: OrderStatus): OrderRecord {
    const order = this.get(orderId);
    if (order.status !== expected) {
      throw new Error(`${orderId} must be ${expected} before ${next}; current status is ${order.status}`);
    }
    order.status = next;
    return order;
  }
}
