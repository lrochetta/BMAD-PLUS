'use strict';

// Hooks for the Ghostwriter analysis actions whose implementation ships in its own module.
// Each module exports run(file, options, context) and returns an exit code or { exitCode };
// it prints its own result. A missing module is reported, never fatal to the other actions.
const MODULES = {
  style: './ghostwriter-style-cli',
  sources: './ghostwriter-sources-cli',
};
const ACTIONS = Object.keys(MODULES);
// Literal requires, so the egress scan can resolve every module this file may load.
const LOADERS = {
  style: () => require('./ghostwriter-style-cli'),
  sources: () => require('./ghostwriter-sources-cli'),
};
const USAGE = {
  style: 'Use style FILE [--lang CODE] [--before FILE] [--baseline FILE] [--json].',
  sources: 'Use sources FILE [--json].',
};

/** The action's module, or null when this installation does not include it. */
function load(action, resolve) {
  const id = MODULES[action];
  if (!id) return null;
  try {
    return resolve ? resolve(id) : LOADERS[action]();
  } catch (error) {
    // Only the module itself being absent means "not available"; a broken dependency is a real error.
    if (error && error.code === 'MODULE_NOT_FOUND' && String(error.message).includes(id))
      return null;
    throw error;
  }
}

function fail(message, options) {
  if (options.json)
    console.log(JSON.stringify({ schema_version: 1, status: 'error', error: message }));
  else console.error('Ghostwriter: ' + message);
  return 2;
}

/** Run one optional action and return the process exit code (2 = refused or unavailable). */
async function dispatch(action, file, options = {}, context = {}, resolve) {
  if (!file) return fail(USAGE[action], options);
  let entry;
  try {
    const loaded = load(action, resolve);
    entry =
      typeof loaded === 'function'
        ? loaded
        : loaded && (loaded.run || loaded.runStyleCommand || loaded.runSources);
  } catch (error) {
    return fail(action + ' could not be loaded: ' + error.message, options);
  }
  if (typeof entry !== 'function') {
    return fail(
      'ghostwriter ' +
        action +
        ' is not available in this installation (' +
        MODULES[action].slice(2) +
        '.js is missing). Update bmad-plus to a release that includes it.',
      options
    );
  }
  try {
    const outcome = await entry(file, options, context);
    const code = typeof outcome === 'number' ? outcome : outcome && outcome.exitCode;
    return [0, 1, 2].includes(code) ? code : 0;
  } catch (error) {
    return fail(error.message, options);
  }
}

module.exports = { ACTIONS, MODULES, load, dispatch };
