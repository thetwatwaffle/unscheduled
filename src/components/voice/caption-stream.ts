import { CAPTION_BACKLOG_SECONDS, CAPTION_RESUME_MS, CaptionBacklog, captionSampleRate, readCaptionAck, readCaptionText, toPcm16 } from "@/lib/voice-captions";

/**
 * Sends my own microphone to the captioning service while captions are on and I am unmuted, and hands back
 * each finished sentence. Nothing is sent while I am muted or captions are off: the session is closed then.
 * A dropped connection is picked up by itself: the same session is reopened and the sound the service had not
 * confirmed is sent again, as the service's own kits do.
 */
export class CaptionStream {
  private ctx: AudioContext | null = null;
  private graph: { track: MediaStreamTrack; nodes: AudioNode[] } | null = null;
  private socket: WebSocket | null = null;
  private opening = false;
  private wanted = false;
  private stopped = false;
  private failures = 0;
  private timer: number | null = null;
  /** The running session's address; reopening it continues the same session. */
  private url: string | null = null;
  private droppedAt = 0;
  private resumeTries = 0;
  private unsupported = false;
  private backlog: CaptionBacklog | null = null;
  private module: Promise<boolean> | null = null;

  constructor(private readonly open: (sampleRate: number) => Promise<string | null>, private readonly onText: (text: string) => void) {
    document.addEventListener("visibilitychange", this.wake);
    window.addEventListener("online", this.wake);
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
    window.removeEventListener("online", this.wake);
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
        if (!this.wanted || this.unsupported) return;
        const bytes = toPcm16(samples).buffer as ArrayBuffer;
        // Kept until the service confirms it, so a dropped connection loses no words.
        this.backlog ??= new CaptionBacklog(ctx.sampleRate * 2 * CAPTION_BACKLOG_SECONDS);
        this.backlog.add(bytes);
        const live = this.socket;
        if (live && live.readyState === WebSocket.OPEN) live.send(bytes);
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

  /** Back on screen or back online: some phones pause sound capture or drop the connection while the page is hidden. */
  private readonly wake = () => {
    if (document.hidden || this.stopped) return;
    void this.ctx?.resume().catch(() => undefined);
    this.failures = 0;
    if (this.wanted) this.connect();
  };

  private dropGraph() {
    for (const node of this.graph?.nodes ?? []) { try { node.disconnect(); } catch { /* already apart */ } }
    this.graph = null;
  }

  private connect() {
    const ctx = this.ctx;
    if (this.timer !== null) { window.clearTimeout(this.timer); this.timer = null; }
    if (this.socket || this.opening || !ctx || !this.graph || this.unsupported || this.stopped || !this.wanted) return;
    const rate = captionSampleRate(ctx.sampleRate);
    if (rate === null) { this.unsupported = true; return; }
    // The same session can be picked up for a few minutes, as long as no sound had to be thrown away meanwhile.
    const resume = this.url !== null && this.resumeTries < 3 && !this.backlog?.lost && Date.now() - this.droppedAt < CAPTION_RESUME_MS ? this.url : null;
    if (resume) { this.resumeTries += 1; this.attach(resume); return; }
    this.url = null;
    this.opening = true;
    void this.open(rate).then((url) => {
      if (!url) throw new Error("no session");
      if (this.stopped || !this.wanted) return;
      this.url = url;
      this.resumeTries = 0;
      this.backlog?.restart();
      this.attach(url);
    }).catch(() => { this.retry(); }).finally(() => { this.opening = false; });
  }

  private attach(url: string) {
    let socket: WebSocket;
    try { socket = new WebSocket(url); } catch { this.retry(); return; }
    socket.binaryType = "arraybuffer";
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.failures = 0;
      this.resumeTries = 0;
      this.droppedAt = 0;
      for (const bytes of this.backlog?.pending() ?? []) socket.send(bytes);
    };
    socket.onmessage = (event) => {
      const confirmed = readCaptionAck(event.data);
      if (confirmed !== null) { if (this.socket === socket) this.backlog?.confirm(confirmed); return; }
      const text = readCaptionText(event.data);
      if (text) this.onText(text);
    };
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      this.socket = null;
      // A normal close means the service ended the session; anything else is a drop, and the session is still there.
      if (event.code === 1000) this.url = null;
      else if (this.droppedAt === 0) this.droppedAt = Date.now();
      this.retry();
    };
    this.socket = socket;
  }

  /** Tries again shortly, waiting longer each time; after several misses it waits for the page to come back or the network to return. */
  private retry() {
    if (this.stopped || !this.wanted || this.timer !== null) return;
    this.failures += 1;
    if (this.failures > 6) return;
    this.timer = window.setTimeout(() => { this.timer = null; this.connect(); }, Math.min(30_000, 500 * 2 ** (this.failures - 1)));
  }

  private closeSocket() {
    const socket = this.socket;
    this.socket = null;
    if (this.timer !== null) { window.clearTimeout(this.timer); this.timer = null; }
    this.url = null;
    this.droppedAt = 0;
    this.resumeTries = 0;
    this.failures = 0;
    this.backlog?.clear();
    if (!socket) return;
    try {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "stop_recording" }));
      socket.close();
    } catch { /* already closed */ }
  }
}
