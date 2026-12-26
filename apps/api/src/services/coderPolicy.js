import crypto from 'node:crypto';
import path from 'node:path';
import { isSensitivePath } from './repoTools.js';

const MAX_FILES_PER_SESSION = 12;
const MAX_FILE_BYTES = 120_000;

const SECRET_PATTERNS = [
  { id: 'private_key_block', label: 'Private key block', rx: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { id: 'aws_access_key', label: 'AWS access key', rx: /\bAKIA[0-9A-Z]{16}\b/ },
  { id: 'github_token', label: 'GitHub token', rx: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b/ },
  { id: 'google_api_key', label: 'Google API key', rx: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { id: 'slack_token', label: 'Slack token', rx: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
  {
    id: 'hardcoded_secret',
    label: 'Hardcoded secret assignment',
    rx: /\b(api_key|secret_key|password|private_key)\s*[:=]\s*['"][^'"]{12,}['"]/i,
  },
];

const WARNING_PATTERNS = [
  { id: 'eval_call', label: 'Dynamic eval() call', rx: /\beval\s*\(/ },
  { id: 'dangerously_set_html', label: 'dangerouslySetInnerHTML usage', rx: /dangerouslySetInnerHTML/ },
  { id: 'shell_exec', label: 'Shell execution reference', rx: /\b(child_process|subprocess\.Popen|os\.system)\b/ },
  { id: 'http_insecure', label: 'Plain HTTP URL literal', rx: /http:\/\/(?!localhost|127\.0\.0\.1|0\.0\.0\.0)[a-zA-Z0-9.-]+/ },
];

function canonicalDigest(edits = []) {
  const normalized = edits.map((e) => ({
    filePath: String(e?.filePath || ''),
    action: String(e?.action || 'edit'),
    content: String(e?.content || ''),
  }));
  return crypto.createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

/**
 * Deterministic SOC 2 CC6.8 pre-PR policy & secret gate.
 * Pure, zero-LLM invariant check run before session persistence AND again before
 * any approved branch push or pull request creation.
 */
export function evaluateCoderPolicy(proposedEdits = []) {
  const edits = Array.isArray(proposedEdits) ? proposedEdits : [];
  const blockers = [];
  const warnings = [];

  if (edits.length > MAX_FILES_PER_SESSION) {
    blockers.push({
      code: 'too_many_files',
      filePath: '*',
      message: `Session proposes ${edits.length} files (max ${MAX_FILES_PER_SESSION}).`,
    });
  }

  for (const edit of edits) {
    const rawPath = String(edit?.filePath || '').trim();
    const content = String(edit?.content || '');

    if (!rawPath) {
      blockers.push({ code: 'empty_path', filePath: '', message: 'Proposed edit is missing filePath.' });
      continue;
    }

    const normalized = rawPath.replace(/\\/g, '/');
    if (path.isAbsolute(rawPath) || normalized.startsWith('/')) {
      blockers.push({
        code: 'absolute_path',
        filePath: rawPath,
        message: `Absolute path is forbidden: ${rawPath}`,
      });
    }
    if (normalized.split('/').includes('..') || normalized.startsWith('.git/') || normalized === '.git') {
      blockers.push({
        code: 'path_traversal',
        filePath: rawPath,
        message: `Unsafe traversal or .git path is forbidden: ${rawPath}`,
      });
    }
    if (isSensitivePath(normalized)) {
      blockers.push({
        code: 'sensitive_file',
        filePath: rawPath,
        message: `Modification of sensitive credential/env file is blocked: ${rawPath}`,
      });
    }

    if (Buffer.byteLength(content, 'utf8') > MAX_FILE_BYTES) {
      blockers.push({
        code: 'file_too_large',
        filePath: rawPath,
        message: `File exceeds ${MAX_FILE_BYTES} bytes limit: ${rawPath}`,
      });
    }

    for (const pattern of SECRET_PATTERNS) {
      if (pattern.rx.test(content)) {
        blockers.push({
          code: pattern.id,
          filePath: rawPath,
          message: `Potential ${pattern.label} detected in ${rawPath}`,
        });
      }
    }

    for (const pattern of WARNING_PATTERNS) {
      if (pattern.rx.test(content)) {
        warnings.push({
          code: pattern.id,
          filePath: rawPath,
          message: `${pattern.label} in ${rawPath} — verify carefully during PR review.`,
        });
      }
    }
  }

  return {
    passed: blockers.length === 0,
    blockers,
    warnings,
    checkedFiles: edits.length,
    filesWithContent: edits.filter((e) => String(e?.content || '').trim().length > 0).length,
    sha256Digest: canonicalDigest(edits),
    checkedAt: new Date().toISOString(),
  };
}
