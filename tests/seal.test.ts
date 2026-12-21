import { describe, expect, it } from 'vitest';
import { findByRules, luhn, validIban } from '../src/detect/rules';
import { seal, unseal } from '../src/detect/seal';
import type { Span } from '../src/detect/types';

const hide = (t: string, model: Span[] = []) => seal(t, [...findByRules(t), ...model]);
const values = (t: string) => hide(t).details.map((d) => d.kind + ': ' + d.value);

describe('checksums', () => {
  it('accepts real forms and rejects typos', () => {
    expect(validIban('DE89 3704 0044 0532 0130 00')).toBe(true);
    expect(validIban('DE88 3704 0044 0532 0130 00')).toBe(false);
    expect(luhn('4111 1111 1111 1111')).toBe(true);
    expect(luhn('4111 1111 1111 1112')).toBe(false);
  });
});

describe('rules', () => {
  it.each([
    ['Write to max@example.com.', ['Email: max@example.com']],
    ['Pay DE89 3704 0044 0532 0130 00 BITTE HEUTE', ['IBAN: DE89 3704 0044 0532 0130 00']],
    ['Card 4111 1111 1111 1111 please', ['Card: 4111 1111 1111 1111']],
    ['Call +49 221 4710 512 today', ['Phone: +49 221 4710 512']],
    ['Tel. 0221/4710512', ['Phone: 0221/4710512']],
    ['Call (555) 010-2030.', ['Phone: (555) 010-2030']],
    ['Kundennummer: 48213', ['ID: 48213']],
    ['geboren am 03.04.1991 in', ['Birth date: 03.04.1991']],
    ['Berliner Straße 12a, 64283 Darmstadt', ['Address: Berliner Straße 12a', 'Place: 64283 Darmstadt']],
    ['He lives at 12 Baker Street now', ['Address: 12 Baker Street']],
    ['Sehr geehrte Frau Dr. Schmidt,', ['Person: Schmidt']],
    ['Меня зовут Олена Коваль', ['Person: Олена Коваль']],
    ['ул. Садовая, д. 5', ['Address: ул. Садовая, д. 5']],
    ['password: hunter22', ['Secret: hunter22']],
    ['server 192.168.10.4 is down', ['IP address: 192.168.10.4']],
    ['Kind regards,\nLena Vogt', ['Person: Lena Vogt']],
  ])('%s', (text, expected) => expect(values(text)).toEqual(expected));

  it.each([
    'We sold 10000 Euro worth in 2024.', 'Meet on 01/02/2024 or 2024-01-02.', 'Version 1.2.3 costs 19.99.',
    'Dear Sir or Madam,', 'Hello World!', 'Chapter 12 has 300 pages.', 'Dear customer service team,',
    'In 2023 waren 82000 Menschen dort.', 'Order number is unknown.',
  ])('leaves ordinary text alone: %s', (text) => expect(values(text)).toEqual([]));
});

describe('seal and unseal', () => {
  const text = 'My name is Marta Keller. Marta lives here. Kellers Haus. Mail m@example.com, again m@example.com';
  it('names parts of a name and reuses labels', () => {
    expect(hide(text).safe).toBe('My name is [Person 1]. [Person 1 first name] lives here. [Person 1 last name]s Haus. Mail [Email 1], again [Email 1]');
  });
  it('gives the original back', () => {
    const s = hide(text);
    expect(unseal(s.safe, s.details).text).toBe(text);
  });
  it('forgives what chats do to labels', () => {
    const { details } = hide(text);
    const u = unseal('**person 1**, \\[Email 1\\], [ Person  1 last name ], [Person 7], Person 12', details);
    expect(u.text).toBe('**Marta Keller**, m@example.com, Keller, [Person 7], Person 12');
    expect(u.unknown).toEqual(['[Person 7]']);
  });
  it('skips labels that the text already uses', () => {
    const t = 'Person 1 stands on the left, see [person_2]. My name is Marta Keller. Marta is late.';
    const s = hide(t);
    expect(s.safe).toBe('Person 1 stands on the left, see [person_2]. My name is [Person 3]. [Person 3 first name] is late.');
    expect(unseal(s.safe, s.details).text).toBe(t);
  });
  it('never moves a label while you work', () => {
    const t = 'Hi Anna,\nmail a@example.com or b@example.com';
    const found = findByRules(t), book = new Map();
    const before = seal(t, found, {}, book).safe;
    const after = seal(t, found, { shown: new Set(['a@example.com']), added: new Map([['mail', 'Detail']]) }, book).safe;
    expect(after).toBe('Hi [Person 1],\n[Detail 1] a@example.com or [Email 2]');
    // the answer to the first copy still gets the right values
    expect(unseal(before, [...book.values()]).text).toBe(t);
  });
  it('follows choices made by hand', () => {
    const found = findByRules(text);
    expect(seal(text, found, { shown: new Set(['m@example.com']) }).safe).toContain('Mail m@example.com');
    expect(seal(text, found, { added: new Map([['Haus', 'Detail']]) }).safe).toContain('[Detail 1].');
    expect(seal(text, found, { off: new Set(['person']) }).safe).toContain('My name is Marta Keller');
  });
});
