import { describe, expect, it } from 'vitest';
import { brazilian, french, italian, spanish, swiss } from '../src/detect/ids';
import { findByRules } from '../src/detect/rules';

/** Published sample numbers and made-up ones with a correct check digit. */
const VALID: [string, (v: string) => boolean, string[]][] = [
  ['Spanish', spanish, ['12345678Z', 'X1234567L', '12.345.678-Z']],
  ['French', french, ['1 84 12 76 451 089 46', '184127645108946']],
  ['Italian', italian, ['RSSMRA85T10A562S']],
  ['Brazilian', brazilian, ['529.982.247-25']],
  ['Swiss', swiss, ['756.9217.0769.85']],
];

describe.each(VALID)('%s numbers', (_, ok, samples) => {
  it.each(samples)('%s is accepted and found in a sentence', (v) => {
    expect(ok(v)).toBe(true);
    expect(findByRules('Hier: ' + v + ', danke.').map((s) => 'Hier: '.length === s.start && s.end - s.start === v.length)).toContain(true);
  });
  it.each(samples)('%s with one digit changed is refused', (v) => {
    const at = v.search(/\d(?=\D*$|\d)/);
    const typo = v.slice(0, at) + ((Number(v[at]) + 1) % 10) + v.slice(at + 1);
    expect(ok(typo)).toBe(false);
  });
});

it.each([
  ['NI number QQ 12 34 56 C', []], ['My NI number is AB 12 34 56 C', ['AB 12 34 56 C']],
  ['Mijn BSN is 111222333.', ['111222333']], ['PESEL: 44051401359', ['44051401359']],
  ['Order 123.456.789-00 shipped', []], ['Part 87654321A is out of stock', []],
])('%s', (text, found) => expect(findByRules(text).filter((s) => s.kind === 'ID').map((s) => text.slice(s.start, s.end))).toEqual(found));
