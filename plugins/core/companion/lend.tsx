import { lend } from "@plugins/comments/client"
import { tintOf, typeAs } from "./live"
import { Faces } from "./Presence"

lend({ tintOf, type: typeAs, faces: ({ path, big }) => <Faces path={path} big={big} fit /> })
