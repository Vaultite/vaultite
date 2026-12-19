import { check } from "../lib.ts"
import { cleanLines, pageSpec, range, rotateBox } from "../../../plugins/core/pdf/pages.ts"

check("PDF page lists preserve intentional repeats, order and descending ranges",
  range("3, 5-3, 1", 5).join() === "3,5,4,3,1")
check("a malformed PDF export can't silently skip an invalid page",
  ["0", "1-5", "2,", "10x", "1,0", "-1", "1.1", "1-90000000"].every((s) => !range(s, 4).length))
check("a PDF area keeps its page and a plain embed defaults to the cover",
  pageSpec("page=27&rect=0,0,1,1") === "27" && pageSpec() === "1")
check("PDF text joins line breaks and hyphenated words, preserves ordinary punctuation",
  cleanLines("Air-con-\nditioning  in\nJuly") === "Air-conditioning in July")
const box = { x: .25, y: .5, w: .125, h: .25 }
check("a PDF area stays anchored through any quarter turn",
  [0, 90, 180, 270].every((d) => JSON.stringify(rotateBox(rotateBox(box, d), -d)) === JSON.stringify(box)) &&
  JSON.stringify(rotateBox(box, 90)) === JSON.stringify({ x: .25, y: .25, w: .25, h: .125 }))
