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

function render() {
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

	render();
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
	render();
});

render();
