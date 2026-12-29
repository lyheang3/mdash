import { createHash } from 'node:crypto';
import { CAMTECH_COURSES } from '../src/lib/categories';
import type { ClassroomPreview } from '../src/types/domain';
import { addDaysYmd, todayPhnomPenh } from './time';
import { HttpError } from './vault-sync';

function extractDate(text: string, today: string) {
  const iso = /\b\d{4}-\d\d-\d\d\b/.exec(text)?.[0];
  const named = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2})\b(?:,?\s+(\d{4}))?/i.exec(text);
  try {
    if (iso) return addDaysYmd(iso, 0);
    if (!named) return null;
    const month = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(named[1].slice(0, 3).toLowerCase()) + 1;
    const md = String(month).padStart(2, '0') + '-' + named[2].padStart(2, '0');
    const year = named[3] ?? Number(today.slice(0, 4)) + Number(md < today.slice(5));
    return addDaysYmd(year + '-' + md, 0);
  } catch {
    return null;
  }
}

export function previewClassroom(rawText: unknown, today = todayPhnomPenh()): ClassroomPreview {
  if (typeof rawText !== 'string' || !rawText.trim() || rawText.length > 100000)
    throw new HttpError(400, 'Paste a notice of up to 100000 characters.');
  const text = rawText.trim().replaceAll('\r\n', '\n');
  const lower = text.toLowerCase();
  const lecturer = CAMTECH_COURSES.find(c => lower.includes(c.lecturer.toLowerCase().slice(4)));
  const source = /https?:\/\/[^\s<>"]+/i.exec(text)?.[0].replace(/[.,;)]+$/, '');
  const body = text.replace(/^(Date|Received|Message-ID):.*$/gim, '').replace(/https?:\/\/\S+/gi, '');
  const due = /^.*\b(?:due|deadline)\b.*$/im.exec(body)?.[0];
  return {
    courseCode: /\b(?:FECO20[125]|FESE20[67])\b/i.exec(text)?.[0].toUpperCase() ?? lecturer?.code ?? 'GENERAL',
    sender: /^From:[ \t]*(.+)$/im.exec(text)?.[1].trim() || lecturer?.lecturer || null,
    title: /^Subject:[ \t]*(.+)$/im.exec(text)?.[1].trim() || text.split('\n')[0].trim(),
    sourceUrl: source && URL.canParse(source) ? source : null,
    dueDate: extractDate(due ?? body, today) ?? extractDate(body, today),
    suggestedSubtasks: Array.from(text.matchAll(/^[ \t]*[-*•][ \t]+(.+)$/gm), m => m[1].trim()).filter(Boolean).slice(0, 10),
    contentHash: createHash('sha256').update(text).digest('hex'),
  };
}
