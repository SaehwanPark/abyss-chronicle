import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';
import { z } from 'zod';

const metadata = z.object({
  name: z.string().max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  description: z.string().trim().min(1),
});
const manifest = z.object({ scripts: z.record(z.string(), z.string()) });

// Only inline local links and npm run examples in the repository's agent guides.
function checkReferences(file: string, body: string, scripts: ReadonlySet<string>): void {
  for (const [, target] of body.matchAll(/\]\(([^\s)]+)\)/g)) {
    if (!target || /^https?:\/\//.test(target)) continue;
    const [path, anchor] = target.split('#');
    const destination = path ? resolve(dirname(file), path) : file;
    if (!existsSync(destination)) throw new Error(`${file}: missing link ${target}`);
    if (!anchor) continue;
    // The linked sections use plain ATX headings without duplicate titles.
    const headings = readFileSync(destination, 'utf8').match(/^#+ .+$/gm) ?? [];
    const ids = headings.map(line => line.replace(/^#+ /, '').toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, '').replaceAll(' ', '-'));
    if (!ids.includes(decodeURIComponent(anchor))) throw new Error(`${file}: missing heading ${target}`);
  }
  for (const [, script] of body.matchAll(/\bnpm run ([\w:.-]+)/g)) {
    if (script && !scripts.has(script)) throw new Error(`${file}: unknown npm script ${script}`);
  }
}

/** Check the installed skill index against the working tree without executing examples. */
export function checkAgents(root: string): void {
  const read = (path: string) => readFileSync(join(root, path), 'utf8');
  const scripts = new Set(Object.keys(manifest.parse(JSON.parse(read('package.json'))).scripts));
  const guide = read('AGENTS.md');
  checkReferences(join(root, 'AGENTS.md'), guide, scripts);
  const directories = readdirSync(join(root, '.agents/skills'), { withFileTypes: true })
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  if (!directories.length) throw new Error('No repository skills found');
  for (const name of directories) {
    const path = `.agents/skills/${name}/SKILL.md`;
    const body = read(path);
    const yaml = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(body)?.[1];
    if (!yaml) throw new Error(`${path}: missing frontmatter`);
    const result = metadata.safeParse(parse(yaml));
    if (!result.success || result.data.name !== name) throw new Error(`${path}: invalid name or description`);
    if (guide.split(`[${name}](${path})`).length !== 2) throw new Error(`${path}: register exactly once in AGENTS.md`);
    checkReferences(join(root, path), body, scripts);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) checkAgents(process.cwd());
