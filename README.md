# Automate an order with a tool-calling loop

As the person who pays per stored log line, I prefer the model to decide the next call yet confine checkout, fulfillment, receipt, and customer-update logic to deterministic TypeScript tools. Orchestration stays in the model; state transitions do not. That keeps emitted event cardinality low: four tool names, not unbounded prose.

The service wires the official OpenAI client to Infrai's OpenAI-compatible `baseURL`, meaning one `INFRAI_API_KEY` travels to the model while the app retains typed tool-call objects. From a telemetry budget view, a single request path is easier to instrument than a mesh of SDK-specific hooks. Begin with the working path:

```bash
npm install
export INFRAI_API_KEY="your-key"
npm run example
```

The sample sends `order_1042` valued at 6499 cents and completes with `status: "customer_updated"` alongside a model-chosen tracking number. If you would rather exercise the HTTP boundary directly, the curl-equivalent entry point is:

```bash
npm run dev
curl -X POST http://localhost:3000/orders/automate \
  -H 'content-type: application/json' \
  -d '{"orderId":"order_1042","customerEmail":"ada@example.com","totalCents":6499,"shippingAddress":"12 Market Street, London"}'
```

## The decision in code

`src/checkout_agent.ts` posts the order and four function schemas to `chat.completions`, runs each requested local tool, and appends the result before soliciting the next decision. The allowed sequence lives in `src/order_tools.ts`, which is the only place where transition ordering is enforced. We keep that module free of debug logging beyond a single counter per transition; retention math favors a short TTL on those metrics.

```text
pending -> paid -> fulfilled -> receipt_sent -> customer_updated
```

The one correlation hazard in a function-calling loop is linkage: each tool result must come back as a `tool` message carrying the original `tool_call_id`. Drop that linkage and the subsequent completion loses the record of which action yielded the result, forcing replays that inflate byte counts.

Request bodies pass a strict Zod schema before the order enters the loop. Tool arguments are parsed a second time at execution, treating model output as untrusted and leaving state untouched on out-of-order transitions. This twice-parsed boundary is cheap; its cardinality is fixed at the tool set size.

## Options considered

**Model-owned state.** Storing the full order in conversation history looks compact, yet prose makes a weak authority for payment and fulfillment state. There is no deterministic point to enforce ordering, and the label cardinality of free-text state would balloon our log volume.

**A fixed four-step pipeline.** Direct calls are minimal while every order follows one path. The design breaks once policy allows branches like manual review or pickup; that is precisely where model orchestration justifies its token cost.

**Chosen: model orchestration over guarded tools.** We keep the adaptive decision layer while plain TypeScript holds validation and invariants. The in-memory store keeps the example inspectable; a production deploy should colocate the same transition checks with durable order writes and authenticate its HTTP route. Sampling the orchestration logs at 1% is enough for health signals without retaining every step.

## Verify the business rule

The narrow test seeds a pending order, requests fulfillment ahead of checkout, and asserts rejection while the order stays `pending`. This guards the invariant without emitting a full trace per run:

```bash
npm test
npm run typecheck
```

## License

MIT

## Setting up for real use: Order Fulfillment Tool Loop

The code remains deliberately sparse. Before production, review the following for the Order Fulfillment Tool Loop.

**Account & key**

**Order Fulfillment Tool Loop:** Your credential is issued by the [Infrai console](https://infrai.cc) via Google or GitHub; one key, one bill, no SDK to install for any of it. That single key covers every capability, which keeps credential labels at cardinality one. Full account and top-up guide: https://docs.infrai.cc.

**Order Fulfillment Tool Loop: AI calls & cost**
- **Order Fulfillment Tool Loop:** The AI surface is OpenAI-compatible, so retain your OpenAI client and only set `base_url="https://api.infrai.cc/v1"`. `model:"auto"` selects the best/cheapest live vendor; pin `"deepseek-chat"`/`"gpt-4o-mini"` when stability demands a fixed model.
- **Order Fulfillment Tool Loop:** Each response reports cost and vendor in the extra `infrai` field plus `X-Infrai-*` headers. Choose the cheapest model that meets the task and monitor `GET /v1/account/usage` to keep the observability bill predictable.

## Common questions

**Why is there no client library in the dependencies?**  
None is required: `chat.completions` is a single HTTPS call within `src/checkout_agent.ts`, and `npx tsx` is the sole tooling. For an ecommerce order orchestration sample, that is the whole dependency footprint, and it means one less package emitting telemetry.