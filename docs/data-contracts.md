# قراردادهای داده
Schemaها در `schemas/` مستندِ قرارداد هستند (اعتبارسنجی زمان اجرا در کد دستی است).
- واقعیت دانش: `{id, area, text, confidence: verified|parsed|claimed, date, source:{path,line,branch,commit}}`
- رکورد حافظه: `{id, kind, data, source, commit_sha, db_version, task_id, confidence, status, created_at}`
- پاسخ AI: بلوک JSON با `task_id, summary, claims[].sources[], proposals[], unknowns[]`
- approval: `{decision, proposal_id, patch_sha256, base_sha, approved_by, approved_at, acknowledged_sensitive[]}`
- `source-exists` یعنی فایل/خط وجود دارد، نه اینکه ادعا درست است.
