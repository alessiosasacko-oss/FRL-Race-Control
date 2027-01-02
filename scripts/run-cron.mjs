// Runs one cron route inside the container (Coolify "Scheduled Task"), like Vercel Cron did:
//   node scripts/run-cron.mjs /api/cron/automation
// Sends the same `Authorization: Bearer <CRON_SECRET>` header Vercel sent.
const path = process.argv[2];
if (!path?.startsWith("/api/cron/")) {
  console.error("Usage: node scripts/run-cron.mjs /api/cron/<job>");
  process.exit(2);
}
const port = process.env.PORT ?? "3000";
const response = await fetch(`http://127.0.0.1:${port}${path}`, {
  headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? ""}` },
});
console.log(`${path} -> ${response.status}`);
process.exit(response.ok ? 0 : 1);
