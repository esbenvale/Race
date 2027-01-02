import { DefaultLoadingManager } from "three";
/** Optional visual requests never gate simulation. Counters describe real loader
 * requests (not a fake timer); originals remain playable while details arrive. */
export class AssetStatus {
  requested = 0;
  settled = 0;
  failures = 0;
  private failed = new Set<string>();
  start(_url: string, loaded: number, total: number) {
    this.settled = loaded;
    this.requested = total;
  }
  progress(_url: string, loaded: number, total: number) {
    this.settled = loaded;
    this.requested = total;
  }
  fail(url: string) {
    if (!this.failed.has(url)) {
      this.failed.add(url);
      this.failures = this.failed.size;
    }
  }
  get pending() {
    return Math.max(0, this.requested - this.settled);
  }
  get label() {
    return this.pending
      ? `VISUAL DETAIL · ${this.settled} / ${this.requested}${this.failures ? " · FALLBACK ACTIVE" : ""}`
      : this.failures
        ? `VISUAL DETAIL · ${this.failures} UNAVAILABLE · FALLBACK ACTIVE`
        : "VISUAL DETAIL READY";
  }
}
export const assetStatus = new AssetStatus();
DefaultLoadingManager.onStart = (url, loaded, total) =>
  assetStatus.start(url, loaded, total);
DefaultLoadingManager.onProgress = (url, loaded, total) =>
  assetStatus.progress(url, loaded, total);
DefaultLoadingManager.onError = (url) => assetStatus.fail(url);
