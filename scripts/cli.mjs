import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Do not silently skip CLI work on Node releases without import.meta.filename.
export function isMain(url) {
  return !!process.argv[1]&&resolve(process.argv[1])===fileURLToPath(url);
}
