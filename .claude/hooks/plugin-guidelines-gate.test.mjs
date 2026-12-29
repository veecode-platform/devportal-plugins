import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const GATE = path.join(here, 'plugin-guidelines-gate.mjs');
const GUIDELINES =
  '# Guide\n\n## Building reusable plugins\n\nBuild for every adopter.\n\n## Other\n\nUnrelated.\n';

const sandbox = mkdtempSync(path.join(tmpdir(), 'gate-test-'));
after(() => rmSync(sandbox, { recursive: true, force: true }));

let session = 0;
let parent;
let repo;

const git = (dir, ...args) =>
  execFileSync(
    'git',
    [
      ['-C', dir],
      ['-c', 'user.name=Jane Doe'],
      ['-c', 'user.email=jane.doe@example.com'],
      ['-c', 'commit.gpgsign=false'],
      args,
    ].flat(),
    { stdio: 'pipe' },
  );

function createRepository(name, guide) {
  const dir = path.join(parent, name);
  mkdirSync(dir);
  git(dir, 'init', '-q', '-b', 'main');
  if (guide) writeFileSync(path.join(dir, 'AGENTS.md'), guide);
  writeFileSync(path.join(dir, 'file.txt'), 'text');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'first');
  return dir;
}

function run(event, raw) {
  const result = spawnSync('node', [GATE], {
    input: raw ?? JSON.stringify({ session_id: `s${session}`, cwd: parent, ...event }),
    encoding: 'utf8',
    env: { ...process.env, TMPDIR: sandbox },
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout ? JSON.parse(result.stdout).hookSpecificOutput : undefined;
}

const edit = (file, extra) => ({ tool_name: 'Edit', tool_input: { file_path: file }, ...extra });
const bash = (command, extra) => ({ tool_name: 'Bash', tool_input: { command }, ...extra });

beforeEach(() => {
  session += 1;
  parent = mkdtempSync(path.join(sandbox, 'workspace-'));
  repo = createRepository('plugins', GUIDELINES);
});

test('refuses the first edit with the guidelines, then lets the second through', () => {
  const event = edit(path.join(repo, 'file.txt'));
  const first = run(event);
  assert.equal(first.permissionDecision, 'deny');
  assert.match(first.permissionDecisionReason, /Build for every adopter\./);
  assert.doesNotMatch(first.permissionDecisionReason, /Unrelated/);
  assert.equal(run(event), undefined);
});

test('covers a new file in a folder that does not exist yet', () => {
  const event = { tool_name: 'Write', tool_input: { file_path: path.join(repo, 'a/b/c.ts') } };
  assert.equal(run(event).permissionDecision, 'deny');
});

test('asks each subagent once', () => {
  const file = path.join(repo, 'file.txt');
  run(edit(file));
  assert.equal(run(edit(file, { agent_id: 'reviewer' })).permissionDecision, 'deny');
  assert.equal(run(edit(file, { agent_id: 'reviewer' })), undefined);
});

test('asks again in another session', () => {
  const event = edit(path.join(repo, 'file.txt'));
  run(event);
  assert.equal(run({ ...event, session_id: 'another' }).permissionDecision, 'deny');
});

test('asks once for all the worktrees of a repository', () => {
  const worktree = path.join(parent, 'worktree');
  git(repo, 'worktree', 'add', '-q', worktree);
  assert.equal(run(edit(path.join(worktree, 'file.txt'))).permissionDecision, 'deny');
  assert.equal(run(edit(path.join(repo, 'file.txt'))), undefined);
});

test('reads the guidelines from origin/main when the branch does not have them', () => {
  const clone = path.join(parent, 'clone');
  git(parent, 'clone', '-q', repo, clone);
  writeFileSync(path.join(clone, 'AGENTS.md'), '# Guide\n');
  assert.match(
    run(edit(path.join(clone, 'file.txt'))).permissionDecisionReason,
    /Build for every adopter\./,
  );
});

test('ignores a repository without the guidelines and a file outside any repository', () => {
  const other = createRepository('private', '# Guide\n');
  assert.equal(run(edit(path.join(other, 'file.txt'))), undefined);
  assert.equal(run(edit(path.join(parent, 'loose.txt'))), undefined);
});

for (const [name, command] of [
  ['git -C', dir => `git -C ${dir} commit -m "x"`],
  ['git -C with quotes', dir => `git -C "${dir}" commit -m "x"`],
  ['git --work-tree', dir => `git --git-dir=${dir}/.git --work-tree=${dir} commit -m "x"`],
  ['an option with a space inside quotes', dir => `git -C ${dir} -c user.name="Jane Doe" commit`],
  ['cd before the commit', dir => `cd ${dir} && git add . && git commit -m "x"`],
  ['cd in two steps', dir => `cd ${path.dirname(dir)} && cd plugins && git commit -m "x"`],
  ['cd with a flag', () => 'cd -P plugins && git commit -m "x"'],
  ['pushd', () => 'pushd plugins && git commit -m "x"'],
  ['a variable', dir => `D=${dir}; cd "$D" && git commit -m "x"`],
  ['the second of two commits', dir => `git -C . commit -m "x"; git -C ${dir} commit -m "x"`],
  [
    'a long message',
    dir => `cd ${dir} && git commit -m "$(cat <<'EOF'\n${'long message '.repeat(300)}\nEOF\n)"`,
  ],
  ['a long word before the folder', dir => `echo ${'x'.repeat(400)}; git -C ${dir} commit`],
  ['a line break', dir => `git -C ${dir} \\\n  commit -m "x"`],
]) {
  test(`refuses the first commit and lets the second through: ${name}`, () => {
    assert.equal(run(bash(command(repo))).permissionDecision, 'deny');
    assert.equal(run(bash(command(repo))), undefined);
  });
}

test('refuses the first commit in a folder with a space in its name', () => {
  const dir = createRepository('two words', GUIDELINES);
  assert.equal(
    run(bash(`cd ${dir.replace(/ /g, '\\ ')} && git commit`)).permissionDecision,
    'deny',
  );
});

test('asks once when two copies of the gate run together', async () => {
  const input = JSON.stringify({ session_id: 'both', cwd: parent, ...edit(path.join(repo, 'a')) });
  const outputs = await Promise.all(
    [1, 2].map(
      () =>
        new Promise(resolve => {
          const child = spawn('node', [GATE], { env: { ...process.env, TMPDIR: sandbox } });
          let output = '';
          child.stdout.on('data', chunk => (output += chunk));
          child.on('close', () => resolve(output));
          child.stdin.end(input);
        }),
    ),
  );
  assert.equal(outputs.filter(Boolean).length, 1);
});

test('uses the working directory for a commit without a path', () => {
  assert.equal(run(bash('git commit -am "x"', { cwd: repo })).permissionDecision, 'deny');
});

test('lets other commands through', () => {
  for (const command of [
    'git status',
    'git show HEAD',
    'git commit-graph write',
    'yarn test',
    `git ${'--flag '.repeat(200)}`,
  ]) {
    assert.equal(run(bash(command, { cwd: repo })), undefined, command);
  }
});

test('lets the action through when the event cannot be read', () => {
  assert.equal(run(undefined, 'not json'), undefined);
});

test('the project settings run this gate for every tool that changes files', () => {
  const settings = JSON.parse(readFileSync(path.join(here, '../settings.json'), 'utf8'));
  const [{ matcher, hooks }] = settings.hooks.PreToolUse;
  for (const tool of ['Edit', 'Write', 'NotebookEdit', 'Bash', 'PowerShell']) {
    assert.match(tool, new RegExp(`^(${matcher})$`));
  }
  const script = hooks[0].args[0].replace('${CLAUDE_PROJECT_DIR}', path.join(here, '../..'));
  assert.equal(path.resolve(script), GATE);
  assert.equal(hooks[0].onFailure, 'continue');
});

test('the repository guide has the section that the gate shows', () => {
  const guide = readFileSync(path.join(here, '../../AGENTS.md'), 'utf8');
  assert.match(guide, /^## Building reusable plugins$/m);
});
