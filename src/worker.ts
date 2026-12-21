import * as ort from 'onnxruntime-web/wasm';
import { loadFinder } from './detect/model';
import type { Span } from './detect/types';

/** First where to find the files, then the texts to read. */
export type ToWorker = { wasm: string; model: string } | { id: number; text: string; rules: Span[] };
export type FromWorker =
  | { type: 'progress'; done: number }
  | { type: 'ready' }
  | { type: 'failed' }
  | { type: 'found'; id: number; spans: Span[] };

const post = (m: FromWorker) => self.postMessage(m);
ort.env.wasm.numThreads = 1;

const MODEL_BYTES = 14_693_379;

/** Everything comes from this site's own folder. Nothing is ever sent anywhere. */
async function read(folder: string, file: string): Promise<Uint8Array> {
  const res = await fetch(folder + file);
  if (!res.ok) throw new Error(file + ' ' + res.status);
  if (!file.endsWith('.onnx') || !res.body) return new Uint8Array(await res.arrayBuffer());
  const parts: Uint8Array[] = [];
  let size = 0;
  for (const reader = res.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
    post({ type: 'progress', done: Math.min(1, size / MODEL_BYTES) });
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}

let finder: ReturnType<typeof loadFinder>;

let queue = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<ToWorker>) => {
  if ('wasm' in data) {
    ort.env.wasm.wasmPaths = { wasm: data.wasm };
    finder = loadFinder(ort as never, (file) => read(data.model, file));
    finder.then(() => post({ type: 'ready' }), (e) => { console.error(e); post({ type: 'failed' }); });
    return;
  }
  queue = queue.then(async () => {
    try {
      post({ type: 'found', id: data.id, spans: await (await finder).find(data.text, data.rules) });
    } catch (e) {
      console.error(e);
      post({ type: 'failed' });
    }
  });
};
