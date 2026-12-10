/**
 * Sokonova - Pure Game Engine & State
 * Contains level parsing, movement, portals, teleporters, plates, doors,
 * traps, fog visibility, undo history, and scoring rules with zero DOM coupling.
 */

// Gameplay & progression constants
const MAX_UNDOS = 3;

// Score-based timer rules: every 15 score points above TIMER_BASE_SCORE adds one 10s tier,
// from 30s up to a 180s cap (reached at score 261 and above)
const TIMER_FREE_LEVELS = 10;   // levels 1..10: untimed tutorial & warm-up
const TIMER_MIN_SECONDS = 30;   // minimum time limit (score <= 50)
const TIMER_MAX_SECONDS = 180;  // maximum time limit (3 minutes, reached at score >= 261)
const TIMER_STEP_SECONDS = 10;  // tier increment in seconds
const TIMER_BASE_SCORE = 50;    // highest score still in the 30s tier
const TIMER_SCORE_STEP = 15;    // score points per 10s tier

function createEngineState() {
    return {
        levelIndex: 0,
        levelNumber: 1,
        isBoss: false,
        roomsGrid: [],              // Array of 2D char grids, one per room
        activeRoom: 0,              // Currently displayed room index
        roomPortals: [],            // Per-room Map("x,y" -> perimeter gateway metadata)
        roomTeleporters: [],        // Per-room Map("x,y" -> { room, x, y } destination pad)
        player: { x: 0, y: 0 },
        plate: null,                // { room, x, y }
        door: null,                 // { room, x, y }
        playerDir: 'down',
        pushCount: 0,
        lastMove: null,

        // Boss modifiers state (Fog of War & Traps)
        levelHasFog: false,
        roomTraps: [],              // Per-room Map("x,y" -> { x, y, walls, triggered })
        roomSpawnedWalls: [],       // Per-room Set("x,y") of walls spawned by traps
        roomFreshSpawnedWalls: [],  // Per-room Set("x,y") for one-shot spawn animation
        roomAlertWalls: [],         // Per-room Set("x,y") for fog alert pulse on visited tiles
        roomVisited: [],            // Per-room Set("x,y") of explored tiles when fog is active

        // Undo state
        moveHistory: [],
        undosRemaining: MAX_UNDOS
    };
}

// Default active game state instance used by game.js
const state = createEngineState();

/* =========================================================
   PROGRESSION & SCORING RULES
   ========================================================= */

function isBossLevel(levelNumber) {
    return levelNumber >= 20 && levelNumber % 20 === 0;
}

function calculateEarnedStars(pushes, levelEntry) {
    const minPushes = (levelEntry && typeof levelEntry.minPushes === 'number')
        ? levelEntry.minPushes
        : null;

    if (minPushes === null || pushes <= minPushes) return 3;

    const twoStarLimit = minPushes + Math.max(2, Math.ceil(minPushes * 0.3));
    if (pushes <= twoStarLimit) return 2;

    return 1;
}

function timeLimitForLevel(index, levelEntry, isTimerEnabled = true) {
    if (!isTimerEnabled) return null;
    if (index < TIMER_FREE_LEVELS) return null;

    const score = (levelEntry && typeof levelEntry.score === 'number')
        ? levelEntry.score
        : TIMER_BASE_SCORE;

    const maxTiers = Math.floor((TIMER_MAX_SECONDS - TIMER_MIN_SECONDS) / TIMER_STEP_SECONDS);
    const tier = Math.max(
        0,
        Math.min(maxTiers, Math.ceil((score - TIMER_BASE_SCORE) / TIMER_SCORE_STEP))
    );

    return TIMER_MIN_SECONDS + tier * TIMER_STEP_SECONDS;
}

/* =========================================================
   BOARD MECHANICS: PLATES, DOORS, PORTALS, FOG, TRAPS
   ========================================================= */

function normalizeCoord(coord, defaultRoom = 0) {
    if (!coord) return null;
    if (Array.isArray(coord)) {
        if (coord.length >= 3) return { room: coord[0], x: coord[1], y: coord[2] };
        if (coord.length >= 2) return { room: defaultRoom, x: coord[0], y: coord[1] };
    }
    if (typeof coord.x === 'number' && typeof coord.y === 'number') {
        return {
            room: typeof coord.room === 'number' ? coord.room : defaultRoom,
            x: coord.x,
            y: coord.y
        };
    }
    return null;
}

function isPlatePressed(st = state) {
    if (!st.plate) return false;
    const rGrid = st.roomsGrid[st.plate.room];
    if (!rGrid || !rGrid[st.plate.y]) return false;
    const cell = rGrid[st.plate.y][st.plate.x];
    return cell === '@' || cell === '+' || cell === '$' || cell === '*';
}

function isDoorOpen(st = state) {
    if (!st.door) return true;
    if (isPlatePressed(st)) return true;
    const rGrid = st.roomsGrid[st.door.room];
    const doorCell = (rGrid && rGrid[st.door.y]) ? rGrid[st.door.y][st.door.x] : null;
    return doorCell === '@' || doorCell === '+' || doorCell === '$' || doorCell === '*';
}

function isCellBlockedByDoor(roomIdx, x, y, st = state) {
    return Boolean(st.door && st.door.room === roomIdx && st.door.x === x && st.door.y === y && !isDoorOpen(st));
}

function resolveGatewayGeometry(rGrid, gx, gy) {
    const h = rGrid.length;
    const w = rGrid[0].length;
    const candidates = [
        { ix: gx - 1, iy: gy, outDx: 1, outDy: 0, arrow: '→' },
        { ix: gx + 1, iy: gy, outDx: -1, outDy: 0, arrow: '←' },
        { ix: gx, iy: gy - 1, outDx: 0, outDy: 1, arrow: '↓' },
        { ix: gx, iy: gy + 1, outDx: 0, outDy: -1, arrow: '↑' }
    ];
    for (const c of candidates) {
        if (c.iy >= 0 && c.iy < h && c.ix >= 0 && c.ix < w) {
            const cell = rGrid[c.iy][c.ix];
            if (cell !== '#' && cell !== 'N' && cell !== 'S' && cell !== 'E' && cell !== 'W') {
                return {
                    innerX: c.ix,
                    innerY: c.iy,
                    outDx: c.outDx,
                    outDy: c.outDy,
                    inDx: -c.outDx,
                    inDy: -c.outDy,
                    arrow: c.arrow
                };
            }
        }
    }
    return null;
}

function revealFogAround(roomIdx, cx, cy, radius = 2, st = state) {
    if (!st.levelHasFog || !st.roomsGrid[roomIdx]) return;
    const rGrid = st.roomsGrid[roomIdx];
    const visited = st.roomVisited[roomIdx];
    if (!visited) return;

    for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
            if (Math.abs(dx) + Math.abs(dy) > radius) continue;
            const nx = cx + dx;
            const ny = cy + dy;
            if (ny >= 0 && ny < rGrid.length && nx >= 0 && nx < rGrid[ny].length) {
                visited.add(`${nx},${ny}`);
            }
        }
    }
}

function triggerTrapAt(roomIdx, x, y, st = state) {
    const trapsMap = st.roomTraps[roomIdx];
    if (!trapsMap) return { triggered: false, freshKeys: [], alertKeys: [] };
    const trap = trapsMap.get(`${x},${y}`);
    if (!trap || trap.triggered) return { triggered: false, freshKeys: [], alertKeys: [] };

    trap.triggered = true;
    const rGrid = st.roomsGrid[roomIdx];
    const spawnedSet = st.roomSpawnedWalls[roomIdx];
    const freshSet = st.roomFreshSpawnedWalls[roomIdx];
    const alertSet = st.roomAlertWalls[roomIdx];
    const visitedSet = st.roomVisited[roomIdx];

    const freshKeys = [];
    const alertKeys = [];

    for (const [wx, wy] of trap.walls) {
        if (!rGrid || wy < 0 || wy >= rGrid.length || wx < 0 || wx >= rGrid[wy].length) continue;
        if (rGrid[wy][wx] !== ' ') continue;

        rGrid[wy][wx] = '#';
        const key = `${wx},${wy}`;
        if (spawnedSet) spawnedSet.add(key);
        if (freshSet) {
            freshSet.add(key);
            freshKeys.push(key);
        }

        const outsideImmediateSight = (st.activeRoom !== roomIdx) || (Math.abs(wx - st.player.x) + Math.abs(wy - st.player.y) > 2);
        if (st.levelHasFog && visitedSet && visitedSet.has(key) && outsideImmediateSight && alertSet) {
            alertSet.add(key);
            alertKeys.push(key);
        }
    }

    return { triggered: true, freshKeys, alertKeys };
}

/* =========================================================
   LEVEL LOADER
   ========================================================= */

function loadLevelData(levelEntry, index = 0, st = state) {
    const rawRooms = Array.isArray(levelEntry)
        ? [levelEntry]
        : (Array.isArray(levelEntry.rooms) && levelEntry.rooms.length > 0
            ? levelEntry.rooms
            : [levelEntry.map]);

    const levelNumber = index + 1;
    const boss = isBossLevel(levelNumber);

    st.levelIndex = index;
    st.levelNumber = levelNumber;
    st.isBoss = boss;
    st.levelHasFog = Boolean(!Array.isArray(levelEntry) && levelEntry.fog);
    st.roomsGrid = [];
    st.roomPortals = rawRooms.map(() => new Map());
    st.roomTeleporters = rawRooms.map(() => new Map());
    st.roomTraps = rawRooms.map(() => new Map());
    st.roomSpawnedWalls = rawRooms.map(() => new Set());
    st.roomFreshSpawnedWalls = rawRooms.map(() => new Set());
    st.roomAlertWalls = rawRooms.map(() => new Set());
    st.roomVisited = rawRooms.map(() => new Set());
    st.activeRoom = 0;
    st.player = { x: 0, y: 0 };
    st.plate = Array.isArray(levelEntry) ? null : normalizeCoord(levelEntry.plate, 0);
    st.door = Array.isArray(levelEntry) ? null : normalizeCoord(levelEntry.door, 0);
    st.playerDir = 'down';
    st.pushCount = 0;
    st.lastMove = null;
    st.moveHistory = [];
    st.undosRemaining = boss ? 0 : MAX_UNDOS;

    const asciiTeleports = [];

    for (let r = 0; r < rawRooms.length; r++) {
        const rawData = rawRooms[r];
        let maxWidth = 0;
        rawData.forEach(row => {
            if (row.length > maxWidth) maxWidth = row.length;
        });

        const rGrid = [];
        for (let y = 0; y < rawData.length; y++) {
            const rowArray = [];
            for (let x = 0; x < maxWidth; x++) {
                let char = rawData[y][x] || ' ';
                if (char === '@' || char === '+') {
                    st.activeRoom = r;
                    st.player.x = x;
                    st.player.y = y;
                } else if (char === '_' || char === 'p' || char === 'P') {
                    st.plate = { room: r, x, y };
                    char = ' ';
                } else if (char === 'D' || char === 'd') {
                    st.door = { room: r, x, y };
                    char = ' ';
                } else if (char === 'T' || char === 't') {
                    asciiTeleports.push({ room: r, x, y });
                    char = ' ';
                } else if (char === 'X' || char === 'x') {
                    st.roomTraps[r].set(`${x},${y}`, { x, y, walls: [], triggered: false });
                    char = ' ';
                } else if (char === '%') {
                    st.plate = { room: r, x, y };
                    st.activeRoom = r;
                    st.player.x = x;
                    st.player.y = y;
                    char = '@';
                } else if (char === '&') {
                    st.plate = { room: r, x, y };
                    char = '$';
                } else if (char === 'o') {
                    st.door = { room: r, x, y };
                    st.activeRoom = r;
                    st.player.x = x;
                    st.player.y = y;
                    char = '@';
                } else if (char === '0') {
                    st.door = { room: r, x, y };
                    char = '$';
                } else if (char === 'N' || char === 'S' || char === 'E' || char === 'W') {
                    char = '#';
                }
                rowArray.push(char);
            }
            rGrid.push(rowArray);
        }
        st.roomsGrid.push(rGrid);
    }

    const explicitTraps = (!Array.isArray(levelEntry) && Array.isArray(levelEntry.traps))
        ? levelEntry.traps
        : [];
    for (const tr of explicitTraps) {
        if (!tr || typeof tr.x !== 'number' || typeof tr.y !== 'number') continue;
        const r = typeof tr.room === 'number' ? tr.room : 0;
        if (!st.roomsGrid[r]) continue;
        const walls = Array.isArray(tr.walls)
            ? tr.walls.filter(w => Array.isArray(w) && w.length >= 2).map(w => [w[0], w[1]])
            : [];
        st.roomTraps[r].set(`${tr.x},${tr.y}`, { x: tr.x, y: tr.y, walls, triggered: false });
    }

    if (asciiTeleports.length === 2) {
        const [tpA, tpB] = asciiTeleports;
        st.roomTeleporters[tpA.room].set(`${tpA.x},${tpA.y}`, { room: tpB.room, x: tpB.x, y: tpB.y });
        st.roomTeleporters[tpB.room].set(`${tpB.x},${tpB.y}`, { room: tpA.room, x: tpA.x, y: tpA.y });
    }

    const explicitTeleports = (!Array.isArray(levelEntry) && Array.isArray(levelEntry.teleports))
        ? levelEntry.teleports
        : [];
    for (const tp of explicitTeleports) {
        if (!tp || !tp.a || !tp.b) continue;
        const aRoom = tp.a.room ?? 0;
        const bRoom = tp.b.room ?? 0;
        if (!st.roomsGrid[aRoom] || !st.roomsGrid[bRoom]) continue;
        st.roomTeleporters[aRoom].set(`${tp.a.x},${tp.a.y}`, { room: bRoom, x: tp.b.x, y: tp.b.y });
        st.roomTeleporters[bRoom].set(`${tp.b.x},${tp.b.y}`, { room: aRoom, x: tp.a.x, y: tp.a.y });
    }

    const links = (!Array.isArray(levelEntry) && Array.isArray(levelEntry.links))
        ? levelEntry.links
        : [];

    for (const link of links) {
        if (!link || !link.a || !link.b) continue;
        const aRoom = link.a.room ?? 0;
        const bRoom = link.b.room ?? 0;
        if (!st.roomsGrid[aRoom] || !st.roomsGrid[bRoom]) continue;

        const geomA = resolveGatewayGeometry(st.roomsGrid[aRoom], link.a.x, link.a.y);
        const geomB = resolveGatewayGeometry(st.roomsGrid[bRoom], link.b.x, link.b.y);
        if (!geomA || !geomB) continue;

        st.roomPortals[aRoom].set(`${link.a.x},${link.a.y}`, {
            x: link.a.x,
            y: link.a.y,
            arrow: geomA.arrow,
            outDx: geomA.outDx,
            outDy: geomA.outDy,
            targetRoom: bRoom,
            targetInnerX: geomB.innerX,
            targetInnerY: geomB.innerY,
            targetInDx: geomB.inDx,
            targetInDy: geomB.inDy
        });

        st.roomPortals[bRoom].set(`${link.b.x},${link.b.y}`, {
            x: link.b.x,
            y: link.b.y,
            arrow: geomB.arrow,
            outDx: geomB.outDx,
            outDy: geomB.outDy,
            targetRoom: aRoom,
            targetInnerX: geomA.innerX,
            targetInnerY: geomA.innerY,
            targetInDx: geomA.inDx,
            targetInDy: geomA.inDy
        });
    }

    revealFogAround(st.activeRoom, st.player.x, st.player.y, 2, st);
    return st;
}

/* =========================================================
   MOVEMENT, UNDO & WIN CONDITION
   ========================================================= */

function dirNameFromDelta(dx, dy) {
    if (dy === -1) return 'up';
    if (dy === 1) return 'down';
    if (dx === -1) return 'left';
    return 'right';
}

function recordMoveSnapshot(st = state) {
    if (isBossLevel(st.levelNumber)) return;
    st.moveHistory.push({
        roomsGrid: st.roomsGrid.map(r => r.map(row => [...row])),
        activeRoom: st.activeRoom,
        player: { x: st.player.x, y: st.player.y },
        playerDir: st.playerDir,
        pushCount: st.pushCount,
        roomTraps: st.roomTraps.map(m => new Map(Array.from(m.entries(), ([k, v]) => [k, { ...v }]))),
        roomSpawnedWalls: st.roomSpawnedWalls.map(s => new Set(s)),
        roomVisited: st.roomVisited.map(s => new Set(s))
    });
    if (st.moveHistory.length > MAX_UNDOS) {
        st.moveHistory.shift();
    }
}

function undoState(st = state) {
    if (isBossLevel(st.levelNumber)) return { undone: false, roomChanged: false };
    if (st.undosRemaining <= 0 || st.moveHistory.length === 0) {
        return { undone: false, roomChanged: false };
    }

    const prev = st.moveHistory.pop();
    st.undosRemaining--;

    const roomChanged = st.activeRoom !== prev.activeRoom;
    st.roomsGrid = prev.roomsGrid;
    st.activeRoom = prev.activeRoom;
    st.player = { x: prev.player.x, y: prev.player.y };
    st.playerDir = prev.playerDir;
    st.pushCount = prev.pushCount;
    if (prev.roomTraps) st.roomTraps = prev.roomTraps;
    if (prev.roomSpawnedWalls) st.roomSpawnedWalls = prev.roomSpawnedWalls;
    if (prev.roomVisited) st.roomVisited = prev.roomVisited;
    st.lastMove = null;

    return { undone: true, roomChanged };
}

function checkWinCondition(st = state) {
    let totalBoxes = 0;
    let unplacedBoxes = 0;

    for (let r = 0; r < st.roomsGrid.length; r++) {
        const rGrid = st.roomsGrid[r];
        for (let y = 0; y < rGrid.length; y++) {
            for (let x = 0; x < rGrid[y].length; x++) {
                const cell = rGrid[y][x];
                if (cell === '$') {
                    totalBoxes++;
                    unplacedBoxes++;
                } else if (cell === '*') {
                    totalBoxes++;
                }
            }
        }
    }

    return totalBoxes > 0 && unplacedBoxes === 0;
}

function resolveMoveTransition(dx, dy, st = state) {
    const curGrid = st.roomsGrid[st.activeRoom];
    if (!curGrid) return null;

    const portalsMap = st.roomPortals[st.activeRoom] || new Map();
    const newX = st.player.x + dx;
    const newY = st.player.y + dy;

    if (newY < 0 || newY >= curGrid.length || newX < 0 || newX >= curGrid[newY].length) {
        return null;
    }

    const directPortal = portalsMap.get(`${newX},${newY}`);
    if (directPortal) {
        const dstRoom = directPortal.targetRoom;
        const dstGrid = st.roomsGrid[dstRoom];
        const dstX = directPortal.targetInnerX;
        const dstY = directPortal.targetInnerY;
        const dstCell = dstGrid[dstY][dstX];

        if ((dstCell === ' ' || dstCell === '.') && !isCellBlockedByDoor(dstRoom, dstX, dstY, st)) {
            return {
                px: st.player.x,
                py: st.player.y,
                pDestRoom: dstRoom,
                pDestX: dstX,
                pDestY: dstY,
                pushedBox: false,
                portalUsed: true,
                arrivalDir: dirNameFromDelta(directPortal.targetInDx, directPortal.targetInDy)
            };
        }

        if (dstCell === '$' || dstCell === '*') {
            const beyondX = dstX + directPortal.targetInDx;
            const beyondY = dstY + directPortal.targetInDy;
            if (
                beyondY >= 0 && beyondY < dstGrid.length &&
                beyondX >= 0 && beyondX < dstGrid[beyondY].length
            ) {
                const beyondCell = dstGrid[beyondY][beyondX];
                if ((beyondCell === ' ' || beyondCell === '.') && !isCellBlockedByDoor(dstRoom, beyondX, beyondY, st)) {
                    return {
                        px: st.player.x,
                        py: st.player.y,
                        pDestRoom: dstRoom,
                        pDestX: dstX,
                        pDestY: dstY,
                        pushedBox: true,
                        bSrcRoom: dstRoom,
                        bSrcX: dstX,
                        bSrcY: dstY,
                        bDestRoom: dstRoom,
                        bDestX: beyondX,
                        bDestY: beyondY,
                        portalUsed: true,
                        arrivalDir: dirNameFromDelta(directPortal.targetInDx, directPortal.targetInDy)
                    };
                }
            }
        }
        return null;
    }

    const targetCell = curGrid[newY][newX];
    if (targetCell === '#' || isCellBlockedByDoor(st.activeRoom, newX, newY, st)) {
        return null;
    }

    if (targetCell === ' ' || targetCell === '.') {
        return {
            px: st.player.x,
            py: st.player.y,
            pDestRoom: st.activeRoom,
            pDestX: newX,
            pDestY: newY,
            pushedBox: false,
            portalUsed: false
        };
    }

    if (targetCell === '$' || targetCell === '*') {
        const beyondX = newX + dx;
        const beyondY = newY + dy;

        if (beyondY >= 0 && beyondY < curGrid.length && beyondX >= 0 && beyondX < curGrid[beyondY].length) {
            const boxPortal = portalsMap.get(`${beyondX},${beyondY}`);
            if (boxPortal) {
                const dstRoom = boxPortal.targetRoom;
                const dstGrid = st.roomsGrid[dstRoom];
                const dstX = boxPortal.targetInnerX;
                const dstY = boxPortal.targetInnerY;
                const dstCell = dstGrid[dstY][dstX];

                if ((dstCell === ' ' || dstCell === '.') && !isCellBlockedByDoor(dstRoom, dstX, dstY, st)) {
                    return {
                        px: st.player.x,
                        py: st.player.y,
                        pDestRoom: st.activeRoom,
                        pDestX: newX,
                        pDestY: newY,
                        pushedBox: true,
                        bSrcRoom: st.activeRoom,
                        bSrcX: newX,
                        bSrcY: newY,
                        bDestRoom: dstRoom,
                        bDestX: dstX,
                        bDestY: dstY,
                        portalUsed: true
                    };
                }
                return null;
            }

            const beyondCell = curGrid[beyondY][beyondX];
            if ((beyondCell === ' ' || beyondCell === '.') && !isCellBlockedByDoor(st.activeRoom, beyondX, beyondY, st)) {
                return {
                    px: st.player.x,
                    py: st.player.y,
                    pDestRoom: st.activeRoom,
                    pDestX: newX,
                    pDestY: newY,
                    pushedBox: true,
                    bSrcRoom: st.activeRoom,
                    bSrcX: newX,
                    bSrcY: newY,
                    bDestRoom: st.activeRoom,
                    bDestX: beyondX,
                    bDestY: beyondY,
                    portalUsed: false
                };
            }
        }
    }

    return null;
}

function applyStateTransition(tr, st = state) {
    recordMoveSnapshot(st);

    const wasDoorOpen = isDoorOpen(st);
    const prevRoom = st.activeRoom;
    const srcGrid = st.roomsGrid[prevRoom];

    srcGrid[tr.py][tr.px] = (srcGrid[tr.py][tr.px] === '+') ? '.' : ' ';

    if (tr.pushedBox) {
        st.pushCount++;

        const bSrcGrid = st.roomsGrid[tr.bSrcRoom];
        bSrcGrid[tr.bSrcY][tr.bSrcX] = (bSrcGrid[tr.bSrcY][tr.bSrcX] === '*') ? '.' : ' ';

        const bDestGrid = st.roomsGrid[tr.bDestRoom];
        const beyondWasTarget = (bDestGrid[tr.bDestY][tr.bDestX] === '.');
        bDestGrid[tr.bDestY][tr.bDestX] = beyondWasTarget ? '*' : '$';
    }

    let finalPRoom = tr.pDestRoom;
    let finalPX = tr.pDestX;
    let finalPY = tr.pDestY;
    let teleported = false;

    const tpMap = st.roomTeleporters[tr.pDestRoom];
    if (tpMap) {
        const tpDest = tpMap.get(`${tr.pDestX},${tr.pDestY}`);
        if (tpDest) {
            const tpCell = st.roomsGrid[tpDest.room][tpDest.y][tpDest.x];
            if ((tpCell === ' ' || tpCell === '.') && !isCellBlockedByDoor(tpDest.room, tpDest.x, tpDest.y, st)) {
                finalPRoom = tpDest.room;
                finalPX = tpDest.x;
                finalPY = tpDest.y;
                teleported = true;
            }
        }
    }

    const pDestGrid = st.roomsGrid[finalPRoom];
    const destWasTarget = (pDestGrid[finalPY][finalPX] === '.');
    pDestGrid[finalPY][finalPX] = destWasTarget ? '+' : '@';

    st.activeRoom = finalPRoom;
    st.player.x = finalPX;
    st.player.y = finalPY;
    if (tr.arrivalDir) {
        st.playerDir = tr.arrivalDir;
    }

    revealFogAround(tr.pDestRoom, tr.pDestX, tr.pDestY, 2, st);
    revealFogAround(finalPRoom, finalPX, finalPY, 2, st);

    const trapEvents = [];
    const trap1 = triggerTrapAt(tr.pDestRoom, tr.pDestX, tr.pDestY, st);
    let trapTriggered = trap1.triggered;
    if (trap1.triggered) {
        trapEvents.push({ room: tr.pDestRoom, freshKeys: trap1.freshKeys, alertKeys: trap1.alertKeys });
    }

    if (teleported && (finalPRoom !== tr.pDestRoom || finalPX !== tr.pDestX || finalPY !== tr.pDestY)) {
        const trap2 = triggerTrapAt(finalPRoom, finalPX, finalPY, st);
        if (trap2.triggered) {
            trapTriggered = true;
            trapEvents.push({ room: finalPRoom, freshKeys: trap2.freshKeys, alertKeys: trap2.alertKeys });
        }
    }

    const roomChanged = (prevRoom !== st.activeRoom);
    const nowDoorOpen = isDoorOpen(st);
    const boxLandedOnTarget = tr.pushedBox && (st.roomsGrid[tr.bDestRoom][tr.bDestY][tr.bDestX] === '*');
    const won = checkWinCondition(st);

    let nextLastMove = null;
    if (!roomChanged && !teleported) {
        nextLastMove = {
            room: st.activeRoom,
            dx: finalPX - tr.px,
            dy: finalPY - tr.py,
            playerTo: { x: finalPX, y: finalPY },
            boxTo: tr.pushedBox
                ? { room: tr.bDestRoom, x: tr.bDestX, y: tr.bDestY }
                : null,
            boxLanded: boxLandedOnTarget
        };
    } else if (!roomChanged && teleported && tr.pushedBox) {
        nextLastMove = {
            room: st.activeRoom,
            dx: tr.bDestX - tr.bSrcX,
            dy: tr.bDestY - tr.bSrcY,
            playerTo: null,
            boxTo: { room: tr.bDestRoom, x: tr.bDestX, y: tr.bDestY },
            boxLanded: boxLandedOnTarget
        };
    }

    return {
        moved: true,
        dirChanged: true,
        prevRoom,
        activeRoom: st.activeRoom,
        roomChanged,
        pushedBox: tr.pushedBox,
        boxLandedOnTarget,
        portalUsed: tr.portalUsed,
        teleported,
        teleportEntry: { room: tr.pDestRoom, x: tr.pDestX, y: tr.pDestY },
        teleportExit: { room: finalPRoom, x: finalPX, y: finalPY },
        doorChanged: Boolean(st.door && wasDoorOpen !== nowDoorOpen),
        doorOpened: nowDoorOpen,
        trapTriggered,
        trapEvents,
        nextLastMove,
        won
    };
}

function stepMove(dx, dy, st = state) {
    st.playerDir = dirNameFromDelta(dx, dy);
    const tr = resolveMoveTransition(dx, dy, st);
    if (!tr) {
        return { moved: false, dirChanged: true };
    }
    return applyStateTransition(tr, st);
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        MAX_UNDOS,
        TIMER_FREE_LEVELS,
        TIMER_MIN_SECONDS,
        TIMER_MAX_SECONDS,
        TIMER_STEP_SECONDS,
        TIMER_BASE_SCORE,
        TIMER_SCORE_STEP,
        createEngineState,
        state,
        isBossLevel,
        calculateEarnedStars,
        timeLimitForLevel,
        normalizeCoord,
        isPlatePressed,
        isDoorOpen,
        isCellBlockedByDoor,
        resolveGatewayGeometry,
        revealFogAround,
        triggerTrapAt,
        loadLevelData,
        dirNameFromDelta,
        recordMoveSnapshot,
        undoState,
        checkWinCondition,
        resolveMoveTransition,
        applyStateTransition,
        stepMove
    };
}
