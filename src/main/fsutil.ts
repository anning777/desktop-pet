// 写文件只走这里：先写临时文件再改名，写到一半断电或磁盘满也不会留下半个文件。
// tests/guards.test.ts 会拦住 src/main 里其他地方直接写文件。
import { renameSync, writeFileSync } from 'node:fs';

export function writeFileAtomic(file: string, data: string | Uint8Array): void {
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, file);
}
