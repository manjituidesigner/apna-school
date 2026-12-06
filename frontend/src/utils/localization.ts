import AsyncStorage from '@react-native-async-storage/async-storage';

export type SupportedLanguage = 'English' | 'Hindi' | 'Punjabi' | string;

const USER_LANG_KEY = 'apna_school_user_language_pref';

const LOCALE_MAP: Record<string, string> = {
  English: 'en-IN',
  Hindi: 'hi-IN',
  Punjabi: 'pa-IN',
};

const TRANSLATIONS: Record<string, Record<string, string>> = {
  English: {
    'settings.title': 'School Settings',
    'settings.subtitle': 'Configure school preferences, application behaviour, security and operational settings.',
    'settings.save': 'Save Changes',
    'settings.reset': 'Reset to Default',
    'settings.cancel': 'Cancel',
    'settings.unsaved': 'You have unsaved changes in this section.',
  },
  Hindi: {
    'settings.title': 'स्कूल सेटिंग्स',
    'settings.subtitle': 'स्कूल की प्राथमिकताएँ, सुरक्षा, सूचनाएँ और संचालन नियम कॉन्फ़िगर करें।',
    'settings.save': 'परिवर्तन सहेजें',
    'settings.reset': 'डिफ़ॉल्ट पर रीसेट करें',
    'settings.cancel': 'रद्द करें',
    'settings.unsaved': 'इस अनुभाग में सहेजे न गए परिवर्तन हैं।',
  },
  Punjabi: {
    'settings.title': 'ਸਕੂਲ ਸੈਟਿੰਗਾਂ',
    'settings.subtitle': 'ਸਕੂਲ ਦੀਆਂ ਤਰਜੀਹਾਂ, ਸੁਰੱਖਿਆ, ਸੂਚਨਾਵਾਂ ਅਤੇ ਕਾਰਜ ਪ੍ਰਣਾਲੀ ਸੈੱਟ ਕਰੋ।',
    'settings.save': 'ਤਬਦੀਲੀਆਂ ਸੰਭਾਲੋ',
    'settings.reset': 'ਡਿਫੌਲਟ ਤੇ ਰੀਸੈਟ ਕਰੋ',
    'settings.cancel': 'ਰੱਦ ਕਰੋ',
    'settings.unsaved': 'ਇਸ ਭਾਗ ਵਿੱਚ ਅਣ-ਸੰਭਾਲੀਆਂ ਤਬਦੀਲੀਆਂ ਹਨ।',
  },
};

export function translateKey(
  key: string,
  language: SupportedLanguage = 'English',
  overrides?: Record<string, string>
): string {
  if (overrides && overrides[key]) return overrides[key];
  const dict = TRANSLATIONS[language] || TRANSLATIONS.English;
  return dict[key] || TRANSLATIONS.English[key] || key;
}

export function formatSchoolCurrency(
  amount: number,
  currency = 'INR',
  numberLocale = 'en-IN'
): string {
  try {
    return new Intl.NumberFormat(numberLocale, {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function formatSchoolNumber(value: number, numberLocale = 'en-IN'): string {
  try {
    return new Intl.NumberFormat(numberLocale).format(value);
  } catch {
    return String(value);
  }
}

export function formatSchoolDate(
  date: Date,
  language: SupportedLanguage = 'English',
  timezone = 'Asia/Kolkata'
): string {
  const locale = LOCALE_MAP[language] || 'en-IN';
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: timezone,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export async function getUserLanguagePreference(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(USER_LANG_KEY);
  } catch {
    return null;
  }
}

export async function setUserLanguagePreference(lang: string | null): Promise<void> {
  try {
    if (!lang) {
      await AsyncStorage.removeItem(USER_LANG_KEY);
    } else {
      await AsyncStorage.setItem(USER_LANG_KEY, lang);
    }
  } catch {
    // Ignore storage error
  }
}
