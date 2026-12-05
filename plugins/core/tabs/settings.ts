import { notifyError, pluginSettings } from "@vaultite"

export const settings = pluginSettings<{ other_devices?: boolean; archive_after?: string }>("tabs")

export const othersItem = (shown: boolean) => ({
  label: "Other devices' tabs", checked: shown, run: () => { settings.set({ other_devices: !shown }).catch((e) => notifyError(e, "Couldn't change it")) },
})
