# Payesh Intelligence Bridge (PIB)

واسط مستقل و **فقط‌خواندنی** میان مخزن [Payesh](https://github.com/iojh2021-oss/payesh)، دیتابیس آنتی‌ویروس آن و یک سایت چت AI؛ بدون AI API، بدون VPS و بدون وابستگی npm.

## نیازمندی
Node.js **۲۴ یا بالاتر** (برای بررسی ML-DSA-65) و git. با Node قدیمی‌تر، امضای پساکوانتومی «unverifiable» گزارش می‌شود، نه «معتبر».

## اجرا
```sh
node src/cli.mjs analyze      # خروجی: reports/latest/  (کد خروج 2 یعنی halt)
node src/cli.mjs serve        # داشبورد: http://127.0.0.1:8787
npm test
```

## گفت‌وگو با AI
- **دستی (پیش‌فرض، روی گوشی هم کار می‌کند):** داشبورد ← «گفت‌وگو با AI» ← ساخت ← کپی ← چسباندن در سایت چت ← چسباندن پاسخ ← اعتبارسنجی.
- **افزونه (فقط Chrome/Edge دسکتاپ):** `chrome://extensions` ← Developer mode ← Load unpacked ← پوشهٔ `extension/`. فقط برای سایتی که خودکارسازی را مجاز می‌داند.
  `claude.ai` و `chatgpt.com` در افزونه مسدودند، چون شرایط استفاده‌شان دسترسی خودکار را ممنوع می‌کند.

## پیشنهاد تغییر
پیشنهاد AI را به شکل `proposal.json` ذخیره کنید (`schemas/proposal.schema.json`)، سپس:
```sh
node src/cli.mjs proposal check proposal.json
# در داشبورد «تأیید تغییرات» فایل approval بسازید
node src/cli.mjs proposal apply proposal.json --approval approval-ID.json [--run-tests]
```
تغییر فقط روی شاخهٔ `pib/ID` در کلون محلی `work/` اعمال می‌شود و هیچ‌وقت push نمی‌شود. فایل دیتابیس، کلید و امضا قابل تغییر نیست.
`--run-tests` کدِ تغییرکرده را اجرا می‌کند؛ اول diff را بخوانید.

## انتشار روی GitHub
Settings ← Pages ← Source = **GitHub Actions**، سپس workflow «Sync and analyze Payesh» را اجرا کنید. گزارش‌های Pages عمومی‌اند؛ گفت‌وگوها و حافظهٔ مرورگر منتشر نمی‌شوند.

مستندات: `docs/`
