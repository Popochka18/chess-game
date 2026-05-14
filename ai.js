/* Simple chess AI: negamax with alpha-beta pruning, material + PST evaluation. */

const PIECE_VALUE = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 20000 };

// Piece-square tables (white perspective; rank 8 first). Mirrored for black.
const PST = {
  P: [
     0,  0,  0,  0,  0,  0,  0,  0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
     5,  5, 10, 25, 25, 10,  5,  5,
     0,  0,  0, 20, 20,  0,  0,  0,
     5, -5,-10,  0,  0,-10, -5,  5,
     5, 10, 10,-20,-20, 10, 10,  5,
     0,  0,  0,  0,  0,  0,  0,  0
  ],
  N: [
    -50,-40,-30,-30,-30,-30,-40,-50,
    -40,-20,  0,  0,  0,  0,-20,-40,
    -30,  0, 10, 15, 15, 10,  0,-30,
    -30,  5, 15, 20, 20, 15,  5,-30,
    -30,  0, 15, 20, 20, 15,  0,-30,
    -30,  5, 10, 15, 15, 10,  5,-30,
    -40,-20,  0,  5,  5,  0,-20,-40,
    -50,-40,-30,-30,-30,-30,-40,-50
  ],
  B: [
    -20,-10,-10,-10,-10,-10,-10,-20,
    -10,  0,  0,  0,  0,  0,  0,-10,
    -10,  0,  5, 10, 10,  5,  0,-10,
    -10,  5,  5, 10, 10,  5,  5,-10,
    -10,  0, 10, 10, 10, 10,  0,-10,
    -10, 10, 10, 10, 10, 10, 10,-10,
    -10,  5,  0,  0,  0,  0,  5,-10,
    -20,-10,-10,-10,-10,-10,-10,-20
  ],
  R: [
     0,  0,  0,  0,  0,  0,  0,  0,
     5, 10, 10, 10, 10, 10, 10,  5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
     0,  0,  0,  5,  5,  0,  0,  0
  ],
  Q: [
    -20,-10,-10, -5, -5,-10,-10,-20,
    -10,  0,  0,  0,  0,  0,  0,-10,
    -10,  0,  5,  5,  5,  5,  0,-10,
     -5,  0,  5,  5,  5,  5,  0, -5,
      0,  0,  5,  5,  5,  5,  0, -5,
    -10,  5,  5,  5,  5,  5,  0,-10,
    -10,  0,  5,  0,  0,  0,  0,-10,
    -20,-10,-10, -5, -5,-10,-10,-20
  ],
  K: [
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -20,-30,-30,-40,-40,-30,-30,-20,
    -10,-20,-20,-20,-20,-20,-20,-10,
     20, 20,  0,  0,  0,  0, 20, 20,
     20, 30, 10,  0,  0, 10, 30, 20
  ]
};

function evaluate(state) {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = state.board[r][c];
      if (!piece) continue;
      const color = piece[0];
      const type = piece[1];
      const idx = color === "w" ? r * 8 + c : (7 - r) * 8 + c;
      const val = PIECE_VALUE[type] + PST[type][idx];
      score += color === "w" ? val : -val;
    }
  }
  return score;
}

function orderMoves(moves) {
  // Captures first (higher captured value better); promotions also prioritized.
  return moves.slice().sort((a, b) => scoreMove(b) - scoreMove(a));
}

function scoreMove(m) {
  let s = 0;
  if (m.captured) s += 1000 + PIECE_VALUE[m.captured[1]] - PIECE_VALUE[m.piece[1]] / 10;
  if (m.promotion) s += 800;
  if (m.castle) s += 50;
  return s;
}

const MATE = 100000;

function negamax(state, depth, alpha, beta, colorSign) {
  if (depth === 0) return colorSign * evaluate(state);
  const moves = _chess.legalMoves(state, state.turn);
  if (moves.length === 0) {
    // checkmate or stalemate
    if (_chess.isInCheck(state, state.turn)) return -MATE + (10 - depth);
    return 0;
  }
  const ordered = orderMoves(moves);
  let best = -Infinity;
  for (const m of ordered) {
    const undo = _chess.applyMove(state, m);
    const score = -negamax(state, depth - 1, -beta, -alpha, -colorSign);
    _chess.revertMove(state, undo);
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function chooseAIMove(state, depth) {
  const moves = _chess.legalMoves(state, state.turn);
  if (moves.length === 0) return null;
  const ordered = orderMoves(moves);
  const colorSign = state.turn === "w" ? 1 : -1;
  let bestScore = -Infinity;
  let bestMoves = [];
  let alpha = -Infinity;
  const beta = Infinity;
  for (const m of ordered) {
    const undo = _chess.applyMove(state, m);
    const score = -negamax(state, depth - 1, -beta, -alpha, -colorSign);
    _chess.revertMove(state, undo);
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [m];
    } else if (score === bestScore) {
      bestMoves.push(m);
    }
    if (score > alpha) alpha = score;
  }
  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

window.chooseAIMove = chooseAIMove;
