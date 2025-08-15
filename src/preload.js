const { contextBridge } = require("electron");
const path = require("path");
const fs = require("fs");

contextBridge.exposeInMainWorld("components", {
  load: async (relPath) => {
    const full = path.resolve(__dirname, relPath);
    return fs.promises.readFile(full, "utf-8");
  },
});
