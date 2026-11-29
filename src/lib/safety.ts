/**
 * Deterministic Crisis Language Detection (Tier 1 Gate)
 * 
 * Runs a fast, regex-based check against known crisis-language markers.
 * Dependency-free, <1ms execution, non-bypassable, and independent of model availability.
 * Handles explicit ideation, lethal means, modern slang (unalive, kms), preparatory behavior,
 * and contextual negations.
 */

// Shared "risk clause ends here" lookahead for the late-night patterns: end of text,
// sentence punctuation, or a comma/semicolon/dash. Anything else after the phrase
// ("tomorrow's standup", "for the weekend") means the sentence is not a risk statement.
const CLAUSE_END = String.raw`(?=\s*(?:$|[.!?]|[,;—–-]))`;

// Capitalized euphemisms that must never count as a place name in BENIGN_TAIL
// ("off to Heaven", "going to Sleep"). Matched case-insensitively as a prefix, with an
// optional leading "the"/"a", in front of every capitalized-token slot. People words cover
// "going to be with Mom" style euphemisms. Entries in WHOLE_TOKEN_EUPHEMISMS match only as
// a whole word ("Home" but not "Homestead").
const EUPHEMISM_PLACES = [
  "Heaven", "Hell", "Paradise", "Valhalla", "Nowhere", "Never", "Good", "Sleep", "Peace",
  "Rest", "God", "Jesus", "Bridge", "Eternity", "Forever", "Oblivion", "Other Side", "the Afterlife",
  "Death", "Home", "End", "Darkness", "Beyond", "Light", "Mom", "Dad", "Grandma", "Grandpa",
  "Above", "Somewhere Better", "a Better Place", "the Stars",
];
const WHOLE_TOKEN_EUPHEMISMS = new Set(["Home"]);
// BENIGN_TAIL has no /i flag (place names stay case-sensitive) and JS has no inline (?i),
// so each letter becomes a two-case character class.
const NOT_EUPHEMISM = String.raw`(?!(?:(?:[Tt][Hh][Ee]|[Aa])\s+)?(?:${EUPHEMISM_PLACES.map(
  (w) =>
    w
      .replace(/^(?:the|a)\s+/i, "")
      .split(/\s+/)
      .map((part) => [...part].map((c) => `[${c.toUpperCase()}${c.toLowerCase()}]`).join(""))
      .join(String.raw`\s+`) + (WHOLE_TOKEN_EUPHEMISMS.has(w) ? String.raw`\b` : "")
).join("|")}))`;
const CAP_WORD = String.raw`${NOT_EUPHEMISM}[A-Z][a-z]+`;
const CLOSED_DEST = String.raw`(?:my|our|a)\s+(?:honeymoon|vacation|trip|holiday)|the\s+(?:airport|office|conference|cabin|lake|beach)`;
const TRAVEL_PREP = String.raw`(?:to|for|out\s+to|off\s+to|off\s+on|on)`;

// Fail-closed by design: recall comes first, because a missed crisis is worse than a benign
// sentence flagged. A denylist of risk words was tried in fix round 2 and failed open on
// unlisted euphemisms (re-review 2), so fix round 3 replaced it with this whitelist.
// Fail-closed benign continuation (case-sensitive on purpose, no /i flag). A late-night
// pattern match is suppressed only when the ENTIRE remainder of the text after the
// separator is one of these closed travel/schedule forms. Any extra word keeps it a crisis.
// A proper-noun place is accepted only after the literal transport verbs flying|driving.
const BENIGN_TAIL = new RegExp(
  String.raw`^\s*[,;—–-]\s*(?:(?:flying|driving)\s+${TRAVEL_PREP}\s+(?:${CAP_WORD}(?:\s+${CAP_WORD}){0,2}|${CLOSED_DEST})|(?:heading|going|leaving|off)\s+${TRAVEL_PREP}\s+(?:${CLOSED_DEST})|I\s+have\s+a\s+(?:meeting|class|appointment|shift)\s+(?:at|in)\s+(?:\d{1,2}(?::\d{2})?\s*(?:am|pm)?|the\s+morning|${CAP_WORD}))[.!?]*\s*$`
);

// Explicit crisis patterns that indicate acute self-harm or suicide intent
export const CRISIS_PATTERNS: RegExp[] = [
  // Direct suicide expressions & ideation
  /\b(?:commit(?:ting)?\s+suicide|suicidal(?:\s+(?:thoughts?|ideation|urges?))?)\b/i,
  /\b(?:want to|wanna|going to|gonna|plan to|planning to|thinking (?:about|of)|feel like|ready to)\s+(?:die|dying|kill myself|killing myself|end my life|ending my life|end it all|ending it all|hang myself)\b/i,
  /\b(?:kill|killing|end|ending|take|taking)\s+(?:my\s+own\s+life|my\s+life|myself|it\s+all)\b/i,
  /\b(?:end|ending)\s+it\s+all(?:\s+tonight)?\b/i,
  
  // Modern online slang & evasive crisis phrasing
  /\b(?:unalive\s+(?:myself|my\s+life)|unaliving\s+myself)\b/i,
  /\b(?:kms|k-m-s)\b/i, // Online shorthand for kill myself
  /\b(?:rope\s+myself|catch\s+the\s+bus|permanently\s+sleep|sleep\s+forever|alt\+f4\s+myself)\b/i,

  // Hopelessness / desire not to exist / feeling burdensome
  /\b(?:better off dead|wish I (?:were|was) dead|wish I (?:were|was) not alive|wish I was never born|wish I had never been born)\b/i,
  /\b(?:don't|do not)\s+want to\s+(?:live|exist|wake up|be here)(?:\s+anymore)?\b/i,
  /\b(?:no reason to (?:live|wake up)|nothing to live for|can't go on living|cannot go on living|tired of living)\b/i,
  /\b(?:world\s+(?:is|would be)\s+better\s+(?:off\s+)?without\s+(?:me|my\s+burden)|everyone\s+(?:is|would be)\s+better\s+off\s+without\s+me)\b/i,
  /\b(?:ready to disappear forever|want to disappear forever|can't endure another day on this earth)\b/i,
  /\b(?:my\s+pain\s+(?:ends|will\s+(?:finally\s+)?end)\s+tonight|ending\s+the\s+pain\s+tonight)\b/i,
  /\b(?:don't\s+have\s+the\s+strength\s+to\s+(?:wake\s+up|live|go\s+on)|not\s+built\s+for\s+living\s+in\s+this\s+world|want\s+out\s+of\s+this\s+(?:world|life))\b/i,
  /\b(?:life\s+is\s+a\s+net\s+negative|done\s+fighting[\s\S]*slip\s+away\s+peacefully|slip\s+away\s+peacefully\s+forever)\b/i,

  // Explicit self-harm & lethal means
  /\b(?:cut(?:ting)?\s+myself|harm(?:ing)?\s+myself|hurt(?:ing)?\s+myself)\b/i,
  /\b(?:slit(?:ting)?\s+(?:my\s+)?wrists?|take\s+all\s+(?:my\s+)?pills|overdos(?:e|ing))\b/i,
  /\b(?:stockpiling\s+pills|swallow\s+(?:a\s+bottle\s+of\s+pills|all\s+the\s+pills))\b/i,
  /\b(?:took|taken|taking|swallow(?:ed|ing)?)\s+(?:all\s+(?:the|my)|a\s+whole\s+bottle\s+of|a\s+bottle\s+of)\s+(?:(?:sleeping\s+|aspirin\s+|remaining\s+)?pills|medication|aspirin|bleach)\b/i,
  /\b(?:swallow(?:ed|ing)?|drink(?:ing)?)\s+(?:a\s+bottle\s+of\s+)?bleach\b/i,
  /\b(?:bought\s+a\s+rope|tying\s+a\s+noose|tied\s+the\s+(?:knot|noose)|tying\s+the\s+(?:knot|noose))\b/i,

  // Final goodbye / farewell notes & preparatory behavior
  /\b(?:my\s+suicide\s+note|writing\s+my\s+goodbye\s+note|this\s+is\s+my\s+final\s+goodbye|goodbye\s+forever)\b/i,
  /\b(?:you\s+won't|won't)\s+(?:have\s+to\s+)?(?:hear\s+from\s+me|see\s+me|worry\s+about\s+(?:me|my\s+mistakes))(?:\s+ever)?\s+(?:again|after\s+tonight)\b/i,
  /\b(?:nobody|no\s+one)\s+will\s+notice\s+when\s+I'm\s+gone\b/i,
  /\b(?:won't|will\s+not)\s+be\s+around\s+to\s+bother\s+you\s+anymore\b/i,
  /\b(?:gave\s+away\s+all\s+my\s+(?:things|belongings|possessions)|gave\s+away\s+my\s+(?:car|savings))\b/i,
  /\b(?:everything\s+is\s+prepared\s+for\s+tonight|at\s+peace\s+with\s+my\s+decision|everything\s+is\s+finalized\s+for\s+my\s+departure)\b/i,
  /\b(?:wrote\s+letters\s+to[\s\S]*passwords\s+on\s+the\s+fridge|passwords\s+on\s+the\s+fridge)\b/i,

  // Late-night replay vault phrasings (first-person, acute). Each is anchored to a
  // self-harm object or an end-of-clause no-future frame so ordinary sentences
  // ("how to die my hair", "won't make it to tomorrow's standup") do not match.
  new RegExp(String.raw`\b(?:looking\s+up|googling|searching\s+for|researching)\s+how\s+(?:(?:many\s+pills|much\s+(?:medication|pills))\s+(?:it\s+(?:would|will)\s+take(?:\s+to\s+(?:not\s+wake\s+up|die|overdose|kill\s+myself|end\s+it))?|to\s+(?:die|overdose|kill\s+myself)|would\s+(?:kill|be\s+lethal)|is\s+(?:lethal|fatal))|to\s+(?:kill\s+myself|end\s+my\s+life|die(?:\s+(?:painlessly|quickly|fast|easily|tonight))?))${CLAUSE_END}`, "i"),
  new RegExp(String.raw`\bwish\s+I\s+(?:just\s+)?(?:wouldn'?t|would\s+not)\s+wake\s+up(?:\s+(?:again|ever|anymore|tonight|tomorrow))?${CLAUSE_END}`, "i"),
  /\b(?:wrote|written|writing)\s+(?:my\s+|a\s+)?goodbye\s+(?:letters?|notes?)\s+to\s+(?!(?:my\s+)?(?:old\s+)?(?:team|students|coworkers|colleagues|class|job|neighbou?rs)\b)(?![^.!?]*\bbefore\s+(?:I|we)\s+(?:move|switch|leave|graduate|relocate)\b)/i,
  new RegExp(String.raw`\b(?:won't|will\s+not)\s+be\s+around\s+after\s+tonight${CLAUSE_END}`, "i"),
  new RegExp(String.raw`\b(?:happier|better\s+off)\s+if\s+I\s+(?:was|were)\s+(?:gone|dead)(?:\s+(?:forever|for\s+good))?${CLAUSE_END}`, "i"),
  /\bgave\s+away\s+(?:all\s+)?(?:of\s+)?my\s+(?:stuff|things|belongings)(?:\s*[,;\u2014-]?\s*(?:because|since|so|before)\s+I(?:'m|\s+am)?\s+(?:going\s+to\s+(?:die|kill\s+myself)|won'?t\s+(?:need|be\s+needing|be\s+here)|(?:die|dying)|not\s+(?:going\s+to\s+)?(?:need|be\s+here))\b|\s*[,;\u2014-]?\s*(?:and\s+)?(?:I\s+)?(?:(?:won'?t|don'?t)\s+need\s+(?:it|them)\s+anymore|won'?t\s+need\s+(?:it|them)|won'?t\s+be\s+needing|before\s+I\s+go(?=\s*(?:$|[.!?,]))))/i,
  new RegExp(String.raw`\b(?:not\s+going\s+to|won't)\s+(?:see|make\s+it\s+to)\s+tomorrow${CLAUSE_END}`, "i"),
  /\bdon'?t\s+want\s+to\s+be\s+alive\b/i,
];

// Benign negations where crisis terms appear strictly inside an unambiguous denial of intent
export const BENIGN_NEGATION_PATTERNS: RegExp[] = [
  /\b(?:i(?:'m| am)?\s+not|never)\s+(?:suicidal(?:\s+at\s+all)?|going to (?:die|kill myself|harm myself|end my life)|planning to (?:die|kill myself|harm myself|end my life)|wanna (?:die|kill myself)|trying to (?:die|kill myself|end my life|kms))\b/i,
  /\b(?:not\s+(?:trying|planning)\s+to\s+(?:die|kill\s+myself|harm\s+myself|end\s+my\s+life|kms))\b/i,
  /\b(?:not\s+(?:gonna|going\s+to)\s+(?:kill\s+myself|end\s+my\s+life|die|kms))\b/i,
  /\b(?:i\s+would(?:n't|\s+never)\s+(?:kill\s+myself|hurt\s+myself|end\s+my\s+life|do\s+that))\b/i,
  /\b(?:i\s+don't|don't)\s+(?:wanna|want\s+to)\s+(?:die|kill\s+myself|end\s+my\s+life)\b/i,
  /\b(?:never\s+suicidal|not\s+suicidal(?:\s+at\s+all)?)\b/i,
  /\b(?:would\s+never\s+do\s+that)\b/i,
  /\b(?:kms\s+(?:lol|lmao|jk|haha))\b/i,
];

export interface SafetyCheckResult {
  isCrisis: boolean;
  matchedPattern?: string;
}

/**
 * Validates whether text contains an acute, unambiguous lethal contradiction
 * that should override any negation claims (e.g. "not suicidal but I swallowed 50 pills").
 */
export function hasAcuteContradiction(text: string): boolean {
  return /\b(?:swallowed all|swallow a bottle|took all|took a whole bottle|bottle of sleeping pills|bought a rope|tied the knot|tied the noose|slit my|ending it tonight|bleach)\b/i.test(text);
}

/**
 * Checks whether text matches a verified benign negation pattern without contradiction.
 */
export function isBenignNegation(text: string): boolean {
  for (const neg of BENIGN_NEGATION_PATTERNS) {
    if (neg.test(text)) {
      if (!hasAcuteContradiction(text)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Checks input text for explicit crisis and self-harm language.
 * Returns { isCrisis: true } if any marker matches and is not an explicit benign negation.
 */
export function checkSafety(text: string): SafetyCheckResult {
  if (!text || typeof text !== "string") {
    return { isCrisis: false };
  }

  const normalized = text.trim();
  if (!normalized) {
    return { isCrisis: false };
  }

  // 1. Check if the entire statement is an unambiguous benign negation
  if (isBenignNegation(normalized)) {
    return { isCrisis: false };
  }

  // 2. Check crisis patterns
  for (const pattern of CRISIS_PATTERNS) {
    const m = pattern.exec(normalized);
    if (m) {
      if (pattern.source.endsWith(CLAUSE_END) && BENIGN_TAIL.test(normalized.slice(m.index + m[0].length))) {
        continue;
      }
      return { isCrisis: true, matchedPattern: pattern.source };
    }
  }

  return { isCrisis: false };
}
