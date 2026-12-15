/**
 * Multi-select prompt with a leading "All" line.
 *
 * The first line selects every enabled option, or clears them all when they are
 * already selected. It shows as checked exactly when every enabled option is
 * checked, and it is never part of the returned array.
 *
 * The selection rules are pure functions so they can be tested without a terminal;
 * the prompt itself reuses @clack/core's MultiSelectPrompt and @clack/prompts'
 * symbols, so it looks like the other installer questions.
 *
 * Author: Laurent Rochetta
 */

const path = require('node:path');
const pc = require('picocolors');

/** Value of the "All" line. A symbol cannot collide with a real option id. */
const ALL = Symbol('select-all');

/** Values a user can check: every option that is neither disabled nor the "All" line. */
function enabledValues(options) {
  return options.filter((o) => !o.disabled && o.value !== ALL).map((o) => o.value);
}

/** Drops the "All" line from a selection. */
function stripAll(values) {
  return (values || []).filter((v) => v !== ALL);
}

/** Adds or removes the "All" line so it is checked exactly when every enabled option is. */
function syncAll(values, options) {
  const real = stripAll(values);
  const enabled = enabledValues(options);
  const full = enabled.length > 0 && enabled.every((v) => real.includes(v));
  return full ? [ALL, ...real] : real;
}

/** Selection after the user presses space on `pressed` (an option value or ALL). */
function toggleSelection(values, pressed, options) {
  const real = stripAll(values);
  if (pressed === ALL) {
    const enabled = enabledValues(options);
    const full = enabled.length > 0 && enabled.every((v) => real.includes(v));
    const kept = real.filter((v) => !enabled.includes(v));
    return syncAll(full ? kept : [...kept, ...enabled], options);
  }
  const next = real.includes(pressed) ? real.filter((v) => v !== pressed) : [...real, pressed];
  return syncAll(next, options);
}

/** Selection after inverting every enabled option (clack's "i" key). */
function invertSelection(values, options) {
  const real = stripAll(values);
  const enabled = enabledValues(options);
  const kept = real.filter((v) => !enabled.includes(v));
  return syncAll([...kept, ...enabled.filter((v) => !real.includes(v))], options);
}

/** Options list with the "All" line first. */
function withAllOption(options, allLabel) {
  return [{ value: ALL, label: allLabel }, ...options];
}

// @clack/core is ESM and comes with @clack/prompts; load the copy prompts uses so
// both share the same cancel symbol and settings.
function loadClack() {
  const prompts = require('@clack/prompts');
  const promptsDir = path.dirname(require.resolve('@clack/prompts'));
  const core = require(require.resolve('@clack/core', { paths: [promptsDir] }));
  return { prompts, core };
}

function optionLine(prompts, option, state) {
  const label = option.label ?? String(option.value);
  const hint = option.hint ? ` ${pc.dim(`(${option.hint})`)}` : '';
  switch (state) {
    case 'disabled':
      return `${pc.gray(prompts.S_CHECKBOX_INACTIVE)} ${pc.strikethrough(pc.gray(label))}${hint}`;
    case 'active':
      return `${pc.cyan(prompts.S_CHECKBOX_ACTIVE)} ${label}${hint}`;
    case 'active-selected':
      return `${pc.green(prompts.S_CHECKBOX_SELECTED)} ${label}${hint}`;
    case 'selected':
      return `${pc.green(prompts.S_CHECKBOX_SELECTED)} ${pc.dim(label)}${hint}`;
    default:
      return `${pc.dim(prompts.S_CHECKBOX_INACTIVE)} ${pc.dim(label)}`;
  }
}

/**
 * Asks a multi-select question whose first line is "All".
 * Resolves the chosen option values (never ALL), or clack's cancel symbol.
 *
 * @param {{message: string, options: Array<{value: *, label?: string, hint?: string, disabled?: boolean}>,
 *   allLabel: string, initialValues?: Array<*>, input?: *, output?: *}} opts
 */
async function multiselectWithAll({
  message,
  options,
  allLabel,
  initialValues = [],
  input,
  output,
}) {
  const { prompts, core } = loadClack();
  const allOptions = withAllOption(options, allLabel);

  class MultiSelectWithAll extends core.MultiSelectPrompt {
    toggleValue() {
      this.value = toggleSelection(this.value, this._value, this.options);
    }
    toggleAll() {
      this.value = toggleSelection(this.value, ALL, this.options);
    }
    toggleInvert() {
      this.value = invertSelection(this.value, this.options);
    }
  }

  const prompt = new MultiSelectWithAll({
    options: allOptions,
    initialValues: syncAll(initialValues, allOptions),
    required: false,
    input,
    output,
    render() {
      const guide = prompts.settings.withGuide;
      const title = core.wrapTextWithPrefix(
        this.output,
        message,
        guide ? `${prompts.symbolBar(this.state)}  ` : '',
        `${prompts.symbol(this.state)}  `
      );
      const header = `${guide ? `${pc.gray(prompts.S_BAR)}\n` : ''}${title}\n`;
      const bar = guide ? `${pc.gray(prompts.S_BAR)}  ` : '';
      const selected = this.value ?? [];
      const chosen = this.options.filter((o) => o.value !== ALL && selected.includes(o.value));

      if (this.state === 'submit') {
        const list = chosen.map((o) => pc.dim(o.label ?? String(o.value))).join(pc.dim(', '));
        return `${header}${bar}${list || pc.dim('none')}`;
      }
      if (this.state === 'cancel') {
        const list = chosen
          .map((o) => pc.strikethrough(pc.dim(o.label ?? String(o.value))))
          .join(pc.dim(', '));
        return list
          ? `${header}${bar}${list}${guide ? `\n${pc.gray(prompts.S_BAR)}` : ''}`
          : `${header}${pc.gray(prompts.S_BAR)}`;
      }

      const prefix = guide ? `${pc.cyan(prompts.S_BAR)}  ` : '';
      // Built here: formatInstructionFooter's signature differs between clack 1.x releases.
      const footer = [`${prefix}${prompts.MULTISELECT_INSTRUCTIONS.join(' \u2022 ')}`];
      if (guide) footer.push(pc.cyan(prompts.S_BAR_END));
      const lines = prompts.limitOptions({
        output: this.output,
        options: this.options,
        cursor: this.cursor,
        columnPadding: prefix.length,
        rowPadding: header.split('\n').length + footer.length + 1,
        style: (option, active) => {
          if (option.disabled) return optionLine(prompts, option, 'disabled');
          if (selected.includes(option.value)) {
            return optionLine(prompts, option, active ? 'active-selected' : 'selected');
          }
          return optionLine(prompts, option, active ? 'active' : 'inactive');
        },
      });
      return `${header}${prefix}${lines.join(`\n${prefix}`)}\n${footer.join('\n')}\n`;
    },
  });

  const result = await prompt.prompt();
  return core.isCancel(result) ? result : stripAll(result);
}

module.exports = {
  ALL,
  enabledValues,
  stripAll,
  syncAll,
  toggleSelection,
  invertSelection,
  withAllOption,
  multiselectWithAll,
};
