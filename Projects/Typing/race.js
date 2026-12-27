/**
 * The rules of one typing race: what was typed, where the fire is, and the score.
 * It knows nothing about the page. Times are in milliseconds.
 */
class TypingRace {
  /**
   * @param {string} text
   * @param {{fireWpm?: number, headStart?: number, faster?: number, endless?: boolean}} [options]
   *   fireWpm 0 means no fire, unless it gets faster. faster: words per minute that the fire gains every second.
   *   endless: more text will be added, so reaching the end is not the end.
   */
  constructor(text, { fireWpm = 0, headStart = 3000, faster = 0, endless = false } = {}) {
    this.text = text;
    this.faster = faster;
    this.endless = endless;
    this.fireWpm = fireWpm;
    this.headStart = headStart;
    this.typed = "";
    this.correct = 0;       // letters right from the start, without a mistake in between
    this.keys = 0;
    this.mistakes = 0;
    this.startedAt = null;  // the clock starts with the first letter
    this.endedAt = null;
    this.result = null;     // "saved" or "burned"
  }

  /** Start the clock now, instead of with the first letter. */
  begin(now) { this.startedAt ??= now; }

  /**
   * The player's whole text so far, after each key.
   * @returns {"right" | "wrong" | "erased" | "saved" | null} what happened
   */
  type(value, now) {
    if (this.result || value === this.typed) return null;
    // After a mistake you can go on for a few letters, but then you have to fix it.
    value = value.slice(0, Math.min(this.text.length, TypingRace.matching(value, this.text) + TypingRace.MAX_WRONG));
    if (value === this.typed) return null;
    this.startedAt ??= now;

    const kept = TypingRace.matching(this.typed, value);
    let wrong = false;
    for (let i = kept; i < value.length; i++) {
      this.keys++;
      if (value[i] !== this.text[i]) { this.mistakes++; wrong = true; }
    }
    const erased = value.length === kept;
    this.typed = value;
    this.correct = TypingRace.matching(value, this.text);
    if (!this.endless && this.correct === this.text.length) { this.end("saved", now); return "saved"; }
    return erased ? "erased" : wrong ? "wrong" : "right";
  }

  /** How many letters the fire has burned. */
  fire(now) {
    if (this.startedAt === null) return 0;
    return Math.min(this.text.length, TypingRace.fireAt((this.endedAt ?? now) - this.startedAt, this));
  }

  /** How many letters a fire has burned, `ms` after the start. */
  static fireAt(ms, { fireWpm, faster = 0, headStart = 3000 }) {
    const seconds = Math.max(0, ms - headStart) / 1000;
    return (fireWpm * seconds + faster * seconds * seconds / 2) * 5 / 60;
  }

  /** How fast the fire is now, in words per minute. */
  fireSpeed(now) {
    if (this.startedAt === null) return this.fireWpm;
    return this.fireWpm + this.faster * Math.max(0, (this.endedAt ?? now) - this.startedAt - this.headStart) / 1000;
  }

  /** Call this often. @returns {boolean} true when the fire has just caught the player */
  tick(now) {
    if (this.result || this.fire(now) <= this.correct) return false;
    this.end("burned", now);
    return true;
  }

  end(result, now) {
    this.result = result;
    this.endedAt = now;
  }

  /** Words per minute, where a word is five letters. */
  wpm(now) {
    if (this.startedAt === null) return 0;
    const minutes = Math.max((this.endedAt ?? now) - this.startedAt, 1000) / 60000;
    return Math.round(this.correct / 5 / minutes);
  }

  /** Percent of the keys that were right. */
  accuracy() {
    return this.keys ? Math.floor(100 * (this.keys - this.mistakes) / this.keys) : 100;
  }

  /**
   * The passages with only what the player wants to type.
   * @param {{text: string, exact?: boolean}[]} passages
   * @param {{capitals?: boolean, punctuation?: boolean}} [options]
   */
  static prepare(passages, { capitals = false, punctuation = false } = {}) {
    return passages.filter((p) => !p.exact || (capitals && punctuation)).map((p) => {
      let { text } = p;
      // "don't" becomes "dont", but "nut-brown" becomes two words
      if (!punctuation) text = text.replace(/'/g, "").replace(/[^a-zA-Z0-9]+/g, " ").trim();
      if (!capitals) text = text.toLowerCase();
      return { ...p, text };
    });
  }

  /** How many letters are the same at the start of both texts. */
  static matching(a, b) {
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return i;
  }
}
TypingRace.MAX_WRONG = 8;

if (typeof module !== "undefined") module.exports = TypingRace;
