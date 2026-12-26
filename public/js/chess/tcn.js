// chess.com game links and its TCN move-list encoding (the string in
// https://www.chess.com/callback/live/game/<id> -> game.moveList).
// Pure: used by the server (to fetch a game) and under node:test.

// Square table: T[(rank - 1) * 8 + file] is the square; values 64+ encode a
// pawn promotion (three characters per piece: queen, knight, rook, bishop, king, pawn).
const T = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=';
const PROMO = ['q', 'n', 'r', 'b', 'k', 'p'];

function squareOf(i) {
  return 'abcdefgh'[i % 8] + String(Math.floor(i / 8) + 1);
}

// TCN string -> UCI moves ("e2e4", "e7e8q"). Throws on a malformed string.
export function decodeTcn(str) {
  if (typeof str !== 'string' || !str.length || str.length % 2 !== 0) throw new Error('Bad chess.com move list');
  const out = [];
  for (let c = 0; c < str.length; c += 2) {
    const b = T.indexOf(str[c]);
    const rawA = T.indexOf(str[c + 1]);
    if (b < 0 || rawA < 0) throw new Error('Bad chess.com move list');
    if (b > 75) throw new Error('Drops are not supported');
    let a = rawA;
    let promo = '';
    if (rawA > 63) {
      promo = PROMO[Math.floor((rawA - 64) / 3)];
      a = b + (b < 16 ? -8 : 8) + ((rawA - 1) % 3) - 1;
    }
    if (a < 0 || a > 63) throw new Error('Bad chess.com move list');
    out.push(squareOf(b) + squareOf(a) + promo);
  }
  return out;
}

// A chess.com game link such as
// https://www.chess.com/analysis/game/live/190815427786/analysis or .../game/daily/123
// -> { format: 'live' | 'daily', id: '190815427786' }, or null.
export function parseChessComUrl(text) {
  const m = String(text || '').match(/chess\.com\/(?:analysis\/)?(?:game|callback)\/(live|daily)\/(\d+)/i);
  return m ? { format: m[1].toLowerCase(), id: m[2] } : null;
}
