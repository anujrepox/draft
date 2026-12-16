import {
  FileLiveDiffState,
  LiveDiffDeletionInfo,
  LiveDiffLineInfo,
} from '../types';

export interface DiffAuthorInfo {
  uid: string;
  name: string;
  color: string;
  updatedAtMs: number;
}

interface RawLineChange {
  kind: 'equal' | 'insert' | 'delete';
  oldIndex: number | null; // 0-indexed in oldLines
  newIndex: number | null; // 0-indexed in newLines
  text: string;
}

export interface ComputedLineDiff {
  /** Map from 0-indexed new line index -> 0-indexed old line index when unchanged */
  newToOldIndex: Map<number, number>;
  /** 0-indexed newly added or modified lines in newLines */
  changedNewLines: Array<{
    newIndex: number;
    kind: 'added' | 'modified';
    previousText?: string;
  }>;
  /** Pure deletions anchored after a 1-indexed line in newLines (0 = top of file) */
  deletionAnchors: Array<{
    afterLine: number;
    deletedLines: string[];
  }>;
}

function splitLinesPreserve(text: string): string[] {
  if (text === '') return [];
  return text.split('\n');
}

function buildOpsWithLcs(oldSlice: string[], newSlice: string[]): RawLineChange[] {
  const m = oldSlice.length;
  const n = newSlice.length;

  if (m === 0) {
    return newSlice.map((line, j) => ({
      kind: 'insert',
      oldIndex: null,
      newIndex: j,
      text: line,
    }));
  }
  if (n === 0) {
    return oldSlice.map((line, i) => ({
      kind: 'delete',
      oldIndex: i,
      newIndex: null,
      text: line,
    }));
  }

  // Exact DP LCS when bounded cleanly (<= 240,000 cells)
  if (m * n <= 240_000) {
    const dp = new Int32Array((m + 1) * (n + 1));
    const stride = n + 1;

    for (let i = m - 1; i >= 0; i--) {
      const rowOffset = i * stride;
      const nextRowOffset = (i + 1) * stride;
      for (let j = n - 1; j >= 0; j--) {
        if (oldSlice[i] === newSlice[j]) {
          dp[rowOffset + j] = 1 + dp[nextRowOffset + j + 1];
        } else {
          const down = dp[nextRowOffset + j];
          const right = dp[rowOffset + j + 1];
          dp[rowOffset + j] = down >= right ? down : right;
        }
      }
    }

    const ops: RawLineChange[] = [];
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (oldSlice[i] === newSlice[j]) {
        ops.push({ kind: 'equal', oldIndex: i, newIndex: j, text: newSlice[j] });
        i++;
        j++;
      } else if (dp[(i + 1) * stride + j] >= dp[i * stride + (j + 1)]) {
        ops.push({ kind: 'delete', oldIndex: i, newIndex: null, text: oldSlice[i] });
        i++;
      } else {
        ops.push({ kind: 'insert', oldIndex: null, newIndex: j, text: newSlice[j] });
        j++;
      }
    }
    while (i < m) {
      ops.push({ kind: 'delete', oldIndex: i, newIndex: null, text: oldSlice[i] });
      i++;
    }
    while (j < n) {
      ops.push({ kind: 'insert', oldIndex: null, newIndex: j, text: newSlice[j] });
      j++;
    }
    return ops;
  }

  // Greedy unique/nearest anchor fallback for very large files
  const oldLinePositions = new Map<string, number[]>();
  for (let i = 0; i < m; i++) {
    const list = oldLinePositions.get(oldSlice[i]);
    if (list) {
      if (list.length < 16) list.push(i);
    } else {
      oldLinePositions.set(oldSlice[i], [i]);
    }
  }

  const ops: RawLineChange[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (oldSlice[i] === newSlice[j]) {
      ops.push({ kind: 'equal', oldIndex: i, newIndex: j, text: newSlice[j] });
      i++;
      j++;
      continue;
    }
    const candidates = oldLinePositions.get(newSlice[j]);
    const matchedOld = candidates?.find((pos) => pos >= i && pos - i < 40);
    if (matchedOld !== undefined) {
      while (i < matchedOld) {
        ops.push({ kind: 'delete', oldIndex: i, newIndex: null, text: oldSlice[i] });
        i++;
      }
      ops.push({ kind: 'equal', oldIndex: i, newIndex: j, text: newSlice[j] });
      i++;
      j++;
    } else {
      ops.push({ kind: 'insert', oldIndex: null, newIndex: j, text: newSlice[j] });
      j++;
    }
  }
  while (i < m) {
    ops.push({ kind: 'delete', oldIndex: i, newIndex: null, text: oldSlice[i] });
    i++;
  }
  while (j < n) {
    ops.push({ kind: 'insert', oldIndex: null, newIndex: j, text: newSlice[j] });
    j++;
  }
  return ops;
}

export function computeRemoteLineDiff(oldText: string, newText: string): ComputedLineDiff {
  const oldLines = splitLinesPreserve(oldText);
  const newLines = splitLinesPreserve(newText);

  let prefixLen = 0;
  const minLen = Math.min(oldLines.length, newLines.length);
  while (prefixLen < minLen && oldLines[prefixLen] === newLines[prefixLen]) {
    prefixLen++;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    oldLines[oldLines.length - 1 - suffixLen] === newLines[newLines.length - 1 - suffixLen]
  ) {
    suffixLen++;
  }

  const oldMiddle = oldLines.slice(prefixLen, oldLines.length - suffixLen);
  const newMiddle = newLines.slice(prefixLen, newLines.length - suffixLen);
  const midOps = buildOpsWithLcs(oldMiddle, newMiddle);

  const newToOldIndex = new Map<number, number>();
  for (let p = 0; p < prefixLen; p++) {
    newToOldIndex.set(p, p);
  }

  const changedNewLines: ComputedLineDiff['changedNewLines'] = [];
  const deletionAnchors: ComputedLineDiff['deletionAnchors'] = [];

  let lastNewIndex = prefixLen - 1;
  let k = 0;
  while (k < midOps.length) {
    const op = midOps[k];
    if (op.kind === 'equal') {
      const absOld = prefixLen + (op.oldIndex ?? 0);
      const absNew = prefixLen + (op.newIndex ?? 0);
      newToOldIndex.set(absNew, absOld);
      lastNewIndex = absNew;
      k++;
      continue;
    }

    // Collect contiguous hunk of deletes and inserts
    const deleted: string[] = [];
    const inserted: Array<{ absNew: number; text: string }> = [];
    while (k < midOps.length && midOps[k].kind !== 'equal') {
      const curr = midOps[k];
      if (curr.kind === 'delete') {
        deleted.push(curr.text);
      } else if (curr.kind === 'insert' && curr.newIndex !== null) {
        inserted.push({ absNew: prefixLen + curr.newIndex, text: curr.text });
      }
      k++;
    }

    const pairedCount = Math.min(deleted.length, inserted.length);
    for (let idx = 0; idx < inserted.length; idx++) {
      const ins = inserted[idx];
      if (idx < pairedCount) {
        changedNewLines.push({
          newIndex: ins.absNew,
          kind: 'modified',
          previousText: deleted[idx],
        });
      } else {
        changedNewLines.push({
          newIndex: ins.absNew,
          kind: 'added',
        });
      }
      lastNewIndex = ins.absNew;
    }

    if (deleted.length > inserted.length) {
      const leftoverDeletes = deleted.slice(pairedCount);
      deletionAnchors.push({
        afterLine: Math.max(0, lastNewIndex + 1),
        deletedLines: leftoverDeletes,
      });
    }
  }

  for (let s = 0; s < suffixLen; s++) {
    const absOld = oldLines.length - suffixLen + s;
    const absNew = newLines.length - suffixLen + s;
    newToOldIndex.set(absNew, absOld);
  }

  return { newToOldIndex, changedNewLines, deletionAnchors };
}

export function mergeRemoteDiffHighlights(params: {
  prevState: FileLiveDiffState | undefined;
  oldText: string;
  newText: string;
  author: DiffAuthorInfo;
}): FileLiveDiffState {
  const { prevState, oldText, newText, author } = params;
  const diff = computeRemoteLineDiff(oldText, newText);
  const nextLines: Record<number, LiveDiffLineInfo> = {};
  const nextDeletions: Record<number, LiveDiffDeletionInfo> = {};

  // Shift any previous line attributions that remained unchanged in this remote update
  if (prevState) {
    diff.newToOldIndex.forEach((oldIdx, newIdx) => {
      const prior = prevState.lines[oldIdx + 1];
      if (prior) {
        nextLines[newIdx + 1] = {
          ...prior,
          lineNumber: newIdx + 1,
        };
      }
    });

    // Preserve previous deletion anchors that map to unchanged anchor lines
    for (const delEntry of Object.values(prevState.deletions)) {
      if (delEntry.afterLine === 0) {
        nextDeletions[0] = delEntry;
      } else {
        // Find new line corresponding to delEntry.afterLine - 1
        let remappedAfter: number | null = null;
        diff.newToOldIndex.forEach((oldIdx, newIdx) => {
          if (oldIdx + 1 === delEntry.afterLine) {
            remappedAfter = newIdx + 1;
          }
        });
        if (remappedAfter !== null) {
          nextDeletions[remappedAfter] = {
            ...delEntry,
            afterLine: remappedAfter,
          };
        }
      }
    }
  }

  // Record newly added/modified lines from this remote collaborator update
  for (const ch of diff.changedNewLines) {
    const lineNumber = ch.newIndex + 1;
    const existingPrior = nextLines[lineNumber];
    nextLines[lineNumber] = {
      lineNumber,
      kind: ch.kind,
      authorUid: author.uid,
      authorName: author.name,
      color: author.color,
      previousText:
        ch.kind === 'modified'
          ? existingPrior?.previousText ?? ch.previousText
          : ch.previousText,
      updatedAtMs: author.updatedAtMs,
    };
  }

  // Clear deletion anchor at any line where new lines were just inserted right there
  for (const del of diff.deletionAnchors) {
    const prevDel = nextDeletions[del.afterLine];
    nextDeletions[del.afterLine] = {
      afterLine: del.afterLine,
      deletedLines: prevDel
        ? [...prevDel.deletedLines.slice(-4), ...del.deletedLines].slice(0, 6)
        : del.deletedLines.slice(0, 6),
      authorUid: author.uid,
      authorName: author.name,
      color: author.color,
      updatedAtMs: author.updatedAtMs,
    };
  }

  return {
    lines: nextLines,
    deletions: nextDeletions,
  };
}

export function remapDiffHighlightsOnLocalEdit(params: {
  prevState: FileLiveDiffState | undefined;
  prevLocalText: string;
  nextLocalText: string;
}): FileLiveDiffState | undefined {
  const { prevState, prevLocalText, nextLocalText } = params;
  if (!prevState) return undefined;
  const hasAny =
    Object.keys(prevState.lines).length > 0 || Object.keys(prevState.deletions).length > 0;
  if (!hasAny) return undefined;

  const diff = computeRemoteLineDiff(prevLocalText, nextLocalText);
  const nextLines: Record<number, LiveDiffLineInfo> = {};
  const nextDeletions: Record<number, LiveDiffDeletionInfo> = {};

  diff.newToOldIndex.forEach((oldIdx, newIdx) => {
    const prior = prevState.lines[oldIdx + 1];
    if (prior) {
      nextLines[newIdx + 1] = {
        ...prior,
        lineNumber: newIdx + 1,
      };
    }
  });

  for (const delEntry of Object.values(prevState.deletions)) {
    if (delEntry.afterLine === 0) {
      nextDeletions[0] = delEntry;
    } else {
      let remappedAfter: number | null = null;
      diff.newToOldIndex.forEach((oldIdx, newIdx) => {
        if (oldIdx + 1 === delEntry.afterLine) {
          remappedAfter = newIdx + 1;
        }
      });
      if (remappedAfter !== null) {
        nextDeletions[remappedAfter] = {
          ...delEntry,
          afterLine: remappedAfter,
        };
      }
    }
  }

  if (Object.keys(nextLines).length === 0 && Object.keys(nextDeletions).length === 0) {
    return undefined;
  }

  return {
    lines: nextLines,
    deletions: nextDeletions,
  };
}

export interface FileLiveDiffSummary {
  addedCount: number;
  modifiedCount: number;
  deletedLineCount: number;
  totalLinesHighlighted: number;
  authors: Array<{
    uid: string;
    name: string;
    color: string;
    lineCount: number;
    updatedAtMs: number;
  }>;
}

export function summarizeFileLiveDiff(state: FileLiveDiffState | undefined): FileLiveDiffSummary {
  if (!state) {
    return {
      addedCount: 0,
      modifiedCount: 0,
      deletedLineCount: 0,
      totalLinesHighlighted: 0,
      authors: [],
    };
  }

  let addedCount = 0;
  let modifiedCount = 0;
  let deletedLineCount = 0;
  const authorMap = new Map<
    string,
    { uid: string; name: string; color: string; lineCount: number; updatedAtMs: number }
  >();

  for (const info of Object.values(state.lines)) {
    if (info.kind === 'added') addedCount++;
    else modifiedCount++;

    const prev = authorMap.get(info.authorUid);
    if (prev) {
      prev.lineCount += 1;
      if (info.updatedAtMs > prev.updatedAtMs) prev.updatedAtMs = info.updatedAtMs;
    } else {
      authorMap.set(info.authorUid, {
        uid: info.authorUid,
        name: info.authorName,
        color: info.color,
        lineCount: 1,
        updatedAtMs: info.updatedAtMs,
      });
    }
  }

  for (const del of Object.values(state.deletions)) {
    deletedLineCount += del.deletedLines.length;
    const prev = authorMap.get(del.authorUid);
    if (prev) {
      if (del.updatedAtMs > prev.updatedAtMs) prev.updatedAtMs = del.updatedAtMs;
    } else {
      authorMap.set(del.authorUid, {
        uid: del.authorUid,
        name: del.authorName,
        color: del.color,
        lineCount: del.deletedLines.length,
        updatedAtMs: del.updatedAtMs,
      });
    }
  }

  return {
    addedCount,
    modifiedCount,
    deletedLineCount,
    totalLinesHighlighted: addedCount + modifiedCount,
    authors: Array.from(authorMap.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs),
  };
}

export type SideBySideCellKind = 'context' | 'added' | 'removed' | 'modified' | 'empty';

export interface SideBySideDiffRow {
  leftLine: number | null;
  leftText: string;
  leftKind: SideBySideCellKind;
  rightLine: number | null;
  rightText: string;
  rightKind: SideBySideCellKind;
}

export interface SideBySideDiffResult {
  rows: SideBySideDiffRow[];
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
}

export function computeSideBySideDiff(
  remoteText: string,
  localText: string,
): SideBySideDiffResult {
  const oldLines = splitLinesPreserve(remoteText);
  const newLines = splitLinesPreserve(localText);

  let prefixLen = 0;
  const minLen = Math.min(oldLines.length, newLines.length);
  while (prefixLen < minLen && oldLines[prefixLen] === newLines[prefixLen]) {
    prefixLen++;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    oldLines[oldLines.length - 1 - suffixLen] === newLines[newLines.length - 1 - suffixLen]
  ) {
    suffixLen++;
  }

  const oldMiddle = oldLines.slice(prefixLen, oldLines.length - suffixLen);
  const newMiddle = newLines.slice(prefixLen, newLines.length - suffixLen);
  const midOps = buildOpsWithLcs(oldMiddle, newMiddle);

  const rows: SideBySideDiffRow[] = [];
  let addedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;

  for (let p = 0; p < prefixLen; p++) {
    rows.push({
      leftLine: p + 1,
      leftText: oldLines[p],
      leftKind: 'context',
      rightLine: p + 1,
      rightText: newLines[p],
      rightKind: 'context',
    });
    unchangedCount++;
  }

  let k = 0;
  while (k < midOps.length) {
    const op = midOps[k];
    if (op.kind === 'equal') {
      rows.push({
        leftLine: prefixLen + (op.oldIndex ?? 0) + 1,
        leftText: op.text,
        leftKind: 'context',
        rightLine: prefixLen + (op.newIndex ?? 0) + 1,
        rightText: op.text,
        rightKind: 'context',
      });
      unchangedCount++;
      k++;
      continue;
    }

    const deletes: Array<{ line: number; text: string }> = [];
    const inserts: Array<{ line: number; text: string }> = [];
    while (k < midOps.length && midOps[k].kind !== 'equal') {
      const curr = midOps[k];
      if (curr.kind === 'delete' && curr.oldIndex !== null) {
        deletes.push({ line: prefixLen + curr.oldIndex + 1, text: curr.text });
      } else if (curr.kind === 'insert' && curr.newIndex !== null) {
        inserts.push({ line: prefixLen + curr.newIndex + 1, text: curr.text });
      }
      k++;
    }

    const maxPair = Math.max(deletes.length, inserts.length);
    for (let idx = 0; idx < maxPair; idx++) {
      const d = deletes[idx];
      const i = inserts[idx];
      if (d && i) {
        removedCount++;
        addedCount++;
        rows.push({
          leftLine: d.line,
          leftText: d.text,
          leftKind: 'modified',
          rightLine: i.line,
          rightText: i.text,
          rightKind: 'modified',
        });
      } else if (d) {
        removedCount++;
        rows.push({
          leftLine: d.line,
          leftText: d.text,
          leftKind: 'removed',
          rightLine: null,
          rightText: '',
          rightKind: 'empty',
        });
      } else if (i) {
        addedCount++;
        rows.push({
          leftLine: null,
          leftText: '',
          leftKind: 'empty',
          rightLine: i.line,
          rightText: i.text,
          rightKind: 'added',
        });
      }
    }
  }

  for (let s = 0; s < suffixLen; s++) {
    const absOld = oldLines.length - suffixLen + s;
    const absNew = newLines.length - suffixLen + s;
    rows.push({
      leftLine: absOld + 1,
      leftText: oldLines[absOld],
      leftKind: 'context',
      rightLine: absNew + 1,
      rightText: newLines[absNew],
      rightKind: 'context',
    });
    unchangedCount++;
  }

  return { rows, addedCount, removedCount, unchangedCount };
}
