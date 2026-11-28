// makefun-diff 1.0.0 compatible patch generator.
// Dependency-free ES module. Lines are raw slices ending in "\n" when the
// source line had one; a final line without "\n" is a different line.

const KEEP = 0;
const DEL = 1;
const INS = 2;

function splitAndIntern(text, intern) {
  const lines = [];
  const ids = [];
  const len = text.length;
  let start = 0;
  while (start < len) {
    const nl = text.indexOf("\n", start);
    const end = nl === -1 ? len : nl + 1;
    const raw = text.slice(start, end);
    lines.push(raw);
    let id = intern.get(raw);
    if (id === undefined) {
      id = intern.size;
      intern.set(raw, id);
    }
    ids.push(id);
    start = end;
  }
  return { lines, ids: Int32Array.from(ids) };
}

// Myers search over the trimmed middle. Returns ops in forward order as
// parallel arrays. Tie rule: deletion wins over insertion at the same point.
function myersOps(a, aOff, aLen, b, bOff, bLen) {
  const types = [];
  const olds = [];
  const news = [];
  if (aLen === 0 && bLen === 0) return { types, olds, news };
  if (aLen === 0) {
    for (let j = 0; j < bLen; j++) { types.push(INS); olds.push(-1); news.push(bOff + j); }
    return { types, olds, news };
  }
  if (bLen === 0) {
    for (let i = 0; i < aLen; i++) { types.push(DEL); olds.push(aOff + i); news.push(-1); }
    return { types, olds, news };
  }

  const maxD = aLen + bLen;
  const traceX = new Array(maxD + 1);   // x after snake, per d, index (k+d)/2
  const tracePre = new Array(maxD + 1); // x after move, before snake
  const traceChoice = new Array(maxD + 1); // 1 = deletion, -1 = insertion
  let foundD = -1;

  for (let d = 0; d <= maxD; d++) {
    const width = d + 1;
    const curX = new Int32Array(width);
    const curPre = new Int32Array(width);
    const curChoice = new Int8Array(width);
    const prevX = d === 0 ? null : traceX[d - 1];
    for (let i = 0; i < width; i++) {
      const k = -d + 2 * i;
      let x = -1;
      let choice = 0;
      if (d === 0) {
        x = 0;
      } else {
        // deletion: from diagonal k-1 (prev index i-1), x = prevX + 1
        let xDel = -1;
        if (k !== -d) {
          const px = prevX[i - 1];
          if (px >= 0 && px < aLen) {
            const cand = px + 1;
            const y = cand - k;
            if (y >= 0 && y <= bLen) xDel = cand;
          }
        }
        // insertion: from diagonal k+1 (prev index i), x = prevX
        let xIns = -1;
        if (k !== d) {
          const px = prevX[i];
          if (px >= 0 && px <= aLen) {
            const y = px - k;
            if (y >= 1 && y <= bLen) xIns = px;
          }
        }
        if (xDel >= 0 && (xIns < 0 || xDel >= xIns)) { x = xDel; choice = 1; }
        else if (xIns >= 0) { x = xIns; choice = -1; }
      }
      curPre[i] = x;
      curChoice[i] = choice;
      if (x >= 0) {
        let y = x - k;
        while (x < aLen && y < bLen && a[aOff + x] === b[bOff + y]) { x++; y++; }
        curX[i] = x;
        if (x >= aLen && y >= bLen) foundD = d;
      } else {
        curX[i] = -1;
      }
    }
    traceX[d] = curX;
    tracePre[d] = curPre;
    traceChoice[d] = curChoice;
    if (foundD >= 0) break;
  }

  // Backtrack.
  const revT = [];
  const revO = [];
  const revN = [];
  let x = aLen;
  let y = bLen;
  let k = aLen - bLen;
  for (let d = foundD; d >= 1; d--) {
    const i = (k + d) / 2;
    const preX = tracePre[d][i];
    const preY = preX - k;
    while (x > preX && y > preY) {
      x--; y--;
      revT.push(KEEP); revO.push(aOff + x); revN.push(bOff + y);
    }
    const choice = traceChoice[d][i];
    if (choice === -1) {
      y--;
      revT.push(INS); revO.push(-1); revN.push(bOff + y);
      k += 1;
    } else {
      x--;
      revT.push(DEL); revO.push(aOff + x); revN.push(-1);
      k -= 1;
    }
  }
  while (x > 0 && y > 0) {
    x--; y--;
    revT.push(KEEP); revO.push(aOff + x); revN.push(bOff + y);
  }
  for (let i = revT.length - 1; i >= 0; i--) {
    types.push(revT[i]); olds.push(revO[i]); news.push(revN[i]);
  }
  return { types, olds, news };
}

function lineText(raw) {
  return raw.charCodeAt(raw.length - 1) === 10 ? raw.slice(0, -1) : raw;
}

export function run(input) {
  const oldText = input.old;
  const newText = input.new;
  const intern = new Map();
  const oldP = splitAndIntern(oldText, intern);
  const newP = splitAndIntern(newText, intern);
  const a = oldP.ids;
  const b = newP.ids;
  const N = a.length;
  const M = b.length;

  let p = 0;
  const minNM = N < M ? N : M;
  while (p < minNM && a[p] === b[p]) p++;
  let s = 0;
  const maxS = minNM - p;
  while (s < maxS && a[N - 1 - s] === b[M - 1 - s]) s++;

  const mid = myersOps(a, p, N - p - s, b, p, M - p - s);

  // Full op stream: prefix keeps, middle ops, suffix keeps.
  const types = [];
  const olds = [];
  const news = [];
  for (let i = 0; i < p; i++) { types.push(KEEP); olds.push(i); news.push(i); }
  for (let i = 0; i < mid.types.length; i++) {
    types.push(mid.types[i]); olds.push(mid.olds[i]); news.push(mid.news[i]);
  }
  for (let i = 0; i < s; i++) {
    types.push(KEEP); olds.push(N - s + i); news.push(M - s + i);
  }

  // Change blocks: maximal non-keep runs.
  const blocks = [];
  let deleted = 0;
  let inserted = 0;
  let oldPos = 0;
  let newPos = 0;
  let cur = null;
  for (let i = 0; i < types.length; i++) {
    const t = types[i];
    if (t === KEEP) {
      if (cur) { blocks.push(cur); cur = null; }
      oldPos++; newPos++;
    } else {
      if (!cur) cur = { oldStart: oldPos, newStart: newPos, oldEnd: oldPos, newEnd: newPos };
      if (t === DEL) { oldPos++; deleted++; } else { newPos++; inserted++; }
      cur.oldEnd = oldPos;
      cur.newEnd = newPos;
    }
  }
  if (cur) blocks.push(cur);

  const out = [];
  if (blocks.length === 0) {
    out.push(`makefun-diff/1 old=${N} new=${M} hunks=0 deleted=0 inserted=0`);
    return out.join("\n") + "\n";
  }

  // Group blocks into hunks: <=6 kept lines between changes share a hunk.
  const hunks = [];
  let group = [blocks[0]];
  for (let i = 1; i < blocks.length; i++) {
    const keptBetween = blocks[i].oldStart - blocks[i - 1].oldEnd;
    if (keptBetween <= 6) group.push(blocks[i]);
    else { hunks.push(group); group = [blocks[i]]; }
  }
  hunks.push(group);

  out.push(`makefun-diff/1 old=${N} new=${M} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}`);

  const pushLine = (prefix, raw) => {
    out.push(prefix + lineText(raw));
    if (raw.charCodeAt(raw.length - 1) !== 10) out.push("%");
  };

  for (let h = 0; h < hunks.length; h++) {
    const g = hunks[h];
    const first = g[0];
    const last = g[g.length - 1];
    const prevBlockEnd = h === 0 ? 0 : hunks[h - 1][hunks[h - 1].length - 1].oldEnd;
    const nextBlockStart = h === hunks.length - 1 ? N : hunks[h + 1][0].oldStart;
    const ctxBefore = Math.min(3, first.oldStart - prevBlockEnd);
    const ctxAfter = Math.min(3, nextBlockStart - last.oldEnd);
    const hOldStart = first.oldStart - ctxBefore;
    const hOldEnd = last.oldEnd + ctxAfter;
    const hNewStart = first.newStart - ctxBefore;
    const hNewEnd = last.newEnd + ctxAfter;
    out.push(`@ ${hOldStart + 1} ${hOldEnd - hOldStart} ${hNewStart + 1} ${hNewEnd - hNewStart}`);
    for (let i = hOldStart; i < first.oldStart; i++) pushLine("=", oldP.lines[i]);
    for (let bi = 0; bi < g.length; bi++) {
      const blk = g[bi];
      for (let i = blk.oldStart; i < blk.oldEnd; i++) pushLine("-", oldP.lines[i]);
      for (let j = blk.newStart; j < blk.newEnd; j++) pushLine("+", newP.lines[j]);
      if (bi + 1 < g.length) {
        for (let i = blk.oldEnd; i < g[bi + 1].oldStart; i++) pushLine("=", oldP.lines[i]);
      }
    }
    for (let i = last.oldEnd; i < hOldEnd; i++) pushLine("=", oldP.lines[i]);
  }

  return out.join("\n") + "\n";
}

export default { run };
