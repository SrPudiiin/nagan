export type LineTone = "text" | "dim" | "ok" | "fail" | "warn";

export interface TextStep {
  kind: "text";
  text: string;
  tone: LineTone;
  /** pause after the line, ms */
  pause?: number;
  typed?: boolean;
}

export interface LoadStep {
  kind: "load";
  name: string;
  result: "OK" | "FAIL";
}

export type BootStep = TextStep | LoadStep;

export const LOAD_FILES = [
  "terrain",
  "characters",
  "skills",
  "inventory",
  "quests",
  "world_rank",
] as const;

export const FAILING_PROCESS = "revive.sistem";

/** Subliminal line glitched onto black during the CMD -> welcome transition. */
export const ANOMALY_TEXT = "D0 YOU W4NN4 PL4Y?";
/** How long that glitch stays on screen, ms. */
export const ANOMALY_FLASH_MS = 2000;
/** Small chance the anomaly shows up at all on a given boot (0..1). */
export const ANOMALY_CHANCE = 0.18;

/** Roll whether the anomaly appears this boot. */
export function shouldShowAnomaly(rand: () => number = Math.random): boolean {
  return rand() < ANOMALY_CHANCE;
}



export const BOOT_SCRIPT: BootStep[] = [
  { kind: "text", text: "Microsoft Windows [Version 10.0.19045.4046]", tone: "text" },
  { kind: "text", text: "(c) Microsoft Corporation. All rights reserved.", tone: "text", pause: 500 },
  { kind: "text", text: "", tone: "text" },
  { kind: "text", text: "C:\\SYSTEM> boot_player.exe", tone: "text", typed: true, pause: 600 },
  { kind: "text", text: "", tone: "text" },
  { kind: "text", text: "[BOOT] Initializing Player System...", tone: "dim", pause: 450 },
  { kind: "text", text: "[BOOT] Establishing connection...", tone: "dim", pause: 600 },
  { kind: "text", text: "[BOOT] Accessing world database...", tone: "dim", pause: 700 },
  { kind: "text", text: "", tone: "text" },
  { kind: "text", text: "[OK] Connection established.", tone: "ok", pause: 250 },
  { kind: "text", text: "[OK] World database accessed.", tone: "ok", pause: 500 },
  { kind: "text", text: "", tone: "text" },
  ...LOAD_FILES.map((name): LoadStep => ({ kind: "load", name, result: "OK" })),
  { kind: "load", name: FAILING_PROCESS, result: "FAIL" },
  { kind: "text", text: "", tone: "text" },
  { kind: "text", text: "[ERROR] revive.sistem not responding.", tone: "fail", pause: 500 },
  { kind: "text", text: "[WARNING] Critical process terminated.", tone: "warn", pause: 500 },
  { kind: "text", text: "[WARNING] Continuing initialization...", tone: "warn", pause: 900 },
];

/** Dotted label like "terrain ................" padded to a fixed width. */
export function loadLabel(name: string, width = 24): string {
  const dots = Math.max(3, width - name.length);
  return `[loading] ${name} ${".".repeat(dots)}`;
}

/** Next percentage step with natural variation. */
export function nextPercent(current: number, rand: () => number = Math.random): number {
  const jump = 1 + Math.floor(rand() * 9);
  return Math.min(100, current + jump);
}
