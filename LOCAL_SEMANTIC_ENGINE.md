 # Local semantic prompt engine

## Current implementation

SPECORS can optionally call a local OpenAI-compatible chat-completions server through a native Rust command. The server address is restricted to HTTP loopback hosts (localhost, 127.0.0.1, or ::1); arbitrary remote endpoints are rejected before a request is made.

The workflow has two model passes:

1. **Engineering pass:** receives the original request and extracted requirements with stable requirement IDs. It must return JSON sentences with exactly one source ID per sentence. Every source requirement must appear exactly once.
2. **Verification pass:** a separately configured model ID receives the original source requirements and proposed rewrite. It must explicitly confirm semantic equivalence and return empty omission, unsupported-addition, and uncertainty lists.

SPECORS accepts the rewrite only when the output schema and provenance are valid and the verifier returns an unambiguous approval. If the model server fails, either response is malformed, provenance is incomplete, the verifier rejects the rewrite, or the verifier expresses uncertainty, SPECORS retains the deterministic source-faithful prompt.

The two configured model IDs must differ. This is a configuration guard, not cryptographic proof that the model weights are independent. The verifier is an additional model-based check, not a formal proof of semantic equivalence. Users must review every prepared prompt.

## Configure

1. Install and start a local inference server that exposes an OpenAI-compatible /v1/chat/completions endpoint.
2. Open SPECORS Preferences.
3. Enable Local semantic refinement.
4. Set the loopback server base URL, for example http://127.0.0.1:1234.
5. Select **Discover local models**. SPECORS calls the server's `/v1/models` endpoint and lists the model IDs it exposes.
6. Select one model for engineering and a different model for verification. SPECORS disables the selected engineering model in the verifier list.

The discovery request uses the same loopback-only, no-proxy, no-redirect native client as semantic generation. It is bounded to 256 KB and rejects malformed or empty model lists. The app does not download, bundle, launch, or manage semantic models yet; server installation and model selection remain user-managed. Semantic refinement is still opt-in. If refinement is unavailable or rejected, SPECORS keeps the source-grounded deterministic prompt and now reports that fallback instead of silently implying that a model rewrite succeeded.

## Privacy and safety boundaries

- Prompt content is sent only to the configured loopback endpoint by the native desktop process.
- Non-loopback and HTTPS endpoints are intentionally rejected by this local-only bridge.
- The Rust command applies request-size, response-size, and timeout limits.
- The native HTTP client disables system proxies and automatic redirects, so prompt content cannot be forwarded through a configured proxy or redirected to a non-loopback destination.
- No API key or cloud credential is accepted by this bridge.
- The semantic output does not bypass source requirement IDs or the verifier.
- A verifier approval is not a guarantee. High-risk or ambiguous changes must remain in source wording or be clarified.
- SPECORS never submits the final prompt to the destination application.

## Remaining work

- A first-party model installer/manager with model provenance, checksums, storage estimates, and hardware-aware recommendations.
- Runtime compatibility tests against supported local inference servers and representative models.
- A curated evaluation corpus measuring paraphrase quality, omissions, scope expansion, contradictions, and verifier false acceptance.
- Stronger independent evaluation beyond a second model response, including deterministic domain checks and human-reviewed benchmark cases.
- Resource and latency profiling on supported desktop hardware.
