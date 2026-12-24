export type RecordedMacroAction =
  | { kind: 'setCell'; addr: string; value: string; ts: number }
  | { kind: 'formatCell'; addr: string; styleDesc: string; ts: number }
  | { kind: 'runMacro'; name: string; ts: number }
  | { kind: 'appendRow'; values: string[]; ts: number };

export interface SavedMacro {
  id: string;
  name: string;
  code: string;
  createdAt: number;
}

/**
 * Compiles recorded Sheets UI actions into an executable QuickJS-WASM
 * SpreadsheetApp JavaScript snippet.
 */
export function compileActionsToScript(actions: RecordedMacroAction[], macroName = 'recordedMacro'): string {
  const safeName = macroName.replace(/[^a-zA-Z0-9_]/g, '_') || 'recordedMacro';
  const lines: string[] = [
    `// Recorded macro: ${safeName}`,
    'const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();',
    '',
  ];

  if (actions.length === 0) {
    lines.push('// No actions recorded yet. Click "Start recording" and edit cells.');
    return lines.join('\n');
  }

  for (const act of actions) {
    if (act.kind === 'setCell') {
      lines.push(`sheet.getRange(${JSON.stringify(act.addr)}).setValue(${JSON.stringify(act.value)});`);
    } else if (act.kind === 'appendRow') {
      lines.push(`sheet.appendRow(${JSON.stringify(act.values)});`);
    } else if (act.kind === 'formatCell') {
      lines.push(`// Style change on ${act.addr}: ${act.styleDesc}`);
    } else if (act.kind === 'runMacro') {
      lines.push(`console.log(${JSON.stringify(`Ran preset macro: ${act.name}`)});`);
    }
  }

  lines.push('');
  lines.push(`Logger.log("Executed ${actions.length} recorded step(s)");`);
  lines.push(`return { steps: ${actions.length} };`);
  return lines.join('\n');
}
