// Collects microphone sound on the browser's sound thread, which keeps running while the page is hidden,
// and hands it over in blocks. It holds no site data.
class CaptionTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(4096);
    this.filled = 0;
  }
  process(inputs) {
    const sound = inputs[0] && inputs[0][0];
    if (!sound) return true;
    let at = 0;
    while (at < sound.length) {
      const take = Math.min(sound.length - at, this.block.length - this.filled);
      this.block.set(sound.subarray(at, at + take), this.filled);
      this.filled += take;
      at += take;
      if (this.filled === this.block.length) {
        this.port.postMessage(this.block, [this.block.buffer]);
        this.block = new Float32Array(4096);
        this.filled = 0;
      }
    }
    return true;
  }
}
registerProcessor("caption-tap", CaptionTap);
