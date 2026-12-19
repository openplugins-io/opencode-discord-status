import { createHash } from "node:crypto"
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import {
  discordBinaryAsset,
  ensureDiscordBinary,
  resolveDiscordBinaryPath,
} from "../binary"

const roots: string[] = []

async function tempRoot(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "ods-binary-"))
  roots.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe("discordBinaryAsset", () => {
  it("maps supported platforms and architectures to checksum-pinned assets", () => {
    expect(discordBinaryAsset("darwin", "x64")).toEqual({
      asset: "opencode-discord-status-darwin-amd64",
      sha256: "33491fc7dd7eff82b6f1e32e3be263c421163e150887fa12be50f6e60129c40b",
    })
    expect(discordBinaryAsset("darwin", "arm64")).toEqual({
      asset: "opencode-discord-status-darwin-arm64",
      sha256: "caf08ecfd9d2fe4ee31598659d5c3e30a169d56c1e285e6430dfee2e3cd5574f",
    })
    expect(discordBinaryAsset("linux", "x64")).toEqual({
      asset: "opencode-discord-status-linux-amd64",
      sha256: "bb2fd6551d02057733ce0bf9239b2628943b93c75f64161cc5fd17780e1a360e",
    })
    expect(discordBinaryAsset("linux", "arm64")).toEqual({
      asset: "opencode-discord-status-linux-arm64",
      sha256: "59be75d4c4a7ec8fad6d898ca1bd60c94d1c396fd480232d27858ee74afd1ea4",
    })
    expect(discordBinaryAsset("win32", "x64")).toEqual({
      asset: "opencode-discord-status-windows-amd64.exe",
      sha256: "b0a63ec8ccc759f66c5c3064de930068b1c75e6cc908667d086b888defb55541",
    })
    expect(discordBinaryAsset("freebsd", "x64")).toBeUndefined()
  })

  it("uses the platform-specific destination filename", () => {
    expect(resolveDiscordBinaryPath("/pkg", "darwin")).toBe(
      join("/pkg", "bin", "opencode-discord-status"),
    )
    expect(resolveDiscordBinaryPath("/pkg", "win32")).toBe(
      join("/pkg", "bin", "opencode-discord-status.exe"),
    )
  })
})

describe("ensureDiscordBinary", () => {
  it("skips downloading when an executable already exists", async () => {
    const root = await tempRoot()
    const binDir = join(root, "bin")
    await mkdir(binDir, { recursive: true })
    const dest = join(binDir, "opencode-discord-status")
    await writeFile(dest, "already-installed")
    if (process.platform !== "win32") await chmod(dest, 0o755)

    let calls = 0
    const result = await ensureDiscordBinary({
      root,
      platform: "darwin",
      arch: "arm64",
      fetchImpl: async () => {
        calls += 1
        throw new Error("should not fetch")
      },
    })

    expect(result).toBe(dest)
    expect(calls).toBe(0)
    expect(await readFile(dest, "utf8")).toBe("already-installed")
  })

  it("replaces a non-executable existing file on POSIX", async () => {
    if (process.platform === "win32") return
    const root = await tempRoot()
    const binDir = join(root, "bin")
    await mkdir(binDir, { recursive: true })
    const dest = join(binDir, "opencode-discord-status")
    await writeFile(dest, "not-executable")
    await chmod(dest, 0o644)

    const content = Buffer.from("#!/bin/sh\necho replacement\n")
    const sha256 = createHash("sha256").update(content).digest("hex")
    await ensureDiscordBinary({
      root,
      platform: "linux",
      arch: "x64",
      assets: { "linux-x64": { asset: "opencode-discord-status-linux-amd64", sha256 } },
      fetchImpl: async () => new Response(content, { status: 200 }),
    })

    expect(await readFile(dest)).toEqual(content)
    expect((await stat(dest)).mode & 0o111).not.toBe(0)
  })

  it("downloads, verifies, and installs an executable binary", async () => {
    const root = await tempRoot()
    const content = Buffer.from("#!/bin/sh\necho fake-discord\n")
    const sha256 = createHash("sha256").update(content).digest("hex")
    const requests: string[] = []

    const dest = await ensureDiscordBinary({
      root,
      platform: "linux",
      arch: "x64",
      assets: { "linux-x64": { asset: "opencode-discord-status-linux-amd64", sha256 } },
      fetchImpl: async (url) => {
        requests.push(String(url))
        return new Response(content, { status: 200 })
      },
    })

    const binDir = join(root, "bin")
    expect(dest).toBe(join(binDir, "opencode-discord-status"))
    expect(requests).toEqual([
      "https://github.com/openplugins-io/opencode-discord-status/releases/download/v1.1.0/opencode-discord-status-linux-amd64",
    ])
    expect(await readFile(dest)).toEqual(content)
    expect(await readdir(binDir)).toEqual(["opencode-discord-status"])
    if (process.platform !== "win32") {
      expect((await stat(dest)).mode & 0o111).not.toBe(0)
    }
  })

  it("rejects a checksum mismatch and leaves no binary or temp files", async () => {
    const root = await tempRoot()
    await expect(
      ensureDiscordBinary({
        root,
        platform: "linux",
        arch: "arm64",
        assets: {
          "linux-arm64": {
            asset: "opencode-discord-status-linux-arm64",
            sha256: "0".repeat(64),
          },
        },
        fetchImpl: async () => new Response("tampered", { status: 200 }),
      }),
    ).rejects.toThrow(/sha-?256|checksum/i)

    expect(await readdir(join(root, "bin")).catch(() => [])).toEqual([])
  })

  it("rejects failed HTTP downloads and leaves no binary behind", async () => {
    const root = await tempRoot()
    await expect(
      ensureDiscordBinary({
        root,
        platform: "darwin",
        arch: "arm64",
        fetchImpl: async () =>
          new Response("missing", { status: 404, statusText: "Not Found" }),
      }),
    ).rejects.toThrow(/404/)

    expect(await readdir(join(root, "bin")).catch(() => [])).toEqual([])
  })

  it("wraps network failures with a contextual download error and cause", async () => {
    const root = await tempRoot()
    const cause = new Error("network down")
    const failure = await ensureDiscordBinary({
      root,
      platform: "darwin",
      arch: "arm64",
      fetchImpl: async () => {
        throw cause
      },
    }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(Error)
    expect((failure as Error).message).toMatch(
      /could not download opencode-discord-status binary: network down/i,
    )
    expect((failure as Error).cause).toBe(cause)
    expect(await readdir(join(root, "bin")).catch(() => [])).toEqual([])
  })

  it("wraps timeout failures with a contextual download error and cause", async () => {
    const root = await tempRoot()
    const cause = Object.assign(new Error("The operation timed out."), {
      name: "TimeoutError",
    })
    const failure = await ensureDiscordBinary({
      root,
      platform: "darwin",
      arch: "arm64",
      fetchImpl: async () => {
        throw cause
      },
    }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(Error)
    expect((failure as Error).message).toMatch(
      /could not download opencode-discord-status binary: the operation timed out/i,
    )
    expect((failure as Error).cause).toBe(cause)
    expect(await readdir(join(root, "bin")).catch(() => [])).toEqual([])
  })

  it("wraps response body read failures with a contextual download error and cause", async () => {
    const root = await tempRoot()
    const cause = new Error("stream closed")
    const failure = await ensureDiscordBinary({
      root,
      platform: "darwin",
      arch: "arm64",
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          statusText: "OK",
          arrayBuffer: async () => {
            throw cause
          },
        }) as unknown as Response,
    }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(Error)
    expect((failure as Error).message).toMatch(
      /could not download opencode-discord-status binary: stream closed/i,
    )
    expect((failure as Error).cause).toBe(cause)
    expect(await readdir(join(root, "bin")).catch(() => [])).toEqual([])
  })

  it("rejects unsupported platforms without fetching", async () => {
    const root = await tempRoot()
    let calls = 0
    await expect(
      ensureDiscordBinary({
        root,
        platform: "freebsd",
        arch: "x64",
        fetchImpl: async () => {
          calls += 1
          return new Response("unexpected", { status: 200 })
        },
      }),
    ).rejects.toThrow(/unsupported platform/i)

    expect(calls).toBe(0)
  })
})
