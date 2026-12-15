/**
 * Languages offered by the voice tools. `code` is what the API receives;
 * `speech` is the regional tag the browser's live speech preview needs.
 */
export interface VoiceLanguage {
  code: string
  label: string
  speech: string
}

export const AUTO_LANGUAGE = "auto"

export const VOICE_LANGUAGES: VoiceLanguage[] = [
  { code: "en", label: "English", speech: "en-US" },
  { code: "es", label: "Spanish", speech: "es-ES" },
  { code: "fr", label: "French", speech: "fr-FR" },
  { code: "de", label: "German", speech: "de-DE" },
  { code: "it", label: "Italian", speech: "it-IT" },
  { code: "pt", label: "Portuguese", speech: "pt-BR" },
  { code: "nl", label: "Dutch", speech: "nl-NL" },
  { code: "pl", label: "Polish", speech: "pl-PL" },
  { code: "ro", label: "Romanian", speech: "ro-RO" },
  { code: "sv", label: "Swedish", speech: "sv-SE" },
  { code: "el", label: "Greek", speech: "el-GR" },
  { code: "tr", label: "Turkish", speech: "tr-TR" },
  { code: "ru", label: "Russian", speech: "ru-RU" },
  { code: "uk", label: "Ukrainian", speech: "uk-UA" },
  { code: "ar", label: "Arabic", speech: "ar-SA" },
  { code: "he", label: "Hebrew", speech: "he-IL" },
  { code: "fa", label: "Persian", speech: "fa-IR" },
  { code: "hi", label: "Hindi", speech: "hi-IN" },
  { code: "bn", label: "Bengali", speech: "bn-IN" },
  { code: "ur", label: "Urdu", speech: "ur-PK" },
  { code: "zh", label: "Chinese (Mandarin)", speech: "zh-CN" },
  { code: "ja", label: "Japanese", speech: "ja-JP" },
  { code: "ko", label: "Korean", speech: "ko-KR" },
  { code: "vi", label: "Vietnamese", speech: "vi-VN" },
  { code: "th", label: "Thai", speech: "th-TH" },
  { code: "id", label: "Indonesian", speech: "id-ID" },
  { code: "ms", label: "Malay", speech: "ms-MY" },
  { code: "fil", label: "Filipino", speech: "fil-PH" },
  { code: "sw", label: "Swahili", speech: "sw-KE" },
]

export function findLanguage(code: string | null | undefined): VoiceLanguage | undefined {
  if (!code) return undefined
  const primary = code.toLowerCase().split("-")[0]
  return VOICE_LANGUAGES.find((l) => l.code === primary)
}

/**
 * Regional tag for the browser's speech recognizer. "auto" has no
 * equivalent there, so it falls back to the browser's own language.
 */
export function speechTagFor(code: string, browserLanguage?: string): string {
  if (code !== AUTO_LANGUAGE) return findLanguage(code)?.speech ?? code
  return browserLanguage || "en-US"
}
