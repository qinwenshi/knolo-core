import { readFile, writeFile } from 'node:fs/promises';
import { migrateV4ToV5, verifyKnowledgeImageV5, mountKnowledgeImageV5 } from '../packages/core/dist/index.js';

const file = name => new URL('./dist/' + name, import.meta.url);
const { image, receipt } = await migrateV4ToV5(await readFile(file('knowledge.knolo')));
const verification = verifyKnowledgeImageV5(image);
if (!verification.valid) throw new Error('V5 镜像校验失败');
const mounted = mountKnowledgeImageV5(image);
await writeFile(file('knowledge.v5'), image);
await writeFile(file('migration-v5.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log('V5 迁移完成', { stateRoot: mounted.stateRoot, bytes: image.length, objects: mounted.objects.length });
