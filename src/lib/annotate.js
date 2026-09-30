export const HIGHLIGHT_COLORS = [
  { id: 'yellow', label: 'Yellow', swatch: 'bg-[color-mix(in_srgb,var(--color-star)_70%,white)]' },
  { id: 'green', label: 'Green', swatch: 'bg-[color-mix(in_srgb,var(--color-ok)_70%,white)]' },
  { id: 'blue', label: 'Blue', swatch: 'bg-[color-mix(in_srgb,var(--color-accent)_70%,white)]' },
  { id: 'pink', label: 'Pink', swatch: 'bg-[#e85d8e]' },
  { id: 'orange', label: 'Orange', swatch: 'bg-[#f97316]' },
  { id: 'purple', label: 'Purple', swatch: 'bg-[#8b5cf6]' },
];

export const HIGHLIGHT_COLOR_PATTERN = HIGHLIGHT_COLORS.map((c) => c.id).join('|');
const COLOR_IDS = new Set(HIGHLIGHT_COLORS.map((c) => c.id));
const NEW_OPEN_RE = new RegExp(`^\\{=(?:(${HIGHLIGHT_COLOR_PATTERN}):)?`);
const OLD_OPEN_RE = new RegExp(`^==\\[(${HIGHLIGHT_COLOR_PATTERN})\\]`);

export function normalizeHighlightColor(color) {
  const id = String(color || 'yellow').toLowerCase();
  return COLOR_IDS.has(id) ? id : 'yellow';
}

export function wrapHighlightMarkup(text, color = 'yellow') {
  const id = normalizeHighlightColor(color);
  if (id === 'yellow') return `{=${text}=}`;
  return `{=${id}:${text}=}`;
}

export function parseHighlightWrapper(raw) {
  const value = String(raw || '');
  const next = new RegExp(`^\\{=(?:(${HIGHLIGHT_COLOR_PATTERN}):)?([\\s\\S]*?)=\\}$`).exec(value);
  if (next) return { color: next[1] || 'yellow', text: next[2] };
  const prev = new RegExp(`^==\\[(${HIGHLIGHT_COLOR_PATTERN})\\]([\\s\\S]*?)==$`).exec(value);
  if (prev) return { color: prev[1] || 'yellow', text: prev[2] };
  return null;
}

function splitFences(source) {
  return String(source || '').split(/(```[\s\S]*?```)/);
}

const MARKER_RE = /^(?:\*\*|__|~~)/;

export function collapseText(value) {
  return String(value || '')
    .replace(/[\u00a0\u1680\u2000-\u200b\u202f\u205f\u3000]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wordsOf(value) {
  return collapseText(value).match(/[\p{L}\p{M}\p{N}]+/gu) || [];
}

function pushVisible(visible, map, index, ch) {
  visible.text += ch;
  map.push(index);
}

function buildVisibleMap(src) {
  const map = [];
  const visible = { text: '' };
  let i = 0;
  let lineStart = true;
  let pendingSpace = false;

  const flushSpace = (index) => {
    if (!pendingSpace || !visible.text.length) return;
    pushVisible(visible, map, index, ' ');
    pendingSpace = false;
  };

  while (i < src.length) {
    const ch = src[i];
    if (ch === '\n') {
      pendingSpace = Boolean(visible.text.length);
      i += 1;
      lineStart = true;
      continue;
    }
    if (/\s/.test(ch)) {
      pendingSpace = Boolean(visible.text.length);
      i += 1;
      continue;
    }

    if (lineStart) {
      const rest = src.slice(i);
      const skipLead = /^(?:#{1,6}\s+|(?:[-*+]|\d+\.)\s+|>\s?)/.exec(rest);
      if (skipLead) {
        i += skipLead[0].length;
        lineStart = false;
        continue;
      }
    }

    if (MARKER_RE.test(src.slice(i))) {
      i += 2;
      lineStart = false;
      continue;
    }
    if (ch === '*' || ch === '_') {
      i += 1;
      lineStart = false;
      continue;
    }

    const newOpen = NEW_OPEN_RE.exec(src.slice(i));
    if (newOpen) {
      i += newOpen[0].length;
      lineStart = false;
      continue;
    }
    if (src.startsWith('=}', i)) {
      i += 2;
      lineStart = false;
      continue;
    }
    const oldOpen = OLD_OPEN_RE.exec(src.slice(i));
    if (oldOpen) {
      i += oldOpen[0].length;
      lineStart = false;
      continue;
    }

    if (ch === '`') {
      const code = /^`([^`\n]+)`/.exec(src.slice(i));
      if (code) {
        flushSpace(i);
        i += 1;
        for (let k = 0; k < code[1].length; k += 1) {
          pushVisible(visible, map, i, src[i]);
          i += 1;
        }
        i += 1;
        lineStart = false;
        continue;
      }
    }

    const link = /^\[([^\]]+)\]\([^)]*\)/.exec(src.slice(i));
    if (link) {
      flushSpace(i);
      i += 1;
      for (let k = 0; k < link[1].length; k += 1) {
        pushVisible(visible, map, i, src[i]);
        i += 1;
      }
      i += link[0].length - link[1].length - 1;
      lineStart = false;
      continue;
    }

    if (ch === '|' || ch === '\\') {
      i += 1;
      lineStart = false;
      continue;
    }

    flushSpace(i);
    pushVisible(visible, map, i, ch);
    i += 1;
    lineStart = false;
  }

  return { visible: visible.text, map };
}

function spanFromVisible(map, start, endExclusive) {
  const last = endExclusive - 1;
  if (map[start] == null || map[last] == null) return null;
  return { start: map[start], end: map[last] + 1 };
}

function pickClosest(matches, preferredVisibleStart) {
  if (!matches.length) return null;
  if (preferredVisibleStart == null) return matches[0];
  return matches.reduce((best, item) => (
    Math.abs(item.visibleStart - preferredVisibleStart) < Math.abs(best.visibleStart - preferredVisibleStart)
      ? item
      : best
  ));
}

function findExactVisibleMatches(visible, map, target) {
  const matches = [];
  let from = 0;
  while (from <= visible.length - target.length) {
    const start = visible.indexOf(target, from);
    if (start < 0) break;
    const span = spanFromVisible(map, start, start + target.length);
    if (span) matches.push({ ...span, visibleStart: start });
    from = start + 1;
  }
  return matches;
}

function findWordSequenceMatches(visible, map, needle) {
  const need = wordsOf(needle);
  if (!need.length) return [];
  const re = /[\p{L}\p{M}\p{N}]+/gu;
  const vWords = [];
  let match;
  while ((match = re.exec(visible))) {
    vWords.push({ word: match[0], start: match.index, end: match.index + match[0].length });
  }
  if (!vWords.length) return [];

  const found = [];
  for (let i = 0; i < vWords.length; i += 1) {
    let j = 0;
    let k = i;
    while (j < need.length && k < vWords.length) {
      if (vWords[k].word === need[j]) {
        j += 1;
        k += 1;
        continue;
      }
      if (/^\d+$/.test(need[j])) {
        j += 1;
        continue;
      }
      break;
    }
    if (j !== need.length || k === i) continue;
    const span = spanFromVisible(map, vWords[i].start, vWords[k - 1].end);
    if (span) found.push({ ...span, visibleStart: vWords[i].start });
  }
  return found;
}

function findVisibleSpan(haystack, needle, preferredVisibleStart = null) {
  const target = collapseText(needle);
  if (!target || !haystack) return null;
  const { visible, map } = buildVisibleMap(haystack);
  const queries = [target];
  const withoutTicks = collapseText(target.replace(/`/g, ''));
  if (withoutTicks && withoutTicks !== target) queries.push(withoutTicks);
  for (const query of queries) {
    const exact = findExactVisibleMatches(visible, map, query);
    const chosen = pickClosest(exact, preferredVisibleStart);
    if (chosen) return { start: chosen.start, end: chosen.end };
  }
  const byWords = findWordSequenceMatches(visible, map, withoutTicks || target);
  const wordHit = pickClosest(byWords, preferredVisibleStart);
  if (!wordHit) return null;
  return { start: wordHit.start, end: wordHit.end };
}

function highlightWrapRe() {
  return new RegExp(
    `\\{=(?:(${HIGHLIGHT_COLOR_PATTERN}):)?((?:(?!\\{=|=\\})[\\s\\S])*?)=\\}|==\\[(${HIGHLIGHT_COLOR_PATTERN})\\]((?:(?!==)[\\s\\S])*?)==`,
    'g',
  );
}

function unwrapHighlights(slice) {
  return slice.replace(highlightWrapRe(), (_full, _c1, nextText, _c2, prevText) => nextText ?? prevText);
}

function denestHighlights(text) {
  const color = HIGHLIGHT_COLOR_PATTERN;
  const nested = new RegExp(
    `\\{=(?:(${color}):)?((?:(?!\\{=|=\\})[\\s\\S])*?)\\{=(?:(${color}):)?((?:(?!\\{=|=\\})[\\s\\S])*?)=\\}((?:(?!\\{=|=\\})[\\s\\S])*?)=\\}`,
    'g',
  );
  let current = String(text || '');
  for (let i = 0; i < 16; i += 1) {
    const next = current.replace(nested, (_full, outerColor, pre, innerColor, innerText, post) => {
      const outer = outerColor || 'yellow';
      const inner = innerColor || 'yellow';
      return `${pre ? wrapHighlightMarkup(pre, outer) : ''}${wrapHighlightMarkup(innerText, inner)}${post ? wrapHighlightMarkup(post, outer) : ''}`;
    });
    if (next === current) break;
    current = next;
  }
  return current;
}

function tokenizeHighlights(source) {
  const runs = [];
  const re = highlightWrapRe();
  let last = 0;
  let match;
  while ((match = re.exec(source))) {
    if (match.index > last) {
      runs.push({ color: null, text: source.slice(last, match.index), innerStart: last });
    }
    const isNew = match[2] != null;
    const inner = isNew ? match[2] : match[4];
    const color = normalizeHighlightColor(match[1] || match[3] || 'yellow');
    const innerStart = match.index + match[0].length - inner.length - 2;
    runs.push({ color, text: inner, innerStart });
    last = match.index + match[0].length;
  }
  if (last < source.length) {
    runs.push({ color: null, text: source.slice(last), innerStart: last });
  }
  if (!runs.length && source) {
    runs.push({ color: null, text: source, innerStart: 0 });
  }
  return runs;
}

function applyColorToSlice(slice, start, end, color) {
  const runs = tokenizeHighlights(slice);
  const chars = [];
  for (const run of runs) {
    for (let i = 0; i < run.text.length; i += 1) {
      chars.push({ ch: run.text[i], color: run.color, src: run.innerStart + i });
    }
  }
  if (!chars.length) {
    if (!color || start >= end) return slice;
    return wrapSelectedSource(slice, color);
  }
  let changed = false;
  for (const ch of chars) {
    if (ch.src >= start && ch.src < end && ch.color !== color) {
      ch.color = color;
      changed = true;
    }
  }
  if (!changed) return slice;
  let out = '';
  for (let i = 0; i < chars.length;) {
    let j = i + 1;
    while (j < chars.length && chars[j].color === chars[i].color) j += 1;
    const text = chars.slice(i, j).map((item) => item.ch).join('');
    out += chars[i].color ? wrapSelectedSource(text, chars[i].color) : text;
    i = j;
  }
  return out;
}

function applyColorToRange(source, start, end, color) {
  if (start > end) return { next: source, start, end };
  const window = expandToOverlappingHighlights(source, { start, end });
  const slice = source.slice(window.start, window.end);
  const nextSlice = applyColorToSlice(slice, start - window.start, end - window.start, color);
  return {
    next: source.slice(0, window.start) + nextSlice + source.slice(window.end),
    start: window.start,
    end: window.start + nextSlice.length,
  };
}

function rangeIsColor(source, start, end, color) {
  const runs = tokenizeHighlights(source);
  let seen = false;
  for (const run of runs) {
    for (let i = 0; i < run.text.length; i += 1) {
      const src = run.innerStart + i;
      if (src < start || src >= end) continue;
      if (/\s/.test(run.text[i])) continue;
      if (run.color !== color) return false;
      seen = true;
    }
  }
  return seen;
}

function wrapLineContent(line, color) {
  const lead = line.match(/^(\s*(?:[-*+]|\d+\.)\s+|>\s?|#{1,6}\s+)?/);
  const prefix = lead?.[1] || '';
  const rest = line.slice(prefix.length);
  if (!rest.trim()) return line;
  return `${prefix}${wrapHighlightMarkup(unwrapHighlights(rest), color)}`;
}

function wrapSelectedSource(slice, color) {
  const parts = String(slice || '').split(/(\n\s*\n)/);
  return parts.map((part) => {
    if (/^\n\s*\n$/.test(part)) return part;
    if (!part.trim()) return part;
    const lines = part.split('\n');
    const structural = lines.some((line) => /^(?:\s*(?:[-*+]|\d+\.)\s+|>\s?|#{1,6}\s+)/.test(line));
    if (structural) {
      return lines.map((line) => wrapLineContent(line, color)).join('\n');
    }
    return wrapLineContent(part, color);
  }).join('');
}

function highlightRanges(prose) {
  const ranges = [];
  const re = highlightWrapRe();
  let match;
  while ((match = re.exec(prose))) {
    ranges.push({ start: match.index, end: match.index + match[0].length });
  }
  return ranges;
}

function expandToOverlappingHighlights(prose, span) {
  let start = span.start;
  let end = span.end;
  for (const range of highlightRanges(prose)) {
    if (range.start < span.end && range.end > span.start) {
      start = Math.min(start, range.start);
      end = Math.max(end, range.end);
    }
  }
  return { start, end };
}

export function toggleHighlight(source, selectedText, color = 'yellow', options = {}) {
  const text = collapseText(selectedText);
  if (!text) return { next: source, ok: false, action: null };

  const want = color ? normalizeHighlightColor(color) : null;
  const hint = Number.isFinite(options.prefixLength) ? options.prefixLength : null;
  const parts = splitFences(repairSplitHighlightMarkers(source));
  let action = null;
  let visibleBefore = 0;
  const next = parts.map((part, i) => {
    if (i % 2 === 1) {
      visibleBefore += collapseText(part).length;
      return part;
    }
    if (action && want) return part;
    const preferred = hint == null ? null : Math.max(0, hint - visibleBefore);
    const span = findVisibleSpan(part, text, preferred);
    visibleBefore += buildVisibleMap(part).visible.length;
    if (!span) return part;
    const expanded = expandToFormatting(part, span);
    if (!want) {
      const { next } = applyColorToRange(part, expanded.start, expanded.end, null);
      if (next === part) return part;
      action = 'remove';
      return next;
    }
    const { next } = applyColorToRange(part, expanded.start, expanded.end, want);
    if (next === part) return part;
    action = rangeIsColor(part, expanded.start, expanded.end, want) ? 'recolor' : 'add';
    return next;
  }).join('');

  return { next, ok: Boolean(action), action };
}

function formattingPairs(prose) {
  const pairs = [];
  const add = (marker) => {
    const len = marker.length;
    let pos = 0;
    while (pos < prose.length) {
      const openAt = prose.indexOf(marker, pos);
      if (openAt === -1) break;
      const closeAt = prose.indexOf(marker, openAt + len);
      if (closeAt === -1) break;
      if (!prose.slice(openAt + len, closeAt).includes('\n\n')) {
        pairs.push({ start: openAt, end: closeAt + len });
      }
      pos = closeAt + len;
    }
  };
  add('**');
  add('__');
  add('~~');
  add('`');
  return pairs;
}

function expandToFormatting(prose, span) {
  let { start, end } = span;
  const pairs = formattingPairs(prose);
  let moved = true;
  while (moved) {
    moved = false;
    for (const pair of pairs) {
      const overlaps = pair.start < end && pair.end > start;
      const fullyInside = pair.start >= start && pair.end <= end;
      if (overlaps && !fullyInside) {
        start = Math.min(start, pair.start);
        end = Math.max(end, pair.end);
        moved = true;
      }
    }
  }
  return { start, end };
}

export function repairSplitHighlightMarkers(text) {
  const color = HIGHLIGHT_COLOR_PATTERN;
  return denestHighlights(
    String(text || '')
      .replace(
        new RegExp(`(\\*\\*|__|~~)(\\{=(?:(?:${color}):)?)([\\s\\S]*?)\\1([\\s\\S]*?)=\\}`, 'g'),
        '$2$1$3$1$4=}',
      )
      .replace(
        new RegExp(`(\\*\\*|__|~~)(==\\[(?:${color})\\])([\\s\\S]*?)\\1([\\s\\S]*?)==`, 'g'),
        '$2$1$3$1$4==',
      ),
  );
}

export function wrapHighlightSelection(value, start, end, color = 'yellow') {
  if (start === end) return { next: value, start, end };
  const want = normalizeHighlightColor(color);
  const selected = value.slice(start, end);
  const source = repairSplitHighlightMarkers(value);
  let from = start;
  let to = end;
  if (source !== value) {
    const idx = source.indexOf(selected, Math.max(0, start - 24));
    if (idx >= 0) {
      from = idx;
      to = idx + selected.length;
    } else {
      from = Math.min(start, source.length);
      to = Math.min(Math.max(from, end), source.length);
    }
  }
  const expanded = expandToFormatting(source, { start: from, end: to });
  if (rangeIsColor(source, expanded.start, expanded.end, want)) {
    return applyColorToRange(source, expanded.start, expanded.end, null);
  }
  return applyColorToRange(source, expanded.start, expanded.end, want);
}

export function wrapTextareaSelection(value, start, end, before, after = before) {
  const selected = value.slice(start, end);
  const wrappedAlready = selected.startsWith(before) && selected.endsWith(after) && selected.length >= before.length + after.length;
  if (wrappedAlready) {
    const inner = selected.slice(before.length, selected.length - after.length);
    return {
      next: value.slice(0, start) + inner + value.slice(end),
      start,
      end: start + inner.length,
    };
  }
  return {
    next: value.slice(0, start) + before + selected + after + value.slice(end),
    start: start + before.length,
    end: end + before.length,
  };
}

export function prefixSelectedLines(value, start, end, prefixForLine) {
  const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const lineEnd = end === 0 ? 0 : value.indexOf('\n', end);
  const stop = lineEnd === -1 ? value.length : lineEnd;
  const block = value.slice(lineStart, stop);
  const nextBlock = block.split('\n').map((line, i) => prefixForLine(line, i)).join('\n');
  return {
    next: value.slice(0, lineStart) + nextBlock + value.slice(stop),
    start: lineStart,
    end: lineStart + nextBlock.length,
  };
}
