import { EditorSelection, type Extension, type SelectionRange } from '@codemirror/state';
import { EditorView, type MouseSelectionStyle } from '@codemirror/view';

/**
 * Alt+左键矩形选区（VS Code 味）：按**鼠标屏幕 X**对齐，所见即所得。
 *
 * 官方 `rectangularSelection` 用字符列（`countColumn`，一字一列），CJK 占两格时竖条会歪。
 * 这里不数字符，而是把拖出的左右 `clientX` 套到每一行上，用布局量出来的像素找文档位置。
 */
export function pixelRectangularSelection(options?: {
  eventFilter?: (event: MouseEvent) => boolean;
}): Extension {
  // 默认：按住 Alt + 左键才接管；返回 null 则交给 CM 普通点选
  const filter = options?.eventFilter ?? ((e: MouseEvent) => e.altKey && e.button === 0);
  return EditorView.mouseSelectionStyle.of((view, event) =>
    filter(event) ? pixelRectStyle(view, event) : null
  );
}

/* -------------------------------------------------------------------------- */
/* 一次 Alt 拖：记住起点，mousemove 时用「起点行～当前行 × 左右 X」算多 range */
/* -------------------------------------------------------------------------- */

function pixelRectStyle(view: EditorView, event: MouseEvent): MouseSelectionStyle {
  // 只钉住起点的屏幕 X；终点 X 每次 get 从当前事件读（拖的是竖条宽度）
  const startX = event.clientX;
  // `false`：视口外也估一个位置，避免拖出编辑区时选区断掉
  const startPos = view.posAtCoords({ x: event.clientX, y: event.clientY }, false);
  let startLine = view.state.doc.lineAt(startPos).number;
  // 拖失败 / 算不出 range 时回退到按下时的选区；若按住修饰键叠加多选，也要拼回去
  let startSel = view.state.selection;

  return {
    // 拖选过程中文档被改了（少见）：行号和旧选区跟着 map，避免指到错行
    update(update) {
      if (!update.docChanged) return;
      const mapped = update.changes.mapPos(update.startState.doc.line(startLine).from);
      startLine = update.state.doc.lineAt(mapped).number;
      startSel = startSel.map(update.changes);
    },
    // 每次指针移动：竖向用行号范围，横向只用两个 clientX（不看当前 Y 的字宽）
    get(ev, _extend, multiple) {
      const endPos = view.posAtCoords({ x: ev.clientX, y: ev.clientY }, false);
      const endLine = view.state.doc.lineAt(endPos).number;
      const ranges = rangesForPixelX(view, startLine, endLine, startX, ev.clientX);
      if (!ranges.length) return startSel;
      // multiple：CM 在某些修饰下要求「新矩形 ∪ 原选区」
      return EditorSelection.create(multiple ? ranges.concat(startSel.ranges) : ranges);
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 核心：同一对 left/right X，对每一文档行各切出一段 */
/* -------------------------------------------------------------------------- */

/** 行号闭区间 + 两个 clientX → 每行一个 SelectionRange（钳在行内） */
function rangesForPixelX(
  view: EditorView,
  lineA: number,
  lineB: number,
  x0: number,
  x1: number,
): SelectionRange[] {
  const fromLine = Math.min(lineA, lineB);
  const toLine = Math.max(lineA, lineB);
  const left = Math.min(x0, x1);
  const right = Math.max(x0, x1);
  const ranges: SelectionRange[] = [];

  for (let n = fromLine; n <= toLine; n++) {
    const line = view.state.doc.line(n);
    // 取该行中线的屏幕 Y，再在 left/right 上各 hit-test 一次 → 文档偏移
    // 汉字比拉丁宽时，同一 X 会落在更靠左的字符上，选区自然对齐「看见的竖条」
    const y = clientYForLine(view, line.from);
    const a = clamp(view.posAtCoords({ x: left, y }, false), line.from, line.to);
    const b = clamp(view.posAtCoords({ x: right, y }, false), line.from, line.to);
    const from = Math.min(a, b);
    const to = Math.max(a, b);
    // 宽为零：该行只放一个光标（短行或 X 落在同一缝上）
    ranges.push(from === to ? EditorSelection.cursor(from) : EditorSelection.range(from, to));
  }
  return ranges;
}

/** 行首位置 → 该行用于 hit-test 的屏幕 Y（优先实测坐标，否则用 line block 推算） */
function clientYForLine(view: EditorView, pos: number): number {
  const coords = view.coordsAtPos(pos);
  if (coords) return (coords.top + coords.bottom) / 2;
  // 行未画出时 coords 为 null：block.top/bottom 相对 documentTop（屏幕坐标）
  const block = view.lineBlockAt(pos);
  return view.documentTop + (block.top + block.bottom) / 2;
}

function clamp(pos: number, from: number, to: number): number {
  return Math.max(from, Math.min(to, pos));
}
