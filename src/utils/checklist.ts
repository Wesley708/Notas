export interface ChecklistLineMatch {
  checked: boolean;
  text: string;
}

const CHECKLIST_LINE_REGEX = /^[-*]\s*\[( |x|X)\](?:\s+(.*))?$/;

export function parseChecklistLine(line: string): ChecklistLineMatch | null {
  const match = CHECKLIST_LINE_REGEX.exec(line);
  if (!match) {
    return null;
  }
  return {
    checked: match[1].toLowerCase() === 'x',
    text: (match[2] ?? '').trimEnd(),
  };
}

export function hasChecklist(text: string): boolean {
  if (!text) {
    return false;
  }
  return text.split('\n').some((line) => CHECKLIST_LINE_REGEX.test(line));
}

export function getChecklistProgress(
  text: string,
): { done: number; total: number } | null {
  if (!text) {
    return null;
  }
  let total = 0;
  let done = 0;
  for (const line of text.split('\n')) {
    const parsed = parseChecklistLine(line);
    if (parsed) {
      total += 1;
      if (parsed.checked) {
        done += 1;
      }
    }
  }
  return total > 0 ? { done, total } : null;
}

export function toggleChecklistItemAtLine(
  text: string,
  lineIndex: number,
): string {
  const lines = text.split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) {
    return text;
  }
  const parsed = parseChecklistLine(lines[lineIndex]);
  if (!parsed) {
    return text;
  }
  const nextMark = parsed.checked ? ' ' : 'x';
  lines[lineIndex] = parsed.text
    ? `- [${nextMark}] ${parsed.text}`
    : `- [${nextMark}] `;
  return lines.join('\n');
}

export function updateChecklistItemTextAtLine(
  text: string,
  lineIndex: number,
  nextItemText: string,
): string {
  const lines = text.split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) {
    return text;
  }
  const parsed = parseChecklistLine(lines[lineIndex]);
  const sanitized = nextItemText.replace(/\r?\n/g, ' ').trimStart();
  if (!parsed) {
    lines[lineIndex] = sanitized;
    return lines.join('\n');
  }
  const mark = parsed.checked ? 'x' : ' ';
  lines[lineIndex] = sanitized ? `- [${mark}] ${sanitized}` : `- [${mark}] `;
  return lines.join('\n');
}

export function insertChecklistItemAfter(
  text: string,
  afterLineIndex?: number,
  itemText = '',
): { text: string; newLineIndex: number } {
  const lines = text ? text.split('\n') : [];
  const newLine = itemText ? `- [ ] ${itemText}` : '- [ ] ';
  if (
    afterLineIndex === undefined ||
    afterLineIndex < 0 ||
    afterLineIndex >= lines.length
  ) {
    lines.push(newLine);
    return {
      text: lines.join('\n'),
      newLineIndex: lines.length - 1,
    };
  }
  const insertAt = afterLineIndex + 1;
  lines.splice(insertAt, 0, newLine);
  return {
    text: lines.join('\n'),
    newLineIndex: insertAt,
  };
}

export function removeChecklistItemAtLine(
  text: string,
  lineIndex: number,
): string {
  const lines = text.split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) {
    return text;
  }
  lines.splice(lineIndex, 1);
  return lines.join('\n').trim();
}

export function toggleTextAsChecklist(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) {
    return '- [ ] ';
  }
  const lines = text.split('\n');
  if (hasChecklist(text)) {
    return lines
      .map((line) => {
        const parsed = parseChecklistLine(line);
        return parsed ? parsed.text : line;
      })
      .join('\n')
      .trim();
  }
  return lines
    .map((line) => {
      const clean = line.trim();
      return clean ? `- [ ] ${clean}` : '';
    })
    .filter((line, idx, arr) => line !== '' || (idx > 0 && idx < arr.length - 1))
    .join('\n');
}

export function formatChecklistForSpeech(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      const parsed = parseChecklistLine(line);
      return parsed ? parsed.text : line;
    })
    .join('\n')
    .trim();
}
