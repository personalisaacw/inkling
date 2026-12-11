// npm run showcase [scene ids...]: render the README images from a running demo server.
import { SCENES } from './scenes';
import { renderScene } from './render';

const port = Number(process.env.SHOWCASE_PORT ?? 8798);

async function demoUp(): Promise<boolean> {
  try {
    return (await fetch(`http://localhost:${port}/api/health`)).status === 200;
  } catch {
    return false;
  }
}

if (!(await demoUp())) {
  console.error(
    `Showcase: no demo server on port ${port}. Start it with: npm run build && npm run demo:seed:live && npx wrangler dev --env demo --port ${port}  (add --inspector-port N if the default inspector port is busy)`,
  );
  process.exit(1);
}

// One capture so the health strip reads "Last capture just now" instead of "No capture yet".
const tick = await fetch(`http://localhost:${port}/api/demo/tick`, { method: 'POST' });
if (!tick.ok) {
  console.error(`Showcase: demo tick failed (HTTP ${tick.status}) on port ${port}.`);
  process.exit(1);
}

const wanted = process.argv.slice(2);
const unknown = wanted.filter((id) => !SCENES.some((s) => s.id === id));
if (unknown.length) {
  console.error(`Showcase: unknown scene id(s): ${unknown.join(', ')}. Known: ${SCENES.map((s) => s.id).join(', ')}`);
  process.exit(1);
}

for (const scene of SCENES.filter((s) => wanted.length === 0 || wanted.includes(s.id))) {
  for (const scheme of scene.schemes) {
    console.log(`Showcase: wrote ${await renderScene(scene, scheme, port)}`);
  }
}
