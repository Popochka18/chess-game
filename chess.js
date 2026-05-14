/* Chess game — model, render, controller.
 * Board uses 8x8 array indexed [row][col] where row 0 = rank 8, col 0 = file a.
 * Pieces are 2-char strings: color (w|b) + type (K Q R B N P), null for empty.
 */

const SIZE = 8;
const FILES = "abcdefgh";

const Game = {
  board: null,
  turn: "w",
  castling: { wK: true, wQ: true, bK: true, bQ: true },
  enPassant: null,
  halfmove: 0,
  fullmove: 1,
  history: [],
  posCounts: new Map(),

  selected: null,
  legalForSelected: [],
  pendingPromotion: null,

  mode: "pvp",
  humanColor: "w",
  aiDepth: 3,
  aiThinking: false,

  reset() {
    this.board = startingBoard();
    this.turn = "w";
    this.castling = { wK: true, wQ: true, bK: true, bQ: true };
    this.enPassant = null;
    this.halfmove = 0;
    this.fullmove = 1;
    this.history = [];
    this.posCounts = new Map();
    this.selected = null;
    this.legalForSelected = [];
    this.pendingPromotion = null;
    this.aiThinking = false;
    this.recordPosition();
    render();
  },
};

function startingBoard() {
  const b = Array.from({ length: 8 }, () => Array(8).fill(null));
  const back = ["R", "N", "B", "Q", "K", "B", "N", "R"];
  for (let c = 0; c < 8; c++) {
    b[0][c] = "b" + back[c];
    b[1][c] = "bP";
    b[6][c] = "wP";
    b[7][c] = "w" + back[c];
  }
  return b;
}

/* ---------- Coordinate helpers ---------- */

function inBounds(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }
function sqName(r, c)   { return FILES[c] + (8 - r); }
function pieceColor(p)  { return p ? p[0] : null; }
function pieceType(p)   { return p ? p[1] : null; }
function opp(color)     { return color === "w" ? "b" : "w"; }

/* ---------- Move generation ---------- */

const DIRS = {
  rook:   [[-1,0],[1,0],[0,-1],[0,1]],
  bishop: [[-1,-1],[-1,1],[1,-1],[1,1]],
  queen:  [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]],
  king:   [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]],
  knight: [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]],
};

function pseudoMovesFrom(state, r, c) {
  const piece = state.board[r][c];
  if (!piece) return [];
  const color = pieceColor(piece);
  const type = pieceType(piece);
  const moves = [];

  const pushMove = (tr, tc, extra = {}) => {
    moves.push({ from: [r, c], to: [tr, tc], piece, captured: state.board[tr][tc], ...extra });
  };

  if (type === "P") {
    const dir = color === "w" ? -1 : 1;
    const startRow = color === "w" ? 6 : 1;
    const promoRow = color === "w" ? 0 : 7;
    // single push
    if (inBounds(r + dir, c) && !state.board[r + dir][c]) {
      if (r + dir === promoRow) {
        for (const p of ["Q", "R", "B", "N"]) pushMove(r + dir, c, { promotion: p });
      } else {
        pushMove(r + dir, c);
        // double push
        if (r === startRow && !state.board[r + 2 * dir][c]) {
          pushMove(r + 2 * dir, c, { doublePush: true });
        }
      }
    }
    // captures
    for (const dc of [-1, 1]) {
      const tr = r + dir, tc = c + dc;
      if (!inBounds(tr, tc)) continue;
      const target = state.board[tr][tc];
      if (target && pieceColor(target) !== color) {
        if (tr === promoRow) {
          for (const p of ["Q", "R", "B", "N"]) pushMove(tr, tc, { promotion: p });
        } else {
          pushMove(tr, tc);
        }
      }
      // en passant
      if (state.enPassant && state.enPassant[0] === tr && state.enPassant[1] === tc) {
        moves.push({
          from: [r, c], to: [tr, tc], piece,
          captured: state.board[r][tc], enPassant: true,
        });
      }
    }
    return moves;
  }

  if (type === "N") {
    for (const [dr, dc] of DIRS.knight) {
      const tr = r + dr, tc = c + dc;
      if (!inBounds(tr, tc)) continue;
      const target = state.board[tr][tc];
      if (!target || pieceColor(target) !== color) pushMove(tr, tc);
    }
    return moves;
  }

  if (type === "B" || type === "R" || type === "Q") {
    const dirs = type === "B" ? DIRS.bishop : type === "R" ? DIRS.rook : DIRS.queen;
    for (const [dr, dc] of dirs) {
      let tr = r + dr, tc = c + dc;
      while (inBounds(tr, tc)) {
        const target = state.board[tr][tc];
        if (!target) {
          pushMove(tr, tc);
        } else {
          if (pieceColor(target) !== color) pushMove(tr, tc);
          break;
        }
        tr += dr; tc += dc;
      }
    }
    return moves;
  }

  if (type === "K") {
    for (const [dr, dc] of DIRS.king) {
      const tr = r + dr, tc = c + dc;
      if (!inBounds(tr, tc)) continue;
      const target = state.board[tr][tc];
      if (!target || pieceColor(target) !== color) pushMove(tr, tc);
    }
    // castling
    const homeRow = color === "w" ? 7 : 0;
    if (r === homeRow && c === 4 && !isSquareAttacked(state, r, c, opp(color))) {
      // kingside
      const ksFlag = color === "w" ? state.castling.wK : state.castling.bK;
      if (ksFlag && !state.board[homeRow][5] && !state.board[homeRow][6]
          && state.board[homeRow][7] === color + "R"
          && !isSquareAttacked(state, homeRow, 5, opp(color))
          && !isSquareAttacked(state, homeRow, 6, opp(color))) {
        moves.push({ from: [r, c], to: [homeRow, 6], piece, castle: "K" });
      }
      // queenside
      const qsFlag = color === "w" ? state.castling.wQ : state.castling.bQ;
      if (qsFlag && !state.board[homeRow][1] && !state.board[homeRow][2] && !state.board[homeRow][3]
          && state.board[homeRow][0] === color + "R"
          && !isSquareAttacked(state, homeRow, 3, opp(color))
          && !isSquareAttacked(state, homeRow, 2, opp(color))) {
        moves.push({ from: [r, c], to: [homeRow, 2], piece, castle: "Q" });
      }
    }
    return moves;
  }

  return moves;
}

function isSquareAttacked(state, r, c, byColor) {
  // pawn attacks
  const pdir = byColor === "w" ? -1 : 1;
  for (const dc of [-1, 1]) {
    const sr = r - pdir, sc = c + dc; // pawn at (sr,sc) attacks (sr+pdir,sc-...) — wait, simpler:
    // a byColor pawn on (pr,pc) attacks (pr+pdir, pc±1). We want squares attacked at (r,c).
    // so pawns of byColor at (r - pdir, c ± 1) attack us.
    if (inBounds(r - pdir, c + dc) && state.board[r - pdir][c + dc] === byColor + "P") return true;
  }
  // knights
  for (const [dr, dc] of DIRS.knight) {
    const tr = r + dr, tc = c + dc;
    if (inBounds(tr, tc) && state.board[tr][tc] === byColor + "N") return true;
  }
  // king (adjacent)
  for (const [dr, dc] of DIRS.king) {
    const tr = r + dr, tc = c + dc;
    if (inBounds(tr, tc) && state.board[tr][tc] === byColor + "K") return true;
  }
  // sliding: rook/queen orthogonal
  for (const [dr, dc] of DIRS.rook) {
    let tr = r + dr, tc = c + dc;
    while (inBounds(tr, tc)) {
      const p = state.board[tr][tc];
      if (p) {
        if (pieceColor(p) === byColor && (pieceType(p) === "R" || pieceType(p) === "Q")) return true;
        break;
      }
      tr += dr; tc += dc;
    }
  }
  // sliding: bishop/queen diagonal
  for (const [dr, dc] of DIRS.bishop) {
    let tr = r + dr, tc = c + dc;
    while (inBounds(tr, tc)) {
      const p = state.board[tr][tc];
      if (p) {
        if (pieceColor(p) === byColor && (pieceType(p) === "B" || pieceType(p) === "Q")) return true;
        break;
      }
      tr += dr; tc += dc;
    }
  }
  return false;
}

function kingPos(state, color) {
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++)
      if (state.board[r][c] === color + "K") return [r, c];
  return null;
}

function isInCheck(state, color) {
  const k = kingPos(state, color);
  if (!k) return false;
  return isSquareAttacked(state, k[0], k[1], opp(color));
}

function legalMoves(state, color) {
  const moves = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (!p || pieceColor(p) !== color) continue;
      for (const m of pseudoMovesFrom(state, r, c)) {
        const undo = applyMove(state, m);
        if (!isInCheck(state, color)) moves.push(m);
        revertMove(state, undo);
      }
    }
  }
  return moves;
}

function legalMovesFrom(state, r, c) {
  const piece = state.board[r][c];
  if (!piece) return [];
  const color = pieceColor(piece);
  const result = [];
  for (const m of pseudoMovesFrom(state, r, c)) {
    const undo = applyMove(state, m);
    if (!isInCheck(state, color)) result.push(m);
    revertMove(state, undo);
  }
  return result;
}

/* ---------- Apply / revert moves (used both for play & search) ---------- */

function applyMove(state, m) {
  const undo = {
    move: m,
    prevCastling: { ...state.castling },
    prevEnPassant: state.enPassant ? [...state.enPassant] : null,
    prevHalfmove: state.halfmove,
    prevFullmove: state.fullmove,
    prevTurn: state.turn,
    capturedPiece: m.captured || null,
    capturedAt: null,
  };
  const [fr, fc] = m.from;
  const [tr, tc] = m.to;
  const piece = m.piece;
  const color = pieceColor(piece);
  const type = pieceType(piece);

  // halfmove clock
  if (type === "P" || m.captured) undo.newHalfmoveReset = true;

  // move piece
  state.board[fr][fc] = null;
  state.board[tr][tc] = piece;

  if (m.enPassant) {
    undo.capturedAt = [fr, tc];
    state.board[fr][tc] = null;
  }

  if (m.promotion) {
    state.board[tr][tc] = color + m.promotion;
  }

  if (m.castle === "K") {
    state.board[tr][5] = state.board[tr][7];
    state.board[tr][7] = null;
    undo.castleRookFrom = [tr, 7];
    undo.castleRookTo = [tr, 5];
  } else if (m.castle === "Q") {
    state.board[tr][3] = state.board[tr][0];
    state.board[tr][0] = null;
    undo.castleRookFrom = [tr, 0];
    undo.castleRookTo = [tr, 3];
  }

  // castling rights updates
  if (type === "K") {
    if (color === "w") { state.castling.wK = false; state.castling.wQ = false; }
    else               { state.castling.bK = false; state.castling.bQ = false; }
  }
  if (type === "R") {
    if (color === "w" && fr === 7 && fc === 0) state.castling.wQ = false;
    if (color === "w" && fr === 7 && fc === 7) state.castling.wK = false;
    if (color === "b" && fr === 0 && fc === 0) state.castling.bQ = false;
    if (color === "b" && fr === 0 && fc === 7) state.castling.bK = false;
  }
  // captured rook revokes opponent's castling right
  if (m.captured && pieceType(m.captured) === "R") {
    if (tr === 0 && tc === 0) state.castling.bQ = false;
    if (tr === 0 && tc === 7) state.castling.bK = false;
    if (tr === 7 && tc === 0) state.castling.wQ = false;
    if (tr === 7 && tc === 7) state.castling.wK = false;
  }

  // en passant target
  if (m.doublePush) {
    state.enPassant = [(fr + tr) / 2, fc];
  } else {
    state.enPassant = null;
  }

  // clocks & turn
  if (undo.newHalfmoveReset) state.halfmove = 0;
  else state.halfmove++;
  if (state.turn === "b") state.fullmove++;
  state.turn = opp(state.turn);

  return undo;
}

function revertMove(state, undo) {
  const m = undo.move;
  const [fr, fc] = m.from;
  const [tr, tc] = m.to;
  const piece = m.piece;

  state.board[fr][fc] = piece;
  state.board[tr][tc] = null;

  if (m.captured) {
    if (m.enPassant) {
      const [cr, cc] = undo.capturedAt;
      state.board[cr][cc] = m.captured;
    } else {
      state.board[tr][tc] = m.captured;
    }
  }

  if (m.castle === "K" || m.castle === "Q") {
    const [rfFromR, rfFromC] = undo.castleRookFrom;
    const [rfToR, rfToC] = undo.castleRookTo;
    state.board[rfFromR][rfFromC] = state.board[rfToR][rfToC];
    state.board[rfToR][rfToC] = null;
  }

  state.castling = undo.prevCastling;
  state.enPassant = undo.prevEnPassant;
  state.halfmove = undo.prevHalfmove;
  state.fullmove = undo.prevFullmove;
  state.turn = undo.prevTurn;
}

/* ---------- Position key (for threefold repetition) ---------- */

function positionKey(state) {
  let s = "";
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++)
      s += state.board[r][c] || "..";
  s += "|" + state.turn;
  s += "|" + (state.castling.wK ? "K" : "") + (state.castling.wQ ? "Q" : "")
     + (state.castling.bK ? "k" : "") + (state.castling.bQ ? "q" : "");
  s += "|" + (state.enPassant ? state.enPassant.join(",") : "-");
  return s;
}

function recordPosition() {
  const key = positionKey(Game);
  Game.posCounts.set(key, (Game.posCounts.get(key) || 0) + 1);
}

/* ---------- Game status ---------- */

function insufficientMaterial(state) {
  const pieces = [];
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++)
      if (state.board[r][c]) pieces.push({ p: state.board[r][c], r, c });
  if (pieces.length === 2) return true; // K vs K
  if (pieces.length === 3) {
    const nonKing = pieces.find(p => pieceType(p.p) !== "K");
    if (nonKing && (pieceType(nonKing.p) === "N" || pieceType(nonKing.p) === "B")) return true;
  }
  if (pieces.length === 4) {
    const bishops = pieces.filter(p => pieceType(p.p) === "B");
    if (bishops.length === 2) {
      const sq1Color = (bishops[0].r + bishops[0].c) % 2;
      const sq2Color = (bishops[1].r + bishops[1].c) % 2;
      if (sq1Color === sq2Color) return true;
    }
  }
  return false;
}

function gameStatus() {
  const moves = legalMoves(Game, Game.turn);
  const inCheck = isInCheck(Game, Game.turn);
  if (moves.length === 0) return inCheck ? "checkmate" : "stalemate";
  if (Game.halfmove >= 100) return "fifty-move";
  const key = positionKey(Game);
  if ((Game.posCounts.get(key) || 0) >= 3) return "threefold";
  if (insufficientMaterial(Game)) return "insufficient";
  return inCheck ? "check" : "ongoing";
}

/* ---------- Notation (SAN, simplified) ---------- */

function moveToSan(state, m, allMoves) {
  if (m.castle === "K") return "O-O";
  if (m.castle === "Q") return "O-O-O";
  const piece = m.piece;
  const type = pieceType(piece);
  const [fr, fc] = m.from;
  const [tr, tc] = m.to;
  let san = "";
  if (type === "P") {
    if (m.captured) san += FILES[fc] + "x";
    san += sqName(tr, tc);
    if (m.promotion) san += "=" + m.promotion;
  } else {
    san += type;
    // disambiguate
    const ambig = allMoves.filter(o =>
      o !== m && o.piece === piece && o.to[0] === tr && o.to[1] === tc);
    if (ambig.length) {
      const sameFile = ambig.some(o => o.from[1] === fc);
      const sameRank = ambig.some(o => o.from[0] === fr);
      if (!sameFile) san += FILES[fc];
      else if (!sameRank) san += String(8 - fr);
      else san += FILES[fc] + String(8 - fr);
    }
    if (m.captured) san += "x";
    san += sqName(tr, tc);
  }
  // check / mate suffix — apply move temporarily
  const undo = applyMove(state, m);
  const oppMoves = legalMoves(state, state.turn);
  const oppInCheck = isInCheck(state, state.turn);
  revertMove(state, undo);
  if (oppMoves.length === 0 && oppInCheck) san += "#";
  else if (oppInCheck) san += "+";
  return san;
}

/* ---------- Rendering ---------- */

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const historyEl = document.getElementById("history");
const capWhiteEl = document.getElementById("capWhite");
const capBlackEl = document.getElementById("capBlack");
const promoModal = document.getElementById("promoModal");
const btnNew = document.getElementById("btnNew");
const btnUndo = document.getElementById("btnUndo");
const aiOptionsEl = document.getElementById("aiOptions");

function render() {
  boardEl.innerHTML = "";
  const flip = Game.mode === "ai" && Game.humanColor === "b";
  const lastMove = Game.history.length ? Game.history[Game.history.length - 1].move : null;
  const checkColor = isInCheck(Game, Game.turn) ? Game.turn : null;
  const kingSq = checkColor ? kingPos(Game, checkColor) : null;

  for (let i = 0; i < 64; i++) {
    const r = flip ? 7 - Math.floor(i / 8) : Math.floor(i / 8);
    const c = flip ? 7 - (i % 8) : i % 8;
    const sq = document.createElement("div");
    sq.className = "square " + ((r + c) % 2 === 0 ? "light" : "dark");
    sq.dataset.r = r;
    sq.dataset.c = c;
    sq.setAttribute("role", "gridcell");
    sq.setAttribute("aria-label", sqName(r, c));

    if (Game.selected && Game.selected[0] === r && Game.selected[1] === c) sq.classList.add("selected");
    if (lastMove && ((lastMove.from[0] === r && lastMove.from[1] === c) ||
                     (lastMove.to[0] === r && lastMove.to[1] === c))) sq.classList.add("last-move");

    const isLegalTarget = Game.legalForSelected.find(m => m.to[0] === r && m.to[1] === c);
    if (isLegalTarget) {
      if (Game.board[r][c] || isLegalTarget.enPassant) sq.classList.add("capture-target");
      else sq.classList.add("move-target");
    }

    if (kingSq && kingSq[0] === r && kingSq[1] === c) sq.classList.add("in-check");

    const piece = Game.board[r][c];
    if (piece) {
      const pe = document.createElement("div");
      pe.className = "piece " + piece;
      sq.appendChild(pe);
    }
    sq.addEventListener("click", onSquareClick);
    boardEl.appendChild(sq);
  }

  renderStatus();
  renderHistory();
  renderCaptured();
  btnUndo.disabled = Game.history.length === 0 || Game.aiThinking;
}

function renderStatus() {
  const status = gameStatus();
  let txt;
  let cls = "";
  if (status === "checkmate") {
    txt = "Мат. " + (Game.turn === "w" ? "Чёрные" : "Белые") + " победили.";
    cls = "over";
  } else if (status === "stalemate") {
    txt = "Пат. Ничья.";
    cls = "over";
  } else if (status === "fifty-move") {
    txt = "Ничья (правило 50 ходов).";
    cls = "over";
  } else if (status === "threefold") {
    txt = "Ничья (троекратное повторение).";
    cls = "over";
  } else if (status === "insufficient") {
    txt = "Ничья (недостаточно материала).";
    cls = "over";
  } else if (status === "check") {
    txt = "Шах! Ход " + (Game.turn === "w" ? "белых" : "чёрных");
    cls = "check";
  } else {
    txt = "Ход " + (Game.turn === "w" ? "белых" : "чёрных");
  }
  if (Game.aiThinking) txt = "ИИ думает…";
  statusEl.textContent = txt;
  statusEl.className = "status " + cls;
}

function renderHistory() {
  historyEl.innerHTML = "";
  const items = [];
  for (let i = 0; i < Game.history.length; i += 2) {
    const w = Game.history[i].san;
    const b = Game.history[i + 1] ? Game.history[i + 1].san : "";
    items.push(w + (b ? "  " + b : ""));
  }
  for (const t of items) {
    const li = document.createElement("li");
    li.textContent = t;
    historyEl.appendChild(li);
  }
  historyEl.scrollTop = historyEl.scrollHeight;
}

function renderCaptured() {
  capWhiteEl.innerHTML = "";
  capBlackEl.innerHTML = "";
  const order = { Q: 0, R: 1, B: 2, N: 3, P: 4 };
  const lists = { w: [], b: [] };
  for (const h of Game.history) {
    if (!h.move.captured) continue;
    const cp = h.move.captured;
    lists[cp[0]].push(cp);
  }
  for (const c of ["w", "b"]) {
    lists[c].sort((a, b) => order[a[1]] - order[b[1]]);
  }
  for (const cp of lists.w) {
    const el = document.createElement("div");
    el.className = "piece " + cp;
    capWhiteEl.appendChild(el);
  }
  for (const cp of lists.b) {
    const el = document.createElement("div");
    el.className = "piece " + cp;
    capBlackEl.appendChild(el);
  }
}

/* ---------- Interaction ---------- */

function onSquareClick(ev) {
  if (Game.aiThinking || Game.pendingPromotion) return;
  const status = gameStatus();
  if (["checkmate","stalemate","fifty-move","threefold","insufficient"].includes(status)) return;

  // Block clicks during AI's turn
  if (Game.mode === "ai" && Game.turn !== Game.humanColor) return;

  const r = +ev.currentTarget.dataset.r;
  const c = +ev.currentTarget.dataset.c;
  const piece = Game.board[r][c];

  if (Game.selected) {
    const target = Game.legalForSelected.find(m => m.to[0] === r && m.to[1] === c);
    if (target) {
      handleMoveAttempt(target);
      return;
    }
    // clicked another own piece → switch selection
    if (piece && pieceColor(piece) === Game.turn) {
      selectSquare(r, c);
      return;
    }
    // clear selection
    Game.selected = null;
    Game.legalForSelected = [];
    render();
    return;
  }

  if (piece && pieceColor(piece) === Game.turn) selectSquare(r, c);
}

function selectSquare(r, c) {
  Game.selected = [r, c];
  Game.legalForSelected = legalMovesFrom(Game, r, c);
  render();
}

function handleMoveAttempt(move) {
  // Promotion → if multiple promo options for same target, ask user
  if (move.promotion) {
    // The legalForSelected may contain four promotion variants for the same target.
    // Show modal then commit with chosen piece.
    const same = Game.legalForSelected.filter(m =>
      m.from[0] === move.from[0] && m.from[1] === move.from[1] &&
      m.to[0] === move.to[0] && m.to[1] === move.to[1]);
    if (same.length > 1) {
      showPromotionModal(pieceColor(move.piece), (choice) => {
        const picked = same.find(m => m.promotion === choice);
        commitMove(picked);
      });
      return;
    }
  }
  commitMove(move);
}

function commitMove(move) {
  const allLegal = legalMoves(Game, Game.turn);
  const san = moveToSan(Game, move, allLegal);
  const undo = applyMove(Game, move);
  Game.history.push({ move, undo, san });
  recordPosition();
  Game.selected = null;
  Game.legalForSelected = [];
  render();

  if (Game.mode === "ai" && Game.turn !== Game.humanColor) {
    triggerAI();
  }
}

function undoLast() {
  if (Game.aiThinking) return;
  if (Game.history.length === 0) return;
  // In AI mode, undo two plies so it stays human's turn
  const undos = (Game.mode === "ai" && Game.history.length >= 2) ? 2 : 1;
  for (let i = 0; i < undos; i++) {
    const h = Game.history.pop();
    if (!h) break;
    const key = positionKey(Game);
    const cnt = Game.posCounts.get(key) || 0;
    if (cnt <= 1) Game.posCounts.delete(key);
    else Game.posCounts.set(key, cnt - 1);
    revertMove(Game, h.undo);
  }
  Game.selected = null;
  Game.legalForSelected = [];
  render();
}

/* ---------- Promotion modal ---------- */

function showPromotionModal(color, cb) {
  Game.pendingPromotion = cb;
  promoModal.hidden = false;
  for (const btn of promoModal.querySelectorAll(".promo-btn")) {
    const piece = btn.dataset.piece;
    btn.style.backgroundImage = `url("assets/pieces/${color}${piece}.svg")`;
  }
}

function hidePromotionModal() {
  promoModal.hidden = true;
  Game.pendingPromotion = null;
}

promoModal.addEventListener("click", (e) => {
  const btn = e.target.closest(".promo-btn");
  if (!btn || !Game.pendingPromotion) return;
  const choice = btn.dataset.piece;
  const cb = Game.pendingPromotion;
  hidePromotionModal();
  cb(choice);
});

/* ---------- AI hook ---------- */

function triggerAI() {
  Game.aiThinking = true;
  render();
  setTimeout(() => {
    const move = (typeof chooseAIMove === "function") ? chooseAIMove(Game, Game.aiDepth) : null;
    Game.aiThinking = false;
    if (!move) {
      render();
      return;
    }
    commitMove(move);
  }, 50);
}

/* ---------- Panel controls ---------- */

btnNew.addEventListener("click", () => {
  if (Game.aiThinking) return;
  Game.reset();
  // If AI is white in current setup, let it move
  if (Game.mode === "ai" && Game.humanColor === "b") triggerAI();
});

btnUndo.addEventListener("click", undoLast);

for (const radio of document.querySelectorAll('input[name="mode"]')) {
  radio.addEventListener("change", (e) => {
    if (Game.aiThinking) return;
    Game.mode = e.target.value;
    aiOptionsEl.hidden = Game.mode !== "ai";
    Game.reset();
    if (Game.mode === "ai" && Game.humanColor === "b") triggerAI();
  });
}

document.getElementById("humanColor").addEventListener("change", (e) => {
  if (Game.aiThinking) return;
  Game.humanColor = e.target.value;
  Game.reset();
  if (Game.mode === "ai" && Game.humanColor === "b") triggerAI();
});

document.getElementById("aiDepth").addEventListener("change", (e) => {
  Game.aiDepth = parseInt(e.target.value, 10);
});

/* ---------- Helpers exposed for AI ---------- */

window._chess = {
  legalMoves, applyMove, revertMove, isInCheck,
  pieceColor, pieceType, opp, pseudoMovesFrom,
};

/* Convenience wrapper bound to Game */
Game.recordPosition = recordPosition;

/* ---------- Boot ---------- */

Game.reset();
