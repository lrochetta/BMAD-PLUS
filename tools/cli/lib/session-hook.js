/**
 * The Claude Code SessionStart hook that prints the BMAD+ session brief. The installer
 * merges one entry into .claude/settings.json and removes only that entry again; every
 * other key and hook of the file is kept as it is.
 * Author: Laurent Rochetta
 */
const fs = require('node:fs');
const { safeAdapterPath } = require('./installed-adapters');
const { atomicWrite } = require('./update-transaction');

const SETTINGS_FILE = '.claude/settings.json';
const HOOK_SCRIPT = '.agents/data/session-brief.cjs';
const SESSION_HOOK_COMMAND = 'node "$CLAUDE_PROJECT_DIR/' + HOOK_SCRIPT + '"';
const SESSION_MATCHER = 'startup|resume|clear|compact';

const isPlainObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isOwnHook = (hook) =>
  isPlainObject(hook) &&
  hook.type === 'command' &&
  typeof hook.command === 'string' &&
  hook.command.includes(HOOK_SCRIPT);

/** { state: 'missing' | 'invalid' | 'ok', settings } — never throws on content. */
function readSettings(projectDir) {
  const target = safeAdapterPath(projectDir, SETTINGS_FILE);
  if (!fs.existsSync(target)) return { state: 'missing', settings: null };
  let settings;
  try {
    settings = JSON.parse(fs.readFileSync(target, 'utf8'));
  } catch {
    return { state: 'invalid', settings: null };
  }
  const hooks = settings?.hooks;
  if (
    !isPlainObject(settings) ||
    (hooks !== undefined && !isPlainObject(hooks)) ||
    (hooks?.SessionStart !== undefined && !Array.isArray(hooks.SessionStart))
  )
    return { state: 'invalid', settings: null };
  return { state: 'ok', settings };
}

function hasSessionHook(settings) {
  return Boolean(
    settings?.hooks?.SessionStart?.some(
      (group) => isPlainObject(group) && Array.isArray(group.hooks) && group.hooks.some(isOwnHook)
    )
  );
}

/** Pure: the settings with the BMAD+ entry appended once. */
function withSessionHook(settings) {
  if (hasSessionHook(settings)) return { changed: false, settings };
  const next = JSON.parse(JSON.stringify(settings || {}));
  next.hooks = next.hooks || {};
  next.hooks.SessionStart = next.hooks.SessionStart || [];
  next.hooks.SessionStart.push({
    matcher: SESSION_MATCHER,
    hooks: [{ type: 'command', command: SESSION_HOOK_COMMAND }],
  });
  return { changed: true, settings: next };
}

/** Pure: the settings without any BMAD+ entry; groups and keys left empty by it go too. */
function withoutSessionHook(settings) {
  if (!hasSessionHook(settings)) return { changed: false, settings };
  const next = JSON.parse(JSON.stringify(settings));
  next.hooks.SessionStart = next.hooks.SessionStart.flatMap((group) => {
    if (!isPlainObject(group) || !Array.isArray(group.hooks) || !group.hooks.some(isOwnHook))
      return [group];
    const hooks = group.hooks.filter((hook) => !isOwnHook(hook));
    return hooks.length ? [{ ...group, hooks }] : [];
  });
  if (!next.hooks.SessionStart.length) delete next.hooks.SessionStart;
  if (!Object.keys(next.hooks).length) delete next.hooks;
  return { changed: true, settings: next };
}

const serialize = (settings) => JSON.stringify(settings, null, 2) + '\n';

/** Merge the hook; returns 'created', 'added', 'present' or 'invalid' (file left as is). */
function installSessionHook(projectDir) {
  const { state, settings } = readSettings(projectDir);
  if (state === 'invalid') return 'invalid';
  const { changed, settings: next } = withSessionHook(settings);
  if (!changed) return 'present';
  atomicWrite(projectDir, SETTINGS_FILE, serialize(next));
  return state === 'missing' ? 'created' : 'added';
}

/**
 * Remove the BMAD+ entry; a settings file BMAD+ created and that holds nothing else is
 * deleted. Returns 'removed', 'deleted', 'absent' or 'invalid'.
 */
function uninstallSessionHook(projectDir, { createdSettings = false } = {}) {
  const { state, settings } = readSettings(projectDir);
  if (state === 'missing') return 'absent';
  if (state === 'invalid') return 'invalid';
  const { changed, settings: next } = withoutSessionHook(settings);
  if (!changed) return 'absent';
  if (createdSettings && !Object.keys(next).length) {
    fs.unlinkSync(safeAdapterPath(projectDir, SETTINGS_FILE));
    return 'deleted';
  }
  atomicWrite(projectDir, SETTINGS_FILE, serialize(next));
  return 'removed';
}

module.exports = {
  SETTINGS_FILE,
  HOOK_SCRIPT,
  SESSION_HOOK_COMMAND,
  SESSION_MATCHER,
  readSettings,
  hasSessionHook,
  withSessionHook,
  withoutSessionHook,
  installSessionHook,
  uninstallSessionHook,
};
