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
    "en-IN": "aditi_en_stories",
    "hi-IN": "shubh_hi_stories_dramatic",
    "ta-IN": "gokul_ta_narration",
    "te-IN": "harika_te_stories_dramatic",
    "kn-IN": "chaitra_kn_narration",
    "mr-IN": "rupali_mr_stories",
    "pa-IN": "harpreet_pa_narration",
    "bn-IN": "bimal_bn_suspense",
    "gu-IN": "pooja_gu_conversational",
}

# Storytelling narrators by kind of book or scene, in order of preference (bulbul:v4-flash personas; names checked
# against the speaker list the API returns, 27 Dec 2026). Used only when the reader hasn't picked a narrator.
GENRE_NARRATORS: dict[str, dict[str, tuple[str, ...]]] = {
    "en-IN": {
        "suspense": ("rustom_en_suspense", "varun_en_suspense"),
        "romance": ("chandrika_en_stories", "ishita_en_stories"),
        "epic": ("shubh_en_audiobook", "sarang_en_narration"),
        "children": ("nupur_en_kids",),
        "biography": ("girish_en_documentary",),
        "study": ("shubh_en_narration_gentle",),
    },
    "hi-IN": {
        "suspense": ("mukul_hi_suspense",),
        "romance": ("sanchita_hi_romantic",),
        "epic": ("shubh_hi_stories_mixed",),
        "children": ("chhavi_hi_kids", "kunal_hi_kids"),
        "biography": ("ratan_hi_documentary", "anand_hi_documentary"),
    },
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

MAYURA_MAX_CHARS = 1000  # mayura:v1 input limit
MAYURA_LANGUAGES = ("en-IN", "bn-IN", "gu-IN", "hi-IN", "kn-IN", "ml-IN", "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN")
CLONE_MAX_CHARS = 1000  # POST /voices/clone text limit
CLONED_VOICE_PREFIX = "svc-"  # ids returned by POST /voices/create
