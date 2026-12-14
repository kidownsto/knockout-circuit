/**
 * Lightweight Ad & Rewarded Unlock Manager for Public Web Game Deployment.
 *
 * - When AD_PROVIDER="adsense" and AD_CLIENT_ID="ca-pub-..." are set in server env vars
 *   (e.g. Render dashboard), real Google AdSense / H5 Games Ads load automatically.
 * - When unconfigured (default "none"), renders clean non-intrusive retro sponsor slots
 *   and a 3-second preview countdown for rewarded special character unlocks!
 */
export class AdManager {
  constructor() {
    this.config = { provider: "none", clientId: "", bannerSlot: "", resultSlot: "" };
    this._scriptLoaded = false;
    this._mountedSlots = new Set();
    this._unlockedSpecial = localStorage.getItem("kc_special_unlocked") === "1";
  }

  init(adConfig) {
    if (!adConfig) return;
    this.config = { ...this.config, ...adConfig };

    if (this.config.provider === "adsense" && this.config.clientId && !this._scriptLoaded) {
      this._scriptLoaded = true;
      // Only append script dynamically if server didn't already inject it into <head>
      const existing = document.querySelector('script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]');
      if (!existing) {
        const sc = document.createElement("script");
        sc.async = true;
        sc.crossOrigin = "anonymous";
        sc.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(
          this.config.clientId
        )}`;
        document.head.appendChild(sc);
      }
      window.adsbygoogle = window.adsbygoogle || [];
      window.adBreak =
        window.adBreak ||
        function (o) {
          window.adsbygoogle.push(o);
        };
    }

    this.mountBanner("ad-slot-home", this.config.bannerSlot);
    this.mountBanner("ad-slot-podium", this.config.resultSlot || this.config.bannerSlot);
  }

  isSpecialUnlocked() {
    return this._unlockedSpecial;
  }

  unlockSpecial() {
    this._unlockedSpecial = true;
    localStorage.setItem("kc_special_unlocked", "1");
  }

  mountBanner(containerId, slotId) {
    const el = document.getElementById(containerId);
    if (!el || this._mountedSlots.has(containerId)) return;
    this._mountedSlots.add(containerId);

    if (this.config.provider === "adsense" && this.config.clientId && slotId) {
      el.innerHTML = `
        <ins class="adsbygoogle"
          style="display:block;width:100%;min-height:68px"
          data-ad-client="${this.config.clientId}"
          data-ad-slot="${slotId}"
          data-ad-format="horizontal"
          data-full-width-responsive="true"></ins>
      `;
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {}
    } else {
      el.innerHTML = `
        <div class="ad-placeholder">
          <span class="ad-tag">AD SLOT</span>
          <span>레트로 8인 멀티플레이어 아케이드 · 무료 운영을 위한 광고 배너 영역 (AdSense ID 연결 시 자동 표시)</span>
        </div>
      `;
    }
  }

  /**
   * Non-intrusive interstitial hook called ONLY after a full match completes
   * when returning to the lobby (never interrupts mid-round sync!).
   */
  showPostMatchAd(onDone) {
    if (this.config.provider === "adsense" && typeof window.adBreak === "function") {
      let finished = false;
      const doneOnce = () => {
        if (finished) return;
        finished = true;
        onDone();
      };
      const fallbackTimer = setTimeout(doneOnce, 1800);
      try {
        window.adBreak({
          type: "next",
          name: "post_match_return",
          adBreakDone: () => {
            clearTimeout(fallbackTimer);
            doneOnce();
          },
        });
        return;
      } catch {
        clearTimeout(fallbackTimer);
      }
    }
    onDone();
  }

  /**
   * Rewarded Ad hook to unlock Special Pixel Characters (Golden Knight & Astronaut).
   */
  showRewardedUnlock(onReward) {
    if (this.config.provider === "adsense" && typeof window.adBreak === "function") {
      let handled = false;
      try {
        window.adBreak({
          type: "reward",
          name: "unlock_special_skins",
          beforeReward: (showAdFn) => {
            handled = true;
            showAdFn();
          },
          adViewed: () => {
            this.unlockSpecial();
            onReward();
          },
          adDismissed: () => {},
          adBreakDone: () => {
            if (!handled) this._runPreviewUnlockModal(onReward);
          },
        });
        return;
      } catch {}
    }
    this._runPreviewUnlockModal(onReward);
  }

  _runPreviewUnlockModal(onReward) {
    const modal = document.getElementById("reward-modal");
    const countEl = document.getElementById("reward-countdown");
    const closeBtn = document.getElementById("btn-reward-cancel");
    if (!modal || !countEl) {
      this.unlockSpecial();
      onReward();
      return;
    }

    modal.classList.remove("hidden");
    let left = 3;
    countEl.textContent = String(left);

    const timer = setInterval(() => {
      left -= 1;
      countEl.textContent = String(Math.max(0, left));
      if (left <= 0) {
        clearInterval(timer);
        modal.classList.add("hidden");
        this.unlockSpecial();
        onReward();
      }
    }, 1000);

    if (closeBtn) {
      closeBtn.onclick = () => {
        clearInterval(timer);
        modal.classList.add("hidden");
      };
    }
  }
}
