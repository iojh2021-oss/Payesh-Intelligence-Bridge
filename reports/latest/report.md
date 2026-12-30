# گزارش PIB
زمان: 2026-12-30T19:54:24.552Z
وضعیت: **attention**

| شاخه | SHA | تاریخ commit | پیام |
|---|---|---|---|
| main | 7c8d19720bda1cfd43ceae6150ee9325ff9fb4a7 | 2026-12-28T07:00:32+03:30 | گزارش امنیتی |
| av-db | b123157ac0b2ec11329e1589e0107e2049b4560d | 2026-12-30T19:30:31Z | Update AV database |
| ml-model | bfeb8e871809303d5166dac2e432e0cae90d1fdc | 2026-12-13T19:22:17Z | Publish model |

## موارد توقف
- موردی نیست

## موارد نیازمند توجه
- source ai-intel: empty

## دیتابیس تهدید (av-db)
| فیلد | مقدار |
|---|---|
| version | 166 |
| schema | 2 |
| generated | 2026-12-30T19:30:31Z |
| min_app | 1 |
| size | 917960 |
| sha256 | 36acbf2a847e109fa6f7b6a8d38812528093a78400ee4152b7fa5035f6c43c9d |
| checksum | {"manifest":true,"size":true,"checksums_txt":true} |
| ECDSA | valid |
| ML-DSA-65 | valid |

| دسته | تعداد | افزوده | حذف‌شده | نادیده در اپ |
|---|---|---|---|---|
| hashes | 4692 | 73 | 0 | 0 |
| packages | 615 | 0 | 0 | 0 |
| certs | 473 | 0 | 0 | 0 |
| domains | 9484 | 258 | 0 | 0 |
| entry_names | 7 | 0 | 0 | 0 |
| patterns | 0 | 0 | 0 | 0 |
| rules | 9 | 0 | 0 | — |

| منبع | وضعیت | تعداد |
|---|---|---|
| MalwareBazaar | ok | 188 |
| stalkerware-indicators | ok | 5245 |
| ThreatFox | ok | 1415 |
| ai-intel | empty | 0 |
| custom.json | ok | 0 |

asset روی main: نسخهٔ 1 (متفاوت از دیتابیس live). محتوای واقعی APK بررسی نشده است.

## مدل ML
امضا: ECDSA=valid، ML-DSA=valid
ارقام خوداظهاری pipeline: AUC=0.9990984899707009, TPR=0.9310344827586207, FPR=0.006535947712418301

## تغییرات main نسبت به تحلیل قبلی
- موردی نیست

## workflowها
| فایل | مجوز write | cron | secretها | continue-on-error (خط) | actionهای بدون SHA |
|---|---|---|---|---|---|
| .github/workflows/build.yml | contents |  | KEYSTORE_BASE64, KEYSTORE_PASSWORD, AV_MLDSA_KEY | 33, 42, 70, 104 | 7 |
| .github/workflows/security.yml |  | 17 4 * * 1 |  |  | 3 |
| .github/workflows/train-ml.yml | contents | 30 3 1 * * | ABUSECH_AUTH_KEY, AV_SIGNING_KEY, AV_MLDSA_KEY | 50 | 3 |
| .github/workflows/update-av-db.yml | contents | 17 */6 * * * | ABUSECH_AUTH_KEY, AV_SIGNING_KEY, AV_MLDSA_KEY |  | 2 |

## تست‌های تعریف‌شده (اجرا نشده‌اند)
| فایل | تعداد |
|---|---|
| app/src/main/rust/src/engine.rs | 7 |
| app/src/main/rust/src/sysinfo.rs | 9 |
| app/src/test/java/app/payesh/BlockerTest.kt | 5 |
| app/src/test/java/app/payesh/MlTest.kt | 5 |
| app/src/test/java/app/payesh/PktTest.kt | 4 |
| app/src/test/java/app/payesh/QuarantineTest.kt | 10 |
| ml/test_ml.py | 8 |

## ارجاع به فایل ناموجود
- av-db/ai/ai_intel.py (در av-db/build_db.py:209)

## آنچه این گزارش ثابت نمی‌کند
- امنیت کد یا نبود آسیب‌پذیری (ممیزی خط‌به‌خط انجام نشده)
- نتیجهٔ build و تست‌های Payesh
- محتوای دیتابیس داخل APK منتشرشده
- درست بودن تک‌تک رکوردهای تهدید
- امضای معتبر فقط یعنی فایل با کلید خصوصیِ متناظرِ کلید عمومی مخزن امضا شده است
