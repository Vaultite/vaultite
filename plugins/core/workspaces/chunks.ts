export let loadedList: typeof import("./List").default | undefined
export async function preloadList() {
  const module = await import("./List")
  loadedList = module.default
  return module
}
