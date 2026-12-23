import { parseFilter } from "@ghostery/adblocker"

// Ghostery reads no options when a rule's last `$` is followed by `/`: `/x$/$to=com|de,ipaddress=/^1$/` is then one regex blocking every URL with "de".
const LAST_DOLLAR_THEN_SLASH = /(?<!\\)\$\/(?:[^$]|(?<=\\)\$)*$/
const OPTIONS = /(?<!\\)\$~?[\w-]+(?:[=,]|$)/

const misread = (line: string) => LAST_DOLLAR_THEN_SLASH.test(line) && OPTIONS.test(line) && parseFilter(line)?.isNetworkFilter() === true

export const withoutMisread = (list: string) => list.split("\n").filter((line) => !misread(line.trim())).join("\n")
