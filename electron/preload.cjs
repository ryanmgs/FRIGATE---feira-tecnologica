
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("frigateDesktop", {
  setMiniPlayer(mode) {
    if (
      mode !== null &&
      mode !== "chat" &&
      mode !== "voice"
    ) {
      return Promise.resolve(false);
    }

    return ipcRenderer.invoke(
      "frigate:set-mini-player",
      mode
    );
  },
});
