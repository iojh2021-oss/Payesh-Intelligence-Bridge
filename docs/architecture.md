# معماری
```
Payesh (public) --git fetch--> bare mirror (.cache, push disabled)
   -> repo.mjs / database.mjs / code.mjs -> knowledge.mjs -> reports/latest/*.json + report.md
   -> static dashboard (web/) -> prompt parts -> [copy/paste | extension] -> AI chat
   -> response.js (validator) -> IndexedDB memory -> proposal.json -> approval -> local branch
```
## انتخاب‌ها
- **git به‌جای GitHub API:** بدون توکن و بدون محدودیت نرخ API.
- **بدون وابستگی:** رمزنگاری با `node:crypto`؛ سطح حملهٔ زنجیرهٔ تأمین کم می‌شود.
- **ماژول‌های کمتر از پیشنهاد سند:** سند ساختار را «نقطه شروع» دانسته؛ منطق مشترک مرورگر و CLI در `web/lib/` است.
- **حافظه:** CLI در `reports/memory.json` (فقط snapshot و نسخهٔ DB)، داشبورد در IndexedDB (گفت‌وگوها، تصمیم‌ها، تست‌ها). Export/Import میان دستگاه‌ها.

## وضعیت نسبت به فازهای سند
| فاز | وضعیت |
|---|---|
| ۰ baseline | انجام شد (`reports/repo-baseline.*`, `docs/phase0.md`) |
| ۱ خواندن مخزن | انجام شد |
| ۲ تحلیل دیتابیس | انجام شد؛ APK منتشرشده بررسی نمی‌شود |
| ۳ Browser Bridge | دستی + افزونه؛ افزونه روی هیچ سایت واقعی آزموده نشده |
| ۴ حافظه و دانش | انجام شد؛ رمزگذاری فقط برای Export |
| ۵ پیشنهاد و تست | انجام شد؛ ساخت PR دستی است |
| ۶ اتوماسیون | زمان‌بندی ۶ساعته و توقف روی امضای بد؛ اعلان همان ایمیل شکست workflow است؛ گزارش هفتگی جداگانه ندارد |
