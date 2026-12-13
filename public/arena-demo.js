(() => {
  const picks = new Map();
  const toast = document.querySelector("#toast");
  let toastTimer;

  function showToast(message) {
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2800);
  }

  function renderSlip() {
    const pickList = document.querySelector("#slip-picks");
    const empty = document.querySelector("#slip-empty");
    const total = document.querySelector("#slip-total");
    const count = document.querySelector("#pick-count");
    const addButton = document.querySelector("#demo-submit");
    const picksArray = [...picks.values()];
    pickList.replaceChildren();
    count.textContent = String(picksArray.length);
    empty.hidden = picksArray.length > 0;
    total.hidden = picksArray.length === 0;
    addButton.disabled = picksArray.length === 0;

    for (const pick of picksArray) {
      const row = document.createElement("div");
      row.className = "slip-pick";
      const name = document.createElement("span");
      name.textContent = pick.outcome;
      const odds = document.createElement("strong");
      odds.textContent = pick.odds;
      row.append(name, odds);
      pickList.append(row);
    }

    const combinedOdds = picksArray.reduce((result, pick) => result * Number(pick.odds), 1);
    document.querySelector("#potential-return").textContent =
      picksArray.length ? `${(10 * combinedOdds).toFixed(2)} demo credits` : "0 credits";
    addButton.textContent = picksArray.length ? "Confirm pretend picks" : "Add pretend pick";
  }

  document.querySelectorAll(".odds-button").forEach((button) => {
    button.addEventListener("click", () => {
      const match = button.closest(".match-card");
      const matchName = [...match.querySelectorAll(".teams strong")].map((team) => team.textContent).join(" vs ");
      const key = `${matchName}:${button.dataset.outcome}`;
      const isSelected = picks.has(key);
      match.querySelectorAll(".odds-button").forEach((item) => item.classList.remove("selected"));
      if (isSelected) {
        picks.delete(key);
      } else {
        for (const [existingKey, pick] of picks) {
          if (pick.matchName === matchName) picks.delete(existingKey);
        }
        picks.set(key, {
          matchName,
          outcome: `${matchName} · ${button.dataset.outcome}`,
          odds: button.dataset.odds,
        });
        button.classList.add("selected");
      }
      renderSlip();
    });
  });

  document.querySelector("#clear-picks").addEventListener("click", () => {
    picks.clear();
    document.querySelectorAll(".odds-button").forEach((button) => button.classList.remove("selected"));
    renderSlip();
  });

  document.querySelector("#demo-submit").addEventListener("click", () => {
    if (!picks.size) return;
    showToast("Pretend picks saved for this demo. No credits were spent.");
    picks.clear();
    document.querySelectorAll(".odds-button").forEach((button) => button.classList.remove("selected"));
    renderSlip();
  });

  document.querySelector("#spin").addEventListener("click", () => {
    const currentBalance = Number(document.querySelector("#balance").textContent);
    const reward = 25 + Math.floor(Math.random() * 76);
    document.querySelector("#balance").textContent = String(currentBalance + reward);
    showToast(`Nice! ${reward} pretend demo credits added.`);
  });

  document.querySelector("#topup").addEventListener("click", () => {
    const balance = document.querySelector("#balance");
    balance.textContent = String(Number(balance.textContent) + 100);
    showToast("100 pretend demo credits added. These have no cash value.");
  });

  document.querySelector("#profile").addEventListener("click", () => {
    showToast("You’re browsing the Matchday demo as a guest.");
  });

  document.querySelectorAll(".league").forEach((league) => {
    league.addEventListener("click", () => {
      document.querySelectorAll(".league").forEach((item) => item.classList.remove("selected"));
      league.classList.add("selected");
      showToast(`${league.dataset.league} fixtures selected. This demo shows sample matches.`);
    });
  });

  document.querySelector(".menu-button").addEventListener("click", () => {
    document.querySelector("#sports").scrollIntoView({ behavior: "smooth" });
    showToast("Choose a sport or explore the sample matches.");
  });

  renderSlip();
})();
