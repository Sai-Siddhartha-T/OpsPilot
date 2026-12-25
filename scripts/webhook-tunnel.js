import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
dotenv.config({ path: path.resolve(repoRoot, '.env') });

const port = process.env.API_PORT || '4000';
const targetUrl = `http://localhost:${port}/api/v1/webhooks/github`;
const smeeUrl = process.env.SMEE_URL || '';

function run(cmd, args) {
  // Avoid `shell: true` (Node DEP0190 deprecation & injection risk).
  // On Windows, invoke cmd.exe explicitly with /d /s /c so `npx` resolves cleanly.
  const child =
    process.platform === 'win32'
      ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', cmd, ...args], {
          stdio: 'inherit',
          windowsHide: true,
        })
      : spawn(cmd, args, { stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code ?? 0));
  process.on('SIGINT', () => child.kill('SIGINT'));
  process.on('SIGTERM', () => child.kill('SIGTERM'));
}

async function main() {
  console.log('=== OpsPilot — Public HTTPS GitHub Webhook Tunnel ===\n');
  console.log(`Target local endpoint: ${targetUrl}\n`);

  if (smeeUrl) {
    if (!/^https:\/\/[a-zA-Z0-9.-]+(\/[^\s]*)?$/.test(smeeUrl)) {
      console.error('Invalid SMEE_URL in .env: must be a valid https:// URL.');
      process.exit(1);
    }
    console.log(`Forwarding GitHub webhooks from Smee channel: ${smeeUrl}`);
    console.log('Set your GitHub App Webhook URL to the SMEE_URL above.\n');
    run('npx', ['--yes', 'smee-client', '-u', smeeUrl, '-t', targetUrl]);
    return;
  }

  console.log('No SMEE_URL configured in .env. Choose one option:\n');
  console.log('1) Smee.io (GitHub official, zero binary install):');
  console.log('   - Visit https://smee.io/new and copy the generated HTTPS URL');
  console.log('   - Add SMEE_URL=https://smee.io/<your-channel> to .env');
  console.log('   - Re-run: npm run webhook:tunnel');
  console.log('   - Set GitHub App Webhook URL to: https://smee.io/<your-channel>\n');
  console.log('2) Cloudflare Quick Tunnel:');
  console.log(`   cloudflared tunnel --url http://localhost:${port}`);
  console.log('   - Set GitHub App Webhook URL to: https://<id>.trycloudflare.com/api/v1/webhooks/github\n');
  console.log('3) ngrok:');
  console.log(`   ngrok http ${port}`);
  console.log('   - Set GitHub App Webhook URL to: https://<id>.ngrok-free.app/api/v1/webhooks/github\n');
  console.log('Once running, verify HMAC + idempotency with:');
  console.log(`   npm run webhook:test`);
  if (fs.existsSync(path.resolve(repoRoot, 'docs/GITHUB_WEBHOOK_TUNNEL.md'))) {
    console.log('Full guide: docs/GITHUB_WEBHOOK_TUNNEL.md');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
