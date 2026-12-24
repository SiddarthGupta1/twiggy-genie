export type Language = "English" | "Hinglish" | "Hindi";

/** Common Hindi words as people type them. None of them is also an everyday English word. */
const HINDI_WORDS = new Set(
  `aaj aap accha acha andar aur batao bhai bhej bhi bhook bhookh chahiye chalega dedo dena dikha dikhao
  gaya haan hai hain hoga hoon ispe isme jaldi jaisa jo kaisa kar karde kardo karna karo kaunsa khana
  khaana khata khati khilao kitna kitne ko koi kuch kya kyun lagi lao liye mangao mangwa mat matlab meetha
  mein mera mere mujhe nahi nahin namkeen paani phir raha sab sasta saste sath se teekha thoda toh
  tum wala wali yaar yaad zyada`.split(/\s+/),
);

/** Shorter than this, a message like "yes" or "make it two" doesn't show which language is in use. */
const DECISIVE_WORDS = 6;

/**
 * The language to reply in, from the newest message that makes it clear. Small models follow
 * "reply in the user's language" unreliably, so this is decided here instead.
 */
export function replyLanguage(userMessages: readonly string[]): Language {
  for (const text of userMessages.toReversed()) {
    if (/\p{Script=Devanagari}/u.test(text)) return "Hindi";
    const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
    const hindi = words.filter((word) => HINDI_WORDS.has(word)).length;
    if (hindi >= 2 || (hindi === 1 && words.length <= 3)) return "Hinglish";
    if (words.length >= DECISIVE_WORDS) return "English";
  }
  return "English";
}
