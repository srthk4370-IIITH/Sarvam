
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
