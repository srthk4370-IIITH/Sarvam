"""Every Sarvam model ID and voice used by the app, defined in one place.

Checked against the Sarvam docs and the sarvamai SDK (0.1.52) on 26 December 2026.
"""

LLM = "sarvam-105b"
LLM_CONVERSATIONS = "sarvam-105b-conversations"
DECISIONS = "sarvam-prism"
STT = "saaras:v4"
TTS = "bulbul:v4-flash"
TRANSLATE = "sarvam-translate:v1"
TRANSLATE_COLLOQUIAL = "mayura:v1"
VISION = "sarvam-vision-v1"
EMBEDDINGS = "embeddinggemma-2"
DICTATE = "dictate-v1"

# Narration voice per language for read-aloud (bulbul:v4-flash persona voices).
NARRATOR_VOICES: dict[str, str] = {
    "en-IN": "shubh_en_audiobook",
    "hi-IN": "simran_hi_narration",
    "ta-IN": "gokul_ta_narration",
    "te-IN": "tarun_te_narration",
    "kn-IN": "chaitra_kn_narration",
    "mr-IN": "neha_mr_narration",
    "pa-IN": "harpreet_pa_narration",
    "bn-IN": "bimal_bn_suspense",
    "gu-IN": "pooja_gu_conversational",
}

LANGUAGE_NAMES: dict[str, str] = {
    "en-IN": "English",
    "hi-IN": "हिन्दी (Hindi)",
    "ta-IN": "தமிழ் (Tamil)",
    "te-IN": "తెలుగు (Telugu)",
    "kn-IN": "ಕನ್ನಡ (Kannada)",
    "mr-IN": "मराठी (Marathi)",
    "pa-IN": "ਪੰਜਾਬੀ (Punjabi)",
    "bn-IN": "বাংলা (Bengali)",
    "gu-IN": "ગુજરાતી (Gujarati)",
}

TRANSLATE_MAX_CHARS = 2000  # sarvam-translate:v1 input limit
TTS_MAX_CHARS = 2500  # bulbul text limit per request
