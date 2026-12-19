const TICK = 5000, ASLEEP_GAP = 30_000

export function awakeClock(now: () => number = Date.now, onTick: (awake: number) => void = () => {}, tick = TICK) {
  let last = now(), awake = 0, asleep = 0
  const read = () => {
    const at = now(), gap = Math.max(0, at - last)
    last = at
    const slept = gap > ASLEEP_GAP
    if (slept) asleep += gap
    else awake += gap
    return { awake, asleep }
  }
  const timer = setInterval(() => onTick(read().awake), tick)
  return { read, stop: () => clearInterval(timer) }
}
