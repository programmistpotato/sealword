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
    ['Je suis né le 1er avril 1991.', ['Birth date: 1er avril 1991']],
    ['Date de naissance : 03/04/1991', ['Birth date: 03/04/1991']],
    ['Nací el 3 de abril de 1991.', ['Birth date: 3 de abril de 1991']],
    ['Mi fecha de nacimiento es el 3 de abril de 1991.', ['Birth date: 3 de abril de 1991']],
    ['Sono nata il 3 aprile 1991.', ['Birth date: 3 aprile 1991']],
    ['Nasci em 3 de abril de 1991.', ['Birth date: 3 de abril de 1991']],
    ['Geboren op 3 april 1991.', ['Birth date: 3 april 1991']],
    ['Она родилась 3 апреля 1991', ['Birth date: 3 апреля 1991']],
    ['Berliner Straße 12a, 64283 Darmstadt', ['Address: Berliner Straße 12a', 'Place: 64283 Darmstadt']],
    ['He lives at 12 Baker Street now', ['Address: 12 Baker Street']],
    ['Sehr geehrte Frau Dr. Schmidt,', ['Person: Schmidt']],
    ['Меня зовут Олена Коваль', ['Person: Олена Коваль']],
    ['ул. Садовая, д. 5', ['Address: ул. Садовая, д. 5']],
    ['password: hunter22', ['Secret: hunter22']],
    ['contraseña: gatito99', ['Secret: gatito99']],
    ['Mon mot de passe est chaton99', ['Secret: chaton99']],
    ['API_KEY="9f8a7b6c5d4e3f2a1b0c"', ['Secret: 9f8a7b6c5d4e3f2a1b0c']],
    ['Authorization: Bearer abcdefghij0123456789', ['Secret: abcdefghij0123456789']],
    ['use postgres://admin:s3cret@db.example.com:5432/app.', ['Secret: postgres://admin:s3cret@db.example.com:5432/app']],
    ['MAC 3C:22:FB:9A:10:4E is offline', ['ID: 3C:22:FB:9A:10:4E']],
    ['server 192.168.10.4 is down', ['IP address: 192.168.10.4']],
    ['Kind regards,\nLena Vogt', ['Person: Lena Vogt']],
  ])('%s', (text, expected) => expect(values(text)).toEqual(expected));

  // split in two, so that nobody mistakes these for real keys
  it.each([
    ['sk_live_', '4eC39HqLyjWDarjtT1zdp7dc'], ['glpat-', 'x7Yk2mQ9pL4vR8sT1wZ3'], ['hf_', 'QwErTyUiOpAsDfGhJkLzXcVbNm12345678'],
    ['npm_', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'], ['123456789:', 'AAHk3l5Fq8vXzT0pWm2bYc7RdN1sGuJeKiL'],
  ])('hides a key that starts with %s', (start, rest) => expect(values('Key ' + start + rest + ' leaked')).toEqual(['Secret: ' + start + rest]));

  it.each([
    'The password field is empty.', 'Set the access token first.', 'The ratio is 12:30:45 today.',
    'La réunion est le 3 avril 2027.', 'El contrato empieza el 3 de abril de 2027.', 'Senato: 3 aprile 2027', 'Il ne le fait pas, 3 mai 2027.',
    'We sold 10000 Euro worth in 2024.', 'Meet on 01/02/2024 or 2024-01-02.', 'Version 1.2.3 costs 19.99.',
    'Dear Sir or Madam,', 'Hello World!', 'Chapter 12 has 300 pages.', 'Dear customer service team,',
    'In 2023 waren 82000 Menschen dort.', 'Order number is unknown.',
  ])('leaves ordinary text alone: %s', (text) => expect(values(text)).toEqual([]));
});

describe('Russian and Ukrainian names', () => {
  it.each([
    ['Вчера Олена Коваленко звонила в офис.', ['Олена Коваленко']],
    ['Передайте Марии Ивановой, что встреча перенесена.', ['Марии Ивановой']],
    ['Я говорил с Дмитрием Соколовым о цене.', ['Дмитрием Соколовым']],
    ['Моя сестра Анна живёт в Берлине.', ['Анна']],
    ['С уважением, Сергей Волков', ['Сергей Волков']],
    ['Подписал Петров Иван.', ['Петров Иван']],
    ['Это решил Роман Ткачук.', ['Роман Ткачук']],
    ['Учора Андрій Шевченко надіслав рахунок.', ['Андрій Шевченко']],
    ['Зателефонуйте Юлії Бондар до п’ятниці.', ['Юлії Бондар']],
    ['Звіт готує Мельниченко.', ['Мельниченко']],
  ])('finds %s', (text, names) => expect(values(text)).toEqual(names.map((n) => 'Person: ' + n)));

  it.each([
    'Московский Государственный Университет открыт.', 'Новый Год и Красная Площадь.', 'Роман Достоевского мне понравился.',
    'Вера и Надежда помогают жить.', 'Слава Україні!', 'Переоценка товара завтра.', 'Напиши письмо клиенту и сократи текст.',
  ])('leaves alone: %s', (text) => expect(values(text)).toEqual([]));
});

it('takes a title for a title', () => {
  expect(values('My name is Mr. Lee and I am late.')).toEqual(['Person: Lee']);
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
