// Fires the local scheduled handler every 60s (wrangler dev --test-scheduled).
const URL_ = 'http://localhost:8787/__scheduled?cron=*+*+*+*+*';

async function fire() {
  const at = new Date().toISOString();
  try {
    const res = await fetch(URL_);
    console.log(`[${at}] tick -> ${res.status}`);
  } catch (e) {
    console.log(`[${at}] tick skipped (server not up yet): ${e instanceof Error ? e.message : e}`);
  }
}

await fire();
setInterval(fire, 60_000);
