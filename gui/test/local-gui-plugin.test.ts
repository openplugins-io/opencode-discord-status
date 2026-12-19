import { beforeEach, describe, expect, it, vi } from "vitest"

const { ensureDiscordBinary, setupAutostart } = vi.hoisted(() => ({
  ensureDiscordBinary: vi.fn(async () => "/pkg/bin/opencode-discord-status"),
  setupAutostart: vi.fn(async () => async () => {}),
}))

vi.mock("../binary", () => ({ ensureDiscordBinary }))
vi.mock("../../autostart/index", () => ({ setupAutostart }))

import serverPlugin, { DiscordStatusRpc } from "../server"

beforeEach(() => {
  ensureDiscordBinary.mockClear()
  setupAutostart.mockClear()
})

describe("local gui plugin", () => {
  it("registers only the settings RPC so the separate autostart plugin keeps its options", async () => {
    const register = vi.fn(async () => ({}))
    const ctx = { rpc: { register }, options: {} }

    await serverPlugin.setup(ctx as never)

    expect(register).toHaveBeenCalledWith(DiscordStatusRpc, {
      get: expect.any(Function),
      update: expect.any(Function),
    })
    expect(ensureDiscordBinary).not.toHaveBeenCalled()
    expect(setupAutostart).not.toHaveBeenCalled()
  })
})
