const cell = v => String(v ?? '—').replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map(r => `| ${r.map(cell).join(' | ')} |`)].join('\n');
const list = a => a.length ? a.map(x => `- ${cell(x)}`).join('\n') : '- موردی نیست';

export function renderReport({ snapshot: s, database: d, model: m, code: c, changes: ch }) {
  const out = [`# گزارش PIB`, `زمان: ${s.taken_at}`, `وضعیت: **${s.status}**`, '',
    table(['شاخه', 'SHA', 'تاریخ commit', 'پیام'], [s.main, s.db, s.model].filter(Boolean).map(h => [h.branch, h.sha, h.date, h.subject])),
    '', '## موارد توقف', list(s.halt), '', '## موارد نیازمند توجه', list(s.attention)];
  if (d) {
    out.push('', '## دیتابیس تهدید (av-db)', table(['فیلد', 'مقدار'], [['version', d.version], ['schema', d.schema], ['generated', d.generated], ['min_app', d.min_app], ['size', d.size], ['sha256', d.sha256],
      ['checksum', JSON.stringify(d.checksum)], ['ECDSA', d.signatures.ecdsa?.status], ['ML-DSA-65', d.signatures.mldsa65?.status]]),
      '', table(['دسته', 'تعداد', 'افزوده', 'حذف‌شده', 'نادیده در اپ'], Object.entries(d.counts).map(([k, v]) => [k, v, d.previous?.diff[k]?.added, d.previous?.diff[k]?.removed, d.app_parser_dropped?.[k]])),
      '', table(['منبع', 'وضعیت', 'تعداد'], d.sources.map(x => [x.name, x.status, x.count])));
    if (d.bundled_asset) out.push('', `asset روی main: نسخهٔ ${d.bundled_asset.version} (${d.bundled_asset.same_as_live ? 'یکسان با' : 'متفاوت از'} دیتابیس live). محتوای واقعی APK بررسی نشده است.`);
  }
  if (m) out.push('', '## مدل ML', `امضا: ECDSA=${m.signatures?.ecdsa.status}، ML-DSA=${m.signatures?.mldsa65.status}`, m.report ? `ارقام خوداظهاری pipeline: AUC=${m.report.test_auc}, TPR=${m.report.test_tpr}, FPR=${m.report.test_fpr}` : 'report.json ندارد');
  out.push('', '## تغییرات main نسبت به تحلیل قبلی', ch.from ? list(ch.files.map(f => `${f.status} ${f.path}${f.sensitive ? ` — حساس: ${f.sensitive}` : ''}`)) : '- اولین تحلیل (baseline)',
    '', '## workflowها', table(['فایل', 'مجوز write', 'cron', 'secretها', 'continue-on-error (خط)', 'actionهای بدون SHA'], c.workflows.map(w => [w.path, w.write_permissions.map(p => p.scope).join(', '), w.schedules.map(x => x.cron).join(', '), w.secrets.map(x => x.name).join(', '), w.continue_on_error.join(', '), w.unpinned_actions.length])),
    '', '## تست‌های تعریف‌شده (اجرا نشده‌اند)', table(['فایل', 'تعداد'], c.tests.map(t => [t.path, t.count])),
    '', '## ارجاع به فایل ناموجود', list(c.missing_references.map(x => `${x.ref} (در ${x.path}:${x.line})`)),
    '', '## آنچه این گزارش ثابت نمی‌کند', list(['امنیت کد یا نبود آسیب‌پذیری (ممیزی خط‌به‌خط انجام نشده)', 'نتیجهٔ build و تست‌های Payesh', 'محتوای دیتابیس داخل APK منتشرشده', 'درست بودن تک‌تک رکوردهای تهدید',
      'امضای معتبر فقط یعنی فایل با کلید خصوصیِ متناظرِ کلید عمومی مخزن امضا شده است']), '');
  return out.join('\n');
}
