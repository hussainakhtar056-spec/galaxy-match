// Google AdMob ads + consent popup (via @capacitor-community/admob).
// Runs only inside the Android app; in a normal browser every call is a no-op
// (the "+5 moves" button then works without an ad, for testing).
(() => {
  "use strict";

  // ===================== CONFIG =====================
  // TESTING = true  -> Google's demo ad units (always fill, safe to tap). Use this
  //                    for the closed test: real ads only serve once the app is
  //                    public on Google Play and linked/approved in AdMob.
  // TESTING = false -> the real Galaxy Match ad units below (earn money). Switch
  //                    this before the production release.
  const TESTING = true;
  const REAL_IDS = {
    interstitial: "ca-app-pub-9092042186843554/3786318171", // Galaxy Interstitial
    rewarded: "ca-app-pub-9092042186843554/5819399231", // Galaxy Rewarded (+5 moves)
  };
  const TEST_IDS = {
    interstitial: "ca-app-pub-3940256099942544/1033173712", // Google demo interstitial
    rewarded: "ca-app-pub-3940256099942544/5224354917", // Google demo rewarded
  };
  const INTERSTITIAL_ID = TESTING ? TEST_IDS.interstitial : REAL_IDS.interstitial;
  const REWARDED_ID = TESTING ? TEST_IDS.rewarded : REAL_IDS.rewarded;
  const INTERSTITIAL_EVERY = 3; // one interstitial every N level starts...
  const FIRST_LEVEL_WITH_ADS = 4; // ...but never before this level
  // ==================================================

  const cap = window.Capacitor;
  const isNative = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const AdMob = isNative ? cap.registerPlugin("AdMob") : null;

  let canRequestAds = false, ready = false, listening = false, starting = false;
  let interstitialReady = false, rewardedReady = false, rewardedLoading = false;
  let lastIssue = "starting"; // short reason, shown next to "not ready" in test builds
  let levelStarts = 0;
  let pendingReward = null; // { earned, resolve } while a rewarded ad is on screen
  const log = (...a) => console.log("[ads]", ...a);
  const note = (s) => { lastIssue = s; log(s); };
  const errText = (e) => {
    if (!e) return "?";
    const m = e.message || e.errorMessage || e.code || (typeof e === "string" ? e : JSON.stringify(e));
    return String(m).slice(0, 90);
  };

  async function gatherConsent() {
    // Shows Google's consent popup where the law requires it (EEA, UK, Switzerland, some US states).
    let info = await AdMob.requestConsentInfo(TESTING ? { debugGeography: 0 } : {});
    if (!info.canRequestAds && info.isConsentFormAvailable && info.status === "REQUIRED") info = await AdMob.showConsentForm();
    canRequestAds = !!info.canRequestAds;
    note("consent " + info.status + (canRequestAds ? "" : " (ads not allowed yet)"));
    const btn = document.getElementById("privacyBtn");
    if (btn) btn.classList.toggle("hidden", info.privacyOptionsRequirementStatus !== "REQUIRED");
    log("consent", info);
  }

  async function prepareInterstitial() {
    try { await AdMob.prepareInterstitial({ adId: INTERSTITIAL_ID, isTesting: TESTING }); interstitialReady = true; }
    catch (e) { interstitialReady = false; log("interstitial load failed", e); }
  }
  async function prepareRewarded() {
    if (rewardedLoading || rewardedReady) return;
    rewardedLoading = true;
    try { await AdMob.prepareRewardVideoAd({ adId: REWARDED_ID, isTesting: TESTING }); rewardedReady = true; note("video ready"); }
    catch (e) { rewardedReady = false; note("video load failed: " + errText(e)); setTimeout(prepareRewarded, 15000); }
    finally { rewardedLoading = false; }
  }
  function finishReward() {
    if (!pendingReward) return;
    const { earned, resolve } = pendingReward; pendingReward = null;
    resolve(earned); prepareRewarded();
  }

  async function startAds() {
    if (ready || !canRequestAds) return;
    await AdMob.initialize({ initializeForTesting: TESTING });
    if (!listening) {
      listening = true;
      await AdMob.addListener("interstitialAdDismissed", prepareInterstitial);
      await AdMob.addListener("interstitialAdFailedToShow", prepareInterstitial);
      // Rewarded: the reward event fires only if the video was watched; dismiss fires either way.
      await AdMob.addListener("onRewardedVideoAdReward", () => pendingReward && (pendingReward.earned = true));
      await AdMob.addListener("onRewardedVideoAdDismissed", finishReward);
      await AdMob.addListener("onRewardedVideoAdFailedToShow", finishReward);
    }
    ready = true;
    prepareInterstitial(); prepareRewarded();
  }

  async function start() {
    if (!AdMob || starting || ready) return;
    starting = true;
    try { await gatherConsent(); } catch (e) { note("consent error: " + errText(e)); }
    try { await startAds(); } catch (e) { note("ads start error: " + errText(e)); }
    starting = false;
    // Consent or start-up failed (e.g. no internet at launch): try again a bit later.
    if (!ready) setTimeout(start, 20000);
  }

  window.Ads = {
    native: isNative,
    // Called by the game every time a level starts.
    onLevelStart(level) {
      if (!AdMob || !ready || level < FIRST_LEVEL_WITH_ADS) return;
      levelStarts++;
      if (levelStarts % INTERSTITIAL_EVERY === 0 && interstitialReady) {
        interstitialReady = false;
        AdMob.showInterstitial().catch(e => { log("interstitial show failed", e); prepareInterstitial(); });
      }
    },
    // Is a rewarded video ready? (In a browser: always, with a pretend ad.)
    rewardedAvailable() { return AdMob ? ready && rewardedReady : true; },
    // Shows a rewarded video. Resolves true only if the player watched it to the end.
    showRewarded() {
      if (!AdMob) return new Promise(r => setTimeout(() => r(true), 600));
      if (!ready || !rewardedReady || pendingReward) return Promise.resolve(false);
      rewardedReady = false;
      return new Promise(resolve => {
        pendingReward = { earned: false, resolve };
        AdMob.showRewardVideoAd().then(() => pendingReward && (pendingReward.earned = true)).catch(e => { log("rewarded show failed", e); finishReward(); });
      });
    },
    // Waits up to `ms` for a rewarded video to finish loading (starts loading it if needed).
    async waitForRewarded(ms) {
      if (!AdMob) return true;
      if (!ready) start(); else prepareRewarded();
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (ready && rewardedReady) return true;
        await new Promise(r => setTimeout(r, 300));
      }
      return ready && rewardedReady;
    },
    // Short ad status for test builds (empty in the store build).
    status() { return TESTING ? lastIssue : ""; },
    // "Privacy settings" button: lets players change their ad consent.
    async openPrivacyOptions() {
      if (!AdMob) return;
      try { await AdMob.showPrivacyOptionsForm(); await gatherConsent(); await startAds(); }
      catch (e) { log("privacy options error", e); }
    },
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
