/**
 * i18n AR / FR. L'arabe est la langue par défaut ; le choix du prof est
 * mémorisé localement ET côté serveur. RTL géré via la prop `direction`
 * des vues (pas de rechargement de l'app nécessaire).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type Locale = 'ar' | 'fr';

const ar = {
  appName: 'ماستر تايم — طنجة',
  login: 'تسجيل الدخول',
  loginId: 'المعرف',
  password: 'كلمة المرور',
  server: 'عنوان الخادم',
  serverHint: 'يُمنح من طرف الإدارة',
  signIn: 'دخول',
  signOut: 'تسجيل الخروج',
  welcome: 'مرحباً',
  tabWeek: 'حصصي',
  tabRequests: 'طلباتي',
  tabInbox: 'الإشعارات',
  tabSettings: 'الإعدادات',
  thisWeek: 'هذا الأسبوع',
  weekOf: 'الأسبوع من',
  noSessions: 'لا توجد حصص هذا الأسبوع',
  cancel: 'إلغاء',
  postpone: 'تأجيل',
  back: 'رجوع',
  send: 'إرسال',
  confirm: 'تأكيد',
  reason: 'السبب (اختياري)',
  cancelSession: 'إلغاء الحصة',
  cancelHelp: 'سيتم إرسال الطلب للإدارة، وعند الموافقة يُنشر إعلان تلقائياً للطلبة.',
  moveSession: 'اقتراح تأجيل',
  moveHelp: 'اختر الأسبوع ثم الموعد والقاعة الشاغرة، وستصادق الإدارة على طلبك.',
  freeSlots: 'الأوقات الشاغرة',
  yourSessions: 'حصصك هذا الأسبوع',
  noFree: 'لا توجد أوقات شاغرة في هذا الأسبوع',
  pickRoom: 'اضغط على القاعة للاختيار',
  seats: 'مقعد',
  sendNoChoice: 'إرسال الطلب فقط — تختار الإدارة التوقيت',
  chosen: 'الموعد المختار',
  sent: 'تم إرسال الطلب — في انتظار مصادقة الإدارة',
  pendingBadge: 'طلب قيد المعالجة',
  status_PREVUE: 'مجدولة',
  status_REALISEE: 'تمت',
  status_ANNULEE: 'ملغاة',
  status_REPORTEE: 'مؤجلة',
  status_NON_ENCORE_REALISEE: 'لم تتم',
  req_pending: 'قيد الانتظار',
  req_approved: 'مقبول',
  req_rejected: 'مرفوض',
  kind_cancel: 'إلغاء',
  kind_move: 'تأجيل',
  adminChooses: 'الإدارة ستختار التوقيت',
  noRequests: 'لا توجد طلبات',
  adminNote: 'ملاحظة الإدارة',
  noNotifications: 'لا توجد إشعارات',
  markRead: 'تعليم الكل كمقروء',
  language: 'اللغة',
  reminders: 'تذكير قبل يوم من الحصة',
  remindersHelp: 'إشعار على الساعة 18:00 مساءً يذكّرك بحصص الغد والقاعة',
  changePassword: 'تغيير كلمة المرور',
  firstLoginTitle: 'اختر كلمة مرور جديدة',
  firstLoginHelp: 'هذه أول زيارة: يجب تغيير كلمة المرور المؤقتة.',
  oldPassword: 'كلمة المرور الحالية',
  newPassword: 'كلمة المرور الجديدة (8 أحرف على الأقل)',
  confirmPassword: 'تأكيد كلمة المرور',
  mismatch: 'كلمتا المرور غير متطابقتين',
  passwordChanged: 'تم تغيير كلمة المرور',
  notes: 'ملاحظات الإدارة',
  noNotes: 'لا توجد ملاحظات',
  error: 'خطأ',
  network: 'تعذر الاتصال بالخادم',
  reminderTitle: 'تذكير: حصة غداً',
  loading: 'جاري التحميل…',
  roleProf: "أستاذ",
  roleAdmin: "الإدارة",
  tabRequestsAdmin: "الطلبات",
  tabAnnouncements: "الإعلانات",
  tabProfs: "الأساتذة",
  review: "معالجة",
  approve: "قبول",
  reject: "رفض",
  adminNoteLabel: "ملاحظة (اختياري)",
  chooseSlotAdmin: "اختر الموعد والقاعة للتأجيل",
  newAnnouncement: "إعلان جديد",
  editAnnouncement: "تعديل الإعلان",
  deleteLabel: "حذف",
  confirmDelete: "اضغط مرة أخرى لتأكيد الحذف",
  titleFr: "العنوان (فرنسية)",
  bodyFr: "النص (فرنسية)",
  titleAr: "العنوان (عربية)",
  bodyAr: "النص (عربية)",
  published: "منشور",
  hidden: "مخفي",
  hideLabel: "إخفاء",
  publishLabel: "نشر",
  addNote: "إضافة ملاحظة",
  rating: "التقييم",
  noteText: "تعليق",
  noAnnouncements: "لا توجد إعلانات",
  noProfs: "لا يوجد أساتذة",
  requestedBy: "الأستاذ",
  saved: "تم الحفظ",
  handled: "تمت معالجة الطلب",
  noPending: "لا توجد طلبات قيد الانتظار",
  save: "حفظ",
  requestedSlot: "الموعد المقترح",
  currentSlot: "الموعد الحالي",
  statusFilterPending: "قيد الانتظار",
  statusFilterAll: "الكل",
  average: "المعدل",
  tabAccounts: "الحسابات",
  tabSite: "الموقع",
  accountsHelp: "أنشئ الحسابات ثم أرسل المعرف والرمز لكل أستاذ عبر واتساب.",
  createAllAccounts: "إنشاء حسابات كل الأساتذة",
  noAccount: "لا حساب",
  createAccount: "إنشاء حساب",
  newCode: "رمز جديد",
  enableAcc: "تفعيل",
  disableAcc: "تعطيل",
  disabledLabel: "معطل",
  provisionalCode: "رمز مؤقت — سيغيّره الأستاذ",
  shareWhatsApp: "واتساب",
  copyAll: "نسخ الكل",
  sendMessage: "رسالة",
  messagePlaceholder: "نص الرسالة للأستاذ…",
  messageSent: "تم الإرسال",
  accountCreated: "تم إنشاء الحساب",
  credentialsHint: "انقل هذه المعلومات للأستاذ — لن تظهر مرة أخرى",
  bulkResultTitle: "الحسابات الجديدة — أرسلها لكل أستاذ",
  accountsCreated: "حساب جديد",
  codeLabel: "الرمز",
  siteHelp: "تُطبَّق مباشرة على موقع الطلبة والأساتذة",
  siteTitle: "عنوان الموقع",
  siteSubtitle: "العنوان الفرعي",
  footerText: "أسفل الصفحة",
  colorPrimary: "اللون الرئيسي",
  colorHeader: "لون الترويسة",
  colorHint: "مثال: #2563eb",
  siteSaved: "تم حفظ إعدادات الموقع",
  previewLabel: "معاينة",
  days: ['الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'],
};

const fr: typeof ar = {
  appName: 'MasterTime — Tanger',
  login: 'Connexion',
  loginId: 'Identifiant',
  password: 'Mot de passe',
  server: 'Adresse du serveur',
  serverHint: 'Fournie par l’administration',
  signIn: 'Se connecter',
  signOut: 'Déconnexion',
  welcome: 'Bonjour',
  tabWeek: 'Mes séances',
  tabRequests: 'Mes demandes',
  tabInbox: 'Notifications',
  tabSettings: 'Réglages',
  thisWeek: 'Cette semaine',
  weekOf: 'Semaine du',
  noSessions: 'Aucune séance cette semaine',
  cancel: 'Annuler',
  postpone: 'Reporter',
  back: 'Retour',
  send: 'Envoyer',
  confirm: 'Confirmer',
  reason: 'Motif (facultatif)',
  cancelSession: 'Annuler la séance',
  cancelHelp: 'La demande part à l’administration ; une fois acceptée, un avis est publié automatiquement pour les étudiants.',
  moveSession: 'Proposer un report',
  moveHelp: 'Choisissez la semaine, puis le créneau et la salle libres ; l’administration validera.',
  freeSlots: 'Créneaux disponibles',
  yourSessions: 'Vos séances cette semaine',
  noFree: 'Aucun créneau libre cette semaine',
  pickRoom: 'Touchez une salle pour choisir',
  seats: 'places',
  sendNoChoice: 'Envoyer sans choisir — l’administration fixera le créneau',
  chosen: 'Créneau choisi',
  sent: 'Demande envoyée — en attente de validation',
  pendingBadge: 'Demande en cours',
  status_PREVUE: 'Prévue',
  status_REALISEE: 'Réalisée',
  status_ANNULEE: 'Annulée',
  status_REPORTEE: 'Reportée',
  status_NON_ENCORE_REALISEE: 'Non réalisée',
  req_pending: 'En attente',
  req_approved: 'Acceptée',
  req_rejected: 'Refusée',
  kind_cancel: 'Annulation',
  kind_move: 'Report',
  adminChooses: 'L’administration choisira le créneau',
  noRequests: 'Aucune demande',
  adminNote: 'Note de l’administration',
  noNotifications: 'Aucune notification',
  markRead: 'Tout marquer comme lu',
  language: 'Langue',
  reminders: 'Rappel la veille de la séance',
  remindersHelp: 'Notification à 18h00 pour vos séances du lendemain (salle incluse)',
  changePassword: 'Changer le mot de passe',
  firstLoginTitle: 'Choisissez un nouveau mot de passe',
  firstLoginHelp: 'Première connexion : le mot de passe provisoire doit être changé.',
  oldPassword: 'Mot de passe actuel',
  newPassword: 'Nouveau mot de passe (8 caractères min.)',
  confirmPassword: 'Confirmer le mot de passe',
  mismatch: 'Les mots de passe ne correspondent pas',
  passwordChanged: 'Mot de passe modifié',
  notes: 'Notes de l’administration',
  noNotes: 'Aucune note',
  error: 'Erreur',
  network: 'Serveur injoignable',
  reminderTitle: 'Rappel : séance demain',
  loading: 'Chargement…',
  roleProf: "Professeur",
  roleAdmin: "Administration",
  tabRequestsAdmin: "Demandes",
  tabAnnouncements: "Avis",
  tabProfs: "Professeurs",
  review: "Traiter",
  approve: "Accepter",
  reject: "Refuser",
  adminNoteLabel: "Note (facultatif)",
  chooseSlotAdmin: "Choisissez le créneau et la salle du report",
  newAnnouncement: "Nouvel avis",
  editAnnouncement: "Modifier l’avis",
  deleteLabel: "Supprimer",
  confirmDelete: "Touchez encore pour confirmer la suppression",
  titleFr: "Titre (français)",
  bodyFr: "Texte (français)",
  titleAr: "Titre (arabe)",
  bodyAr: "Texte (arabe)",
  published: "Publié",
  hidden: "Masqué",
  hideLabel: "Masquer",
  publishLabel: "Publier",
  addNote: "Ajouter une note",
  rating: "Évaluation",
  noteText: "Commentaire",
  noAnnouncements: "Aucun avis",
  noProfs: "Aucun professeur",
  requestedBy: "Professeur",
  saved: "Enregistré",
  handled: "Demande traitée",
  noPending: "Aucune demande en attente",
  save: "Enregistrer",
  requestedSlot: "Créneau proposé",
  currentSlot: "Créneau actuel",
  statusFilterPending: "En attente",
  statusFilterAll: "Toutes",
  average: "Moyenne",
  tabAccounts: "Comptes",
  tabSite: "Site",
  accountsHelp: "Créez les comptes puis envoyez login + code à chaque prof via WhatsApp.",
  createAllAccounts: "Créer les comptes de tous les profs",
  noAccount: "Aucun compte",
  createAccount: "Créer un compte",
  newCode: "Nouveau code",
  enableAcc: "Activer",
  disableAcc: "Désactiver",
  disabledLabel: "Désactivé",
  provisionalCode: "Code provisoire — le prof le changera",
  shareWhatsApp: "WhatsApp",
  copyAll: "Tout copier",
  sendMessage: "Message",
  messagePlaceholder: "Texte du message au prof…",
  messageSent: "Envoyé",
  accountCreated: "Compte créé",
  credentialsHint: "Transmettez ces identifiants au prof — affichés une seule fois",
  bulkResultTitle: "Nouveaux comptes — à transmettre",
  accountsCreated: "nouveaux comptes",
  codeLabel: "Code",
  siteHelp: "Appliqués immédiatement au site des étudiants et profs",
  siteTitle: "Titre du site",
  siteSubtitle: "Sous-titre",
  footerText: "Pied de page",
  colorPrimary: "Couleur principale",
  colorHeader: "Couleur de l'en-tête",
  colorHint: "ex. #2563eb",
  siteSaved: "Réglages du site enregistrés",
  previewLabel: "Aperçu",
  days: ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'],
};

const DICTS = { ar, fr };
export type Dict = typeof ar;

/** « Salle 3 » → « القاعة 3 » (même logique que le portail web). */
export const roomName = (name: string, locale: Locale): string =>
  locale === 'ar'
    ? name.replace(/Salle/g, 'القاعة').replace(/Amphi/g, 'المدرج').replace(/Annexe/g, 'الملحقة')
    : name;

interface I18nValue {
  locale: Locale;
  isRTL: boolean;
  t: Dict;
  setLocale: (l: Locale, persistRemote?: boolean) => Promise<void>;
  dayLabel: (iso: string) => string;
}

const Ctx = createContext<I18nValue | null>(null);
const KEY = 'mt.locale';

export function I18nProvider({
  children,
  onLocaleChange,
}: {
  children: React.ReactNode;
  onLocaleChange?: (l: Locale) => void;
}): React.JSX.Element {
  const [locale, setLoc] = useState<Locale>('ar');

  useEffect(() => {
    void AsyncStorage.getItem(KEY).then((v) => {
      if (v === 'fr' || v === 'ar') setLoc(v);
    });
  }, []);

  const setLocale = useCallback(
    async (l: Locale): Promise<void> => {
      setLoc(l);
      await AsyncStorage.setItem(KEY, l);
      onLocaleChange?.(l);
    },
    [onLocaleChange],
  );

  const value = useMemo<I18nValue>(() => {
    const t = DICTS[locale];
    return {
      locale,
      isRTL: locale === 'ar',
      t,
      setLocale,
      dayLabel: (iso: string) => {
        const [y, m, d] = iso.split('-').map(Number);
        const wd = (new Date(y, m - 1, d).getDay() + 6) % 7;
        return `${t.days[wd]} ${d}/${m}`;
      },
    };
  }, [locale, setLocale]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18nValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('I18nProvider manquant');
  return v;
}
