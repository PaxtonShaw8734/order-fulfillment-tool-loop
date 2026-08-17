import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { ZodError } from "zod";
import { OrderTools, orderRequestSchema, toolDefinitions, type OrderRecord } from "./order_tools.js";

const apiKey = process.env.INFRAI_API_KEY;
if (!apiKey) throw new Error("Set INFRAI_API_KEY before starting the service");

const infrai = new OpenAI({
  apiKey,
  baseURL: "https://api.infrai.cc/v1"
});

export async function automateOrder(order: OrderRecord, tools: OrderTools): Promise<OrderRecord> {
  const messages: ChatCompletionMessageParam[] = [
    {
      role: "system",
      content: "Automate this order in sequence: capture checkout, create fulfillment with a tracking number, send the receipt, then update the customer. Call tools until every step is complete."
    },
    { role: "user", content: JSON.stringify(order) }
  ];

  for (let turn = 0; turn < 8; turn += 1) {
    const completion = await infrai.chat.completions.create({
      model: "auto",
      messages,
      tools: toolDefinitions,
      tool_choice: "auto"
    });
    const message = completion.choices[0]?.message;
    if (!message) throw new Error("The model returned no message");
    messages.push(message);

    if (!message.tool_calls?.length) {
      const finalOrder = tools.get(order.orderId);
      if (finalOrder.status !== "customer_updated") throw new Error("The tool loop ended before the order was complete");
      return finalOrder;
    }

    for (const call of message.tool_calls) {
      if (call.type !== "function") continue;
      const result = tools.execute(call.function.name, call.function.arguments);
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
    }
  }
  throw new Error("The order exceeded the tool-call turn limit");
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function reply(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

const server = createServer(async (request, response) => {
  if (request.method !== "POST" || request.url !== "/orders/automate") {
    reply(response, 404, { error: "Route not found" });
    return;
  }
  try {
    const input = orderRequestSchema.parse(await readJson(request));
    const tools = new OrderTools();
    const result = await automateOrder(tools.add(input), tools);
    reply(response, 200, result);
  } catch (error) {
    if (error instanceof ZodError || error instanceof SyntaxError) {
      reply(response, 400, { error: "Invalid order request" });
      return;
    }
    console.error(error);
    reply(response, 500, { error: "Order automation failed" });
  }
});

if (process.argv.includes("--example")) {
  const tools = new OrderTools();
  const order = tools.add({
    orderId: "order_1042",
    customerEmail: "ada@example.com",
    totalCents: 6499,
    shippingAddress: "12 Market Street, London"
  });
  console.log(await automateOrder(order, tools));
} else {
  server.listen(3000, () => console.log("Order automation listening on http://localhost:3000"));
}
