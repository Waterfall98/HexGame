// ===================================
// HEXLANDS - JavaScript Game Engine
// ===================================

// Game Configuration
const CONFIG = {
    hexRadius: 40,
    hexColors: {
        forest: '#228B22',
        mountain: '#696969',
        coal: '#2F4F4F',
        metal: '#708090',
        grass: '#90EE90'
    },
    playerColors: ['#FF4444', '#4444FF', '#44FF44', '#FFFF44', '#FF8844', '#FF44FF', '#44FFFF'],
    resources: {
        WOOD: '🪵',
        STONE: '🪨',
        COAL: '⚫',
        METAL: '⚙️'
    }
};

// Game State
let game = {
    players: [],
    hexes: [],
    currentPlayerIndex: 0,
    phase: 'SETUP', // SETUP, SELECT_START, PLAYING, GAME_OVER
    selectedHex: null,
    canvas: null,
    ctx: null,
    settings: {
        playerCount: 2,
        hexCount: 19,
        winCondition: 10
    },
    lastRenderState: null,
    needsRender: true
};

// ===================================
// HEX GRID MATH
// ===================================

// Axial coordinate system for hex grid
function axialToPixel(q, r) {
    const x = CONFIG.hexRadius * (Math.sqrt(3) * q + Math.sqrt(3)/2 * r);
    const y = CONFIG.hexRadius * (3/2 * r);
    return { x, y };
}

function pixelToAxial(x, y) {
    const q = (Math.sqrt(3)/3 * x - 1/3 * y) / CONFIG.hexRadius;
    const r = (2/3 * y) / CONFIG.hexRadius;
    return axialRound(q, r);
}

function axialRound(q, r) {
    let x = q;
    let z = r;
    let y = -x - z;
    
    let rx = Math.round(x);
    let ry = Math.round(y);
    let rz = Math.round(z);
    
    const xDiff = Math.abs(rx - x);
    const yDiff = Math.abs(ry - y);
    const zDiff = Math.abs(rz - z);
    
    if (xDiff > yDiff && xDiff > zDiff) {
        rx = -ry - rz;
    } else if (yDiff > zDiff) {
        ry = -rx - rz;
    } else {
        rz = -rx - ry;
    }
    
    return { q: rx, r: rz };
}

function getHexNeighbors(q, r) {
    const directions = [
        [1, 0], [0, 1], [-1, 1],
        [-1, 0], [0, -1], [1, -1]
    ];
    
    return directions.map(([dq, dr]) => ({
        q: q + dq,
        r: r + dr
    }));
}

// Check if a hex coordinate exists in the grid
function hexExists(q, r) {
    return game.hexes.some(h => h.q === q && h.r === r);
}

function generateHexGrid(count) {
    const hexes = [];
    hexes.push(createHex(0, 0));
    
    let radius = 1;
    while (hexes.length < count) {
        const ring = getHexRing(radius);
        for (const coord of ring) {
            if (hexes.length < count) {
                hexes.push(createHex(coord.q, coord.r));
            } else {
                break;
            }
        }
        radius++;
    }
    
    return hexes;
}

function getHexRing(radius) {
    const results = [];
    const directions = [
        [1, 0], [0, 1], [-1, 1],
        [-1, 0], [0, -1], [1, -1]
    ];
    
    let q = 0;
    let r = -radius;
    
    for (let i = 0; i < 6; i++) {
        for (let j = 0; j < radius; j++) {
            results.push({ q, r });
            q += directions[i][0];
            r += directions[i][1];
        }
    }
    
    return results;
}

// ===================================
// HEX & PLAYER CREATION
// ===================================

function createHex(q, r) {
    const type = chooseHexType();
    const resources = generateResources(type);
    
    return {
        q,
        r,
        type,
        resources, // Array of 3 resource types
        owner: null,
        playersOnHex: [],
        color: CONFIG.hexColors[type]
    };
}

function chooseHexType() {
    const rand = Math.random() * 100;
    if (rand < 40) return 'forest';
    if (rand < 70) return 'mountain';
    if (rand < 85) return 'coal';
    if (rand < 95) return 'metal';
    return 'grass';
}

// Fixed: Generate resources correctly based on hex type
function generateResources(type) {
    const resourcePool = {
        'forest': ['WOOD', 'WOOD', 'STONE'],
        'mountain': ['STONE', 'STONE', 'COAL'],
        'coal': ['COAL', 'COAL', 'STONE'],
        'metal': ['METAL', 'METAL', 'COAL'],
        'grass': ['WOOD', 'STONE', 'COAL']
    };
    
    const pool = resourcePool[type] || resourcePool['grass'];
    
    // Select 3 random resources from the pool for this hex type
    const resources = [];
    for (let i = 0; i < 3; i++) {
        resources.push(pool[Math.floor(Math.random() * pool.length)]);
    }
    
    return resources;
}

function createPlayer(id, name, color) {
    return {
        id,
        name,
        color,
        resources: {
            WOOD: 1,
            STONE: 1,
            COAL: 1,
            METAL: 1
        },
        militaryCards: 0,
        ownedHexes: [],
        currentHex: null,
        turnsOnCurrentHex: 0,
        lastResourceCollection: 0
    };
}

// ===================================
// GAME INITIALIZATION
// ===================================

function initGame() {
    game.canvas = document.getElementById('gameCanvas');
    game.ctx = game.canvas.getContext('2d');
    
    // Set canvas size
    const container = game.canvas.parentElement;
    game.canvas.width = Math.min(container.clientWidth - 40, 1000);
    game.canvas.height = Math.min(container.clientHeight - 40, 800);
    
    // Setup modal
    document.getElementById('startGameBtn').addEventListener('click', startGame);
    
    // Action buttons
    document.getElementById('collectBtn').addEventListener('click', collectResource);
    document.getElementById('claimBtn').addEventListener('click', claimHex);
    document.getElementById('militaryBtn').addEventListener('click', createMilitaryCard);
    document.getElementById('endTurnBtn').addEventListener('click', endTurn);
    
    // Canvas click
    game.canvas.addEventListener('click', handleCanvasClick);
    game.canvas.addEventListener('mousemove', handleCanvasHover);
}

function startGame() {
    // Get settings
    game.settings.playerCount = parseInt(document.getElementById('playerCount').value);
    game.settings.hexCount = parseInt(document.getElementById('hexCountSelect').value);
    
    // Create players
    game.players = [];
    for (let i = 0; i < game.settings.playerCount; i++) {
        game.players.push(createPlayer(
            i,
            `Player ${i + 1}`,
            CONFIG.playerColors[i]
        ));
    }
    
    // Generate hex grid
    game.hexes = generateHexGrid(game.settings.hexCount);
    
    // Hide setup modal
    document.getElementById('setupModal').style.display = 'none';
    
    // Start game
    game.phase = 'SELECT_START';
    game.currentPlayerIndex = 0;
    
    updateUI();
    game.needsRender = true;
    render();
    
    showMessage('Game Started!', `${game.players[0].name}, click any hex to start!`);
}

// ===================================
// RENDERING
// ===================================

// Fixed: Only render when game state changes
function render() {
    if (!game.needsRender) {
        return;
    }
    
    const ctx = game.ctx;
    const canvas = game.canvas;
    
    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Calculate offset to center grid
    const offsetX = canvas.width / 2;
    const offsetY = canvas.height / 2;
    
    ctx.save();
    ctx.translate(offsetX, offsetY);
    
    // Draw hexes
    game.hexes.forEach(hex => {
        drawHex(ctx, hex);
    });
    
    // Draw player pawns
    game.players.forEach(player => {
        if (player.currentHex) {
            drawPawn(ctx, player);
        }
    });
    
    ctx.restore();
    
    game.needsRender = false;
}

function drawHex(ctx, hex) {
    const pos = axialToPixel(hex.q, hex.r);
    const radius = CONFIG.hexRadius;
    
    ctx.save();
    ctx.translate(pos.x, pos.y);
    
    // Draw hexagon
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
        const angle = Math.PI / 3 * i;
        const x = radius * Math.cos(angle);
        const y = radius * Math.sin(angle);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.closePath();
    
    // Fill color
    ctx.fillStyle = hex.color;
    if (hex === game.selectedHex) {
        ctx.fillStyle = '#FFD700'; // Gold for selected
    }
    ctx.fill();
    
    // Stroke
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.stroke();
    
    // Draw owner building
    if (hex.owner !== null) {
        const player = game.players[hex.owner];
        ctx.fillStyle = player.color;
        ctx.fillRect(-10, -10, 20, 20);
        ctx.strokeStyle = '#000';
        ctx.strokeRect(-10, -10, 20, 20);
    }
    
    // Draw resource icons
    ctx.font = '16px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    
    hex.resources.forEach((res, i) => {
        const icon = CONFIG.resources[res];
        const yOffset = -radius + 15 + (i * 15);
        ctx.fillText(icon, 0, yOffset);
    });
    
    // Draw coordinate (for debugging)
    ctx.font = '10px Arial';
    ctx.fillStyle = '#fff';
    ctx.fillText(`${hex.q},${hex.r}`, 0, radius - 10);
    
    ctx.restore();
}

function drawPawn(ctx, player) {
    const hex = game.hexes.find(h => h.q === player.currentHex.q && h.r === player.currentHex.r);
    if (!hex) return;
    
    const pos = axialToPixel(hex.q, hex.r);
    
    // Calculate offset based on number of players on hex
    const playersOnHex = hex.playersOnHex;
    const index = playersOnHex.indexOf(player.id);
    const offsetAngle = (index * Math.PI * 2) / Math.max(playersOnHex.length, 1);
    const offsetDist = 15;
    
    ctx.save();
    ctx.translate(
        pos.x + Math.cos(offsetAngle) * offsetDist,
        pos.y + Math.sin(offsetAngle) * offsetDist
    );
    
    // Draw pawn as circle
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fillStyle = player.color;
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.stroke();
    
    ctx.restore();
}

// ===================================
// INPUT HANDLING
// ===================================

// Fixed: Better mouse click detection accounting for scroll and canvas position
function handleCanvasClick(e) {
    const hex = getHexAtMouse(e);
    if (!hex) return;
    
    const player = getCurrentPlayer();
    
    if (game.phase === 'SELECT_START') {
        // Select starting hex
        if (hex.playersOnHex.length >= 3) {
            showMessage('Hex Full!', 'Max 3 players per hex. Choose another.');
            return;
        }
        
        player.currentHex = { q: hex.q, r: hex.r };
        hex.playersOnHex.push(player.id);
        
        // Move to next player
        game.currentPlayerIndex++;
        if (game.currentPlayerIndex >= game.players.length) {
            game.currentPlayerIndex = 0;
            game.phase = 'PLAYING';
            showMessage('Game On!', `${getCurrentPlayer().name}'s turn!`);
        } else {
            showMessage('Next Player', `${getCurrentPlayer().name}, choose your starting hex!`);
        }
        
        game.needsRender = true;
        updateUI();
        render();
    }
    else if (game.phase === 'PLAYING') {
        // Move to hex
        if (!player.currentHex) return;
        
        // Check if same hex (staying idle)
        if (hex.q === player.currentHex.q && hex.r === player.currentHex.r) {
            if (player.turnsOnCurrentHex >= 3) {
                showMessage('Must Move!', 'You\'ve been idle for 3 turns. Move to adjacent hex!');
                return;
            }
            player.turnsOnCurrentHex++;
        } else {
            // Fixed: Check if adjacent with boundary validation
            const neighbors = getHexNeighbors(player.currentHex.q, player.currentHex.r);
            const isAdjacent = neighbors.some(n => 
                hexExists(n.q, n.r) && n.q === hex.q && n.r === hex.r
            );
            
            if (!isAdjacent) {
                showMessage('Invalid Move', 'Can only move to adjacent hexes!');
                return;
            }
            
            // Check if hex is full
            if (hex.playersOnHex.length >= 3) {
                showMessage('Hex Full!', 'Max 3 players per hex!');
                return;
            }
            
            // Move player
            const oldHex = game.hexes.find(h => h.q === player.currentHex.q && h.r === player.currentHex.r);
            if (oldHex) {
                oldHex.playersOnHex = oldHex.playersOnHex.filter(id => id !== player.id);
            }
            
            player.currentHex = { q: hex.q, r: hex.r };
            hex.playersOnHex.push(player.id);
            player.turnsOnCurrentHex = 0;
        }
        
        game.selectedHex = hex;
        game.needsRender = true;
        updateUI();
        render();
    }
}

function handleCanvasHover(e) {
    const hex = getHexAtMouse(e);
    
    const hexInfo = document.getElementById('hexInfo');
    if (hex) {
        // Show hex info
        hexInfo.style.display = 'block';
        hexInfo.style.left = e.pageX + 10 + 'px';
        hexInfo.style.top = e.pageY + 10 + 'px';
        
        let html = '<div>';
        html += `<strong>Resources:</strong> ${hex.resources.map(r => CONFIG.resources[r]).join(' ')}`;
        if (hex.owner !== null) {
            html += `<br><strong>Owner:</strong> ${game.players[hex.owner].name}`;
        }
        if (hex.playersOnHex.length > 0) {
            html += `<br><strong>Players here:</strong> ${hex.playersOnHex.length}/3`;
        }
        html += '</div>';
        
        document.getElementById('hexResources').innerHTML = html;
    } else {
        hexInfo.style.display = 'none';
    }
}

// Fixed: Better mouse coordinate calculation
function getHexAtMouse(e) {
    const rect = game.canvas.getBoundingClientRect();
    const scrollX = window.scrollX || document.documentElement.scrollLeft;
    const scrollY = window.scrollY || document.documentElement.scrollTop;
    
    const canvasX = rect.left + scrollX;
    const canvasY = rect.top + scrollY;
    
    const x = e.clientX + scrollX - canvasX - game.canvas.width / 2;
    const y = e.clientY + scrollY - canvasY - game.canvas.height / 2;
    
    const axial = pixelToAxial(x, y);
    return game.hexes.find(h => h.q === axial.q && h.r === axial.r);
}

// ===================================
// GAME ACTIONS
// ===================================

function collectResource() {
    const player = getCurrentPlayer();
    if (!player.currentHex) return;
    
    const hex = game.hexes.find(h => h.q === player.currentHex.q && h.r === player.currentHex.r);
    if (!hex) return;
    
    // Check if hex is owned by another player
    if (hex.owner !== null && hex.owner !== player.id) {
        showMessage('Not Allowed', 'This hex belongs to another player!');
        return;
    }
    
    // Random resource from hex
    const resource = hex.resources[Math.floor(Math.random() * hex.resources.length)];
    player.resources[resource]++;
    
    showMessage('Collected!', `Got ${CONFIG.resources[resource]} ${resource}`);
    game.needsRender = true;
    updateUI();
}

function claimHex() {
    const player = getCurrentPlayer();
    if (!player.currentHex) return;
    
    const hex = game.hexes.find(h => h.q === player.currentHex.q && h.r === player.currentHex.r);
    if (!hex) return;
    
    // Check if already claimed
    if (hex.owner !== null) {
        showMessage('Already Claimed!', 'This hex belongs to someone!');
        return;
    }
    
    // Check resources
    if (player.resources.WOOD < 2 || player.resources.STONE < 1 || player.resources.COAL < 1) {
        showMessage('Not Enough Resources!', 'Need: 2🪵 1🪨 1⚫');
        return;
    }
    
    // Spend resources
    player.resources.WOOD -= 2;
    player.resources.STONE -= 1;
    player.resources.COAL -= 1;
    
    // Claim hex
    hex.owner = player.id;
    player.ownedHexes.push(hex);
    
    // Check win condition
    if (player.ownedHexes.length >= game.settings.winCondition) {
        game.phase = 'GAME_OVER';
        showMessage('🎉 WINNER! 🎉', `${player.name} wins with ${player.ownedHexes.length} hexes!`);
    } else {
        showMessage('Hex Claimed!', `You now own ${player.ownedHexes.length} hexes!`);
    }
    
    game.needsRender = true;
    updateUI();
    render();
}

function createMilitaryCard() {
    const player = getCurrentPlayer();
    
    if (player.resources.COAL < 1 || player.resources.METAL < 1) {
        showMessage('Not Enough Resources!', 'Need: 1⚫ 1⚙️');
        return;
    }
    
    player.resources.COAL -= 1;
    player.resources.METAL -= 1;
    player.militaryCards++;
    
    showMessage('Military Card Created!', `You now have ${player.militaryCards} military cards!`);
    game.needsRender = true;
    updateUI();
}

function endTurn() {
    const player = getCurrentPlayer();
    
    // Fixed: Auto-collect from owned hexes with visual feedback
    let collectedCount = 0;
    player.ownedHexes.forEach(hex => {
        const resource = hex.resources[Math.floor(Math.random() * hex.resources.length)];
        player.resources[resource]++;
        collectedCount++;
    });
    
    // Next player
    game.currentPlayerIndex = (game.currentPlayerIndex + 1) % game.players.length;
    
    game.needsRender = true;
    updateUI();
    render();
    
    const nextPlayer = getCurrentPlayer();
    const message = collectedCount > 0 
        ? `Auto-collected from ${collectedCount} hex(es)!\n${nextPlayer.name}'s turn!`
        : `${nextPlayer.name}'s turn!`;
    
    showMessage('Next Turn', message);
}

// ===================================
// UI UPDATES
// ===================================

function updateUI() {
    const player = getCurrentPlayer();
    
    // Update player cards
    updatePlayerCards();
    
    // Update current player info
    document.getElementById('currentPlayerName').textContent = player.name;
    document.getElementById('currentPlayerName').style.color = player.color;
    document.getElementById('wood').textContent = player.resources.WOOD;
    document.getElementById('stone').textContent = player.resources.STONE;
    document.getElementById('coal').textContent = player.resources.COAL;
    document.getElementById('metal').textContent = player.resources.METAL;
    document.getElementById('military').textContent = player.militaryCards;
    
    // Update hex count
    document.getElementById('hexCount').textContent = player.ownedHexes.length;
    
    // Update owned hexes list
    const ownedList = document.getElementById('ownedHexList');
    ownedList.innerHTML = player.ownedHexes.map((hex, i) => 
        `<div class="owned-hex-item">Hex ${i + 1}: ${hex.resources.map(r => CONFIG.resources[r]).join('')}</div>`
    ).join('');
    
    // Update button states
    document.getElementById('claimBtn').disabled = 
        player.resources.WOOD < 2 || player.resources.STONE < 1 || player.resources.COAL < 1;
    
    document.getElementById('militaryBtn').disabled = 
        player.resources.COAL < 1 || player.resources.METAL < 1;
}

function updatePlayerCards() {
    const container = document.getElementById('playerCards');
    container.innerHTML = game.players.map((p, i) => `
        <div class="player-card ${i === game.currentPlayerIndex ? 'active' : ''}" style="border-left-color: ${p.color}">
            <div class="player-name" style="color: ${p.color}">${p.name}</div>
            <div class="player-hexes">Hexes: ${p.ownedHexes.length}/${game.settings.winCondition}</div>
        </div>
    `).join('');
}

function showMessage(title, text) {
    document.getElementById('messageTitle').textContent = title;
    document.getElementById('messageText').textContent = text;
    document.getElementById('messageOverlay').style.display = 'flex';
    
    document.getElementById('messageBtn').onclick = () => {
        document.getElementById('messageOverlay').style.display = 'none';
    };
    
    // Auto-hide after 3 seconds
    setTimeout(() => {
        document.getElementById('messageOverlay').style.display = 'none';
    }, 3000);
}

// ===================================
// HELPERS
// ===================================

function getCurrentPlayer() {
    return game.players[game.currentPlayerIndex];
}

// ===================================
// START THE GAME
// ===================================

window.addEventListener('load', initGame);