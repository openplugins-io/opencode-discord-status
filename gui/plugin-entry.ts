import { Plugin } from "@opencode/plugin"
import { setupAutostart } from "../autostart/index"
import { ensureDiscordBinary } from "./binary"
import { registerDiscordStatus } from "./server"

export default Plugin.define({
  id: "opencode-discord-status-gui",
  async setup(ctx) {
    await ensureDiscordBinary()
    await registerDiscordStatus(ctx)
    return setupAutostart(ctx)
  },
})
