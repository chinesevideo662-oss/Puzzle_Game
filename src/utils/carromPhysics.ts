export type CoinType = 'white' | 'black' | 'queen';

export interface CarromDisc {
  id: string;
  type: CoinType | 'striker';
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  pocketed: boolean;
}

export interface SerializedCarromCoin {
  id: string;
  x: number;
  y: number;
  p: number;
}

export const CARROM_SIZE = 380;
export const CARROM_FRAME = 24;
export const CARROM_POCKET_R = 17;
export const CARROM_COIN_R = 9.5;
export const CARROM_STRIKER_R = 12.5;
export const CARROM_TURN_SECONDS = 30;
export const CARROM_BASE_P1_Y = CARROM_SIZE - CARROM_FRAME - 52;
export const CARROM_BASE_P2_Y = CARROM_FRAME + 52;
export const CARROM_BASE_MIN_X = CARROM_FRAME + 64;
export const CARROM_BASE_MAX_X = CARROM_SIZE - CARROM_FRAME - 64;
export const CARROM_MIN_SHOT_POWER = 2.5;
export const CARROM_MAX_SHOT_POWER = 22;

export const CARROM_POCKETS = [
  { x: CARROM_FRAME + 15, y: CARROM_FRAME + 15 },
  { x: CARROM_SIZE - CARROM_FRAME - 15, y: CARROM_FRAME + 15 },
  { x: CARROM_FRAME + 15, y: CARROM_SIZE - CARROM_FRAME - 15 },
  { x: CARROM_SIZE - CARROM_FRAME - 15, y: CARROM_SIZE - CARROM_FRAME - 15 },
];

export function createInitialCarromCoins(): CarromDisc[] {
  const cx = CARROM_SIZE / 2;
  const cy = CARROM_SIZE / 2;
  const coins: CarromDisc[] = [
    { id: 'queen', type: 'queen', x: cx, y: cy, vx: 0, vy: 0, r: CARROM_COIN_R, pocketed: false },
  ];

  let wIdx = 1;
  let bIdx = 1;
  const innerDist = CARROM_COIN_R * 2.12;
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    const type: CoinType = i % 2 === 0 ? 'white' : 'black';
    coins.push({
      id: type === 'white' ? `w${wIdx++}` : `b${bIdx++}`,
      type,
      x: cx + Math.cos(a) * innerDist,
      y: cy + Math.sin(a) * innerDist,
      vx: 0,
      vy: 0,
      r: CARROM_COIN_R,
      pocketed: false,
    });
  }

  const outerDist = CARROM_COIN_R * 4.18;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6 - Math.PI / 2;
    const type: CoinType = i % 2 === 0 ? 'white' : 'black';
    coins.push({
      id: type === 'white' ? `w${wIdx++}` : `b${bIdx++}`,
      type,
      x: cx + Math.cos(a) * outerDist,
      y: cy + Math.sin(a) * outerDist,
      vx: 0,
      vy: 0,
      r: CARROM_COIN_R,
      pocketed: false,
    });
  }

  return coins;
}

export function createInitialCarromStriker(activeTurn: 1 | 2 = 1): CarromDisc {
  return {
    id: 'striker',
    type: 'striker',
    x: CARROM_SIZE / 2,
    y: activeTurn === 1 ? CARROM_BASE_P1_Y : CARROM_BASE_P2_Y,
    vx: 0,
    vy: 0,
    r: CARROM_STRIKER_R,
    pocketed: false,
  };
}

export function serializeCarromCoins(coins: CarromDisc[]): SerializedCarromCoin[] {
  return coins.map((c) => ({
    id: c.id,
    x: Math.round(c.x * 100) / 100,
    y: Math.round(c.y * 100) / 100,
    p: c.pocketed ? 1 : 0,
  }));
}

export function hydrateCarromCoins(serialized?: SerializedCarromCoin[] | null): CarromDisc[] {
  const template = createInitialCarromCoins();
  if (!Array.isArray(serialized) || serialized.length === 0) return template;
  const byId = new Map(serialized.map((c) => [c.id, c]));
  return template.map((tpl) => {
    const remote = byId.get(tpl.id);
    if (!remote) return tpl;
    const min = CARROM_FRAME + tpl.r;
    const max = CARROM_SIZE - CARROM_FRAME - tpl.r;
    const x = Number.isFinite(Number(remote.x)) ? Math.max(min, Math.min(max, Number(remote.x))) : tpl.x;
    const y = Number.isFinite(Number(remote.y)) ? Math.max(min, Math.min(max, Number(remote.y))) : tpl.y;
    return {
      ...tpl,
      x,
      y,
      pocketed: Number(remote.p) === 1,
      vx: 0,
      vy: 0,
    };
  });
}

export function findSafeStrikerX(coins: CarromDisc[], desiredX: number, activeTurn: 1 | 2): number {
  const sy = activeTurn === 1 ? CARROM_BASE_P1_Y : CARROM_BASE_P2_Y;
  const clamped = Math.max(
    CARROM_BASE_MIN_X,
    Math.min(CARROM_BASE_MAX_X, Number.isFinite(desiredX) ? desiredX : CARROM_SIZE / 2)
  );
  for (let offset = 0; offset <= 130; offset += 4) {
    for (const dir of offset === 0 ? [0] : [1, -1]) {
      const cand = Math.max(CARROM_BASE_MIN_X, Math.min(CARROM_BASE_MAX_X, clamped + offset * dir));
      const overlaps = coins.some(
        (c) => !c.pocketed && Math.hypot(c.x - cand, c.y - sy) < c.r + CARROM_STRIKER_R + 2
      );
      if (!overlaps) return Math.round(cand * 10) / 10;
    }
  }
  return Math.round(clamped * 10) / 10;
}

export function returnCoinSafelyToCenter(coins: CarromDisc[], type: CoinType): boolean {
  const target = coins.find((c) => c.type === type && c.pocketed);
  if (!target) return false;
  const cx = CARROM_SIZE / 2;
  const cy = CARROM_SIZE / 2;

  let chosenX = cx;
  let chosenY = cy;
  let found = false;

  for (let radius = 0; radius <= 72 && !found; radius += 6) {
    const steps = radius === 0 ? 1 : 12;
    for (let s = 0; s < steps; s++) {
      const angle = (s / steps) * Math.PI * 2;
      const candX = cx + Math.cos(angle) * radius;
      const candY = cy + Math.sin(angle) * radius;
      const overlaps = coins.some(
        (other) =>
          other.id !== target.id &&
          !other.pocketed &&
          Math.hypot(other.x - candX, other.y - candY) < other.r + target.r + 1.5
      );
      if (!overlaps) {
        chosenX = candX;
        chosenY = candY;
        found = true;
        break;
      }
    }
  }

  target.pocketed = false;
  target.x = chosenX;
  target.y = chosenY;
  target.vx = 0;
  target.vy = 0;
  return true;
}

export interface PhysicsStepResult {
  moving: boolean;
  wallHits: number;
  discHits: number;
  maxImpactSpeed: number;
  newlyPocketedCoins: CoinType[];
  strikerPocketedThisTick: boolean;
}

export function stepCarromPhysicsTick(coins: CarromDisc[], striker: CarromDisc): PhysicsStepResult {
  const discs: CarromDisc[] = [
    ...coins.filter((c) => !c.pocketed),
    ...(striker.pocketed ? [] : [striker]),
  ];

  let wallHits = 0;
  let discHits = 0;
  let maxImpactSpeed = 0;
  const newlyPocketedCoins: CoinType[] = [];
  let strikerPocketedThisTick = false;

  const SUBSTEPS = 5;
  for (let s = 0; s < SUBSTEPS; s++) {
    for (const d of discs) {
      if (d.pocketed) continue;
      d.x += d.vx / SUBSTEPS;
      d.y += d.vy / SUBSTEPS;

      const min = CARROM_FRAME + d.r;
      const max = CARROM_SIZE - CARROM_FRAME - d.r;
      if (d.x < min) {
        d.x = min;
        d.vx = Math.abs(d.vx) * 0.84;
        wallHits++;
        maxImpactSpeed = Math.max(maxImpactSpeed, Math.abs(d.vx));
      } else if (d.x > max) {
        d.x = max;
        d.vx = -Math.abs(d.vx) * 0.84;
        wallHits++;
        maxImpactSpeed = Math.max(maxImpactSpeed, Math.abs(d.vx));
      }
      if (d.y < min) {
        d.y = min;
        d.vy = Math.abs(d.vy) * 0.84;
        wallHits++;
        maxImpactSpeed = Math.max(maxImpactSpeed, Math.abs(d.vy));
      } else if (d.y > max) {
        d.y = max;
        d.vy = -Math.abs(d.vy) * 0.84;
        wallHits++;
        maxImpactSpeed = Math.max(maxImpactSpeed, Math.abs(d.vy));
      }

      for (const pk of CARROM_POCKETS) {
        if (Math.hypot(d.x - pk.x, d.y - pk.y) < CARROM_POCKET_R - 1) {
          d.pocketed = true;
          d.vx = 0;
          d.vy = 0;
          if (d.type === 'striker') {
            strikerPocketedThisTick = true;
          } else {
            newlyPocketedCoins.push(d.type);
          }
          break;
        }
      }
    }

    for (let i = 0; i < discs.length; i++) {
      for (let j = i + 1; j < discs.length; j++) {
        const a = discs[i];
        const b = discs[j];
        if (a.pocketed || b.pocketed) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minD = a.r + b.r;
        const distSq = dx * dx + dy * dy;
        if (distSq < minD * minD) {
          const dist = Math.sqrt(distSq) || 0.001;
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minD - dist) * 0.5;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const vn = rvx * nx + rvy * ny;
          if (vn < 0) {
            const ma = a.type === 'striker' ? 1.8 : 1;
            const mb = b.type === 'striker' ? 1.8 : 1;
            const jImpulse = (-(1 + 0.9) * vn) / (1 / ma + 1 / mb);
            a.vx -= (jImpulse / ma) * nx;
            a.vy -= (jImpulse / ma) * ny;
            b.vx += (jImpulse / mb) * nx;
            b.vy += (jImpulse / mb) * ny;
            discHits++;
            maxImpactSpeed = Math.max(maxImpactSpeed, Math.abs(vn));
          }
        }
      }
    }
  }

  let moving = false;
  for (const d of discs) {
    if (d.pocketed) continue;
    d.vx *= 0.985;
    d.vy *= 0.985;
    if (Math.hypot(d.vx, d.vy) < 0.07) {
      d.vx = 0;
      d.vy = 0;
    } else {
      moving = true;
    }
  }

  return {
    moving,
    wallHits,
    discHits,
    maxImpactSpeed,
    newlyPocketedCoins,
    strikerPocketedThisTick,
  };
}

export interface CarromOutcomeInput {
  coins: CarromDisc[];
  curPlayer: 1 | 2;
  shotPocketed: CoinType[];
  strikerFouled: boolean;
  queenHolder: 1 | 2 | null;
  queenPending: 1 | 2 | null;
}

export interface CarromOutcomeResult {
  nextTurn: 1 | 2;
  nextHolder: 1 | 2 | null;
  nextPending: 1 | 2 | null;
  whitePocketed: number;
  blackPocketed: number;
  p1Score: number;
  p2Score: number;
  ended: boolean;
  winner: 1 | 2 | null;
  foul: boolean;
  note: string;
}

export function evaluateCarromShotOutcome(input: CarromOutcomeInput): CarromOutcomeResult {
  const { coins, curPlayer, shotPocketed, strikerFouled } = input;
  const ownType: CoinType = curPlayer === 1 ? 'white' : 'black';
  const pocketedOwn = shotPocketed.some((t) => t === ownType);
  const pocketedQueen = shotPocketed.some((t) => t === 'queen');

  let nextPending = input.queenPending;
  let nextHolder = input.queenHolder;
  let keepTurn = false;
  let note = '';

  if (strikerFouled) {
    returnCoinSafelyToCenter(coins, ownType);
    if (nextPending === curPlayer || pocketedQueen) {
      returnCoinSafelyToCenter(coins, 'queen');
      nextPending = null;
    }
    note = `Foul! P${curPlayer} pocketed the striker — penalty coin returned`;
    keepTurn = false;
  } else if (pocketedQueen) {
    if (pocketedOwn) {
      nextHolder = curPlayer;
      nextPending = null;
      keepTurn = true;
      note = `Queen pocketed & covered by P${curPlayer}! (+3 pts)`;
    } else {
      nextPending = curPlayer;
      keepTurn = true;
      note = `Queen pocketed! P${curPlayer} must cover with ${ownType} coin`;
    }
  } else if (nextPending === curPlayer) {
    if (pocketedOwn) {
      nextHolder = curPlayer;
      nextPending = null;
      keepTurn = true;
      note = `Queen covered by P${curPlayer}! (+3 pts)`;
    } else {
      returnCoinSafelyToCenter(coins, 'queen');
      nextPending = null;
      keepTurn = false;
      note = `Queen not covered — returned to center`;
    }
  } else if (pocketedOwn) {
    keepTurn = true;
    note = `Nice shot! P${curPlayer} pockets ${ownType} & shoots again`;
  } else {
    keepTurn = false;
    note = `Turn passes to P${curPlayer === 1 ? 2 : 1}`;
  }

  const whitePocketed = coins.filter((c) => c.type === 'white' && c.pocketed).length;
  const blackPocketed = coins.filter((c) => c.type === 'black' && c.pocketed).length;
  const p1Score = whitePocketed + (nextHolder === 1 ? 3 : 0);
  const p2Score = blackPocketed + (nextHolder === 2 ? 3 : 0);
  const ended = whitePocketed === 9 || blackPocketed === 9;
  const winner: 1 | 2 | null = ended ? (whitePocketed === 9 ? 1 : 2) : null;
  const nextTurn: 1 | 2 = ended ? curPlayer : keepTurn ? curPlayer : curPlayer === 1 ? 2 : 1;

  if (ended && winner) {
    note = `Player ${winner} clears all ${winner === 1 ? 'White' : 'Black'} coins!`;
  }

  return {
    nextTurn,
    nextHolder,
    nextPending,
    whitePocketed,
    blackPocketed,
    p1Score,
    p2Score,
    ended,
    winner,
    foul: strikerFouled,
    note,
  };
}
