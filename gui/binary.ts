import { createHash } from "node:crypto"
import { constants } from "node:fs"
import { access, chmod, mkdir, rename, rm, stat, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

export interface DiscordBinaryAsset {
  asset: string
  sha256: string
}

export const DISCORD_BINARY_RELEASE_URL =
  "https://github.com/openplugins-io/opencode-discord-status/releases/download/v1.1.0"

export const DISCORD_BINARY_ASSETS: Record<string, DiscordBinaryAsset> = {
  "darwin-x64": {
    asset: "opencode-discord-status-darwin-amd64",
    sha256: "33491fc7dd7eff82b6f1e32e3be263c421163e150887fa12be50f6e60129c40b",
  },
  "darwin-arm64": {
    asset: "opencode-discord-status-darwin-arm64",
    sha256: "caf08ecfd9d2fe4ee31598659d5c3e30a169d56c1e285e6430dfee2e3cd5574f",
  },
  "linux-x64": {
    asset: "opencode-discord-status-linux-amd64",
    sha256: "bb2fd6551d02057733ce0bf9239b2628943b93c75f64161cc5fd17780e1a360e",
  },
  "linux-arm64": {
    asset: "opencode-discord-status-linux-arm64",
    sha256: "59be75d4c4a7ec8fad6d898ca1bd60c94d1c396fd480232d27858ee74afd1ea4",
  },
  "win32-x64": {
    asset: "opencode-discord-status-windows-amd64.exe",
    sha256: "b0a63ec8ccc759f66c5c3064de930068b1c75e6cc908667d086b888defb55541",
  },
}

const MAX_BINARY_BYTES = 64 * 1024 * 1024
const DEFAULT_TIMEOUT_MS = 120_000
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

export function resolveDiscordBinaryPath(
  root: string,
  platform: NodeJS.Platform = process.platform,
): string {
  const name = platform === "win32" ? "opencode-discord-status.exe" : "opencode-discord-status"
  return join(root, "bin", name)
}

export function discordBinaryAsset(
  platform: NodeJS.Platform,
  arch: string,
  assets: Record<string, DiscordBinaryAsset> = DISCORD_BINARY_ASSETS,
): DiscordBinaryAsset | undefined {
  if (platform === "win32") {
    return arch === "x64" ? assets["win32-x64"] : undefined
  }
  if (platform !== "darwin" && platform !== "linux") return undefined
  if (arch !== "x64" && arch !== "arm64") return undefined
  return assets[`${platform}-${arch}`]
}

async function hasExecutable(path: string, platform: NodeJS.Platform): Promise<boolean> {
  try {
    const info = await stat(path)
    if (!info.isFile()) return false
    if (platform !== "win32") await access(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}

function errorDetail(cause: unknown): string {
  if (cause instanceof Error) return cause.message.trim() || cause.name || "network error"
  return String(cause).trim() || "network error"
}

function downloadFailure(cause: unknown): Error {
  return new Error(
    `Could not download opencode-discord-status binary: ${errorDetail(cause)}`,
    { cause },
  )
}

export interface EnsureDiscordBinaryOptions {
  root?: string
  platform?: NodeJS.Platform
  arch?: string
  fetchImpl?: typeof fetch
  assets?: Record<string, DiscordBinaryAsset>
  timeoutMs?: number
}

export async function ensureDiscordBinary(
  options: EnsureDiscordBinaryOptions = {},
): Promise<string> {
  const root = options.root ?? ROOT
  const platform = options.platform ?? process.platform
  const arch = options.arch ?? process.arch
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const assets = options.assets ?? DISCORD_BINARY_ASSETS
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const destination = resolveDiscordBinaryPath(root, platform)

  if (await hasExecutable(destination, platform)) return destination

  const asset = discordBinaryAsset(platform, arch, assets)
  if (!asset) {
    throw new Error(`Unsupported platform ${platform}/${arch} for opencode-discord-status.`)
  }
  if (typeof fetchImpl !== "function") {
    throw new Error("No fetch implementation available to download the opencode-discord-status binary.")
  }

  let response: Response
  try {
    response = await fetchImpl(`${DISCORD_BINARY_RELEASE_URL}/${asset.asset}`, {
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (cause) {
    throw downloadFailure(cause)
  }
  if (!response.ok) {
    throw new Error(
      `Could not download opencode-discord-status binary (HTTP ${response.status} ${response.statusText}).`,
    )
  }

  let bytes: Uint8Array
  try {
    bytes = new Uint8Array(await response.arrayBuffer())
  } catch (cause) {
    throw downloadFailure(cause)
  }
  if (bytes.byteLength > MAX_BINARY_BYTES) {
    throw new Error("Downloaded opencode-discord-status binary is unexpectedly large.")
  }
  const digest = createHash("sha256").update(bytes).digest("hex")
  if (digest !== asset.sha256) {
    throw new Error(
      `Downloaded opencode-discord-status binary failed SHA-256 verification (expected ${asset.sha256}, got ${digest}).`,
    )
  }

  await mkdir(dirname(destination), { recursive: true })
  const temporary = `${destination}.tmp-${process.pid}-${Date.now()}`
  try {
    await writeFile(temporary, bytes, { mode: 0o755 })
    if (platform !== "win32") await chmod(temporary, 0o755)
    await rename(temporary, destination)
  } catch (cause) {
    await rm(temporary, { force: true }).catch(() => {})
    throw cause
  }
  return destination
}
