'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';

export interface LanguagePrefs {
  appLanguage: string;
  region: string;
  translateLanguage: string;
  autoTranslate: boolean;
  bilingualSubs: boolean;
}

const DEFAULT_PREFS: LanguagePrefs = {
  appLanguage: 'en',
  region: 'LK',
  translateLanguage: 'en',
  autoTranslate: false,
  bilingualSubs: true,
};

const DICTIONARIES: Record<string, Record<string, string>> = {
  en: {
    'nav.for-you': 'For You',
    'nav.explore': 'Explore',
    'nav.following': 'Following',
    'nav.friends': 'Friends',
    'nav.live': 'LIVE',
    'nav.messages': 'Messages',
    'nav.profile': 'Profile',
    'nav.creators': 'Creators',
    'nav.discover': 'Discover',
    'nav.home': 'Home',
    'nav.inbox': 'Inbox',
    'nav.get-coins': 'Get Coins',
    'nav.studio': 'Studio',
    'top.upload': 'Upload',
    'top.login': 'Log in',
    'top.signup': 'Sign up',
    'top.view-profile': 'View profile',
    'top.wallet': 'Wallet',
    'top.settings': 'Settings',
    'top.add-account': 'Add another account',
    'top.language': 'Language',
    'top.help': 'Help',
    'top.logout': 'Log out',
    'settings.account': 'Account',
    'settings.privacy': 'Privacy',
    'settings.security': 'Security',
    'settings.notifications': 'Notifications',
    'settings.content': 'Content preferences',
    'settings.language': 'Language',
    'settings.linked': 'Linked accounts',
    'settings.data': 'Your data',
    'settings.delete': 'Delete account',
    'help.title': 'How can we help?',
    'help.search': 'Search help articles',
  },
  es: {
    'nav.for-you': 'Para ti',
    'nav.explore': 'Explorar',
    'nav.following': 'Siguiendo',
    'nav.friends': 'Amigos',
    'nav.live': 'En vivo',
    'nav.messages': 'Mensajes',
    'nav.profile': 'Perfil',
    'nav.creators': 'Creadores',
    'nav.discover': 'Descubrir',
    'nav.home': 'Inicio',
    'nav.inbox': 'Bandeja',
    'nav.get-coins': 'Monedas',
    'nav.studio': 'Estudio',
    'top.upload': 'Subir',
    'top.login': 'Iniciar sesión',
    'top.signup': 'Registrarse',
    'top.view-profile': 'Ver perfil',
    'top.wallet': 'Billetera',
    'top.settings': 'Ajustes',
    'top.add-account': 'Añadir otra cuenta',
    'top.language': 'Idioma',
    'top.help': 'Ayuda',
    'top.logout': 'Cerrar sesión',
    'settings.account': 'Cuenta',
    'settings.privacy': 'Privacidad',
    'settings.security': 'Seguridad',
    'settings.notifications': 'Notificaciones',
    'settings.content': 'Preferencias de contenido',
    'settings.language': 'Idioma',
    'settings.linked': 'Cuentas vinculadas',
    'settings.data': 'Tus datos',
    'settings.delete': 'Eliminar cuenta',
    'help.title': '¿En qué podemos ayudarte?',
    'help.search': 'Buscar artículos de ayuda',
  },
  fr: {
    'nav.for-you': 'Pour toi',
    'nav.explore': 'Explorer',
    'nav.following': 'Abonnements',
    'nav.friends': 'Amis',
    'nav.live': 'LIVE',
    'nav.messages': 'Messages',
    'nav.profile': 'Profil',
    'nav.creators': 'Créateurs',
    'nav.discover': 'Découvrir',
    'nav.home': 'Accueil',
    'nav.inbox': 'Boîte',
    'nav.get-coins': 'Jetons',
    'nav.studio': 'Studio',
    'top.upload': 'Publier',
    'top.login': 'Connexion',
    'top.signup': "S'inscrire",
    'top.view-profile': 'Voir le profil',
    'top.wallet': 'Portefeuille',
    'top.settings': 'Paramètres',
    'top.add-account': 'Ajouter un compte',
    'top.language': 'Langue',
    'top.help': 'Aide',
    'top.logout': 'Déconnexion',
    'settings.account': 'Compte',
    'settings.privacy': 'Confidentialité',
    'settings.security': 'Sécurité',
    'settings.notifications': 'Notifications',
    'settings.content': 'Préférences de contenu',
    'settings.language': 'Langue',
    'settings.linked': 'Comptes liés',
    'settings.data': 'Vos données',
    'settings.delete': 'Supprimer le compte',
    'help.title': 'Comment pouvons-nous vous aider ?',
    'help.search': "Rechercher dans l'aide",
  },
  de: {
    'nav.for-you': 'Für dich',
    'nav.explore': 'Entdecken',
    'nav.following': 'Folge ich',
    'nav.friends': 'Freunde',
    'nav.live': 'LIVE',
    'nav.messages': 'Nachrichten',
    'nav.profile': 'Profil',
    'nav.creators': 'Creator',
    'nav.discover': 'Trends',
    'nav.home': 'Start',
    'nav.inbox': 'Postfach',
    'nav.get-coins': 'Münzen',
    'nav.studio': 'Studio',
    'top.upload': 'Hochladen',
    'top.login': 'Anmelden',
    'top.signup': 'Registrieren',
    'top.view-profile': 'Profil ansehen',
    'top.wallet': 'Wallet',
    'top.settings': 'Einstellungen',
    'top.add-account': 'Konto hinzufügen',
    'top.language': 'Sprache',
    'top.help': 'Hilfe',
    'top.logout': 'Abmelden',
    'settings.account': 'Konto',
    'settings.privacy': 'Datenschutz',
    'settings.security': 'Sicherheit',
    'settings.notifications': 'Benachrichtigungen',
    'settings.content': 'Inhaltseinstellungen',
    'settings.language': 'Sprache',
    'settings.linked': 'Verknüpfte Konten',
    'settings.data': 'Deine Daten',
    'settings.delete': 'Konto löschen',
    'help.title': 'Wie können wir helfen?',
    'help.search': 'Hilfeartikel durchsuchen',
  },
  pt: {
    'nav.for-you': 'Para você',
    'nav.explore': 'Explorar',
    'nav.following': 'Seguindo',
    'nav.friends': 'Amigos',
    'nav.live': 'AO VIVO',
    'nav.messages': 'Mensagens',
    'nav.profile': 'Perfil',
    'nav.creators': 'Criadores',
    'nav.discover': 'Descobrir',
    'nav.home': 'Início',
    'nav.inbox': 'Caixa',
    'nav.get-coins': 'Moedas',
    'nav.studio': 'Estúdio',
    'top.upload': 'Enviar',
    'top.login': 'Entrar',
    'top.signup': 'Cadastrar',
    'top.view-profile': 'Ver perfil',
    'top.wallet': 'Carteira',
    'top.settings': 'Configurações',
    'top.add-account': 'Adicionar conta',
    'top.language': 'Idioma',
    'top.help': 'Ajuda',
    'top.logout': 'Sair',
    'settings.account': 'Conta',
    'settings.privacy': 'Privacidade',
    'settings.security': 'Segurança',
    'settings.notifications': 'Notificações',
    'settings.content': 'Preferências de conteúdo',
    'settings.language': 'Idioma',
    'settings.linked': 'Contas vinculadas',
    'settings.data': 'Seus dados',
    'settings.delete': 'Excluir conta',
    'help.title': 'Como podemos ajudar?',
    'help.search': 'Pesquisar artigos de ajuda',
  },
  si: {
    'nav.for-you': 'ඔබ සඳහා',
    'nav.explore': 'ගවේෂණය',
    'nav.following': 'අනුගමනය',
    'nav.friends': 'මිතුරන්',
    'nav.live': 'සජීවී',
    'nav.messages': 'පණිවිඩ',
    'nav.profile': 'පැතිකඩ',
    'nav.creators': 'නිර්මාණකරුවන්',
    'nav.discover': 'සොයන්න',
    'nav.home': 'මුල් පිටුව',
    'nav.inbox': 'ලැබීම්',
    'nav.get-coins': 'කාසි',
    'nav.studio': 'ස්ටුඩියෝ',
    'top.upload': 'උඩුගත',
    'top.login': 'පිවිසෙන්න',
    'top.signup': 'ලියාපදිංචි වන්න',
    'top.view-profile': 'පැතිකඩ බලන්න',
    'top.wallet': 'පසුම්බිය',
    'top.settings': 'සැකසුම්',
    'top.add-account': 'වෙනත් ගිණුමක් එක් කරන්න',
    'top.language': 'භාෂාව',
    'top.help': 'උපකාර',
    'top.logout': 'ඉවත් වන්න',
    'settings.account': 'ගිණුම',
    'settings.privacy': 'පෞද්ගලිකත්වය',
    'settings.security': 'ආරක්ෂාව',
    'settings.notifications': 'දැනුම්දීම්',
    'settings.content': 'අන්තර්ගත මනාප',
    'settings.language': 'භාෂාව',
    'settings.linked': 'සම්බන්ධ කළ ගිණුම්',
    'settings.data': 'ඔබේ දත්ත',
    'settings.delete': 'ගිණුම මකන්න',
    'help.title': 'අපි ඔබට උදව් කරන්නේ කෙසේද?',
    'help.search': 'උපකාර ලිපි සොයන්න',
  },
  ta: {
    'nav.for-you': 'உங்களுக்காக',
    'nav.explore': 'ஆராய்க',
    'nav.following': 'பின்தொடர்பவை',
    'nav.friends': 'நண்பர்கள்',
    'nav.live': 'நேரலை',
    'nav.messages': 'செய்திகள்',
    'nav.profile': 'சுயவிவரம்',
    'nav.creators': 'படைப்பாளர்கள்',
    'nav.discover': 'கண்டறிக',
    'nav.home': 'முகப்பு',
    'nav.inbox': 'அஞ்சல்',
    'nav.get-coins': 'நாணயங்கள்',
    'nav.studio': 'ஸ்டுடியோ',
    'top.upload': 'பதிவேற்று',
    'top.login': 'உள்நுழைக',
    'top.signup': 'பதிவு செய்க',
    'top.view-profile': 'சுயவிவரத்தைக் காண்க',
    'top.wallet': 'வாலட்',
    'top.settings': 'அமைப்புகள்',
    'top.add-account': 'வேறு கணக்கைச் சேர்க்க',
    'top.language': 'மொழி',
    'top.help': 'உதவி',
    'top.logout': 'வெளியேறு',
    'settings.account': 'கணக்கு',
    'settings.privacy': 'தனியுரிமை',
    'settings.security': 'பாதுகாப்பு',
    'settings.notifications': 'அறிவிப்புகள்',
    'settings.content': 'உள்ளடக்க விருப்பங்கள்',
    'settings.language': 'மொழி',
    'settings.linked': 'இணைக்கப்பட்ட கணக்குகள்',
    'settings.data': 'உங்கள் தரவு',
    'settings.delete': 'கணக்கை நீக்கு',
    'help.title': 'நாம் எப்படி உதவலாம்?',
    'help.search': 'உதவி கட்டுரைகளைத் தேடு',
  },
  hi: {
    'nav.for-you': 'आपके लिए',
    'nav.explore': 'एक्सप्लोर',
    'nav.following': 'फ़ॉलोइंग',
    'nav.friends': 'दोस्त',
    'nav.live': 'लाइव',
    'nav.messages': 'संदेश',
    'nav.profile': 'प्रोफ़ाइल',
    'nav.creators': 'क्रिएटर्स',
    'nav.discover': 'खोजें',
    'nav.home': 'होम',
    'nav.inbox': 'इनबॉक्स',
    'nav.get-coins': 'कॉइन्स',
    'nav.studio': 'स्टूडियो',
    'top.upload': 'अपलोड',
    'top.login': 'लॉग इन',
    'top.signup': 'साइन अप',
    'top.view-profile': 'प्रोफ़ाइल देखें',
    'top.wallet': 'वॉलेट',
    'top.settings': 'सेटिंग्स',
    'top.add-account': 'दूसरा खाता जोड़ें',
    'top.language': 'भाषा',
    'top.help': 'सहायता',
    'top.logout': 'लॉग आउट',
    'settings.account': 'खाता',
    'settings.privacy': 'गोपनीयता',
    'settings.security': 'सुरक्षा',
    'settings.notifications': 'सूचनाएं',
    'settings.content': 'सामग्री प्राथमिकताएं',
    'settings.language': 'भाषा',
    'settings.linked': 'लिंक किए गए खाते',
    'settings.data': 'आपका डेटा',
    'settings.delete': 'खाता हटाएं',
    'help.title': 'हम आपकी क्या मदद कर सकते हैं?',
    'help.search': 'सहायता लेख खोजें',
  },
  ja: {
    'nav.for-you': 'おすすめ',
    'nav.explore': '見つける',
    'nav.following': 'フォロー中',
    'nav.friends': '友達',
    'nav.live': 'LIVE',
    'nav.messages': 'メッセージ',
    'nav.profile': 'プロフィール',
    'nav.creators': 'クリエイター',
    'nav.discover': 'トレンド',
    'nav.home': 'ホーム',
    'nav.inbox': '通知',
    'nav.get-coins': 'コイン',
    'nav.studio': 'スタジオ',
    'top.upload': '投稿',
    'top.login': 'ログイン',
    'top.signup': '登録',
    'top.view-profile': 'プロフィールを見る',
    'top.wallet': 'ウォレット',
    'top.settings': '設定',
    'top.add-account': 'アカウントを追加',
    'top.language': '言語',
    'top.help': 'ヘルプ',
    'top.logout': 'ログアウト',
    'settings.account': 'アカウント',
    'settings.privacy': 'プライバシー',
    'settings.security': 'セキュリティ',
    'settings.notifications': '通知',
    'settings.content': 'コンテンツ設定',
    'settings.language': '言語',
    'settings.linked': '連携アカウント',
    'settings.data': 'データ管理',
    'settings.delete': 'アカウント削除',
    'help.title': 'ヘルプセンター',
    'help.search': 'ヘルプ記事を検索',
  },
  ko: {
    'nav.for-you': '추천',
    'nav.explore': '탐색',
    'nav.following': '팔로잉',
    'nav.friends': '친구',
    'nav.live': '라이브',
    'nav.messages': '메시지',
    'nav.profile': '프로필',
    'nav.creators': '크리에이터',
    'nav.discover': '인기 태그',
    'nav.home': '홈',
    'nav.inbox': '알림',
    'nav.get-coins': '코인',
    'nav.studio': '스튜디오',
    'top.upload': '업로드',
    'top.login': '로그인',
    'top.signup': '가입하기',
    'top.view-profile': '프로필 보기',
    'top.wallet': '지갑',
    'top.settings': '설정',
    'top.add-account': '다른 계정 추가',
    'top.language': '언어',
    'top.help': '도움말',
    'top.logout': '로그아웃',
    'settings.account': '계정',
    'settings.privacy': '개인정보',
    'settings.security': '보안',
    'settings.notifications': '알림',
    'settings.content': '콘텐츠 기본 설정',
    'settings.language': '언어',
    'settings.linked': '연결된 계정',
    'settings.data': '내 데이터',
    'settings.delete': '계정 삭제',
    'help.title': '무엇을 도와드릴까요?',
    'help.search': '도움말 문서 검색',
  },
  zh: {
    'nav.for-you': '推荐',
    'nav.explore': '探索',
    'nav.following': '关注',
    'nav.friends': '朋友',
    'nav.live': '直播',
    'nav.messages': '消息',
    'nav.profile': '我的',
    'nav.creators': '创作者',
    'nav.discover': '发现',
    'nav.home': '首页',
    'nav.inbox': '收件箱',
    'nav.get-coins': '金币',
    'nav.studio': '工作室',
    'top.upload': '上传',
    'top.login': '登录',
    'top.signup': '注册',
    'top.view-profile': '查看个人主页',
    'top.wallet': '钱包',
    'top.settings': '设置',
    'top.add-account': '添加账号',
    'top.language': '语言',
    'top.help': '帮助',
    'top.logout': '退出登录',
    'settings.account': '账号',
    'settings.privacy': '隐私',
    'settings.security': '安全',
    'settings.notifications': '通知',
    'settings.content': '内容偏好',
    'settings.language': '语言',
    'settings.linked': '关联账号',
    'settings.data': '你的数据',
    'settings.delete': '注销账号',
    'help.title': '有什么可以帮您？',
    'help.search': '搜索帮助文章',
  },
  ar: {
    'nav.for-you': 'لك',
    'nav.explore': 'استكشف',
    'nav.following': 'أتابعهم',
    'nav.friends': 'الأصدقاء',
    'nav.live': 'مباشر',
    'nav.messages': 'الرسائل',
    'nav.profile': 'الملف الشخصي',
    'nav.creators': 'المبدعون',
    'nav.discover': 'اكتشف',
    'nav.home': 'الرئيسية',
    'nav.inbox': 'الوارد',
    'nav.get-coins': 'العملات',
    'nav.studio': 'الاستوديو',
    'top.upload': 'رفع',
    'top.login': 'تسجيل الدخول',
    'top.signup': 'إنشاء حساب',
    'top.view-profile': 'عرض الملف الشخصي',
    'top.wallet': 'المحفظة',
    'top.settings': 'الإعدادات',
    'top.add-account': 'إضافة حساب آخر',
    'top.language': 'اللغة',
    'top.help': 'المساعدة',
    'top.logout': 'تسجيل الخروج',
    'settings.account': 'الحساب',
    'settings.privacy': 'الخصوصية',
    'settings.security': 'الأمان',
    'settings.notifications': 'الإشعارات',
    'settings.content': 'تفضيلات المحتوى',
    'settings.language': 'اللغة',
    'settings.linked': 'الحسابات المرتبطة',
    'settings.data': 'بياناتك',
    'settings.delete': 'حذف الحساب',
    'help.title': 'كيف يمكننا مساعدتك؟',
    'help.search': 'ابحث في مقالات المساعدة',
  },
};

interface LanguageContextValue {
  prefs: LanguagePrefs;
  setPrefs: (next: LanguagePrefs) => void;
  t: (key: string, fallback: string) => string;
  translateTexts: (texts: string[], targetLang?: string, source?: string) => Promise<string[]>;
}

const LanguageContext = createContext<LanguageContextValue>({
  prefs: DEFAULT_PREFS,
  setPrefs: () => {},
  t: (_key, fallback) => fallback,
  translateTexts: async (texts) => texts,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefsState] = useState<LanguagePrefs>(DEFAULT_PREFS);
  const localMutationRef = useRef(0);
  const accessToken = useAuth((s) => s.accessToken);
  const isLoggedIn = useAuth((s) => s.isLoggedIn);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('xhare-language');
      if (saved) {
        const parsed = JSON.parse(saved);
        const merged = { ...DEFAULT_PREFS, ...parsed };
        setPrefsState(merged);
        document.documentElement.lang = merged.appLanguage;
        document.documentElement.dir = merged.appLanguage === 'ar' ? 'rtl' : 'ltr';
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!isLoggedIn && !accessToken) return;
    let active = true;
    const mutationAtStart = localMutationRef.current;
    void (async () => {
      const token = accessToken || (await useAuth.getState().ensureAccessToken());
      if (!token || !active) return;
      const res = await fetch(`${getApiBase()}/settings/language`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => null);
      // Do not let an in-flight GET overwrite a newer user language switch
      if (res?.ok && active && localMutationRef.current === mutationAtStart) {
        const raw = await res.json();
        const data = raw?.data ?? raw;
        if (data?.appLanguage) {
          const merged = { ...DEFAULT_PREFS, ...data };
          setPrefsState(merged);
          document.documentElement.lang = merged.appLanguage;
          document.documentElement.dir = merged.appLanguage === 'ar' ? 'rtl' : 'ltr';
          try {
            localStorage.setItem('xhare-language', JSON.stringify(merged));
          } catch {}
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [accessToken, isLoggedIn]);

  const setPrefs = useCallback((next: LanguagePrefs) => {
    localMutationRef.current += 1;
    setPrefsState(next);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next.appLanguage;
      document.documentElement.dir = next.appLanguage === 'ar' ? 'rtl' : 'ltr';
    }
    try {
      localStorage.setItem('xhare-language', JSON.stringify(next));
    } catch {}

    // Persist immediately to PostgreSQL for authenticated users so hard refreshes & other routes keep the selection
    const authState = useAuth.getState();
    if (authState.isLoggedIn || authState.accessToken) {
      void (async () => {
        const token = authState.accessToken || (await authState.ensureAccessToken());
        if (!token) return;
        await fetch(`${getApiBase()}/settings/language`, {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(next),
        }).catch(() => {});
      })();
    }
  }, []);

  const t = useCallback(
    (key: string, fallback: string) => {
      const dict = DICTIONARIES[prefs.appLanguage];
      return dict?.[key] ?? DICTIONARIES.en?.[key] ?? fallback;
    },
    [prefs.appLanguage],
  );

  const translateTexts = useCallback(
    async (texts: string[], targetLang?: string, source = 'auto') => {
      const target = targetLang || prefs.translateLanguage || prefs.appLanguage || 'en';
      if (texts.length === 0) return texts;
      try {
        const res = await fetch(`${getApiBase()}/translate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ q: texts, target, source }),
        });
        if (!res.ok) return texts;
        const json = await res.json();
        const data = json?.data ?? json;
        return Array.isArray(data?.translations) ? data.translations : texts;
      } catch {
        return texts;
      }
    },
    [prefs.appLanguage, prefs.translateLanguage],
  );

  const value = useMemo(
    () => ({ prefs, setPrefs, t, translateTexts }),
    [prefs, setPrefs, t, translateTexts],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
