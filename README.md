# تحليل الوجبات بالصورة

الطريقة السريعة (للتجربة): الإعدادات داخل التطبيق ← الصق مفتاح Gemini المجاني من https://aistudio.google.com/apikey

الطريقة الآمنة (للنشر العام): المفتاح على الخادم.
1. `supabase functions deploy analyze-meal`
2. `supabase secrets set GEMINI_API_KEY=...`
3. ضع رابط الدالة في `config.js` ← `visionUrl`
