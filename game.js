// Level data
const sceneLevel = {
	width: 960,
	height: 540,
	walkable: { x: 28, y: 80, width: 904, height: 432 },
	stalls: [
		{ x: 102, y: 178, width: 184, height: 142, name: "THE CURIOSITY CART", color: "#a45f43", canopy: "#c98b62" },
		{ x: 388, y: 144, width: 184, height: 176, name: "OLD MAPS & CHARTS", color: "#52644d", canopy: "#829071" },
		{ x: 674, y: 178, width: 184, height: 142, name: "THE GLASS HOUSE", color: "#547986", canopy: "#8eabb0" },
	],
	obstacles: [
		{ x: 102, y: 178, width: 184, height: 142 },
		{ x: 388, y: 144, width: 184, height: 176 },
		{ x: 674, y: 178, width: 184, height: 142 },
	],
	lamps: [118, 350, 610, 842],
};

// Market state
const artifacts = [
	{ id: "sun-coin", name: "Sun-Cast Coin", kind: "CURRENCY · ANCIENT", icon: "◉", price: 18, stock: 0, tint: "gold" },
	{ id: "glassbird", name: "Glassbird", kind: "FIGURINE · FRAGILE", icon: "♢", price: 34, stock: 0, tint: "blue" },
	{ id: "brass-compass", name: "Brass Compass", kind: "INSTRUMENT · NORTH", icon: "⊕", price: 27, stock: 0, tint: "green" },
	{ id: "inkstone", name: "River Inkstone", kind: "TOOL · HAND-CUT", icon: "▰", price: 22, stock: 0, tint: "ink" },
	{ id: "moon-vial", name: "Moonwater Vial", kind: "RELIC · SEALED", icon: "♜", price: 41, stock: 0, tint: "rose" },
];

const state = {
	day: 1,
	cash: 120,
	artifacts,
};

const marketList = document.querySelector("#market-list");
const cashValue = document.querySelector("#cash-value");
const dayLabel = document.querySelector("#day-label");
const statusMessage = document.querySelector("#status-message");
const sceneCanvas = document.querySelector("#game-scene");
const sceneContext = sceneCanvas.getContext("2d");
const sceneInput = {
	keys: new Set(),
	target: null,
};
const player = {
	x: sceneLevel.width / 2,
	y: 416,
	radius: 12,
	speed: 210,
};
let sceneScale = 1;
let frameTime = 0;
let sceneClock = 0;

// Market UI
function renderMarketUI() {
	cashValue.textContent = state.cash;
	dayLabel.textContent = `DAY ${String(state.day).padStart(2, "0")}`;

	marketList.innerHTML = state.artifacts.map((artifact) => `
		<article class="market-row" role="row" aria-label="${artifact.name}, ${artifact.price} coins">
			<div class="artifact-cell" role="cell">
				<span class="artifact-icon ${artifact.tint}" aria-hidden="true">${artifact.icon}</span>
				<span class="artifact-copy"><strong>${artifact.name}</strong><small>${artifact.kind}</small></span>
			</div>
			<div class="price-cell" role="cell"><strong>${artifact.price}</strong><span> ◈</span></div>
			<div class="stock-cell" role="cell">${artifact.stock} <span>held</span></div>
			<div class="trade-cell" role="cell">
				<button class="trade-button buy-button" type="button" data-action="buy" data-id="${artifact.id}" ${state.cash < artifact.price ? "disabled" : ""} aria-label="Buy ${artifact.name} for ${artifact.price} coins">Buy</button>
				<button class="trade-button sell-button" type="button" data-action="sell" data-id="${artifact.id}" ${artifact.stock === 0 ? "disabled" : ""} aria-label="Sell ${artifact.name} for ${artifact.price} coins">Sell</button>
			</div>
		</article>
	`).join("");
}

function trade(action, artifactId) {
	const artifact = state.artifacts.find((item) => item.id === artifactId);
	if (!artifact) return;

	if (action === "buy" && state.cash >= artifact.price) {
		state.cash -= artifact.price;
		artifact.stock += 1;
		statusMessage.textContent = `Picked up a ${artifact.name.toLowerCase()}. Keep an eye on its value.`;
	} else if (action === "sell" && artifact.stock > 0) {
		state.cash += artifact.price;
		artifact.stock -= 1;
		statusMessage.textContent = `Sold a ${artifact.name.toLowerCase()} for ${artifact.price} coins.`;
	}

	renderMarketUI();
}

marketList.addEventListener("click", (event) => {
	const button = event.target.closest("button[data-action]");
	if (button && !button.disabled) trade(button.dataset.action, button.dataset.id);
});

document.querySelector("#next-day").addEventListener("click", () => {
	state.day += 1;
	state.artifacts.forEach((artifact) => {
		const change = Math.round((Math.random() * 0.3 - 0.12) * artifact.price);
		artifact.price = Math.max(5, artifact.price + change);
	});
	statusMessage.textContent = `Day ${state.day}: fresh prices are in. What catches your eye?`;
	renderMarketUI();
});

// Scene input
function scenePointFromEvent(event) {
	const bounds = sceneCanvas.getBoundingClientRect();
	return {
		x: (event.clientX - bounds.left) * sceneLevel.width / bounds.width,
		y: (event.clientY - bounds.top) * sceneLevel.height / bounds.height,
	};
}

sceneCanvas.addEventListener("pointerdown", (event) => {
	sceneCanvas.focus();
	sceneInput.target = scenePointFromEvent(event);
	if (event.pointerType === "touch") event.preventDefault();
});

sceneCanvas.addEventListener("keydown", (event) => {
	const key = event.key.toLowerCase();
	if (["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d"].includes(key)) {
		event.preventDefault();
		sceneInput.keys.add(key);
		sceneInput.target = null;
	}
});

window.addEventListener("keyup", (event) => {
	sceneInput.keys.delete(event.key.toLowerCase());
});

sceneCanvas.addEventListener("blur", () => sceneInput.keys.clear());

// Collision
function circleHitsRectangle(x, y, radius, rectangle) {
	const nearestX = Math.max(rectangle.x, Math.min(x, rectangle.x + rectangle.width));
	const nearestY = Math.max(rectangle.y, Math.min(y, rectangle.y + rectangle.height));
	const deltaX = x - nearestX;
	const deltaY = y - nearestY;
	return deltaX * deltaX + deltaY * deltaY < radius * radius;
}

function canMoveTo(x, y) {
	const bounds = sceneLevel.walkable;
	const insideBounds = x - player.radius >= bounds.x
		&& x + player.radius <= bounds.x + bounds.width
		&& y - player.radius >= bounds.y
		&& y + player.radius <= bounds.y + bounds.height;
	return insideBounds && !sceneLevel.obstacles.some((obstacle) => circleHitsRectangle(x, y, player.radius, obstacle));
}

// Scene update
function updateScene(deltaTime) {
	sceneClock += deltaTime;
	let moveX = 0;
	let moveY = 0;
	const keys = sceneInput.keys;
	if (keys.has("arrowleft") || keys.has("a")) moveX -= 1;
	if (keys.has("arrowright") || keys.has("d")) moveX += 1;
	if (keys.has("arrowup") || keys.has("w")) moveY -= 1;
	if (keys.has("arrowdown") || keys.has("s")) moveY += 1;

	if (moveX === 0 && moveY === 0 && sceneInput.target) {
		const deltaX = sceneInput.target.x - player.x;
		const deltaY = sceneInput.target.y - player.y;
		const distance = Math.hypot(deltaX, deltaY);
		if (distance > 4) {
			moveX = deltaX / distance;
			moveY = deltaY / distance;
		} else {
			sceneInput.target = null;
		}
	}

	const magnitude = Math.hypot(moveX, moveY);
	if (magnitude === 0) return;
	moveX = moveX / magnitude * player.speed * deltaTime;
	moveY = moveY / magnitude * player.speed * deltaTime;
	if (canMoveTo(player.x + moveX, player.y)) player.x += moveX;
	if (canMoveTo(player.x, player.y + moveY)) player.y += moveY;
}

// Scene drawing
function drawSceneBackground(context) {
	context.fillStyle = "#d8d0b9";
	context.fillRect(0, 0, sceneLevel.width, sceneLevel.height);
	context.fillStyle = "#7b816d";
	context.fillRect(0, 0, sceneLevel.width, 82);
	context.fillStyle = "#64715e";
	context.fillRect(0, 75, sceneLevel.width, 12);

	context.fillStyle = "#c1b89f";
	context.fillRect(28, 87, 904, 425);
	context.fillStyle = "#d3c8ac";
	context.fillRect(28, 352, 904, 145);
	context.strokeStyle = "#b3a78d";
	context.lineWidth = 2;
	for (let x = 55; x < 930; x += 74) {
		context.beginPath();
		context.moveTo(x, 355);
		context.lineTo(x, 495);
		context.stroke();
	}
	context.beginPath();
	context.moveTo(32, 424);
	context.lineTo(928, 424);
	context.stroke();

	context.fillStyle = "#e4d7b8";
	context.fillRect(30, 87, 900, 12);
	context.fillStyle = "#52644d";
	context.font = "500 13px 'DM Mono', monospace";
	context.textAlign = "left";
	context.fillText("OLD QUARTER", 49, 56);
	context.textAlign = "right";
	context.fillText("MARKET LANE  /  OPEN", 910, 56);
	context.textAlign = "left";
}

function drawStalls(context) {
	for (const stall of sceneLevel.stalls) {
		context.fillStyle = "#292b2830";
		context.fillRect(stall.x + 8, stall.y + 10, stall.width, stall.height);
		context.fillStyle = stall.color;
		context.fillRect(stall.x, stall.y + 31, stall.width, stall.height - 31);
		context.fillStyle = stall.canopy;
		context.fillRect(stall.x - 5, stall.y, stall.width + 10, 48);
		context.fillStyle = "#f2eee5";
		for (let stripe = 0; stripe < 5; stripe += 1) {
			context.fillRect(stall.x + 18 + stripe * 34, stall.y + 5, 16, 40);
		}
		context.fillStyle = "#292b28";
		context.font = "500 10px 'DM Mono', monospace";
		context.textAlign = "center";
		context.fillText(stall.name, stall.x + stall.width / 2, stall.y + 72);
		context.fillStyle = "#f2eee5a8";
		context.fillRect(stall.x + 27, stall.y + 87, stall.width - 54, 2);
		context.fillStyle = "#f2eee5";
		context.beginPath();
		context.arc(stall.x + stall.width / 2, stall.y + 111, 13, 0, Math.PI * 2);
		context.fill();
	}
	context.textAlign = "left";
}

function drawMarketDetails(context) {
	for (const lampX of sceneLevel.lamps) {
		const glow = 0.1 + (Math.sin(sceneClock * 2 + lampX) + 1) * 0.025;
		context.fillStyle = `rgba(246, 210, 135, ${glow})`;
		context.beginPath();
		context.arc(lampX, 119, 31, 0, Math.PI * 2);
		context.fill();
		context.fillStyle = "#3e493e";
		context.fillRect(lampX - 2, 94, 4, 17);
		context.fillStyle = "#d6b66e";
		context.fillRect(lampX - 7, 107, 14, 17);
	}

	context.fillStyle = "#8e7555";
	for (const pebble of [[76, 385], [315, 466], [626, 384], [893, 460], [338, 336], [628, 338]]) {
		context.beginPath();
		context.ellipse(pebble[0], pebble[1], 4, 2, 0.3, 0, Math.PI * 2);
		context.fill();
	}
}

function drawPlayer(context) {
	const bob = Math.sin(sceneClock * 9) * 1.4;
	context.fillStyle = "#292b2830";
	context.beginPath();
	context.ellipse(player.x, player.y + 12, 14, 6, 0, 0, Math.PI * 2);
	context.fill();
	context.fillStyle = "#35473a";
	context.fillRect(player.x - 9, player.y - 2 + bob, 18, 19);
	context.fillStyle = "#d7ad82";
	context.beginPath();
	context.arc(player.x, player.y - 8 + bob, 8, 0, Math.PI * 2);
	context.fill();
	context.fillStyle = "#76543f";
	context.fillRect(player.x - 9, player.y - 16 + bob, 18, 5);
}

function drawSceneUI(context) {
	context.fillStyle = "#292b28d9";
	context.fillRect(28, 461, 222, 42);
	context.fillStyle = "#f2eee5";
	context.font = "500 11px 'DM Mono', monospace";
	context.textAlign = "left";
	context.fillText("MARKET WALKER", 42, 479);
	context.fillStyle = "#d8cdb5";
	context.font = "11px 'DM Sans', sans-serif";
	context.fillText("Find a stall worth remembering", 42, 494);
}

function drawScene() {
	const pixelRatio = window.devicePixelRatio || 1;
	const bounds = sceneCanvas.getBoundingClientRect();
	const backingWidth = Math.max(1, Math.round(bounds.width * pixelRatio));
	const backingHeight = Math.max(1, Math.round(bounds.height * pixelRatio));
	if (sceneCanvas.width !== backingWidth || sceneCanvas.height !== backingHeight) {
		sceneCanvas.width = backingWidth;
		sceneCanvas.height = backingHeight;
	}
	sceneScale = Math.min(bounds.width / sceneLevel.width, bounds.height / sceneLevel.height);
	const offsetX = (bounds.width - sceneLevel.width * sceneScale) / 2;
	const offsetY = (bounds.height - sceneLevel.height * sceneScale) / 2;
	sceneContext.setTransform(pixelRatio * sceneScale, 0, 0, pixelRatio * sceneScale, pixelRatio * offsetX, pixelRatio * offsetY);
	sceneContext.clearRect(0, 0, sceneLevel.width, sceneLevel.height);
	drawSceneBackground(sceneContext);
	drawMarketDetails(sceneContext);
	drawStalls(sceneContext);
	drawPlayer(sceneContext);
	drawSceneUI(sceneContext);
}

// Animation loop
function frame(timestamp) {
	const deltaTime = frameTime === 0 ? 0 : Math.min((timestamp - frameTime) / 1000, 0.05);
	frameTime = timestamp;
	updateScene(deltaTime);
	drawScene();
	window.requestAnimationFrame(frame);
}

renderMarketUI();
window.requestAnimationFrame(frame);
