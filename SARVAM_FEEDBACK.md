
## 2026-12-26 | Bulbul bulbul:v4-flash + sarvamai Python SDK 0.1.52 | SDK speaker list out of date
- **Tried:** text_to_speech.convert with model bulbul:v4-flash and speaker names taken from the SDK's type hints (e.g. plain `kavitha`), English and Tamil text.
- **Expected / got:** Expected the SDK speaker literals to match the API. Got HTTP 400; the error listed the voices the API really accepts, including Tamil, Telugu, Kannada, Odia and Malayalam voices missing from the SDK. Request id 20261226_63c994d5-2e19-4160-86ea-de4ed6d9f9b9.
- **Workaround or suggestion:** We rebuilt our voice pools from the server's error list. Suggest regenerating the SDK speaker enum from the live API, and an endpoint to list voices per model with gender/language metadata.
- **Submitted:** no

## 2026-12-26 | Sarvam Translate sarvam-translate:v1 | Short segments lose gender context
- **Tried:** translating dialogue lines one at a time (en-IN → ta-IN), e.g. "What is his name?".
- **Expected / got:** Expected "his"; got the feminine form (அவள்) without surrounding context.
- **Workaround or suggestion:** Translate whole passages where possible. A context field (previous sentences) in the translate API would help dialogue translation.
- **Submitted:** no

## 2026-12-27 | sarvam-105b (chat completions v2, reasoning_effort low) | Echoes the JSON schema instead of filling it
- **Tried:** extraction prompts with a JSON template (English book text, json_object response format).
- **Expected / got:** Filled values; got placeholders copied back ("...", "<1-3 sentences>") or only the first key of a 10-key schema (41 items despite a limit of 10). Occasionally malformed JSON on long prompts, and a tool-call token leaked into JSON keys (`"text<arg_value> …"`).
- **Workaround or suggestion:** Describe fields in prose, split multi-key prompts, retry once. Structured output with a real JSON schema (strict mode) would remove this.
- **Submitted:** no

## 2026-12-27 | sarvam-105b with tools | Ignores "reply in <language>" in tool-calling answers
- **Tried:** agentic ask with tools, system prompt "reply in ta-IN".
- **Expected / got:** Tamil answer; got English. Also once returned the literal `{"answer": "..."}` when passages didn't answer.
- **Workaround or suggestion:** We translate afterwards with Sarvam Translate. A response-language parameter would help.
- **Submitted:** no

## 2026-12-27 | sarvam-105b | Answers famous books from memory (spoiler risk)
- **Tried:** "Tell me about Pemberley" at chapter 4 of Pride and Prejudice with a strict "only from the given passages" prompt.
- **Expected / got:** A refusal; the pin reply hinted at a later trip to Derbyshire. Also invented a place name ("Netherrent") and wrong coordinates (London at 52.59°N; "Newcastle" placed in England when the book means New Castle, Delaware).
- **Workaround or suggestion:** Fixed safe wording for future questions, Prism leak check, quotes verified against the text. Our spoiler eval is now 0 leaks in 16 probes.
- **Submitted:** no

## 2026-12-27 | sarvam-prism | Score scale and false positives
- **Tried:** score questions with 5 criteria; noul spoiler checks.
- **Expected / got:** Score runs 0..N-1 (only clear from the `legend` field), which we first read as 0..1. A noul check flagged a fully grounded interview answer at 0.93; rewording the question separated cleanly (0.09 vs 0.97).
- **Workaround or suggestion:** State the score scale in the docs; document how question wording affects noul calibration.
- **Submitted:** no

## 2026-12-27 | sarvam-translate:v1 | Short UI strings translated too literally
- **Tried:** UI catalogue en → hi ("streak", "Share your take").
- **Expected / got:** "लकीर" (a drawn line) for streak; "अपना ले लो" for "Share your take".
- **Workaround or suggestion:** A context or glossary parameter for UI strings.
- **Submitted:** no

## 2026-12-27 | Embeddings (embeddinggemma-2) | Not in the sarvamai SDK
- **Tried:** embeddings from Python with the official SDK.
- **Expected / got:** No SDK method; docs use the OpenAI SDK. We call POST /v2/embeddings directly. Works well (768-d, good retrieval).
- **Workaround or suggestion:** Add `client.embeddings.create` to sarvamai.
- **Submitted:** no
