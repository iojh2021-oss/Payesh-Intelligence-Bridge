# راهنمای عملیات و بازیابی
| وضعیت | اقدام |
|---|---|
| halt: signature/checksum | دیتابیس را معتبر ندانید؛ اجرای «Update AV database» و commitهای شاخه av-db را بررسی کنید. |
| halt: public key changed | اگر چرخش عمدی بوده، اثرانگشت جدید را دستی در config ثبت کنید؛ وگرنه حساب و commitها را بررسی کنید. |
| unverifiable | Node را به ۲۴+ ارتقا دهید. |
| workflow changed | diff را پیش از هر کار بخوانید. |
| history rewritten | force-push رخ داده؛ منشأ آن را مشخص کنید. |
| افزونه: ui-changed | selectorها را اصلاح یا از حالت دستی استفاده کنید. |

بازیابی: حذف `.cache/` بی‌خطر است (دوباره کلون می‌شود). حذف `reports/latest` باعث تحلیل مجدد می‌شود. حافظهٔ مرورگر فقط با Export قابل بازیابی است.
