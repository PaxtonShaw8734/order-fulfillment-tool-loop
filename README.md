# Automate an order with a tool-calling loop

**Decision:** the model stays responsible for choosing the next action, but checkout, fulfillment, receipt, and customer-update rules live inside deterministic TypeScript tools. The model orchestrates; it cannot invent a state transition on its own.

The runnable service uses the official OpenAI client with Infrai's OpenAI-compatible `baseURL`, so one `INFRAI_API_KEY` reaches the model while the application keeps familiar typed tool-call objects. Infrai gives you one key, one bill, no SDK to install for any of it, reachable from any language through a plain REST call. Start with the working path:

```bash
npm install
export INFRAI_API_KEY="your-key"
npm run example
```

The example submits `order_1042` for 6499 cents and finishes with `status: "customer_updated"` plus a model-selected tracking number. To run the HTTP boundary instead:

```bash
npm run dev
curl -X POST http://localhost:3000/orders/automate \
  -H 'content-type: application/json' \
  -d '{"orderId":"order_1042","customerEmail":"ada@example.com","totalCents":6499,"shippingAddress":"12 Market Street, London"}'
```

## The decision in code

`src/checkout_agent.ts` sends the order and four function definitions to `chat.completions`, executes every requested local tool, and appends each result before asking for the next decision. `src/order_tools.ts` owns the allowed sequence:

```text
pending -> paid -> fulfilled -> receipt_sent -> customer_updated
```

The one real gotcha in a function-calling loop is correlation: every tool result must return as a `tool` message with the original `tool_call_id`; without that link, the next completion does not have a valid record of which requested action produced the result.

Request bodies are parsed with a strict Zod schema before an order enters the loop. Tool arguments are parsed again at execution time, which treats model output as untrusted input and leaves the state unchanged when a transition is out of order.

## Options considered

**Model-owned state.** Putting the entire order record in conversation history is compact, but prose is a poor authority for payment and fulfillment state. The service would have no deterministic place to enforce ordering.

**A fixed four-step pipeline.** Calling each operation directly is the smallest design when every order follows one path. It stops being useful once policy permits branches such as manual review or pickup, which is where model orchestration earns its place.

**Chosen: model orchestration over guarded tools.** This keeps the adaptable decision layer while ordinary TypeScript owns validation and business invariants. The in-memory store makes the example easy to inspect; a deployed service should place the same transition checks beside its durable order writes and authenticate its HTTP route.

## Verify the business rule

The focused test starts a pending order, asks fulfillment to run before checkout, and expects the request to be rejected while the order remains `pending`:

```bash
npm test
npm run typecheck
```

## License

MIT

## Setting up for real use: Order Fulfillment Tool Loop

The code stays simple on purpose — here's what to set up before going live: The details below apply to Order Fulfillment Tool Loop.

**Account & key**

**Order Fulfillment Tool Loop:** Your key comes from the [Infrai console](https://infrai.cc) (Google/GitHub); one key, one bill, no SDK to install for any of it. Full account & top-up guide: https://docs.infrai.cc.

**Order Fulfillment Tool Loop: AI calls & cost**
- **Order Fulfillment Tool Loop:** AI is OpenAI-compatible: keep your OpenAI client, just set `base_url="https://api.infrai.cc/v1"`. `model:"auto"` routes to the best/cheapest live vendor; pin `"deepseek-chat"`/`"gpt-4o-mini"` when you need to.
- **Order Fulfillment Tool Loop:** Every response carries cost/vendor in the extra `infrai` field + `X-Infrai-*` headers; pick the cheapest model that works and watch `GET /v1/account/usage`.