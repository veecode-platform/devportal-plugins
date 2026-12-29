#!/usr/bin/env node
/**
 * PreToolUse gate. Before the first file edit or `git commit` of each agent, it
 * answers with the "Building reusable plugins" section of the repository's
 * AGENTS.md. The second attempt passes.
 *
 * It decides from the path being changed, never from the folder where the
 * session started, so the same file also works from the user's own settings.
 * A repository without that section is ignored. An error lets the action
 * through: the gate is a reminder and must not stop unrelated work.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import path from 'node:path';

const HEADING = /^## Building reusable plugins\s*$/m;

const git = (dir, ...args) =>
  execFileSync('git', ['-C', dir, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();

/** A word of a commit message can be too long for a path, which makes statSync throw. */
function isDirectory(dir) {
  try {
    return statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Every folder a commit command names, whatever the form: `cd`, `pushd`,
 * `git -C`, `--work-tree=` or a variable. Reading the words is enough, because
 * a folder too many costs one reminder and a folder too few hides the guidelines.
 */
function commitDirectories(command, cwd) {
  if (!/\bgit\b/.test(command) || !/\scommit(?![\w-])/.test(command)) return [];
  const words = command.match(/(?:\\.|"[^"]*"|'[^']*'|[^\s;&|()=])+/g) ?? [];
  const found = new Set([cwd]);
  for (const word of words) {
    const text = word.replace(/["']|\\(?=[\s"'])/g, '').replace(/^~(?=\/|$)/, homedir());
    for (const base of [...found]) {
      const dir = path.resolve(base, text);
      if (isDirectory(dir)) found.add(dir);
    }
  }
  return [...found];
}

function targetDirectories({ tool_name: tool, tool_input: input = {}, cwd = process.cwd() }) {
  if (tool === 'Bash' || tool === 'PowerShell') return commitDirectories(input.command ?? '', cwd);
  const file = input.file_path ?? input.notebook_path;
  return file ? [path.dirname(path.resolve(cwd, file))] : [];
}

function repositoryRoot(dir) {
  for (let current = dir; ; current = path.dirname(current)) {
    if (existsSync(path.join(current, '.git'))) return current;
    if (current === path.dirname(current)) return undefined;
  }
}

function guidelinesIn(text) {
  const start = text.search(HEADING);
  if (start === -1) return undefined;
  const next = text.indexOf('\n## ', start + 1);
  return text.slice(start, next === -1 ? undefined : next).trim();
}

/** Branches older than the guidelines take them from the remote's main branch. */
function guidelinesOf(root) {
  const sources = [
    () => readFileSync(path.join(root, 'AGENTS.md'), 'utf8'),
    () => git(root, 'show', 'origin/main:AGENTS.md'),
  ];
  for (const read of sources) {
    try {
      const guidelines = guidelinesIn(read());
      if (guidelines) return guidelines;
    } catch {
      continue;
    }
  }
  return undefined;
}

/** True only the first time this agent reaches this repository, in any worktree. */
function firstVisit(event, root) {
  const repository = path.resolve(root, git(root, 'rev-parse', '--git-common-dir'));
  const key = [event.session_id, event.agent_id ?? 'main', repository].join('\n');
  const dir = path.join(tmpdir(), `plugin-guidelines-gate-${userInfo().username}`);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    writeFileSync(path.join(dir, createHash('sha256').update(key).digest('hex')), '', {
      flag: 'wx',
    });
    return true;
  } catch (error) {
    if (error.code === 'EEXIST') return false;
    throw error;
  }
}

function guidelinesToShow(event) {
  const roots = new Set(targetDirectories(event).map(repositoryRoot).filter(Boolean));
  for (const root of roots) {
    const guidelines = guidelinesOf(root);
    if (guidelines && firstVisit(event, root)) return guidelines;
  }
  return undefined;
}

try {
  const guidelines = guidelinesToShow(JSON.parse(readFileSync(0, 'utf8')));
  if (guidelines) {
    const reason = [
      'This change was not applied yet. The repository shows its plugin guidelines once to each agent, before the first change.',
      'Check the change against them, adjust it if needed, and send it again. If you sent other changes in the same turn, check those too.',
      guidelines,
    ].join('\n\n');
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: reason,
        },
      }),
    );
  }
} catch {
  process.exitCode = 0;
}
