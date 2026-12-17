const graphemes = new Intl.Segmenter()
export function isEmoji(s: string) {
  return s.length <= 64 && /\p{Extended_Pictographic}|\p{Regional_Indicator}|^[#*0-9]\uFE0F?\u20E3$/u.test(s)
    && graphemes.segment(s).containing(0)?.segment === s
}
