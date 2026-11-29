export const LOCALES = ["en", "tr", "es", "it", "zh", "ko", "hi"] as const;
export type Locale = (typeof LOCALES)[number];

export const localeNames: Record<Locale, string> = {
  en: "English", tr: "Türkçe", es: "Español", it: "Italiano", zh: "中文", ko: "한국어", hi: "हिन्दी",
};

type Copy = {
  extract: string; library: string; settings: string; localOnly: string; hero: string; intro: string;
  analyze: string; quick: string; deep: string; recent: string; analysisSettings: string;
  interfaceLanguage: string; exportLanguage: string; theme: string; save: string; saved: string;
  viewport: string; analysisDepth: string; screenshots: string; timeout: string; maxElements: string;
};

const english: Copy = {
  extract: "Extract", library: "Library", settings: "Settings", localOnly: "Local, deterministic design intelligence",
  hero: "Read the DNA of any interface.", intro: "Paste a URL. DesignDNA renders it locally, measures real CSS, then distils its visual genome into tokens, a Tailwind v4 theme and a DESIGN.md your coding tools can follow.",
  analyze: "Analyze Website", quick: "Quick Scan", deep: "Deep Scan", recent: "Recent", analysisSettings: "Analysis settings",
  interfaceLanguage: "Interface language", exportLanguage: "Export language", theme: "Theme", save: "Save settings", saved: "Saved",
  viewport: "Default viewport", analysisDepth: "Analysis depth", screenshots: "Screenshots", timeout: "Browser timeout (seconds)", maxElements: "Maximum analyzed elements",
};

const copies: Partial<Record<Locale, Copy>> = {
  tr: { ...english, extract: "Çıkar", library: "Kütüphane", settings: "Ayarlar", localOnly: "Yerel, deterministik tasarım zekâsı", hero: "Her arayüzün DNA'sını okuyun.", intro: "Bir URL yapıştırın. DesignDNA sayfayı yerelde işler, gerçek CSS'i ölçer; görsel genomunu token'lara, Tailwind v4 temasına ve kodlama araçlarınızın takip edebileceği bir DESIGN.md dosyasına dönüştürür.", analyze: "Siteyi Analiz Et", quick: "Hızlı Tarama", deep: "Derin Tarama", recent: "Son Analizler", analysisSettings: "Analiz ayarları", interfaceLanguage: "Arayüz dili", exportLanguage: "Dışa aktarma dili", theme: "Tema", save: "Ayarları kaydet", saved: "Kaydedildi", viewport: "Varsayılan görünüm", analysisDepth: "Analiz derinliği", screenshots: "Ekran görüntüleri", timeout: "Tarayıcı zaman aşımı (sn)", maxElements: "En fazla analiz edilen öğe" },
  es: { ...english, extract: "Extraer", library: "Biblioteca", settings: "Ajustes", hero: "Lee el ADN de cualquier interfaz.", analyze: "Analizar sitio", quick: "Análisis rápido", deep: "Análisis profundo", recent: "Recientes", analysisSettings: "Ajustes de análisis", interfaceLanguage: "Idioma de la interfaz", save: "Guardar ajustes", saved: "Guardado" },
  it: { ...english, extract: "Estrai", library: "Libreria", settings: "Impostazioni", hero: "Leggi il DNA di qualsiasi interfaccia.", analyze: "Analizza sito", quick: "Scansione rapida", deep: "Scansione profonda", recent: "Recenti", analysisSettings: "Impostazioni di analisi", interfaceLanguage: "Lingua dell'interfaccia", save: "Salva impostazioni", saved: "Salvato" },
  zh: { ...english, extract: "提取", library: "资料库", settings: "设置", hero: "读取任意界面的 DNA。", analyze: "分析网站", quick: "快速扫描", deep: "深度扫描", recent: "最近项目", analysisSettings: "分析设置", interfaceLanguage: "界面语言", save: "保存设置", saved: "已保存" },
  ko: { ...english, extract: "추출", library: "라이브러리", settings: "설정", hero: "모든 인터페이스의 DNA를 읽으세요.", analyze: "웹사이트 분석", quick: "빠른 스캔", deep: "심층 스캔", recent: "최근 항목", analysisSettings: "분석 설정", interfaceLanguage: "인터페이스 언어", save: "설정 저장", saved: "저장됨" },
  hi: { ...english, extract: "निकालें", library: "लाइब्रेरी", settings: "सेटिंग्स", hero: "किसी भी इंटरफ़ेस का DNA पढ़ें।", analyze: "वेबसाइट विश्लेषित करें", quick: "त्वरित स्कैन", deep: "गहन स्कैन", recent: "हाल के", analysisSettings: "विश्लेषण सेटिंग्स", interfaceLanguage: "इंटरफ़ेस भाषा", save: "सेटिंग्स सहेजें", saved: "सहेजा गया" },
};

export function copyFor(locale?: string): Copy { return copies[locale as Locale] ?? english; }
