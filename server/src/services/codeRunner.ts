/**
 * Sandboxed-ish code execution.
 * Prefer Docker (--network none) when DOCKER_ENABLED=true.
 * JavaScript can fall back to Node vm with timeout when Docker is off.
 */

import { spawn } from "node:child_process";
import { writeFile, unlink, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import vm from "node:vm";

export type SupportedLanguage = "javascript" | "python" | "java";

export interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  usedDocker: boolean;
}

const TIMEOUT_MS = 15_000;
const MAX_OUTPUT = 200_000;

function truncate(s: string): string {
  if (s.length <= MAX_OUTPUT) return s;
  return s.slice(0, MAX_OUTPUT) + "\n... [output truncated]";
}

function dockerResult(r: {
  stdout: string;
  stderr: string;
  code: number | null;
}): RunResult {
  return {
    stdout: r.stdout,
    stderr: r.stderr,
    exitCode: r.code,
    timedOut: false,
    usedDocker: true,
  };
}

function runDocker(
  args: string[],
  stdin?: string
): Promise<{ stdout: string; stderr: string; code: number | null }> {
  return new Promise((resolve) => {
    const child = spawn("docker", args, {
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr?.on("data", (d) => {
      stderr += d.toString();
    });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
    }, TIMEOUT_MS);
    if (stdin !== undefined) {
      child.stdin?.write(stdin);
      child.stdin?.end();
    }
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ stdout: truncate(stdout), stderr: truncate(stderr), code });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({
        stdout: "",
        stderr: String(err.message),
        code: 1,
      });
    });
  });
}

async function runJsInVm(code: string): Promise<RunResult> {
  const sandboxConsole: { log: (...a: unknown[]) => void } = {
    log: () => {
      /* replaced */
    },
  };
  const logs: string[] = [];
  sandboxConsole.log = (...args: unknown[]) => {
    logs.push(
      args
        .map((a) =>
          typeof a === "string" ? a : JSON.stringify(a, null, 0)
        )
        .join(" ")
    );
  };
  const context = vm.createContext({
    console: sandboxConsole,
    setTimeout: undefined,
    setInterval: undefined,
    require: undefined,
    process: undefined,
    Buffer: undefined,
  });
  try {
    const script = new vm.Script(`"use strict";\n${code}`);
    script.runInContext(context, { timeout: TIMEOUT_MS });
    return {
      stdout: logs.join("\n"),
      stderr: "",
      exitCode: 0,
      timedOut: false,
      usedDocker: false,
    };
  } catch (e: unknown) {
    const err = e as Error & { code?: string };
    const timedOut = err?.code === "ERR_SCRIPT_EXECUTION_TIMEOUT";
    return {
      stdout: logs.join("\n"),
      stderr: err?.message ?? String(e),
      exitCode: 1,
      timedOut,
      usedDocker: false,
    };
  }
}

async function runWithDocker(
  language: SupportedLanguage,
  code: string
): Promise<RunResult> {
  const network = process.env.DOCKER_NETWORK ?? "none";
  const baseDocker = ["run", "--rm", `--network=${network}`, "-i"];

  if (language === "javascript") {
    const r = await runDocker([
      ...baseDocker,
      "node:20-alpine",
      "node",
      "-e",
      code,
    ]);
    return dockerResult(r);
  }

  if (language === "python") {
    const r = await runDocker(
      [...baseDocker, "python:3.12-alpine", "python", "-c", code],
      undefined
    );
    return dockerResult(r);
  }

  if (language === "java") {
    const id = randomBytes(8).toString("hex");
    const dir = join(tmpdir(), `paircoding-java-${id}`);
    await mkdir(dir, { recursive: true });
    const file = join(dir, "Main.java");
    await writeFile(file, code, "utf8");

    const containerPath = "/work/Main.java";
    const r = await runDocker([
      ...baseDocker,
      "-v",
      `${dir}:/work`,
      "-w",
      "/work",
      "eclipse-temurin:21-jdk-alpine",
      "sh",
      "-c",
      `javac ${containerPath} && java Main`,
    ]);

    await unlink(file).catch(() => undefined);

    return dockerResult(r);
  }

  return {
    stdout: "",
    stderr: `Unsupported language: ${language}`,
    exitCode: 1,
    timedOut: false,
    usedDocker: true,
  };
}

const DOCKER_IMAGES_HINT =
  "node:20-alpine, python:3.12-alpine, eclipse-temurin:21-jdk-alpine.";

/**
 * Execute user code with Docker when enabled; otherwise JS uses vm, other languages show guidance.
 */
export async function runCode(
  language: SupportedLanguage,
  code: string
): Promise<RunResult> {
  const dockerEnabled = process.env.DOCKER_ENABLED === "true";

  if (dockerEnabled) {
    try {
      return await runWithDocker(language, code);
    } catch (e) {
      return {
        stdout: "",
        stderr: `Docker execution failed: ${String(e)}`,
        exitCode: 1,
        timedOut: false,
        usedDocker: true,
      };
    }
  }

  if (language === "javascript") {
    return runJsInVm(code);
  }

  return {
    stdout: "",
    stderr: `This language requires Docker. Set DOCKER_ENABLED=true in server/.env, install Docker, and pull: ${DOCKER_IMAGES_HINT}`,
    exitCode: 1,
    timedOut: false,
    usedDocker: false,
  };
}
