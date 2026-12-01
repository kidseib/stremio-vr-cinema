import { cp, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';

if (process.argv.length !== 3) throw Error('Usage: node scripts/install-unity.mjs <VCC Worlds project>');
const target = resolve(process.argv[2]);
const unityVersion = await readFile(join(target, 'ProjectSettings', 'ProjectVersion.txt'), 'utf8');
if (!unityVersion.includes('m_EditorVersion: 2022.3.22f1\n') &&
    !unityVersion.includes('m_EditorVersion: 2022.3.22f1\r\n')) {
  throw Error('Use the VRChat-supported Unity editor 2022.3.22f1.');
}

const assets = join(target, 'Assets', 'StremioVRCinema');
const manifest = await readFile(new URL('../contracts/v1/media.json', import.meta.url), 'utf8');
await cp(new URL('../unity/Assets/StremioVRCinema', import.meta.url), assets, { recursive: true });
await writeFile(join(assets, 'Editor', 'Media.json'), '{"entries":' + manifest + '}\n');
console.log('Cinema scripts installed. Open Unity and select Tools > StremioVR Cinema > Build Test Cinema.');
