import { beforeEach, describe, expect, it, vi } from "vitest"

const { ensureDiscordBinary, cleanup, setupAutostart } = vi.hoisted(() => {
  const ensureDiscordBinary = vi.fn(async () => "/pkg/bin/opencode-discord-status")
  const cleanup = vi.fn(async () => {})
  const setupAutostart = vi.fn(async () => cleanup)
  return { ensureDiscordBinary, cleanup, setupAutostart }
})

vi.mock("../binary", () => ({ ensureDiscordBinary }))
vi.mock("../../autostart/index", () => ({ setupAutostart }))

import serverPlugin from "../plugin-entry"
import { DiscordStatusRpc } from "../server"

beforeEach(() => {
  ensureDiscordBinary.mockClear()
  setupAutostart.mockClear()
  cleanup.mockClear()
})

describe("combined Discord plugin setup", () => {
  it("ensures the binary, registers the settings RPC, and starts autostart", async () => {
    const register = vi.fn(async () => ({}))
    const ctx = { rpc: { register }, options: {} }

    const result = await serverPlugin.setup(ctx as never)

    expect(ensureDiscordBinary).toHaveBeenCalledTimes(1)
    expect(register).toHaveBeenCalledWith(DiscordStatusRpc, {
      get: expect.any(Function),
      update: expect.any(Function),
    })
    expect(setupAutostart).toHaveBeenCalledWith(ctx)
    expect(result).toBe(cleanup)
  })

  it("does not register RPC or start autostart when binary setup fails", async () => {
    ensureDiscordBinary.mockRejectedValueOnce(new Error("download failed"))
    const register = vi.fn(async () => ({}))
    const ctx = { rpc: { register }, options: {} }

    await expect(serverPlugin.setup(ctx as never)).rejects.toThrow("download failed")
    expect(register).not.toHaveBeenCalled()
    expect(setupAutostart).not.toHaveBeenCalled()
  })
})
