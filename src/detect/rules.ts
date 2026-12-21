import { findCyrillicNames } from './cyrillic';
import { NATIONAL_IDS } from './ids';
import type { Kind, Span } from './types';

const W = "\\p{Lu}[\\p{L}'’]+(?:-\\p{Lu}[\\p{L}'’]+)*"; // one capitalised word, hyphens allowed
const NAME = W + '(?:[ \\t]+(?:(?:von|van|de|der|den|da|di|du|la|le|zu)[ \\t]+){0,2}' + W + '){0,2}';
const TITLE = '(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Herrn?|Frau|Monsieur|Madame|Señora?|Signora?|Sr|Sra|пан|пані|господин|госпожа)\\.?';
const NOT_NAMES = new Set(
  ('sir madam team all everyone everybody there hiring manager customer service support colleague colleagues friend friends ' +
    'claude chatgpt gemini copilot assistant damen und herren kollegen kolleginnen zusammen kundenservice welt world again ' +
    'both guys folks the коллеги друзья команда').split(' '),
);
const DATE =
  '(?:\\d{1,2}[./-]\\d{1,2}[./-]\\d{2,4}|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}(?:st|nd|rd|th|er|\\.|º|°)?[ \\t]+(?:de[ \\t]+)?\\p{L}{3,10}\\.?,?[ \\t]+(?:de[ \\t]+)?\\d{4}|\\p{L}{3,9}[ \\t]+\\d{1,2}(?:st|nd|rd|th)?,?[ \\t]+\\d{4})';

export function luhn(value: string): boolean {
  const d = value.replace(/\D/g, '');
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
    sum += n;
  }
  return d.length >= 13 && d.length <= 19 && !/^0+$/.test(d) && sum % 10 === 0;
}

export function validIban(value: string): boolean {
  const v = value.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(v)) return false;
  let rest = 0;
  for (const c of v.slice(4) + v.slice(0, 4)) {
    const n = parseInt(c, 36);
    rest = (rest * (n > 9 ? 100 : 10) + n) % 97;
  }
  return rest === 1;
}

const digits = (s: string) => s.replace(/\D/g, '').length;

/** Finds details that follow a fixed form. Runs at once, in any language and script. */
export function findByRules(text: string): Span[] {
  const out: Span[] = [];
  const add = (start: number, value: string, kind: Kind, score = 1) => {
    if (value.length) out.push({ start, end: start + value.length, kind, source: 'rule', score });
  };
  const each = (re: RegExp, fn: (m: RegExpExecArray) => void) => {
    for (const m of text.matchAll(re)) fn(m as RegExpExecArray);
  };
  /** Adds capture group 1, at its place inside the match. */
  const group = (re: RegExp, kind: Kind, ok: (v: string) => boolean = () => true, score = 1) =>
    each(re, (m) => {
      const v = m[1];
      if (v && ok(v)) add(m.index + m[0].lastIndexOf(v), v, kind, score);
    });

  each(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu, (m) => add(m.index, m[0], 'Email'));
  each(/\b(?:https?:\/\/|www\.)[^\s<>"'\])]+/gi, (m) => add(m.index, m[0].replace(/[.,;:!?]+$/, ''), 'Link'));

  each(/(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?![\w]|\.\d)/g, (m) => {
    if (m[0].split('.').every((n) => Number(n) < 256)) add(m.index, m[0], 'IP address');
  });
  each(/(?<![\w:])(?:(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){2,6}(?::[0-9a-f]{1,4}){1,5})(?![\w:])/gi, (m) => add(m.index, m[0], 'IP address'));

  each(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{1,4}){3,9}\b/g, (m) => {
    // the pattern may run into the next words, so drop groups from the end until the checksum fits
    let v = m[0];
    while (v.length >= 15) {
      if (validIban(v)) return add(m.index, v, 'IBAN');
      const cut = v.lastIndexOf(' ');
      if (cut < 0) return;
      v = v.slice(0, cut);
    }
  });
  each(/(?<![\w-])\d(?:[ -]?\d){12,18}(?![\w-])/g, (m) => { if (luhn(m[0])) add(m.index, m[0], 'Card'); });

  each(/\b(?!000|666|9)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g, (m) => add(m.index, m[0], 'ID'));
  each(/\b(?:sk-[\w-]{16,}|[srp]k_(?:live|test)_\w{16,}|whsec_\w{16,}|glpat-[\w-]{20,}|hf_\w{30,}|npm_\w{30,}|SG\.[\w-]{16,}\.[\w-]{16,}|\d{8,10}:[A-Z][\w-]{34}|gh[pousr]_\w{20,}|github_pat_\w{20,}|AKIA[A-Z0-9]{16}|xox[abprs]-[\w-]{10,}|AIza[\w-]{30,}|eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,})/g, (m) => add(m.index, m[0], 'Secret'));
  each(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, (m) => add(m.index, m[0], 'Secret'));
  // an address with a login in it, such as postgres://admin:secret@host/db
  each(/\b[a-z][a-z\d+.-]*:\/\/[^\s:@/]*:[^\s@/]+@[^\s<>"'\])]+/gi, (m) => add(m.index, m[0].replace(/[.,;:!?]+$/, ''), 'Secret'));
  group(/\bBearer[ ]([\w.~+/=-]{16,})/g, 'Secret');
  group(/(?:api|access|secret|private|auth)[ _-]?(?:key|token|secret)["']?[ \t]*[:=][ \t]*["']?([\w.~+/=-]{12,})/gi, 'Secret', (v) => /\d/.test(v));
  group(/(?:password|passwort|kennwort|passcode|pwd|mot de passe|contraseña|senha|palavra-passe|parola d['’]ordine|wachtwoord|пароль)[ \t]*(?:[:=]|(?:is|ist|est|es|è|é)(?=[ \t]))[ \t]*(\S{4,})/giu, 'Secret');
  for (const [re, ok] of NATIONAL_IDS) each(re, (m) => { if (ok(m[0])) add(m.index, m[0], 'ID'); });
  // Dutch and Polish numbers are plain digits, so they need their name in front
  group(/\b(?:BSN|burgerservicenummer|PESEL)[ \t]*(?:is|to|to:|[:=])?[ \t]*(\d{9}|\d{11})(?!\w)/gi, 'ID');
  // the hardware address of a device
  each(/(?<![\w:-])(?:[\da-f]{2}([:-]))(?:[\da-f]{2}\1){4}[\da-f]{2}(?![\w:-])/gi, (m) => add(m.index, m[0], 'ID'));

  const phone = (m: RegExpExecArray) => {
    const v = m[0].replace(/[\s()./-]+$/, '');
    const n = digits(v);
    if (n >= 7 && n <= 15 && !/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(v)) add(m.index, v, 'Phone', 0.95);
  };
  each(/(?<![\w+.])(?:\+|00)[1-9]\d{0,2}[ \t]?(?:\(0\)|\(\d{1,5}\))?(?:[ \t./-]{0,2}\d){6,12}(?!\w)/g, phone);
  each(/(?<![\w.,+/-])\(?0\d{1,5}\)?[ \t/-]{0,3}\d(?:[ \t/-]?\d){4,10}(?![\w.])/g, phone);
  each(/(?<![\w.-])\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?![\w-])/g, phone);

  // a number right after words such as "customer number" or "Kundennummer"
  group(
    /(?:(?:customer|client|account|member(?:ship)?|patient|case|order|invoice|policy|contract|tax|passport|insurance|employee|student|reference|booking|licen[cs]e|id)[ \t]*(?:number|no\.?|nr\.?|id|code|#)|\p{L}{3,}(?:nummer|-nr\.?|nr\.)|steuer-?id|ust-?id(?:-nr\.?)?|personalausweis|reisepass|aktenzeichen|passport|(?:номер|паспорт|ИНН|ІПН|СНИЛС)(?:[ \t]+\p{Ll}+)?)[ \t]*(?:is|ist|[:=#№])?[ \t]*([A-Z]{0,4}[-/]?\d[A-Z\d]*(?:[ /.-]?[A-Z]*\d[A-Z\d]*)*)/giu,
    'ID', (v) => v.length >= 4 && digits(v) >= 3 && v === v.toUpperCase(), 0.8,
  );
  group(new RegExp('(?:\\bborn|date of birth|birthday|\\bdob|\\bgeb\\.|geboren|geburtsdatum|geburtstag|дата рождения|дата народження|родил(?:ся|ась)|народи(?:вся|лася)' +
    '|(?<!\\p{L})(?:née?|date de naissance|naissance|nacid[oa]|nací|nació|fecha de nacimiento|nat[oa]|data di nascita|nascid[oa]|nasci|nasceu|data de nascimento|geboortedatum))' +
    '[ \\t]*:?[ \\t]*(?:on|am|is|ist|le|el|il|em|a|op|est|es|è|é)?[ \\t]*(?:le|el|il|em)?[ \\t]*(' + DATE + ')', 'giu'), 'Birth date');

  // streets
  each(/(?<!\p{L})(?:\p{Lu}[\p{L}-]*(?:straße|strasse|str\.|weg|platz|allee|gasse|damm|ufer)|\p{Lu}[\p{L}-]+(?:er|es)?[ ](?:Straße|Strasse|Str\.|Weg|Platz|Allee|Gasse|Ring|Damm|Ufer))[ ]\d{1,4}(?:[ ]?[a-z](?!\p{L}))?/gu, (m) => add(m.index, m[0], 'Address'));
  each(/(?<![\w.])\d{1,5}[ ](?:\p{Lu}[\p{L}'’.]*[ ]){1,3}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Drive|Dr|Boulevard|Blvd|Court|Ct|Way|Square|Terrace)\b\.?/gu, (m) => add(m.index, m[0], 'Address'));
  each(/(?<!\p{L})(?:ул\.|улица|вул\.|вулиця|просп?\.|проспект|бульвар)[ ]\p{Lu}[\p{L}-]+(?:[ ]\p{Lu}?[\p{L}-]+)?,?[ ](?:д\.|дом|буд\.)?[ ]?\d{1,4}\p{L}?(?!\p{L})/gu, (m) => add(m.index, m[0], 'Address'));
  group(/(?:^|,[ ]?|\b(?:in|aus|nach)[ ])((?:D-)?(?!\d{2}000)\d{5}[ ]\p{Lu}[\p{L}-]+(?:[ ](?:am|an der|im|ob der)[ ]\p{Lu}\p{L}+)?)/gmu, 'Place');
  each(/\b[A-Z]{1,2}\d[A-Z\d]?[ ]\d[A-Z]{2}\b/g, (m) => add(m.index, m[0], 'Place'));

  // names given away by the words around them
  const name = (re: RegExp, score: number) =>
    each(re, (m) => {
      let v = m[1];
      let at = m.index + m[0].lastIndexOf(v);
      const lead = new RegExp('^(?:' + TITLE + '[ \\t]+)+', 'u').exec(v);
      if (lead) { at += lead[0].length; v = v.slice(lead[0].length); }
      const words = v.split(/[ \t]+/);
      if (words.some((w) => NOT_NAMES.has(w.toLowerCase()))) return;
      add(at, v, 'Person', score);
    });
  const titles = '(?:' + TITLE + '[ \\t]+)';
  name(new RegExp('(?<!\\p{L})' + titles + '+(' + NAME + ')', 'gu'), 0.9);
  name(new RegExp("(?<!\\p{L})(?:[Mm]y name is|[Ii]ch heiße|[Mm]ein Name ist|[Jj]e m['’]appelle|[Mm]e llamo|[Mm]i chiamo|[Мм]еня зовут|[Мм]ене звати)[ \\t]+(" + titles + '*' + NAME + ')', 'gu'), 0.95);
  name(new RegExp('^(?:Dear|Hi|Hello|Hey|Hallo|Liebe[rs]?|Bonjour|Hola|Ciao|Здравствуйте|Привет|Уважаем(?:ый|ая)|Вітаю|Привіт|Шановн(?:ий|а)),?[ \\t]+(' + titles + '*' + NAME + ')(?=[ \\t]*[,!\\n]|$)', 'gmu'), 0.9);
  name(new RegExp('(?:[Rr]egards|[Ss]incerely|[Bb]est(?: wishes)?|[Tt]hanks|[Cc]heers|Grüßen|Grüße|Gruß|[Cc]ordialement|[Ss]aludos|[Сс] уважением|[Зз] повагою)[,.!]?[ \\t]*\\n+[ \\t]*(' + titles + '*' + NAME + ')[ \\t]*(?=\\n|$)', 'gu'), 0.9);
  // Slavic full names carry a patronymic
  each(/(?<!\p{L})(?:\p{Lu}\p{Ll}+[ ])?\p{Lu}\p{Ll}+[ ]\p{Lu}\p{Ll}+(?:ович|евич|йович|овна|евна|івна|ївна)(?:[ ]\p{Lu}\p{Ll}+)?(?!\p{L})/gu, (m) => add(m.index, m[0], 'Person', 0.95));

  out.push(...findCyrillicNames(text));

  return out;
}
