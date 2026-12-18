import { lazy, Suspense, useState } from "react"
import { loadedList, preloadList } from "./chunks"
import { Arriving, type Store } from "@vaultite"

const AllTabsPage = lazy(() => import("./AllTabs"))
const SettingsPanel = lazy(() => import("./Settings"))
const ListLater = lazy(preloadList)

export const AllTabs = ({ store }: { store: Store }) => <Suspense fallback={<Arriving />}><AllTabsPage store={store} /></Suspense>
export const WorkspaceSettings = () => <Suspense fallback={<Arriving />}><SettingsPanel /></Suspense>
export function List(props: React.ComponentProps<typeof ListLater>) {
  const [Rows] = useState(() => loadedList ?? ListLater)
  return <Suspense fallback={<Arriving />}><Rows {...props} /></Suspense>
}
