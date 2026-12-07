import { PHYSICS, upgradeCost, upgradeMax, waveKillNeed } from "./balance.js";
import { UPGRADES, recommend, waveFlavor } from "./content.js";
import { formatGold, formatNum } from "./format.js";
import { phaseView } from "./phases.js";
import { holdLine, launchPush, toggleBurn } from "./works.js";

function clock(t) {
  const s = Math.max(0, Math.floor(t));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

export function createUi(world, audio) {
  const el = {
    kills: document.querySelector("#kills"),
    gold: document.querySelector("#gold"),
    wave: document.querySelector("#wave-label"),
    expFill: document.querySelector("#exp-fill"),
    expText: document.querySelector("#exp-text"),
    boss: document.querySelector("#boss"),
    bossFill: document.querySelector("#boss-fill"),
    bossText: document.querySelector("#boss-text"),
    combo: document.querySelector("#combo"),
    shop: document.querySelector("#shop-list"),
    banner: document.querySelector("#banner"),
    hearts: document.querySelector("#hearts"),
    phaseRow: document.querySelector("#phase-row"),
    phaseBuy: document.querySelector("#phase-buy"),
    phaseShadow: document.querySelector("#phase-shadow"),
    works: document.querySelector("#works"),
    actPush: document.querySelector("#act-push"),
    actHold: document.querySelector("#act-hold"),
    actMill: document.querySelector("#act-mill"),
    actKing: document.querySelector("#act-king"),
    actHome: document.querySelector("#act-home"),
    frontBar: document.querySelector("#front-bar"),
    mill: document.querySelector("#mill"),
    millBurn: document.querySelector("#mill-burn"),
    millStock: document.querySelector("#mill-stock"),
    millLine: [...document.querySelectorAll("#mill-line li")],
    slot: document.querySelector("#slot"),
    reels: [...document.querySelectorAll("#slot .reel")],
    pause: document.querySelector("#pause"),
    result: document.querySelector("#result"),
    resultTime: document.querySelector("#result-time"),
    resultWave: document.querySelector("#result-wave"),
    resultKills: document.querySelector("#result-kills"),
    resultGold: document.querySelector("#result-gold"),
    confirm: document.querySelector("#confirm"),
    volField: document.querySelector("#vol-field"),
    volSystem: document.querySelector("#vol-system"),
    volFever: document.querySelector("#vol-fever"),
    volBgm: document.querySelector("#vol-bgm"),
    shake: document.querySelector("#shake"),
    mute: document.querySelector("#mute"),
  };

  const rows = new Map();
  let shownCombo = 0;

  for (const def of UPGRADES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "up";
    btn.innerHTML = `<span class="tag">おすすめ</span><span class="nm"></span><span class="lv"></span><span class="cost"></span>`;
    btn.addEventListener("click", () => {
      audio.unlock();
      audio.play("ui");
      const ok = world.buy(def.id);
      if (!ok) btn.classList.add("nope");
    });
    btn.querySelector(".nm").textContent = def.name;
    el.shop.appendChild(btn);
    rows.set(def.id, btn);
  }

  const traits = document.createElement("div");
  traits.className = "traits";
  const traitName = { pierce: "貫通", steady: "安定", plunder: "収奪" };
  const traitBtns = new Map();
  for (const id of Object.keys(traitName)) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "trait";
    btn.innerHTML = `<b>${traitName[id]}</b><i></i>`;
    btn.addEventListener("click", () => {
      audio.unlock();
      audio.play("ui");
      const ok = world.chooseTrait(id);
      if (!ok) btn.classList.add("nope");
    });
    traits.appendChild(btn);
    traitBtns.set(id, btn);
  }
  document.querySelector("#shop").appendChild(traits);

  el.phaseBuy.addEventListener("click", () => {
    audio.unlock();
    audio.play("ui");
    const ok = world.phase >= 6 && !world.hero ? world.buyHero() : world.buyPhase();
    if (!ok) el.phaseBuy.classList.add("nope");
  });

  const workClick = (btn, run) => {
    btn.addEventListener("click", () => {
      audio.unlock();
      audio.play("ui");
      const ok = run();
      if (!ok) btn.classList.add("nope");
    });
  };
  workClick(el.actPush, () => launchPush(world, false));
  workClick(el.actHold, () => holdLine(world));
  workClick(el.actMill, () => toggleBurn(world));
  workClick(el.actKing, () => launchPush(world, true));
  workClick(el.millBurn, () => toggleBurn(world));

  document.querySelector("#menu-btn").addEventListener("click", () => {
    audio.unlock();
    audio.play("ui");
    setPaused(true);
  });
  document.querySelector("#resume").addEventListener("click", () => {
    audio.play("ui");
    setPaused(false);
  });
  document.querySelector("#reset").addEventListener("click", () => {
    audio.play("ui");
    el.confirm.hidden = false;
  });
  document.querySelector("#reset-no").addEventListener("click", () => {
    el.confirm.hidden = true;
  });

  const faces = ["7", "刃", "貨", "鬼"];
  const faceClass = ["seven", "blade", "coin", "gob"];

  el.reels.forEach((reel) => {
    reel.querySelector("img").addEventListener("load", (e) => {
      if (e.target.naturalWidth > 0) reel.classList.add("art");
    });
  });
  const frame = new Image();
  frame.onload = () => el.slot.classList.add("art");
  frame.src = "assets/ui/slot-frame.png";

  el.volField.value = String(Math.round(world.settings.field * 100));
  el.volSystem.value = String(Math.round(world.settings.system * 100));
  el.volFever.value = String(Math.round(world.settings.fever * 100));
  el.volBgm.value = String(Math.round(world.settings.bgm * 100));
  el.shake.checked = world.settings.shake;
  el.mute.checked = world.settings.muted;
  el.volField.addEventListener("input", () => {
    world.settings.field = Number(el.volField.value) / 100;
    audio.setFieldVolume(world.settings.field);
  });
  el.volSystem.addEventListener("input", () => {
    world.settings.system = Number(el.volSystem.value) / 100;
    audio.setSystemVolume(world.settings.system);
  });
  el.volFever.addEventListener("input", () => {
    world.settings.fever = Number(el.volFever.value) / 100;
    audio.setFeverVolume(world.settings.fever);
  });
  el.volBgm.addEventListener("input", () => {
    world.settings.bgm = Number(el.volBgm.value) / 100;
    audio.setBgmVolume(world.settings.bgm);
  });
  el.shake.addEventListener("change", () => {
    world.settings.shake = el.shake.checked;
  });
  el.mute.addEventListener("change", () => {
    world.settings.muted = el.mute.checked;
    audio.setMuted(world.settings.muted);
  });

  function setPaused(paused) {
    world.paused = paused;
    el.pause.hidden = !paused;
    if (!paused) el.confirm.hidden = true;
  }

  function sync() {
    el.kills.textContent = formatNum(world.totalKills);
    el.gold.textContent = formatGold(world.gold);

    const boss = world.boss && world.boss.alive ? world.boss : null;
    el.wave.textContent = `WAVE ${world.wave}  ${waveFlavor(world.wave)}`;
    if (boss) {
      const ratio = Math.max(0, boss.hp / boss.maxHp);
      el.expFill.style.width = "0%";
      el.expText.textContent = "BOSS";
      el.boss.classList.add("show");
      el.bossFill.style.width = `${ratio * 100}%`;
      el.bossText.textContent = `BOSS ${Math.ceil(ratio * 100)}%`;
    } else {
      const need = waveKillNeed(world.wave);
      const ratio = Math.max(0, Math.min(1, world.waveKills / need));
      el.expFill.style.width = `${ratio * 100}%`;
      el.expText.textContent = `次のウェーブ ${Math.floor(ratio * 100)}%`;
      el.boss.classList.remove("show");
    }

    if (world.combo >= 3 && world.comboTimer > 0) {
      el.combo.hidden = false;
      el.combo.textContent = `${world.combo} コンボ`;
      el.combo.classList.toggle("hot", world.combo >= 10);
      el.combo.classList.toggle("max", world.combo >= 50);
      el.combo.classList.toggle("danger", world.comboTimer < 0.45);
      if (world.combo !== shownCombo) {
        shownCombo = world.combo;
        el.combo.classList.remove("pop");
        void el.combo.offsetWidth;
        el.combo.classList.add("pop");
      }
    } else {
      el.combo.hidden = true;
      shownCombo = 0;
    }

    const slot = world.slot;
    const spinning = slot.phase === "spin" || slot.phase === "lock" || slot.phase === "reach";
    const symSrc = [
      "assets/ui/sym-7.png",
      "assets/ui/sym-blade.png",
      "assets/ui/sym-coin.png",
      "assets/ui/sym-gob.png",
    ];
    el.reels.forEach((reel, i) => {
      const span = reel.querySelector("span");
      const img = reel.querySelector("img");
      span.textContent = faces[slot.face[i]];
      span.className = faceClass[slot.face[i]];
      const src = symSrc[slot.face[i]];
      if (img.getAttribute("src") !== src) img.src = src;
      reel.classList.toggle("spin", spinning && i >= slot.lock);
    });
    const slotOpen = world.phase >= 3;
    el.slot.hidden = true;
    if (slotOpen && !world.paused && spinning) audio.startLoop("slot_spin");
    else audio.stopLoop("slot_spin");

    const offer = phaseView(world.phase);
    const heroOffer = world.phase >= 6 && !world.hero;
    el.hearts.textContent = String(world.hearts);
    el.phaseRow.hidden = heroOffer ? false : !offer.next;
    if (heroOffer) {
      el.phaseRow.classList.add("solo");
      el.phaseBuy.classList.add("gold");
      el.phaseBuy.querySelector("b").textContent = "勇鋸";
      el.phaseBuy.querySelector("i").textContent = formatGold(PHYSICS.heroCost);
      const icon = el.phaseBuy.querySelector("img");
      if (icon.getAttribute("src") !== "assets/ui/sym-blade.png") icon.src = "assets/ui/sym-blade.png";
      el.phaseBuy.classList.toggle("afford", world.gold >= PHYSICS.heroCost);
      el.phaseShadow.hidden = true;
    } else if (offer.next) {
      el.phaseBuy.classList.remove("gold");
      el.phaseRow.classList.toggle("solo", !offer.shadow);
      el.phaseBuy.querySelector("b").textContent = offer.next.name;
      el.phaseBuy.querySelector("i").textContent = String(offer.next.cost);
      const icon = el.phaseBuy.querySelector("img");
      if (icon.getAttribute("src") !== offer.next.icon) icon.src = offer.next.icon;
      el.phaseBuy.classList.toggle("afford", world.hearts >= offer.next.cost);
      el.phaseShadow.hidden = !offer.shadow;
    }

    el.actPush.hidden = true;
    el.actPush.textContent = "";
    el.actHold.hidden = true;
    el.actHold.textContent = "";
    el.frontBar.hidden = true;
    el.actMill.hidden = true;
    el.actMill.textContent = "";
    el.actKing.hidden = true;
    el.actKing.textContent = "";
    el.actHome.hidden = true;
    el.actHome.textContent = "";
    el.mill.hidden = true;
    el.works.hidden = true;

    if (world.cleared) {
      el.result.hidden = false;
      el.resultTime.textContent = clock(world.clearTime || world.time);
      el.resultWave.textContent = String(world.wave);
      el.resultKills.textContent = formatNum(world.totalKills);
      el.resultGold.textContent = formatGold(world.gold);
    } else {
      el.result.hidden = true;
    }

    const onField = world.phase >= 3 && world.banner && !world.banner.startsWith("WAVE ");
    if (world.bannerT > 0 && world.banner && !onField) {
      el.banner.hidden = false;
      el.banner.textContent = world.banner;
      const superBanner = world.banner === "スーパーフィーバー";
      const fever = world.banner === "フィーバータイム" || superBanner;
      el.banner.classList.toggle("fever", fever);
      el.banner.classList.toggle("super", superBanner);
      el.banner.classList.toggle("wave", world.banner.startsWith("WAVE "));
      el.banner.classList.toggle("over", world.phase >= 3 && !world.banner.startsWith("WAVE "));
    } else {
      el.banner.hidden = true;
      el.banner.classList.remove("fever", "super", "wave", "over");
    }

    const best = recommend(world.upgrades, world.wave, world.phase);
    for (const def of UPGRADES) {
      const btn = rows.get(def.id);
      const level = world.upgrades[def.id];
      const cap = upgradeMax(def.id, world.phase);
      const abs = upgradeMax(def.id);
      const maxed = level >= abs;
      const held = level >= cap;
      const needSaw = world.upgrades.sawCount < 1 && def.id !== "sawCount";
      const cost = held ? 0 : upgradeCost(def.id, level);
      btn.querySelector(".nm").textContent = def.id === "sawCount" && level === 0 ? "鋸を入れる" : def.name;
      btn.querySelector(".lv").textContent = maxed ? "最大" : `Lv.${level}`;
      btn.querySelector(".cost").textContent = maxed ? "—" : held ? "上限" : formatGold(cost);
      btn.classList.toggle("best", def.id === best && !held && !needSaw);
      btn.classList.toggle("afford", !held && !needSaw && world.gold >= cost);
      btn.disabled = held || needSaw;
      if (!btn.classList.contains("nope")) continue;
    }
    for (const [id, btn] of traitBtns) {
      const owned = world.trait === id;
      const taken = !!world.trait;
      btn.classList.toggle("on", owned);
      btn.classList.toggle("afford", !taken && world.upgrades.sawCount >= 1 && world.gold >= PHYSICS.traitCost);
      btn.disabled = taken || world.upgrades.sawCount < 1;
      btn.querySelector("i").textContent = owned ? "済" : taken ? "" : formatGold(PHYSICS.traitCost);
    }
    document.querySelectorAll(".up.nope, .trait.nope, #phase-buy.nope, #works button.nope, #mill-burn.nope").forEach((btn) => {
      if (!btn.dataset.until) btn.dataset.until = String(performance.now() + 180);
      if (performance.now() > Number(btn.dataset.until)) {
        btn.classList.remove("nope");
        delete btn.dataset.until;
      }
    });

    el.pause.classList.toggle("dim", world.paused);
  }

  return { sync, setPaused };
}
