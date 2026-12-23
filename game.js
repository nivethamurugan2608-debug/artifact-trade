const TUTORIAL_STEPS = [
	{ title: "Move around safely", instruction: "Use WASD, arrow keys, the touch pad, or click a spot in the scene. Take a few steps to begin." },
	{ title: "Try a solid edge", instruction: "Walk into a stall or solid prop. It will stop you safely; nothing can hurt you here." },
	{ title: "Collect two finds", instruction: "Walk over one Sun-Cast Coin and one Glassbird. Both must be collected from the floor." },
	{ title: "Check your satchel", instruction: "Open Satchel above and confirm you have at least 1 Sun-Cast Coin and 1 Glassbird. The recipe uses exactly one of each." },
	{ title: "Trade with the keeper", instruction: "Walk into the Curio Keeper's marked range, then press E, Talk, or Trade. The route stays closed until both recipe quantities are ready." },
];

const PRACTICE_SAVE_KEY = "relic-exchange.practice.v1";
const CHALLENGE_SAVE_KEY = "relic-exchange.challenge.v1";
const CHALLENGE_LEVEL_INDICES = [0, 1, 2, 3];
const CHALLENGE_SECONDS = 60;

function createGameState() {
	return {
		day: 1,
		cash: 120,
		regionIndex: 0,
		recipeComplete: false,
		gameComplete: false,
		exited: false,
		collectedPickupsByRegion: {},
		tutorial: { step: 0, moved: false, collisionTried: false, collectedIds: new Set(), satchelChecked: false, complete: false },
		challenge: null,
		artifacts: window.GAME_ARTIFACTS.map((artifact) => ({ ...artifact, stock: 0 })),
	};
}

function loadPracticeState() {
	const freshState = createGameState();
	try {
		const saved = JSON.parse(localStorage.getItem(PRACTICE_SAVE_KEY) || "null");
		if (!saved || typeof saved !== "object") return freshState;
		freshState.day = Number.isInteger(saved.day) && saved.day > 0 ? saved.day : 1;
		freshState.cash = Number.isFinite(saved.cash) && saved.cash >= 0 ? saved.cash : freshState.cash;
		freshState.regionIndex = Number.isInteger(saved.regionIndex)
			? Math.max(0, Math.min(saved.regionIndex, window.GAME_LEVELS.length - 1))
			: 0;
		freshState.recipeComplete = Boolean(saved.recipeComplete);
		freshState.gameComplete = Boolean(saved.gameComplete);
		freshState.exited = Boolean(saved.exited);
		const savedPickups = saved.collectedPickupsByRegion && typeof saved.collectedPickupsByRegion === "object"
			? saved.collectedPickupsByRegion
			: {};
		freshState.collectedPickupsByRegion = Object.fromEntries(window.GAME_LEVELS
			.filter((level) => Array.isArray(savedPickups[level.id]))
			.map((level) => [level.id, savedPickups[level.id]
				.filter((key) => typeof key === "string" && level.pickups.some((_, index) => key === `${level.id}:${index}`))]));
		freshState.artifacts.forEach((artifact) => {
			const savedArtifact = (Array.isArray(saved.artifacts) ? saved.artifacts : []).find((item) => item.id === artifact.id);
			if (Number.isInteger(savedArtifact?.stock) && savedArtifact.stock >= 0) artifact.stock = savedArtifact.stock;
			if (Number.isFinite(savedArtifact?.price) && savedArtifact.price > 0) artifact.price = savedArtifact.price;
		});
		if (saved.tutorial && typeof saved.tutorial === "object") {
			freshState.tutorial = {
				step: Number.isInteger(saved.tutorial.step) ? Math.max(0, Math.min(saved.tutorial.step, TUTORIAL_STEPS.length)) : 0,
				moved: Boolean(saved.tutorial.moved),
				collisionTried: Boolean(saved.tutorial.collisionTried),
				collectedIds: new Set(Array.isArray(saved.tutorial.collectedIds) ? saved.tutorial.collectedIds : []),
				satchelChecked: Boolean(saved.tutorial.satchelChecked),
				complete: Boolean(saved.tutorial.complete),
			};
		}
	} catch {
		return freshState;
	}
	return freshState;
}

function loadChallengeRecord() {
	try {
		const record = JSON.parse(localStorage.getItem(CHALLENGE_SAVE_KEY) || "null");
		return {
			attempts: Number.isSafeInteger(record?.attempts) ? Math.max(0, record.attempts) : 0,
			bestSeconds: Number.isFinite(record?.bestSeconds) && record.bestSeconds >= 1 && record.bestSeconds <= CHALLENGE_SECONDS
				? record.bestSeconds
				: null,
			completedRuns: Number.isSafeInteger(record?.completedRuns) ? Math.max(0, record.completedRuns) : 0,
			abandonedRuns: Number.isSafeInteger(record?.abandonedRuns) ? Math.max(0, record.abandonedRuns) : 0,
		};
	} catch {
		return { attempts: 0, bestSeconds: null, completedRuns: 0, abandonedRuns: 0 };
	}
}

let practiceState = loadPracticeState();
let challengeState = null;
let state = practiceState;
let activeMode = "practice";
let challengeRecord = loadChallengeRecord();

let sceneLevel = null;
const marketList = document.querySelector("#market-list");
const cashValue = document.querySelector("#cash-value");
const dayLabel = document.querySelector("#day-label");
const statusMessage = document.querySelector("#status-message");
const marketTitle = document.querySelector("#market-title");
const regionCaption = document.querySelector("#region-caption");
const regionLabel = document.querySelector("#region-label");
const sceneTitle = document.querySelector("#scene-title");
const recipeName = document.querySelector("#recipe-name");
const recipeTarget = document.querySelector("#recipe-target");
const recipeIngredients = document.querySelector("#recipe-ingredients");
const tradeRecipeButton = document.querySelector("#trade-recipe");
const advanceRegionButton = document.querySelector("#advance-region");
const satchelToggle = document.querySelector("#satchel-toggle");
const satchelPanel = document.querySelector("#satchel-panel");
const satchelCount = document.querySelector("#satchel-count");
const satchelItems = document.querySelector("#satchel-items");
const tutorialPanel = document.querySelector("#tutorial-panel");
const tutorialStepLabel = document.querySelector("#tutorial-step-label");
const tutorialTitle = document.querySelector("#tutorial-title");
const tutorialInstruction = document.querySelector("#tutorial-instruction");
const practiceModeButton = document.querySelector("#practice-mode");
const challengeModeButton = document.querySelector("#challenge-mode");
const modeStatus = document.querySelector("#mode-status");
const challengeClock = document.querySelector("#challenge-clock");
const restartChallengeButton = document.querySelector("#restart-challenge");
const challengePanel = document.querySelector("#challenge-panel");
const challengeKicker = document.querySelector("#challenge-kicker");
const challengeTitle = document.querySelector("#challenge-title");
const challengeMessage = document.querySelector("#challenge-message");
const challengeProgress = document.querySelector("#challenge-progress");
const completionPanel = document.querySelector("#completion-panel");
const completionTitle = document.querySelector("#completion-title");
const completionMessage = document.querySelector("#completion-message");
const nextDayButton = document.querySelector("#next-day");
const sceneCanvas = document.querySelector("#game-scene");
const sceneContext = sceneCanvas.getContext("2d");
const touchControls = document.querySelector(".touch-controls");
const touchTalkButton = document.querySelector("[data-interact]");
const traderPrompt = document.querySelector("#trader-prompt");
const sceneInput = {
	keys: new Set(),
	target: null,
};
const player = {
	x: 480,
	y: 416,
	radius: 14,
	speed: 210,
	facingX: 0,
	facingY: 1,
	moving: false,
};
let nearbyTrader = null;
let frameTime = 0;
let sceneClock = 0;
const reducedMotionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

function saveChallengeRecord() {
	try {
		localStorage.setItem(CHALLENGE_SAVE_KEY, JSON.stringify(challengeRecord));
	} catch {
		modeStatus.textContent = "Challenge record could not be saved on this device.";
	}
}

function savePracticeProgress() {
	if (activeMode !== "practice") return;
	if (sceneLevel && sceneLevel.id === window.GAME_LEVELS[state.regionIndex]?.id) {
		state.collectedPickupsByRegion[sceneLevel.id] = sceneLevel.pickups.filter((pickup) => pickup.collected).map((pickup) => pickup.key);
	}
	try {
		localStorage.setItem(PRACTICE_SAVE_KEY, JSON.stringify({
			day: state.day,
			cash: state.cash,
			regionIndex: state.regionIndex,
			recipeComplete: state.recipeComplete,
			gameComplete: state.gameComplete,
			exited: state.exited,
			collectedPickupsByRegion: state.collectedPickupsByRegion,
			artifacts: state.artifacts.map(({ id, stock, price }) => ({ id, stock, price })),
			tutorial: { ...state.tutorial, collectedIds: [...state.tutorial.collectedIds] },
		}));
		modeStatus.textContent = "Practice · untimed · saved on this device";
	} catch {
		modeStatus.textContent = "Practice is untimed; local saving is unavailable in this browser.";
	}
}

function isChallengeLocked() {
	return activeMode === "challenge" && (!state.challenge?.active || state.challenge.expired || state.challenge.completed);
}

function startChallenge() {
	challengeState = createGameState();
	challengeState.challenge = {
		active: true,
		expired: false,
		completed: false,
		remainingSeconds: CHALLENGE_SECONDS,
		startedAt: performance.now(),
		tradesCompleted: 0,
	};
	state = challengeState;
	activeMode = "challenge";
	challengeRecord.attempts += 1;
	saveChallengeRecord();
	loadRegion(CHALLENGE_LEVEL_INDICES[0], "Mastery started. Complete all four regional trades within 60 seconds.");
	renderMarketUI();
}

function expireChallenge() {
	if (activeMode !== "challenge" || !state.challenge?.active) return;
	state.challenge.active = false;
	state.challenge.expired = true;
	sceneInput.keys.clear();
	sceneInput.target = null;
	touchTalkButton.disabled = true;
	traderPrompt.hidden = true;
	nearbyTrader = null;
	statusMessage.textContent = "Mastery time expired. Trades are locked; restart for a fresh run.";
	renderMarketUI();
}

function updateChallengeTimer(timestamp) {
	if (activeMode !== "challenge" || !state.challenge?.active) return;
	state.challenge.remainingSeconds = Math.max(0, CHALLENGE_SECONDS - (timestamp - state.challenge.startedAt) / 1000);
	challengeClock.textContent = Math.ceil(state.challenge.remainingSeconds);
	if (state.challenge.remainingSeconds <= 0) expireChallenge();
}

function choosePracticeMode() {
	if (activeMode === "practice") return;
	if (state.challenge?.active) {
		state.challenge.active = false;
		state.challenge.expired = true;
		challengeRecord.abandonedRuns = (challengeRecord.abandonedRuns || 0) + 1;
		saveChallengeRecord();
	}
	state = practiceState;
	activeMode = "practice";
	loadRegion(state.regionIndex, "Safe practice · untimed. Your challenge clock and challenge inventory are separate.", true);
	renderMarketUI();
}

function renderModeUI() {
	const isPractice = activeMode === "practice";
	practiceModeButton.classList.toggle("is-active", isPractice);
	practiceModeButton.setAttribute("aria-pressed", String(isPractice));
	challengeModeButton.classList.toggle("is-active", !isPractice);
	challengeModeButton.setAttribute("aria-pressed", String(!isPractice));
	challengeClock.hidden = isPractice;
	restartChallengeButton.hidden = isPractice;
	challengePanel.hidden = isPractice;
	if (isPractice) {
		modeStatus.textContent = `Practice · untimed · saved on this device${challengeRecord.bestSeconds === null ? "" : ` · Mastery best ${challengeRecord.bestSeconds}s`}`;
		return;
	}
	const challenge = state.challenge;
	challengeClock.textContent = Math.ceil(Math.max(0, challenge.remainingSeconds));
	challengePanel.classList.toggle("is-failed", challenge.expired);
	challengePanel.classList.toggle("is-won", challenge.completed);
	challengeKicker.textContent = challenge.expired ? "MASTERY TIME EXPIRED" : challenge.completed ? "FOUR TRADES COMPLETE" : "MASTERY · FOUR TRADES · 60 SECONDS";
	challengeTitle.textContent = challenge.expired ? "Mastery run ended" : challenge.completed ? "Mastery complete" : `Trade ${Math.min(challenge.tradesCompleted + 1, 4)} of 4`;
	challengeMessage.textContent = challenge.expired
		? "Time ran out before all four trades. Restart for a fresh Mastery run. Practice progress is unchanged."
		: challenge.completed
			? "All four exchanges are complete. Your safe-practice save remains separate."
			: "Collect the listed items, reach the trader, and exchange before the clock reaches zero.";
	challengeProgress.textContent = `${challenge.tradesCompleted} / 4 trades`;
	modeStatus.textContent = challenge.expired
		? "Mastery expired · trades are locked"
		: challenge.completed
			? `Mastery complete · best ${challengeRecord.bestSeconds ?? 60}s`
			: `Mastery · stage ${state.regionIndex + 1} of 4 · room layout shifts each stage`;
}

	practiceModeButton.addEventListener("click", choosePracticeMode);
	challengeModeButton.addEventListener("click", () => {
		if (activeMode !== "challenge") startChallenge();
	});
	restartChallengeButton.addEventListener("click", startChallenge);

// Market UI
function getArtifact(artifactId) {
	return state.artifacts.find((artifact) => artifact.id === artifactId);
}

function getCurrentMarketArtifacts() {
	return sceneLevel.artifactIds.map(getArtifact).filter(Boolean);
}

function getMissingRecipeItems() {
	return sceneLevel.recipe.requirements
		.map((requirement) => ({
			artifact: getArtifact(requirement.artifactId),
			quantity: requirement.quantity,
		}))
		.filter(({ artifact, quantity }) => !artifact || artifact.stock < quantity)
		.map(({ artifact, quantity }) => ({ artifact, quantity, held: artifact?.stock ?? 0 }));
}

function hasRecipeIngredients() {
	return getMissingRecipeItems().length === 0;
}

function getNextRegionIndex() {
	if (activeMode === "challenge") {
		const nextStage = state.challenge.tradesCompleted;
		return nextStage < CHALLENGE_LEVEL_INDICES.length ? CHALLENGE_LEVEL_INDICES[nextStage] : -1;
	}
	return state.regionIndex < window.GAME_LEVELS.length - 1 ? state.regionIndex + 1 : -1;
}

function canTradeRecipe() {
	const tutorialAllowsTrade = sceneLevel.id !== "old-quarter"
		|| state.tutorial.step >= TUTORIAL_STEPS.length - 1;
	return !state.gameComplete
		&& !isChallengeLocked()
		&& !state.recipeComplete
		&& tutorialAllowsTrade
		&& nearbyTrader?.id === sceneLevel.recipe.traderId
		&& hasRecipeIngredients();
}

function renderRecipeUI() {
	const recipe = sceneLevel.recipe;
	const trader = sceneLevel.traders.find((item) => item.id === recipe.traderId);
	const missing = getMissingRecipeItems();
	const missingText = missing.length
		? `Still needed: ${missing.map(({ artifact, held, quantity }) => `${artifact.name} ${held}/${quantity}`).join(", ")}.`
		: "All recipe items are ready.";
	recipeName.textContent = recipe.name;
	recipeTarget.textContent = isChallengeLocked()
		? state.challenge.expired ? "Mastery time expired. Restart the run to trade again." : "This four-trade Mastery run is complete."
		: state.recipeComplete
		? sceneLevel.transitionText
		: nearbyTrader?.id === recipe.traderId
			? `In range of ${trader.name}. ${missingText}`
			: `Talk to ${trader.name} inside the marked ${trader.range}-unit range. Needs ${recipe.requirements.map((requirement) => `${requirement.quantity} ${getArtifact(requirement.artifactId).name}`).join(" + ")}.`;
	recipeIngredients.innerHTML = recipe.requirements.map((requirement) => {
		const artifact = getArtifact(requirement.artifactId);
		const ready = state.recipeComplete || artifact.stock >= requirement.quantity;
		const progress = state.recipeComplete ? "TRADED" : `${artifact.stock} / ${requirement.quantity}`;
		return `<li class="${ready ? "ingredient-ready" : ""}"><span>${requirement.quantity} × ${artifact.name}</span><strong>${progress}</strong></li>`;
	}).join("");
	tradeRecipeButton.disabled = !canTradeRecipe();
	tradeRecipeButton.textContent = state.recipeComplete ? "Recipe traded" : `Trade · +${recipe.reward} coins`;
	completionPanel.hidden = !state.gameComplete || activeMode === "challenge";
	if (state.gameComplete && activeMode === "practice") {
		completionTitle.textContent = "The journey is complete";
		completionMessage.textContent = "The Night Broker accepted the final exchange. Step through the glowing east gate to leave the observatory.";
	}
	nextDayButton.disabled = state.gameComplete || activeMode === "challenge" || isChallengeLocked();
	satchelToggle.disabled = state.gameComplete;
	marketList.querySelectorAll("button[data-action]").forEach((button) => {
		button.disabled = state.gameComplete || isChallengeLocked() || button.disabled;
	});
	const nextRegionIndex = getNextRegionIndex();
	advanceRegionButton.hidden = !state.recipeComplete || nextRegionIndex < 0 || isChallengeLocked();
	if (!advanceRegionButton.hidden) advanceRegionButton.textContent = `Travel to ${window.GAME_LEVELS[nextRegionIndex].name}`;
}

function renderSatchelUI() {
	const totalItems = state.artifacts.reduce((total, artifact) => total + artifact.stock, 0);
	const ownedArtifacts = state.artifacts.filter((artifact) => artifact.stock > 0);
	satchelCount.textContent = totalItems;
	satchelItems.innerHTML = ownedArtifacts.length
		? ownedArtifacts.map((artifact) => `<li><span>${artifact.name}</span><strong>× ${artifact.stock}</strong></li>`).join("")
		: "<li class=\"satchel-empty\">Your satchel is empty.</li>";
}

function renderTutorialUI() {
	if (activeMode !== "practice" || sceneLevel.id !== "old-quarter") {
		tutorialPanel.hidden = true;
		return;
	}
	tutorialPanel.hidden = false;
	if (state.tutorial.complete) {
		tutorialStepLabel.textContent = "INTRO COMPLETE · NO TIMER";
		tutorialTitle.textContent = "Mistwater Reach is open";
		tutorialInstruction.textContent = "The Curio Keeper accepted exactly one Sun-Cast Coin and one Glassbird. Travel when you are ready.";
		return;
	}
	const step = TUTORIAL_STEPS[state.tutorial.step];
	tutorialStepLabel.textContent = `STEP ${state.tutorial.step + 1} OF ${TUTORIAL_STEPS.length} · NO TIMER`;
	tutorialTitle.textContent = step.title;
	tutorialInstruction.textContent = step.instruction;
}

function advanceTutorial() {
	if (sceneLevel.id !== "old-quarter" || state.tutorial.complete) return;
	const requiredPickups = sceneLevel.recipe.requirements.map((requirement) => requirement.artifactId);
	let changed = true;
	while (changed) {
		changed = false;
		if (state.tutorial.step === 0 && state.tutorial.moved) {
			state.tutorial.step = 1;
			changed = true;
		} else if (state.tutorial.step === 1 && state.tutorial.collisionTried) {
			state.tutorial.step = 2;
			changed = true;
		} else if (state.tutorial.step === 2 && requiredPickups.every((id) => state.tutorial.collectedIds.has(id))) {
			state.tutorial.step = 3;
			changed = true;
		} else if (state.tutorial.step === 3 && state.tutorial.satchelChecked && hasRecipeIngredients()) {
			state.tutorial.step = 4;
			changed = true;
		}
	}
	renderTutorialUI();
	renderRecipeUI();
}

function toggleSatchel() {
	const opening = satchelPanel.hidden;
	satchelPanel.hidden = !opening;
	satchelToggle.setAttribute("aria-expanded", String(opening));
	renderSatchelUI();
	if (opening && sceneLevel.id === "old-quarter" && state.tutorial.step === 3 && hasRecipeIngredients()) {
		state.tutorial.satchelChecked = true;
		advanceTutorial();
	}
}

function renderMarketUI() {
	cashValue.textContent = state.cash;
	dayLabel.textContent = `DAY ${String(state.day).padStart(2, "0")}`;
	marketTitle.textContent = sceneLevel.marketTitle;
	regionCaption.textContent = sceneLevel.caption;
	regionLabel.textContent = activeMode === "challenge"
		? `CHALLENGE ${Math.max(1, Math.min(state.challenge.tradesCompleted + (state.recipeComplete ? 0 : 1), CHALLENGE_LEVEL_INDICES.length))} / ${CHALLENGE_LEVEL_INDICES.length}`
		: `REGION ${state.regionIndex + 1} / ${window.GAME_LEVELS.length}`;
	sceneTitle.textContent = sceneLevel.name;
	document.body.classList.toggle("game-complete", state.gameComplete);

	marketList.innerHTML = getCurrentMarketArtifacts().map((artifact) => `
		<article class="market-row" role="row" aria-label="${artifact.name}, ${artifact.price} coins">
			<div class="artifact-cell" role="cell">
				<span class="artifact-icon ${artifact.tint}" aria-hidden="true">${artifact.icon}</span>
				<span class="artifact-copy"><strong>${artifact.name}</strong><small>${artifact.kind}</small></span>
			</div>
			<div class="price-cell" role="cell"><strong>${artifact.price}</strong><span> ◈</span></div>
			<div class="stock-cell" role="cell">${artifact.stock} <span>held</span></div>
			<div class="trade-cell" role="cell">
				<button class="trade-button buy-button" type="button" data-action="buy" data-id="${artifact.id}" ${state.cash < artifact.price ? "disabled" : ""} aria-label="Buy ${artifact.name} for ${artifact.price} coins${state.cash < artifact.price ? ", not enough coins" : ""}" title="${state.cash < artifact.price ? "Not enough coins" : ""}">Buy</button>
				<button class="trade-button sell-button" type="button" data-action="sell" data-id="${artifact.id}" ${artifact.stock === 0 ? "disabled" : ""} aria-label="Sell ${artifact.name} for ${artifact.price} coins">Sell</button>
			</div>
		</article>
	`).join("");
	renderRecipeUI();
	renderSatchelUI();
	renderTutorialUI();
	renderModeUI();
}

function trade(action, artifactId) {
	if (state.gameComplete || isChallengeLocked()) return;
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

	savePracticeProgress();
	renderMarketUI();
}

marketList.addEventListener("click", (event) => {
	const button = event.target.closest("button[data-action]");
	if (button && !button.disabled) trade(button.dataset.action, button.dataset.id);
});

tradeRecipeButton.addEventListener("click", completeRecipe);
advanceRegionButton.addEventListener("click", advanceRegion);
satchelToggle.addEventListener("click", toggleSatchel);
document.addEventListener("keydown", (event) => {
	if (event.key === "Escape" && !satchelPanel.hidden) {
		satchelPanel.hidden = true;
		satchelToggle.setAttribute("aria-expanded", "false");
		satchelToggle.focus();
	}
});

document.querySelector("#next-day").addEventListener("click", () => {
	if (state.gameComplete || isChallengeLocked() || activeMode === "challenge") return;
	state.day += 1;
	getCurrentMarketArtifacts().forEach((artifact) => {
		const change = Math.round((Math.random() * 0.3 - 0.12) * artifact.price);
		artifact.price = Math.max(5, artifact.price + change);
	});
	statusMessage.textContent = `Day ${state.day}: fresh prices are in. What catches your eye?`;
	savePracticeProgress();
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
	if (key === "e") {
		event.preventDefault();
		if (!event.repeat) interactWithTrader();
		return;
	}
	if (["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d"].includes(key)) {
		event.preventDefault();
		sceneInput.keys.add(key);
		sceneInput.target = null;
	}
});

window.addEventListener("keyup", (event) => {
	sceneInput.keys.delete(event.key.toLowerCase());
});

function clearMovementInput() {
	sceneInput.keys.clear();
	sceneInput.target = null;
	touchControls.querySelectorAll(".is-pressed").forEach((button) => button.classList.remove("is-pressed"));
}

sceneCanvas.addEventListener("blur", clearMovementInput);

touchControls.addEventListener("pointerdown", (event) => {
	const button = event.target.closest("button");
	if (!button) return;
	event.preventDefault();
	event.stopPropagation();
	if (button.dataset.moveKey) {
		sceneInput.keys.add(button.dataset.moveKey);
		sceneInput.target = null;
		button.classList.add("is-pressed");
		button.setPointerCapture(event.pointerId);
	} else if (button.hasAttribute("data-interact")) {
		interactWithTrader();
	}
});

function releaseTouchControl(event) {
	const button = event.target.closest("button[data-move-key]");
	if (!button) return;
	sceneInput.keys.delete(button.dataset.moveKey);
	button.classList.remove("is-pressed");
}

touchControls.addEventListener("pointerup", releaseTouchControl);
touchControls.addEventListener("pointercancel", releaseTouchControl);
touchControls.addEventListener("lostpointercapture", releaseTouchControl);
window.addEventListener("blur", clearMovementInput);
document.addEventListener("visibilitychange", () => {
	if (document.hidden) clearMovementInput();
});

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

function getNearestTraderInRange() {
	let nearest = null;
	let nearestDistance = Infinity;
	for (const trader of sceneLevel.traders) {
		const distance = Math.hypot(player.x - trader.x, player.y - trader.y);
		if (distance <= trader.range && distance < nearestDistance) {
			nearest = trader;
			nearestDistance = distance;
		}
	}
	return nearest;
}

function interactWithTrader() {
	if (state.gameComplete || isChallengeLocked()) return;
	const trader = getNearestTraderInRange();
	if (!trader) {
		statusMessage.textContent = "Move closer to the regional trader to trade the recipe.";
		return;
	}
	if (state.recipeComplete) {
		statusMessage.textContent = `${trader.name} has finished the regional trade. Follow the transition prompt.`;
		return;
	}
	completeRecipe();
}

function updateNearbyTrader() {
	if (state.gameComplete || isChallengeLocked()) {
		nearbyTrader = null;
		touchTalkButton.disabled = true;
		traderPrompt.hidden = true;
		return;
	}
	const trader = getNearestTraderInRange();
	if (trader?.id === nearbyTrader?.id) return;
	nearbyTrader = trader;
	touchTalkButton.disabled = !trader;
	traderPrompt.hidden = !trader;
	if (trader) traderPrompt.textContent = `IN RANGE · Press E or Talk to ${trader.name}`;
	renderRecipeUI();
}

function collectNearbyArtifacts() {
	let collectedAny = false;
	for (const pickup of sceneLevel.pickups) {
		if (pickup.collected) continue;
		const distance = Math.hypot(player.x - pickup.x, player.y - pickup.y);
		if (distance > player.radius + pickup.radius) continue;
		const artifact = state.artifacts.find((item) => item.id === pickup.artifactId);
		if (!artifact) continue;
		pickup.collected = true;
		artifact.stock += 1;
		collectedAny = true;
		if (sceneLevel.id === "old-quarter" && !state.tutorial.complete) {
			state.tutorial.collectedIds.add(pickup.artifactId);
		}
		statusMessage.textContent = `Found a ${artifact.name.toLowerCase()}. It is now in your pack.`;
	}
	if (collectedAny) {
		advanceTutorial();
		savePracticeProgress();
		renderMarketUI();
	}
}

function completeRecipe() {
	if (state.gameComplete || state.recipeComplete || isChallengeLocked()) return;
	if (activeMode === "practice" && sceneLevel.id === "old-quarter" && state.tutorial.step < TUTORIAL_STEPS.length - 1) {
		statusMessage.textContent = "Finish the movement, collision, pickup, and satchel steps before making the route trade.";
		return;
	}
	if (getNearestTraderInRange()?.id !== sceneLevel.recipe.traderId) {
		statusMessage.textContent = `Move into ${sceneLevel.traders[0].name}'s marked range to make this trade.`;
		return;
	}
	if (!hasRecipeIngredients()) {
		const missing = getMissingRecipeItems()
			.map(({ artifact, held, quantity }) => `${artifact.name} ${held}/${quantity}`);
		statusMessage.textContent = `Missing items: ${missing.join(", ")}. Collect or buy the listed quantities before trading.`;
		return;
	}

	for (const requirement of sceneLevel.recipe.requirements) {
		getArtifact(requirement.artifactId).stock -= requirement.quantity;
	}
	state.cash += sceneLevel.recipe.reward;
	state.recipeComplete = true;
	if (activeMode === "challenge") {
		state.challenge.tradesCompleted += 1;
		if (state.challenge.tradesCompleted >= CHALLENGE_LEVEL_INDICES.length) {
			state.challenge.active = false;
			state.challenge.completed = true;
			state.gameComplete = true;
			nearbyTrader = null;
			traderPrompt.hidden = true;
			touchTalkButton.disabled = true;
			const elapsedSeconds = Math.max(1, Math.ceil(CHALLENGE_SECONDS - state.challenge.remainingSeconds));
			challengeRecord.completedRuns += 1;
			challengeRecord.bestSeconds = challengeRecord.bestSeconds === null
				? elapsedSeconds
				: Math.min(challengeRecord.bestSeconds, elapsedSeconds);
			saveChallengeRecord();
		} else {
			const nextLevel = window.GAME_LEVELS[CHALLENGE_LEVEL_INDICES[state.challenge.tradesCompleted]];
			sceneLevel.transitionText = `Trade ${state.challenge.tradesCompleted} of 4 complete. ${nextLevel.name} is next.`;
		}
	} else if (state.regionIndex === window.GAME_LEVELS.length - 1) {
		state.gameComplete = true;
		nearbyTrader = null;
		traderPrompt.hidden = true;
		touchTalkButton.disabled = true;
	}
	if (activeMode === "practice" && sceneLevel.id === "old-quarter") {
		state.tutorial.complete = true;
		state.tutorial.step = TUTORIAL_STEPS.length;
		renderTutorialUI();
	}
	statusMessage.textContent = activeMode === "challenge" && state.challenge.completed
		? "Mastery complete! All four trades are done."
		: sceneLevel.transitionText;
	if (activeMode === "practice") savePracticeProgress();
	renderMarketUI();
}

function advanceRegion() {
	if (!state.recipeComplete || isChallengeLocked()) return;
	const nextRegionIndex = getNextRegionIndex();
	if (nextRegionIndex < 0) return;
	const nextRegion = window.GAME_LEVELS[nextRegionIndex];
	loadRegion(nextRegionIndex, nextRegion.arrivalText);
}

function loadRegion(index, message, preserveRecipe = false) {
	const definition = window.GAME_LEVELS[index];
	if (!definition) return;
	const recipeWasComplete = state.recipeComplete;
	state.regionIndex = index;
	state.recipeComplete = preserveRecipe && recipeWasComplete;
	state.exited = false;
	const challengeStage = activeMode === "challenge" ? state.challenge.tradesCompleted : -1;
	const stageShift = challengeStage < 0 ? 0 : [0, 22, -18, 26][challengeStage] ?? 0;
	const collectedKeys = activeMode === "practice" ? new Set(state.collectedPickupsByRegion[definition.id] || []) : new Set();
	sceneLevel = {
		...definition,
		challengeStage,
		stageShift,
		palette: { ...definition.palette },
		stalls: definition.stalls.map((stall, stallIndex) => ({ ...stall, x: stall.x + (stallIndex % 2 === 0 ? stageShift : -stageShift) })),
		solidScenery: definition.solidScenery.map((prop, propIndex) => ({
			...prop,
			x: prop.x + (challengeStage >= 0 && propIndex === 1 ? -stageShift / 2 : 0),
		})),
		traders: definition.traders.map((trader) => ({ ...trader })),
		pickups: definition.pickups.map((pickup, pickupIndex) => {
			const key = `${definition.id}:${pickupIndex}`;
			return { ...pickup, key, radius: 11, collected: collectedKeys.has(key) };
		}),
		trail: definition.trail?.map(([x, y], pointIndex) => [x + (pointIndex % 2 ? stageShift / 3 : 0), y]),
	};
	sceneLevel.obstacles = [...sceneLevel.stalls, ...sceneLevel.solidScenery]
		.map(({ x, y, width, height }) => ({ x, y, width, height }));
	player.x = definition.spawn.x;
	player.y = definition.spawn.y;
	sceneInput.keys.clear();
	sceneInput.target = null;
	satchelPanel.hidden = true;
	satchelToggle.setAttribute("aria-expanded", "false");
	nearbyTrader = null;
	touchTalkButton.disabled = true;
	traderPrompt.hidden = true;
	sceneCanvas.setAttribute("aria-label", `Top-down view of ${definition.name}. Collect artifacts and talk with ${sceneLevel.traders[0].name}.`);
	updateNearbyTrader();
	renderMarketUI();
	statusMessage.textContent = message;
	savePracticeProgress();
}

// Scene update
function updateScene(deltaTime) {
	if (!reducedMotionPreference.matches) sceneClock += deltaTime;
	if (isChallengeLocked()) {
		player.moving = false;
		updateNearbyTrader();
		return;
	}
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
	player.moving = magnitude > 0;
	if (magnitude > 0) {
		const previousX = player.x;
		const previousY = player.y;
		let hitSolid = false;
		player.facingX = moveX / magnitude;
		player.facingY = moveY / magnitude;
		moveX = player.facingX * player.speed * deltaTime;
		moveY = player.facingY * player.speed * deltaTime;
		if (canMoveTo(player.x + moveX, player.y)) player.x += moveX;
		else hitSolid = true;
		if (canMoveTo(player.x, player.y + moveY)) player.y += moveY;
		else hitSolid = true;
		if (hitSolid && sceneInput.target) sceneInput.target = null;
		if (sceneLevel.id === "old-quarter" && !state.tutorial.complete) {
			const previousStep = state.tutorial.step;
			const hadMoved = state.tutorial.moved;
			const hadCollision = state.tutorial.collisionTried;
			if (state.tutorial.step === 0 && (player.x !== previousX || player.y !== previousY)) state.tutorial.moved = true;
			if (state.tutorial.step === 1 && hitSolid) state.tutorial.collisionTried = true;
			advanceTutorial();
			if (state.tutorial.step !== previousStep || state.tutorial.moved !== hadMoved || state.tutorial.collisionTried !== hadCollision) {
				savePracticeProgress();
			}
		}
	}
	collectNearbyArtifacts();
	updateNearbyTrader();
	if (state.gameComplete && !state.exited && sceneLevel.exit
		&& Math.hypot(player.x - sceneLevel.exit.x, player.y - sceneLevel.exit.y) <= player.radius + 22) {
		state.exited = true;
		statusMessage.textContent = "You step through the east gate. The Nightglass journey is complete.";
	}
}

// Scene drawing
function drawSceneBackground(context) {
	const palette = sceneLevel.palette;
	context.fillStyle = palette.floor;
	context.fillRect(0, 0, sceneLevel.width, sceneLevel.height);
	context.fillStyle = palette.wall;
	context.fillRect(0, 0, sceneLevel.width, 82);
	context.fillStyle = palette.wallShade;
	context.fillRect(0, 75, sceneLevel.width, 12);
	if (sceneLevel.nightSky) {
		context.fillStyle = "#d8dfd8";
		for (const [starX, starY] of sceneLevel.nightSky.stars) {
			const twinkle = 0.55 + (Math.sin(sceneClock * 2 + starX) + 1) * 0.2;
			context.globalAlpha = twinkle;
			context.beginPath();
			context.arc(starX, starY, 1.5, 0, Math.PI * 2);
			context.fill();
		}
		context.globalAlpha = 1;
		const [moonX, moonY, moonRadius] = sceneLevel.nightSky.moon;
		context.fillStyle = "#efcf84";
		context.beginPath();
		context.arc(moonX, moonY, moonRadius, 0, Math.PI * 2);
		context.fill();
		context.fillStyle = palette.wall;
		context.beginPath();
		context.arc(moonX + 9, moonY - 5, moonRadius - 2, 0, Math.PI * 2);
		context.fill();
	}

	context.fillStyle = palette.floor;
	context.fillRect(28, 87, 904, 425);
	context.fillStyle = palette.path;
	context.fillRect(28, 352, 904, 145);
	context.strokeStyle = palette.grid;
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
	if (sceneLevel.waterline) {
		context.fillStyle = sceneLevel.waterline.color;
		context.fillRect(30, 499, 900, 13);
		context.strokeStyle = sceneLevel.waterline.foam;
		context.lineWidth = 2;
		for (let x = 42; x < 930; x += 112) {
			const waveY = 504 + Math.sin(sceneClock * 2 + x) * 1.5;
			context.beginPath();
			context.moveTo(x, waveY);
			context.quadraticCurveTo(x + 13, waveY - 3, x + 26, waveY);
			context.stroke();
		}
	}

	context.fillStyle = palette.trim;
	context.fillRect(30, 87, 900, 12);
	context.strokeStyle = palette.border;
	context.lineWidth = 5;
	context.strokeRect(29, 86, 902, 426);
	context.fillStyle = palette.sign;
	context.font = "500 13px 'DM Mono', monospace";
	context.textAlign = "left";
	context.fillText(sceneLevel.name.toUpperCase(), 49, 56);
	context.textAlign = "right";
	context.fillText(sceneLevel.caption.split("·")[0].trim(), 910, 56);
	context.textAlign = "left";
}

function drawSolidScenery(context) {
	const palette = sceneLevel.palette;
	for (const prop of sceneLevel.solidScenery) {
		context.fillStyle = "#292b2835";
		context.fillRect(prop.x + 4, prop.y + 5, prop.width, prop.height);
		if (["crate", "ice-crate"].includes(prop.type)) {
			context.fillStyle = prop.type === "ice-crate" ? "#9bbfc1" : "#8e6849";
			context.fillRect(prop.x, prop.y, prop.width, prop.height);
			context.strokeStyle = prop.type === "ice-crate" ? "#4e7b87" : "#604a37";
			context.lineWidth = 3;
			context.strokeRect(prop.x + 3, prop.y + 3, prop.width - 6, prop.height - 6);
			context.beginPath();
			context.moveTo(prop.x + 5, prop.y + 5);
			context.lineTo(prop.x + prop.width - 5, prop.y + prop.height - 5);
			context.moveTo(prop.x + prop.width - 5, prop.y + 5);
			context.lineTo(prop.x + 5, prop.y + prop.height - 5);
			context.stroke();
		} else if (prop.type === "barrel") {
			context.fillStyle = "#79563e";
			context.beginPath();
			context.ellipse(prop.x + prop.width / 2, prop.y + prop.height / 2, prop.width / 2, prop.height / 2, 0, 0, Math.PI * 2);
			context.fill();
			context.strokeStyle = "#d1ad71";
			context.lineWidth = 3;
			context.beginPath();
			context.ellipse(prop.x + prop.width / 2, prop.y + 10, prop.width / 2, 5, 0, 0, Math.PI * 2);
			context.ellipse(prop.x + prop.width / 2, prop.y + prop.height - 10, prop.width / 2, 5, 0, 0, Math.PI * 2);
			context.stroke();
		} else if (["planter", "cactus", "coral-bush"].includes(prop.type)) {
			context.fillStyle = prop.type === "coral-bush" ? "#bd654d" : "#9b6049";
			context.fillRect(prop.x + 4, prop.y + 14, prop.width - 8, prop.height - 14);
			context.fillStyle = prop.type === "coral-bush" ? "#e78a67" : palette.sign;
			context.beginPath();
			context.ellipse(prop.x + prop.width / 2, prop.y + 14, prop.width / 2, prop.type === "cactus" ? 16 : 14, 0, Math.PI, Math.PI * 2);
			context.fill();
			if (prop.type === "cactus") {
				context.fillRect(prop.x + 10, prop.y - 2, 8, 24);
				context.fillRect(prop.x + prop.width - 18, prop.y - 3, 8, 25);
			} else if (prop.type === "coral-bush") {
				context.fillRect(prop.x + 10, prop.y - 4, 6, 22);
				context.fillRect(prop.x + prop.width - 16, prop.y - 2, 6, 20);
			}
		} else if (["boulder", "sandstone"].includes(prop.type)) {
			context.fillStyle = prop.type === "sandstone" ? "#ad7950" : "#59684d";
			context.beginPath();
			context.ellipse(prop.x + prop.width / 2, prop.y + prop.height / 2, prop.width / 2, prop.height / 2, -0.1, 0, Math.PI * 2);
			context.fill();
			context.fillStyle = "#ffffff30";
			context.beginPath();
			context.ellipse(prop.x + prop.width * 0.38, prop.y + prop.height * 0.35, prop.width * 0.2, prop.height * 0.15, -0.2, 0, Math.PI * 2);
			context.fill();
		} else if (["basket", "bench"].includes(prop.type)) {
			context.fillStyle = "#745b43";
			context.fillRect(prop.x, prop.y + 5, prop.width, 10);
			context.fillRect(prop.x + 8, prop.y + 13, 7, prop.height);
			context.fillRect(prop.x + prop.width - 15, prop.y + 13, 7, prop.height);
			if (prop.type === "basket") {
				context.strokeStyle = "#c2a16a";
				context.lineWidth = 2;
				for (let x = prop.x + 10; x < prop.x + prop.width; x += 12) {
					context.beginPath();
					context.moveTo(x, prop.y + 7);
					context.lineTo(x, prop.y + 19);
					context.stroke();
				}
			}
		} else if (prop.type === "urn") {
			context.fillStyle = "#b56e46";
			context.beginPath();
			context.ellipse(prop.x + prop.width / 2, prop.y + prop.height / 2, prop.width / 2, prop.height / 2, 0, 0, Math.PI * 2);
			context.fill();
			context.fillStyle = "#f0c98e";
			context.fillRect(prop.x + prop.width / 2 - 12, prop.y + 3, 24, 5);
		} else if (prop.type === "driftwood") {
			context.fillStyle = "#82664d";
			context.beginPath();
			context.moveTo(prop.x, prop.y + prop.height);
			context.lineTo(prop.x + 12, prop.y + 4);
			context.lineTo(prop.x + prop.width * 0.48, prop.y + prop.height * 0.42);
			context.lineTo(prop.x + prop.width - 4, prop.y + 2);
			context.lineTo(prop.x + prop.width, prop.y + prop.height);
			context.closePath();
			context.fill();
		} else if (prop.type === "mooring-post") {
			context.fillStyle = "#5c4939";
			context.fillRect(prop.x + 7, prop.y + 4, prop.width - 14, prop.height - 4);
			context.fillStyle = "#a9845b";
			context.fillRect(prop.x + 2, prop.y + 2, prop.width - 4, 8);
			context.strokeStyle = "#d1b27b";
			context.lineWidth = 3;
			context.beginPath();
			context.ellipse(prop.x + prop.width / 2, prop.y + 21, prop.width / 2, 5, 0, 0, Math.PI * 2);
			context.ellipse(prop.x + prop.width / 2, prop.y + 36, prop.width / 2, 5, 0, 0, Math.PI * 2);
			context.stroke();
		} else if (prop.type === "net-stack") {
			context.fillStyle = "#53777a";
			context.fillRect(prop.x, prop.y + 7, prop.width, prop.height - 7);
			context.strokeStyle = "#d5c9a1";
			context.lineWidth = 2;
			for (let x = prop.x + 5; x < prop.x + prop.width; x += 11) {
				context.beginPath();
				context.moveTo(x, prop.y + 7);
				context.lineTo(x + 12, prop.y + prop.height);
				context.stroke();
			}
			for (let y = prop.y + 13; y < prop.y + prop.height; y += 10) {
				context.beginPath();
				context.moveTo(prop.x, y);
				context.lineTo(prop.x + prop.width, y);
				context.stroke();
			}
		} else if (prop.type === "tide-pool") {
			context.fillStyle = "#4e8993";
			context.beginPath();
			context.ellipse(prop.x + prop.width / 2, prop.y + prop.height / 2, prop.width / 2, prop.height / 2, 0, 0, Math.PI * 2);
			context.fill();
			context.strokeStyle = "#d8e6d3";
			context.lineWidth = 3;
			context.stroke();
			context.beginPath();
			context.moveTo(prop.x + 14, prop.y + prop.height / 2);
			context.quadraticCurveTo(prop.x + prop.width / 2, prop.y + 5, prop.x + prop.width - 12, prop.y + prop.height / 2);
			context.stroke();
		} else if (prop.type === "ridge-rock") {
			context.fillStyle = "#606e6c";
			context.beginPath();
			context.moveTo(prop.x, prop.y + prop.height);
			context.lineTo(prop.x + 8, prop.y + 16);
			context.lineTo(prop.x + prop.width * 0.45, prop.y + 2);
			context.lineTo(prop.x + prop.width - 5, prop.y + 18);
			context.lineTo(prop.x + prop.width, prop.y + prop.height);
			context.closePath();
			context.fill();
		} else if (prop.type === "snowbank") {
			context.fillStyle = "#e2e4d7";
			context.beginPath();
			context.ellipse(prop.x + prop.width / 2, prop.y + prop.height / 2, prop.width / 2, prop.height / 2, 0, Math.PI, Math.PI * 2);
			context.lineTo(prop.x + prop.width, prop.y + prop.height);
			context.lineTo(prop.x, prop.y + prop.height);
			context.closePath();
			context.fill();
		} else if (prop.type === "wind-post") {
			context.fillStyle = "#695c48";
			context.fillRect(prop.x + prop.width / 2 - 3, prop.y + 8, 6, prop.height - 8);
			context.fillStyle = "#c2704e";
			context.beginPath();
			context.moveTo(prop.x + prop.width / 2, prop.y + 8);
			context.lineTo(prop.x + prop.width - 3, prop.y + 17);
			context.lineTo(prop.x + prop.width / 2, prop.y + 25);
			context.closePath();
			context.fill();
		} else if (prop.type === "switchback-ledge") {
			context.fillStyle = "#77827b";
			context.fillRect(prop.x, prop.y + 8, prop.width, prop.height - 8);
			context.fillStyle = "#b0b7a4";
			context.fillRect(prop.x + 4, prop.y + 2, prop.width - 8, 9);
			context.fillStyle = "#d2d0b6";
			context.fillRect(prop.x + 15, prop.y + 15, 17, 3);
			context.fillRect(prop.x + prop.width - 28, prop.y + 22, 14, 3);
		} else if (prop.type === "scree-field") {
			for (let rock = 0; rock < 9; rock += 1) {
				const rockX = prop.x + 8 + (rock * 29) % (prop.width - 14);
				const rockY = prop.y + 8 + (rock * 17) % (prop.height - 12);
				context.fillStyle = rock % 2 === 0 ? "#697975" : "#8b9588";
				context.beginPath();
				context.ellipse(rockX, rockY, 8, 5, (rock % 3 - 1) * 0.2, 0, Math.PI * 2);
				context.fill();
			}
		} else if (prop.type === "windbreak") {
			context.fillStyle = "#6e7569";
			context.fillRect(prop.x, prop.y + 9, prop.width, 7);
			context.fillStyle = "#926e4c";
			for (let post = prop.x + 7; post < prop.x + prop.width; post += 24) {
				context.fillRect(post, prop.y + 2, 5, prop.height + 5);
			}
			context.fillStyle = "#d1c69c";
			context.fillRect(prop.x + 8, prop.y + 2, prop.width - 17, 5);
		} else if (prop.type === "reed-bundle") {
			context.fillStyle = "#71845d";
			for (let reed = 0; reed < 7; reed += 1) {
				const reedX = prop.x + 7 + reed * 7;
				context.fillRect(reedX, prop.y + 6 + reed % 3 * 4, 3, prop.height - 7);
			}
			context.fillStyle = "#b39a63";
			context.fillRect(prop.x + 5, prop.y + prop.height - 14, prop.width - 10, 5);
		} else if (prop.type === "standing-stone") {
			context.fillStyle = "#707d72";
			context.beginPath();
			context.moveTo(prop.x + 4, prop.y + prop.height);
			context.lineTo(prop.x + 8, prop.y + 10);
			context.lineTo(prop.x + prop.width / 2, prop.y + 2);
			context.lineTo(prop.x + prop.width - 6, prop.y + 14);
			context.lineTo(prop.x + prop.width - 3, prop.y + prop.height);
			context.closePath();
			context.fill();
			context.strokeStyle = "#c5c6a5";
			context.lineWidth = 3;
			context.beginPath();
			context.moveTo(prop.x + prop.width / 2, prop.y + 16);
			context.lineTo(prop.x + prop.width / 2, prop.y + 34);
			context.stroke();
		} else if (prop.type === "moor-bridge") {
			context.fillStyle = "#715d43";
			context.fillRect(prop.x, prop.y + 5, prop.width, 9);
			context.fillStyle = "#a8875d";
			for (let plank = prop.x + 7; plank < prop.x + prop.width; plank += 13) {
				context.fillRect(plank, prop.y + 6, 3, 8);
			}
			context.fillStyle = "#5c5544";
			context.fillRect(prop.x + 8, prop.y + 14, 6, prop.height);
			context.fillRect(prop.x + prop.width - 14, prop.y + 14, 6, prop.height);
		} else if (prop.type === "star-chart-stand") {
			context.fillStyle = "#594e43";
			context.fillRect(prop.x + 8, prop.y + 7, prop.width - 16, prop.height - 7);
			context.fillStyle = "#d9cfad";
			context.fillRect(prop.x, prop.y, prop.width, 8);
			context.strokeStyle = "#8d8164";
			context.lineWidth = 2;
			context.beginPath();
			context.moveTo(prop.x + 14, prop.y + 4);
			context.lineTo(prop.x + prop.width - 12, prop.y + 4);
			context.stroke();
		} else if (prop.type === "telescope") {
			context.save();
			context.translate(prop.x + prop.width / 2, prop.y + prop.height / 2);
			context.rotate(-0.45);
			context.fillStyle = "#b59a60";
			context.fillRect(-prop.width / 2, -6, prop.width, 12);
			context.fillStyle = "#d8dfd8";
			context.fillRect(-prop.width / 2, -5, 8, 10);
			context.restore();
			context.strokeStyle = "#544e48";
			context.lineWidth = 3;
			context.beginPath();
			context.moveTo(prop.x + prop.width / 2, prop.y + 14);
			context.lineTo(prop.x + prop.width / 2 - 12, prop.y + prop.height);
			context.moveTo(prop.x + prop.width / 2, prop.y + 14);
			context.lineTo(prop.x + prop.width / 2 + 12, prop.y + prop.height);
			context.stroke();
		} else if (prop.type === "moonstone") {
			context.fillStyle = "#616d78";
			context.beginPath();
			context.ellipse(prop.x + prop.width / 2, prop.y + prop.height / 2, prop.width / 2, prop.height / 2, 0, Math.PI, Math.PI * 2);
			context.lineTo(prop.x + prop.width, prop.y + prop.height);
			context.lineTo(prop.x, prop.y + prop.height);
			context.closePath();
			context.fill();
			context.strokeStyle = "#c2af7b";
			context.lineWidth = 2;
			context.strokeRect(prop.x + 12, prop.y + 12, prop.width - 24, 10);
		}
	}
}

function drawFinalExit(context) {
	if (!sceneLevel.exit) return;
	const { x, y, label } = sceneLevel.exit;
	const open = state.gameComplete;
	context.save();
	context.shadowBlur = open ? 28 : 0;
	context.shadowColor = "#f3d48b";
	context.strokeStyle = open ? "#f1d387" : "#8e9ba0";
	context.lineWidth = 8;
	context.beginPath();
	context.moveTo(x - 24, y + 34);
	context.lineTo(x - 24, y - 18);
	context.quadraticCurveTo(x, y - 55, x + 24, y - 18);
	context.lineTo(x + 24, y + 34);
	context.stroke();
	context.fillStyle = open ? "#f1d38736" : "#172b3a99";
	context.fillRect(x - 19, y - 12, 38, 45);
	context.restore();
	context.fillStyle = open ? "#fff0c1" : "#d4d8d0";
	context.font = "500 10px 'DM Mono', monospace";
	context.textAlign = "center";
	context.fillText(open ? label : "EXIT LOCKED", x, y + 50);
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
		context.fillStyle = sceneLevel.palette.stripe;
		for (let stripe = 0; stripe < 5; stripe += 1) {
			context.fillRect(stall.x + 18 + stripe * 34, stall.y + 5, 16, 40);
		}
		context.fillStyle = sceneLevel.palette.sign;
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

function drawTraders(context) {
	for (const trader of sceneLevel.traders) {
		if (nearbyTrader?.id === trader.id) {
			context.beginPath();
			context.setLineDash([7, 6]);
			context.strokeStyle = "#fff3cf";
			context.lineWidth = 2;
			context.arc(trader.x, trader.y - 2, trader.range, 0, Math.PI * 2);
			context.stroke();
			context.setLineDash([]);
		}
		context.fillStyle = "#292b2840";
		context.beginPath();
		context.ellipse(trader.x, trader.y, 13, 5, 0, 0, Math.PI * 2);
		context.fill();
		context.fillStyle = trader.color;
		context.fillRect(trader.x - 10, trader.y - 23, 20, 21);
		context.fillStyle = "#d8ae84";
		context.beginPath();
		context.arc(trader.x, trader.y - 29, 8, 0, Math.PI * 2);
		context.fill();
		context.fillStyle = "#514236";
		context.fillRect(trader.x - 10, trader.y - 38, 20, 5);
	}
}

function drawPickups(context) {
	for (const pickup of sceneLevel.pickups) {
		if (pickup.collected) continue;
		const artifact = state.artifacts.find((item) => item.id === pickup.artifactId);
		if (!artifact) continue;
		context.fillStyle = "#292b2835";
		context.beginPath();
		context.ellipse(pickup.x, pickup.y + 5, 15, 6, 0, 0, Math.PI * 2);
		context.fill();
		context.fillStyle = "#f2eee5";
		context.strokeStyle = "#94733d";
		context.lineWidth = 2;
		context.beginPath();
		context.arc(pickup.x, pickup.y - 3, 13, 0, Math.PI * 2);
		context.fill();
		context.stroke();
		context.fillStyle = "#735a39";
		context.font = "18px 'DM Sans', sans-serif";
		context.textAlign = "center";
		context.textBaseline = "middle";
		context.fillText(artifact.icon, pickup.x, pickup.y - 3);
	}
	context.textAlign = "left";
	context.textBaseline = "alphabetic";
}

function drawMarketDetails(context) {
	const palette = sceneLevel.palette;
	for (const lampX of sceneLevel.lamps) {
		const glow = 0.1 + (Math.sin(sceneClock * 2 + lampX) + 1) * 0.025;
		context.fillStyle = `rgba(246, 210, 135, ${glow})`;
		context.beginPath();
		context.arc(lampX, 119, 31, 0, Math.PI * 2);
		context.fill();
		context.fillStyle = "#3e493e";
		context.fillRect(lampX - 2, 94, 4, 17);
		context.fillStyle = palette.lamp;
		context.fillRect(lampX - 7, 107, 14, 17);
	}

	context.fillStyle = palette.stone;
	for (const pebble of sceneLevel.decorations) {
		context.beginPath();
		context.ellipse(pebble[0], pebble[1], 4, 2, 0.3, 0, Math.PI * 2);
		context.fill();
	}
}

function drawTrail(context) {
	if (!sceneLevel.trail?.length) return;
	context.save();
	context.strokeStyle = sceneLevel.trailColor;
	context.lineWidth = 5;
	context.lineCap = "round";
	context.lineJoin = "round";
	context.setLineDash([5, 11]);
	context.beginPath();
	context.moveTo(sceneLevel.trail[0][0], sceneLevel.trail[0][1]);
	for (const point of sceneLevel.trail.slice(1)) context.lineTo(point[0], point[1]);
	context.stroke();
	context.restore();
}

function drawPlayer(context) {
	const bob = player.moving ? Math.sin(sceneClock * 11) * 1.5 : 0;
	const side = player.facingX >= 0 ? -1 : 1;
	context.fillStyle = "#292b2830";
	context.beginPath();
	context.ellipse(player.x, player.y - 1, 16, 6, 0, 0, Math.PI * 2);
	context.fill();
	context.fillStyle = "#805d3c";
	context.fillRect(player.x + side * 11, player.y - 32 + bob, 8, 18);
	context.fillStyle = "#3f3028";
	context.fillRect(player.x - 9, player.y - 13 + bob, 7, 12);
	context.fillRect(player.x + 2, player.y - 13 + bob, 7, 12);
	context.fillStyle = "#342d27";
	context.fillRect(player.x - 10, player.y - 3 + bob, 9, 4);
	context.fillRect(player.x + 1, player.y - 3 + bob, 9, 4);
	context.fillStyle = "#d7ad82";
	context.fillRect(player.x - 15, player.y - 31 + bob, 6, 15);
	context.fillRect(player.x + 9, player.y - 31 + bob, 6, 15);
	context.fillStyle = "#35473a";
	context.fillRect(player.x - 12, player.y - 34 + bob, 24, 23);
	context.fillStyle = "#a45f43";
	context.fillRect(player.x - 10, player.y - 28 + bob, 20, 5);
	context.fillStyle = "#d7ad82";
	context.beginPath();
	context.arc(player.x, player.y - 42 + bob, 9, 0, Math.PI * 2);
	context.fill();
	context.fillStyle = "#76543f";
	context.fillRect(player.x - 10, player.y - 51 + bob, 20, 6);
	context.fillRect(player.x - 7, player.y - 56 + bob, 14, 7);
	context.fillStyle = "#292b28";
	context.fillRect(player.x + player.facingX * 3, player.y - 44 + bob, 2, 2);
}

function drawSceneUI(context) {
	const requirements = sceneLevel.recipe.requirements;
	const collectedCount = requirements.reduce((total, requirement) => total + Math.min(getArtifact(requirement.artifactId).stock, requirement.quantity), 0);
	const requiredCount = requirements.reduce((total, requirement) => total + requirement.quantity, 0);
	context.fillStyle = "#292b28d9";
	context.fillRect(28, 461, 222, 42);
	context.fillStyle = "#f2eee5";
	context.font = "500 11px 'DM Mono', monospace";
	context.textAlign = "left";
	const challengeStage = activeMode === "challenge" && state.challenge
		? Math.max(1, Math.min(state.challenge.tradesCompleted + (state.recipeComplete ? 0 : 1), 4))
		: 0;
	context.fillText(activeMode === "challenge" ? `CHALLENGE TRADE ${challengeStage} / 4` : state.recipeComplete ? "ROUTE OPEN" : sceneLevel.recipe.name.toUpperCase(), 42, 479);
	context.fillStyle = "#d8cdb5";
	context.font = "11px 'DM Sans', sans-serif";
	context.fillText(state.recipeComplete ? "Trade complete · route open" : `${collectedCount} / ${requiredCount} recipe items gathered`, 42, 494);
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
	const sceneScale = Math.min(bounds.width / sceneLevel.width, bounds.height / sceneLevel.height);
	const offsetX = (bounds.width - sceneLevel.width * sceneScale) / 2;
	const offsetY = (bounds.height - sceneLevel.height * sceneScale) / 2;
	sceneContext.setTransform(pixelRatio * sceneScale, 0, 0, pixelRatio * sceneScale, pixelRatio * offsetX, pixelRatio * offsetY);
	sceneContext.clearRect(0, 0, sceneLevel.width, sceneLevel.height);
	drawSceneBackground(sceneContext);
	drawTrail(sceneContext);
	drawMarketDetails(sceneContext);
	drawStalls(sceneContext);
	drawSolidScenery(sceneContext);
	drawFinalExit(sceneContext);
	drawTraders(sceneContext);
	drawPickups(sceneContext);
	drawPlayer(sceneContext);
	drawSceneUI(sceneContext);
}

// Animation loop
function frame(timestamp) {
	updateChallengeTimer(timestamp);
	const deltaTime = frameTime === 0 ? 0 : Math.min((timestamp - frameTime) / 1000, 0.05);
	frameTime = timestamp;
	updateScene(deltaTime);
	drawScene();
	window.requestAnimationFrame(frame);
}

loadRegion(state.regionIndex, state.regionIndex === 0
	? window.GAME_LEVELS[0].arrivalText
	: `Practice restored at ${window.GAME_LEVELS[state.regionIndex].name}. Your practice save is separate from the timed challenge.`, true);
sceneLevel.pickups.forEach((pickup, pickupIndex) => {
	pickup.key = `${sceneLevel.id}:${pickupIndex}`;
	pickup.collected = (state.collectedPickupsByRegion[sceneLevel.id] || []).includes(pickup.key);
});
renderMarketUI();
savePracticeProgress();
window.requestAnimationFrame(frame);
