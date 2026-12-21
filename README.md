# Sealword

**Hide names and numbers before you paste.** Sealword covers the personal details in your text, so you can use it in any AI chat. When the answer comes back, it puts them back in.

**[Try it in your browser](https://programmistpotato.github.io/sealword/)**. There is nothing to install.

![Sealword covers a letter, seals a safe copy in an envelope, and restores the details in the answer](docs/demo.gif)

```
You paste    My name is Marta Keller, my IBAN is DE89 3704 0044 0532 0130 00
The AI sees  My name is [Person 1], my IBAN is [IBAN 1]
It answers   Dear [Person 1], we have received [IBAN 1]
You read     Dear Marta Keller, we have received DE89 3704 0044 0532 0130 00
```

## Why use it

- **Your text stays with you.** There is no server and no account. A Content Security Policy only lets the page load files from its own address, and it keeps working when you go offline.
- **Nothing to install.** It is a web page, so it works with every chat.
- **You have the last word.** Point at a cover to look under it, click it to leave a detail visible, or select any words to hide them.
- **Labels never move.** You can keep editing after you copy, and the answer still gets the right names.

## Run it

You need Node.js 22.12 or newer.

```bash
npm install
npm run dev
```

`npm test` checks the rules, the model and restoring. `npm run test:browsers` opens the built page in the engines of Chrome, Firefox and Safari; run `npx playwright install` once before it.

`npm run build` writes a static site to `dist/` that any host can serve, also from a subfolder. The security policy is part of the page, and the name finder runs under it too.

## How it finds details

1. **Rules** find everything with a fixed form: emails, links, phone numbers, IBANs and card numbers (with their checksums), IP addresses, API keys, birth dates, customer numbers, streets and postcodes. National ID numbers from Spain, France, Italy, Brazil and Switzerland are checked by their check digit.
2. **A small language model** ([Rampart](https://huggingface.co/nationaldesignstudio/rampart), 15 MB) finds names and places from the words around them. It runs in a web worker with ONNX Runtime and is part of this repository.
3. Every value found is hidden everywhere it appears. "Marta" becomes `[Person 1 first name]` once "Marta Keller" is known.

## What it can miss

No tool finds everything, so read the text before you send it.

- On 22 sentences written after the finder was finished, it hid 24 of 24 names. On the 30 sentences used while building it, it hid 32 of 34. These are small, made-up sets, so expect misses in real text. Run `npm test` to repeat the check.
- The model knows English, German, French, Spanish, Italian, Portuguese and Dutch. Russian and Ukrainian names come from a list of first names in all their cases, so a rare first name can slip through. On 20 new sentences it hid 19 of 22 names at the first try; the list has grown since.
- It sometimes hides a harmless word. One click shows it again.
- A rare job or an unusual story can point to a person even without a name.

## The drawings

Bank letters come in envelopes with a pattern printed inside, so that nobody can read them against the light. Sealword prints the same kind of pattern over your words, with one pattern and colour for each group. Everything is plain WebGL 2 without a 3D library:

- `src/gl/covers.ts` draws all covers in one instanced call. The lines part and shine like foil under the pointer, and a lifted cover falls apart into threads.
- `src/gl/envelope.ts` folds a copy of your letter into thirds, slides it into an envelope and seals it with wax. The scene is a function of time, so it runs backwards when an answer arrives and follows the scroll further down the page.
- `src/gl/backdrop.ts` runs a small wave simulation on the graphics card. The pointer and every landing letter make ripples, and the ripples bounce off the sheets.

The page stays usable while a letter is in the air. Without WebGL the covers are plain stripes, and with reduced motion nothing flies.

## Help out

Did it miss something? [Tell me about it](https://github.com/programmistpotato/sealword/issues/new/choose), with a made-up name in place of the real one. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to add a rule.

## Project layout

| Path | What is there |
| --- | --- |
| `src/detect/` | Rules, tokenizer, model, and the code that hides and restores |
| `src/gl/` | The WebGL scenes |
| `src/main.ts` | The page |
| `tests/` | Tests for the rules, the model and restoring |
| `e2e/` | Tests that use the page in real browsers |

## Licence

The code is under the [MIT licence](LICENSE). The model in `public/models/rampart` is by National Design Studio, unchanged, under [CC BY 4.0](public/models/rampart/LICENSE). The fonts Familjen Grotesk and Atkinson Hyperlegible Next are under the SIL Open Font License.
