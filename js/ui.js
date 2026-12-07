import { isBossWave, PHYSICS, upgradeCost, upgradeMax, waveKillNeed } from "./balance.js";
import { UPGRADES, recommend, waveFlavor } from "./content.js";
import { formatGold, formatNum } from "./format.js";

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
    burst: document.querySelector("#burst"),
    burstFill: document.querySelector("#burst-fill"),
    burstText: document.querySelector("#burst-text"),
    combo: document.querySelector("#combo"),
    haul: document.querySelector("#haul"),
    haulFill: document.querySelector("#haul-fill"),
    haulText: document.querySelector("#haul-text"),
    shop: document.querySelector("#shop-list"),
    banner: document.querySelector("#banner"),
    pause: document.querySelector("#pause"),
    confirm: document.querySelector("#confirm"),
    vol: document.querySelector("#vol"),
    shake: document.querySelector("#shake"),
    mute: document.querySelector("#mute"),
  };

  const coarse = matchMedia("(pointer: coarse)").matches;
  const rows = new Map();
  let shownCombo = 0;

  for (const def of UPGRADES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "up";
    btn.innerHTML = `<span class="tag">おすすめ</span><span class="nm"></span><span class="lv"></span><span class="blurb"></span><span class="cost"></span>`;
    btn.addEventListener("click", () => {
      audio.unlock();
      audio.play("ui");
      const ok = world.buy(def.id);
      if (!ok) btn.classList.add("nope");
    });
    btn.querySelector(".nm").textContent = def.name;
    btn.querySelector(".blurb").textContent = def.blurb;
    el.shop.appendChild(btn);
    rows.set(def.id, btn);
  }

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

  el.vol.value = String(Math.round(world.settings.volume * 100));
  el.shake.checked = world.settings.shake;
  el.mute.checked = world.settings.muted;
  el.vol.addEventListener("input", () => {
    world.settings.volume = Number(el.vol.value) / 100;
    audio.setVolume(world.settings.volume);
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
    if (boss) {
      const ratio = Math.max(0, boss.hp / boss.maxHp);
      el.wave.textContent = `WAVE ${world.wave}  巨大ゴブリン`;
      el.expFill.style.width = `${ratio * 100}%`;
      el.expText.textContent = `巨大ゴブリン ${Math.ceil(ratio * 100)}%`;
      el.boss.hidden = false;
      el.bossFill.style.width = `${ratio * 100}%`;
      el.bossText.textContent = `巨大ゴブリン ${Math.ceil(ratio * 100)}%`;
    } else {
      const need = waveKillNeed(world.wave);
      const ratio = Math.max(0, Math.min(1, world.waveKills / need));
      el.wave.textContent = `WAVE ${world.wave}  ${waveFlavor(world.wave)}`;
      el.expFill.style.width = `${ratio * 100}%`;
      el.expText.textContent = `次のウェーブ ${Math.floor(ratio * 100)}%`;
      el.boss.hidden = true;
    }

    const ready = world.energy >= 100 && world.burstT <= 0;
    const bursting = world.burstT > 0;
    el.burst.classList.toggle("ready", ready);
    el.burst.classList.toggle("hot", bursting);
    el.burst.classList.toggle("deny", world.denyT > 0 && !ready);
    const burstRatio = bursting ? world.burstT / 2.25 : world.energy / 100;
    el.burstFill.style.width = `${Math.max(0, Math.min(1, burstRatio)) * 100}%`;
    if (bursting) el.burstText.textContent = "加速中";
    else if (ready) el.burstText.textContent = world.burstUsed ? "準備完了" : coarse ? "タップで加速" : "クリックで加速";
    else el.burstText.textContent = `バースト ${Math.floor(world.energy)}%`;

    const haulRatio = Math.max(0, Math.min(1, world.haul / PHYSICS.haulNeed));
    el.haulFill.style.width = `${haulRatio * 100}%`;
    el.haulText.textContent = `大漁 ${Math.floor(haulRatio * 100)}%`;
    el.haul.classList.toggle("near", haulRatio >= 0.8);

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

    if (world.bannerT > 0 && world.banner) {
      el.banner.hidden = false;
      el.banner.textContent = world.banner;
    } else {
      el.banner.hidden = true;
    }

    const best = recommend(world.upgrades, world.wave);
    for (const def of UPGRADES) {
      const btn = rows.get(def.id);
      const level = world.upgrades[def.id];
      const maxed = level >= upgradeMax(def.id);
      const cost = maxed ? 0 : upgradeCost(def.id, level);
      btn.querySelector(".lv").textContent = maxed ? "最大" : `Lv.${level}`;
      btn.querySelector(".cost").textContent = maxed ? "—" : formatGold(cost);
      btn.classList.toggle("best", def.id === best && !maxed);
      btn.classList.toggle("afford", !maxed && world.gold >= cost);
      btn.disabled = maxed;
      if (!btn.classList.contains("nope")) continue;
    }
    document.querySelectorAll(".up.nope").forEach((btn) => {
      if (!btn.dataset.until) btn.dataset.until = String(performance.now() + 180);
      if (performance.now() > Number(btn.dataset.until)) {
        btn.classList.remove("nope");
        delete btn.dataset.until;
      }
    });

    el.pause.classList.toggle("dim", world.paused);
    if (isBossWave(world.wave) && boss) el.boss.classList.add("show");
  }

  return { sync, setPaused };
}
