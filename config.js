/* وَاصِل — إعدادات الاتصال بقاعدة البيانات
   املأ القيمتين بعد إنشاء مشروع Supabase.
   المفتاح المطلوب هو anon/public فقط — لا تضع service_role هنا أبدًا. */
window.WASIL_CONFIG = {
  url: "",            // مثال: https://abcdefghijklm.supabase.co
  anonKey: "",        // المفتاح العام anon public
  adminCode: "wasil-2026", // رمز دخول لوحة الأرقام
  visionUrl: "",      // اختياري: رابط دالة analyze-meal على Supabase (انظر 18-تحليل-الوجبات)
  visionModel: "gemini-3.1-flash-lite",
  version: "1.1.0"
};
