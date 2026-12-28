import { captionSampleRate, readCaptionText, toPcm16 } from "@/lib/voice-captions";

/**
 * Sends my own microphone to the captioning service while captions are on and I am unmuted, and hands back
 * each finished sentence. Nothing is sent while I am muted or captions are off: the session is closed then.
 */
export class CaptionStream {
  private ctx: AudioContext | null = null;
  private graph: { track: MediaStreamTrack; nodes: AudioNode[] } | null = null;
  private socket: WebSocket | null = null;
  private opening = false;
  private wanted = false;
  private stopped = false;
  private failures = 0;
  private retryAt = 0;
  private module: Promise<boolean> | null = null;

  constructor(private readonly open: (sampleRate: number) => Promise<string | null>, private readonly onText: (text: string) => void) {
    document.addEventListener("visibilitychange", this.wake);
  }

  /** Call whenever something changes: `track` is my microphone, `sending` is "captions on and I am unmuted". */
  feed(track: MediaStreamTrack | null, sending: boolean) {
    if (this.stopped) return;
    this.wanted = sending && track !== null && track.readyState === "live";
    if (!this.wanted || !track) { this.closeSocket(); this.dropGraph(); return; }
    if (this.graph?.track !== track) { this.dropGraph(); this.listen(track); }
    this.connect();
  }

  stop() {
    this.stopped = true;
    document.removeEventListener("visibilitychange", this.wake);
    this.wanted = false;
    this.closeSocket();
    this.dropGraph();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }

  private listen(track: MediaStreamTrack) {
    try {
      this.ctx ??= new AudioContext();
      const ctx = this.ctx;
      void ctx.resume().catch(() => undefined);
      const source = ctx.createMediaStreamSource(new MediaStream([track]));
      const graph = { track, nodes: [source] as AudioNode[] };
      this.graph = graph;
      const send = (samples: Float32Array) => {
        const live = this.socket;
        if (!this.wanted || !live || live.readyState !== WebSocket.OPEN) return;
        live.send(toPcm16(samples).buffer as ArrayBuffer);
      };
      void this.soundThread(ctx).then((ready) => {
        if (this.graph !== graph || this.stopped) return;
        const quiet = ctx.createGain();
        quiet.gain.value = 0;
        let tap: AudioNode;
        if (ready) {
          // Collected on the browser's sound thread, so a hidden or busy page does not drop words.
          const node = new AudioWorkletNode(ctx, "caption-tap");
          node.port.onmessage = (event: MessageEvent<Float32Array>) => { send(event.data); };
          tap = node;
        } else {
          // Older browsers: the page itself collects the sound.
          const old = ctx.createScriptProcessor(4096, 1, 1);
          old.onaudioprocess = (event) => { send(event.inputBuffer.getChannelData(0)); };
          tap = old;
        }
        source.connect(tap);
        tap.connect(quiet);
        quiet.connect(ctx.destination);
        graph.nodes.push(tap, quiet);
      }).catch(() => { if (this.graph === graph) this.graph = null; });
    } catch { this.graph = null; }
  }

  private soundThread(ctx: AudioContext): Promise<boolean> {
    if (!("audioWorklet" in ctx) || typeof AudioWorkletNode === "undefined") return Promise.resolve(false);
    this.module ??= ctx.audioWorklet.addModule("/caption-tap.js").then(() => true, () => false);
    return this.module;
  }

  /** Back on screen: some phones pause sound capture or drop the connection while the page is hidden. */
  private readonly wake = () => {
    if (document.hidden || this.stopped) return;
    void this.ctx?.resume().catch(() => undefined);
    if (this.wanted) this.connect();
  };

  private dropGraph() {
    for (const node of this.graph?.nodes ?? []) { try { node.disconnect(); } catch { /* already apart */ } }
    this.graph = null;
  }

  private connect() {
    const ctx = this.ctx;
    if (this.socket || this.opening || !ctx || !this.graph || this.failures >= 5 || Date.now() < this.retryAt) return;
    const rate = captionSampleRate(ctx.sampleRate);
    if (rate === null) { this.failures = 5; return; }
    this.opening = true;
    void this.open(rate).then((url) => {
      if (!url) throw new Error("no session");
      if (this.stopped || !this.wanted) return;
      const socket = new WebSocket(url);
      socket.binaryType = "arraybuffer";
      socket.onopen = () => { this.failures = 0; };
      socket.onmessage = (event) => {
        const text = readCaptionText(event.data);
        if (text) this.onText(text);
      };
      socket.onclose = () => { if (this.socket === socket) this.socket = null; };
      socket.onerror = () => { this.fail(); };
      this.socket = socket;
    }).catch(() => { this.fail(); }).finally(() => { this.opening = false; });
  }

  private fail() {
    this.failures += 1;
    this.retryAt = Date.now() + 5_000 * this.failures;
  }

  private closeSocket() {
    const socket = this.socket;
    this.socket = null;
    if (!socket) return;
    try {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "stop_recording" }));
      socket.close();
    } catch { /* already closed */ }
  }
}
