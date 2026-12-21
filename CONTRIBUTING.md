# Contributing

The most useful thing you can send is a detail that Sealword missed. Bug reports, small fixes and new languages are welcome too.

## Never post real details

Issues and pull requests are public. Change every name and number before you post it, but keep its shape: the same length, the same spaces, the same kind of word around it. "Call Anna on +49 221 4710 512" is as useful as the real sentence.

## Set up

You need Node.js 22.12 or newer.

```bash
npm install
npm run dev
```

## Teach it a new detail

1. Add a sentence that fails to `tests/seal.test.ts`, and one with ordinary text that must stay readable.
2. Change the rule in `src/detect/rules.ts`. National ID numbers live in `src/detect/ids.ts`; add one only if you can check it, by a check digit or a strict form.
3. Run `npm test`.

A rule that hides too much is a bug as well. People stop using a tool that covers half of their text.

## Before you open a pull request

```bash
npm test
npm run build
```

If you changed the page itself, run `npx playwright install` once and then `npm run test:browsers`. GitHub runs all of this again on every pull request.

Two things that will not be merged: anything that sends text to another address, and test sentences with details of real people.
