// Prompts, schemas and input parsing for Idea Wizard. No DOM code here.

// ---------- inputs ----------

// GP Blueprint's Song Structure copy text (spec: gp-songtools/gp-blueprint docs/structure-format.md).
export function parseStructure(text) {
  const blocks = String(text || "").trim().split(/\n\s*\n/).filter((b) => b.trim());
  if (!blocks.length) return null;
  const first = blocks[0].trim().startsWith("[") ? "" : blocks.shift().trim();
  const head = /^(?:(\d+(?:\.\d+)?)\s*BPM)?(?:,?\s*(.+))?$/i.exec(first) || [];
  const sections = blocks.map((b) => {
    const [tagLine = "", details = ""] = b.trim().split("\n");
    const tag = tagLine.trim();
    if (!/^\[.+\]$/.test(tag)) return null;
    const lines = Number(/(\d+) lines\./.exec(details)?.[1] || 0);
    return {
      tag,
      name: tagName(tag),
      bars: Number(/(\d+) bars/.exec(details)?.[1] || 0),
      seconds: Number(/(\d+) secs/.exec(details)?.[1] || 0),
      lines,
      instrumental: /instrumental/i.test(details) && !lines,
      rhyme: /Rhyme: ([A-Z]+)\./.exec(details)?.[1] || "",
      syllables: (/Syllables: (\d+(?:\.\d+)*)\./.exec(details)?.[1] || "").split(".").filter(Boolean).map(Number),
      description: details.trim()
        .replace(/^(?:\d+ bars?,?\s*)?(?:\d+ secs?,?\s*)?(?:instrumental|\d+ lines)?\.?\s*/i, "")
        .replace(/^Rhyme: [A-Z]+\.\s*/, "").replace(/^Syllables: [\d.]+\.\s*/, "").trim(),
    };
  }).filter(Boolean);
  if (!sections.length) return null;
  return { bpm: head[1] || "", key: (head[2] || "").trim(), sections };
}

// "[CHORUS|hint|hint]" (or the older "[CHORUS: hints]") -> "CHORUS".
function tagName(tag) { return String(tag).replace(/^\[|\]$/g, "").split(/[|:]/)[0].trim().toUpperCase(); }

export function describeStructure(st) {
  if (!st) return "";
  const sung = st.sections.filter((s) => s.lines > 0);
  const lines = sung.reduce((n, s) => n + s.lines, 0);
  const bits = [`${st.sections.length} section${st.sections.length === 1 ? "" : "s"}`];
  if (lines) bits.push(`${lines} lyric lines`);
  const tk = [st.bpm && `${st.bpm} BPM`, st.key].filter(Boolean).join(", ");
  if (tk) bits.push(tk);
  return bits.join(" · ");
}

export function looksLikeEarprint(text) {
  return /^\s*Earprint analysis/i.test(text || "") || /(^|\n)(Genres|Moods|Lyric themes|Measured mood):/i.test(text || "");
}

// ---------- prompts ----------

export const SYSTEM = `You are Idea Wizard, a songwriting partner who turns a song's sound into strong, original song concepts.
You get some or all of: a style prompt for an AI music generator, a section-by-section song structure, and an analysis of a track (tempo, key, moods, instruments, lyric themes).
Match the ideas to that sound: its mood, energy, tempo, era and instrumentation should feel like they belong with the story.
Rules:
- Write in US English, plainly and vividly. Be specific: concrete people, places, objects and moments beat abstractions.
- Never name real artists, bands or songs, and never quote or imitate existing lyrics.
- Give concepts, beats and imagery, not finished verses, unless a field asks for short hook phrases.
- Avoid stock clichés (heart of gold, fire and desire, chasing dreams) unless you twist them, and the words AI-written songs lean on: neon, echo, echoes, whispers, shadows, tapestry, symphony, embrace, journey, ignite, soar, electric, shattered, fading light, rise above, set me free, destiny, eternity, endless. Don't steer toward tired rhyme pairs such as fire/desire, heart/apart, night/light, pain/rain, love/above, eyes/skies, forever/together.`;

// What each kind of section is for. Used when planning sections and when zooming in on one.
const SECTION_JOBS = `Each section has a job in the song:
- Verse: sets the scene and moves the story on, with specific detail. Each later verse adds something new (a new place, a later time, a turn of events) instead of restating the first. Good ways in: in the middle of something happening, an object that matters to the story, a plain statement of where the singer is at, or a real question that stays open. A verse can end on something unresolved that the chorus answers.
- Pre-chorus: builds pressure toward the chorus. It turns from what is happening to what it is doing to the singer: a feeling rising, an honest contradiction between what they say and what they feel, a push forward. Its words get a little more general, setting up the chorus.
- Chorus: the heart of the song, said simply. It leads with the main idea or the hook, makes sense on its own and still fits each time it comes back after a verse.
- Bridge: something new that changes how the chorus reads: a different angle or time, a confession, a memory, or a "what if". It should feel like a fresh section, not another verse.
- Intro, outro, post-chorus and hook: short. An intro sets the mood or hints at the hook; a post-chorus or hook repeats a short phrase from the chorus; an outro brings back the hook or leaves the story on a closing moment.
If a section of the given structure already says what happens there, keep to that.`;

function inputBlock({ style, structure, earprint, steer }) {
  const parts = [];
  if (style.trim()) parts.push(`<style_prompt>\n${style.trim()}\n</style_prompt>`);
  if (structure.trim()) parts.push(`<song_structure>\n${structure.trim()}\n</song_structure>`);
  if (earprint.trim()) parts.push(`<track_analysis>\n${earprint.trim()}\n</track_analysis>`);
  if (steer.trim()) parts.push(`<songwriter_direction>\n${steer.trim()}\n</songwriter_direction>`);
  return parts.join("\n\n");
}

export function ideasPrompt(inputs, avoidTitles = []) {
  return `${inputBlock(inputs)}

Come up with exactly 3 song ideas for this sound. Make them genuinely different from each other: for example one literal and personal, one told as a story about someone else, and one built on a metaphor or unusual point of view.
For each idea give:
- title: a short working title
- topic: what the song is about, in one sentence
- theme: the deeper idea or feeling underneath, in a few words
- subject: who or what the song centres on
- angle: the point of view and approach (who is singing, to whom, from when)
- hook: the central hook concept for the chorus, as a short phrase
- imagery: 4 to 6 concrete images or settings
- why_it_fits: one sentence on why it suits this sound${avoidTitles.length ? `\nDon't repeat these earlier ideas: ${avoidTitles.join("; ")}.` : ""}`;
}

export function expandPrompt(inputs, idea, structure) {
  const sections = structure?.sections?.length
    ? `Map the story onto these sections, one entry per section, using the exact tags: ${structure.sections.map((s) => s.tag + (s.lines ? ` (${s.lines} lines)` : " (instrumental)")).join(", ")}.`
    : "Map the story onto a typical structure: [INTRO], [VERSE 1], [PRE-CHORUS], [CHORUS], [VERSE 2], [CHORUS], [BRIDGE], [CHORUS], [OUTRO].";
  return `${inputBlock(inputs)}

<chosen_idea>
${ideaText(idea)}
</chosen_idea>

Develop this idea into a full song plan.
- logline: the whole song in one or two sentences
- perspective: who sings it, to whom, and when
- tone: how it should feel, in a few words
- sections: ${sections} For each give the tag, the beat (what happens or is revealed there, in one or two sentences, doing that section's job as described below) and 1 to 3 images that belong to that beat (not a list of unconnected details). For instrumental sections, describe what the music should carry emotionally. Also give each section its shape: lines (lyric lines, 0 for an instrumental section), bars, and rhyme (one capital letter per lyric line, e.g. ABAB; empty for instrumental). ${structure?.sections?.length ? "Copy these from the given structure." : "Suggest ones that suit the style, e.g. 8 lines and 16 bars for a verse, 4 to 6 lines for a chorus."}
- hook_ideas: 3 short chorus hook phrases (a few words each)
- word_bank: 12 to 16 vivid words and short phrases that fit
- title_options: 4 alternative titles
- avoid: 3 clichés or obvious moves to stay away from

${SECTION_JOBS}`;
}

export function deeperPrompt(inputs, idea, plan, section, structSection) {
  const n = structSection?.lines || 4;
  const rhyme = structSection?.rhyme ? ` Rhyme scheme: ${structSection.rhyme}, one letter per line; lines with the same letter should end on rhyming sounds.` : "";
  const syll = structSection?.syllables?.length ? ` Target syllables per line: ${structSection.syllables.join(".")}.` : "";
  return `${inputBlock(inputs)}

<chosen_idea>
${ideaText(idea)}
</chosen_idea>

<song_plan>
Logline: ${plan.logline}
Perspective: ${plan.perspective}
Tone: ${plan.tone}
${plan.sections.map((s) => `${s.tag}: ${s.beat}`).join("\n")}
</song_plan>

Zoom in on ${section.tag}: ${section.beat}
It has ${n} lyric lines.${rhyme}${syll}
For each line give:
- beat: what the line should say or show, in one sentence (a direction, not the finished lyric)
- image: one concrete image or detail it could use
- end_word_ideas: 2 or 3 possible words to end the line on that fit the rhyme scheme
Return exactly ${n} lines, in order. Also give a short note on how the section should move from its first line to its last.
Keep to this section's job, and start its first line the way that job suggests:
${SECTION_JOBS}`;
}

export function ideaText(i) {
  return [
    `Title: ${i.title}`, `Topic: ${i.topic}`, `Theme: ${i.theme}`, `Subject: ${i.subject}`,
    `Angle: ${i.angle}`, `Hook: ${i.hook}`, `Imagery: ${(i.imagery || []).join(", ")}`,
  ].join("\n");
}

// ---------- schemas (JSON Schema; converted for Gemini, described in-prompt for Groq) ----------

const str = { type: "string" };
const strs = { type: "array", items: { type: "string" } };
const int = { type: "integer" };
const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });

export const IDEAS_SCHEMA = obj({
  ideas: { type: "array", items: obj({ title: str, topic: str, theme: str, subject: str, angle: str, hook: str, imagery: strs, why_it_fits: str }) },
});

export const EXPAND_SCHEMA = obj({
  logline: str, perspective: str, tone: str,
  sections: { type: "array", items: obj({ tag: str, beat: str, images: strs, lines: int, bars: int, rhyme: str }) },
  hook_ideas: strs, word_bank: strs, title_options: strs, avoid: strs,
});

export const DEEPER_SCHEMA = obj({
  note: str,
  lines: { type: "array", items: obj({ beat: str, image: str, end_word_ideas: strs }) },
});

// ---------- cleaning model output ----------

const s = (v, max = 400) => (typeof v === "string" ? v.trim().slice(0, max) : v == null ? "" : String(v).slice(0, max));
const list = (v, n = 20, max = 120) => (Array.isArray(v) ? v.map((x) => s(x, max)).filter(Boolean).slice(0, n) : []);

export function cleanIdeas(j) {
  const ideas = (Array.isArray(j?.ideas) ? j.ideas : []).map((i) => ({
    title: s(i?.title, 80), topic: s(i?.topic), theme: s(i?.theme, 160), subject: s(i?.subject, 200),
    angle: s(i?.angle), hook: s(i?.hook, 160), imagery: list(i?.imagery, 8), why_it_fits: s(i?.why_it_fits),
  })).filter((i) => i.title && i.topic).slice(0, 3);
  if (!ideas.length) throw new Error("The AI didn't return any usable ideas. Try again.");
  return ideas;
}

// One rhyme letter per line; a shorter pattern repeats with fresh letters (ABAB over 8 lines -> ABABCDCD), as in GP Blueprint and Lyricpad.
function fitRhyme(letters, n) {
  letters = String(letters || "").toUpperCase().replace(/[^A-Z]/g, "");
  if (!letters || !(n > 0)) return "";
  const span = Math.max(...[...letters].map((c) => c.charCodeAt(0) - 65)) + 1;
  return Array.from({ length: n }, (_, i) => String.fromCharCode(65 + ((letters.charCodeAt(i % letters.length) - 65 + Math.floor(i / letters.length) * span) % 26))).join("");
}
const whole = (v, lo, hi) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : null; };

export function cleanPlan(j, structure) {
  const sections = (Array.isArray(j?.sections) ? j.sections : []).map((x) => ({ tag: s(x?.tag, 600), beat: s(x?.beat, 600), images: list(x?.images, 6), ai: { lines: whole(x?.lines, 0, 24), bars: whole(x?.bars, 1, 64), rhyme: s(x?.rhyme, 40) } }))
    .filter((x) => x.tag && x.beat).slice(0, 16);
  if (!sections.length) throw new Error("The AI didn't return a usable song plan. Try again.");
  // Line counts and instrumental flags come from the pasted structure, matched by tag (in order).
  const pool = structure?.sections ? [...structure.sections] : [];
  for (const sec of sections) {
    const i = pool.findIndex((p) => p.tag.toUpperCase() === sec.tag.toUpperCase() || p.name === tagName(sec.tag));
    sec.struct = i >= 0 ? pool.splice(i, 1)[0] : null;
    if (sec.struct) sec.tag = sec.struct.tag; // keep the pasted tag exactly, hints and all
    else {
      // No pasted structure for this section: use the AI's suggested shape (marked suggested).
      // Close an unclosed tag; capitalize only the section name, not its hints.
      if (!/^\[.+\]$/.test(sec.tag)) sec.tag = `[${sec.tag.replace(/^\[|\]$/g, "").trim().replace(/^[^|:]+/, (m) => m.toUpperCase())}]`;
      const guessInst = /intro|outro|instrumental|solo|break/i.test(sec.tag) && !/verse|chorus|bridge|hook/i.test(sec.tag);
      const lines = sec.ai.lines ?? (guessInst ? 0 : 4);
      sec.struct = { tag: sec.tag, name: tagName(sec.tag), lines, instrumental: !lines, bars: sec.ai.bars || (lines ? lines * 2 : 8), seconds: 0,
        rhyme: fitRhyme(sec.ai.rhyme, lines), syllables: [], description: "", suggested: true };
    }
    sec.instrumental = sec.struct.instrumental;
    delete sec.ai;
  }
  return {
    logline: s(j?.logline, 600), perspective: s(j?.perspective), tone: s(j?.tone, 200), sections,
    hook_ideas: list(j?.hook_ideas, 6), word_bank: list(j?.word_bank, 24, 60), title_options: list(j?.title_options, 6, 80), avoid: list(j?.avoid, 6, 200),
  };
}

export function cleanDeeper(j, n) {
  const lines = (Array.isArray(j?.lines) ? j.lines : []).map((l) => ({ beat: s(l?.beat), image: s(l?.image, 200), end_word_ideas: list(l?.end_word_ideas, 4, 40) }))
    .filter((l) => l.beat).slice(0, Math.max(n || 0, 1) + 4);
  if (!lines.length) throw new Error("The AI didn't return any line ideas. Try again.");
  return { note: s(j?.note, 400), lines };
}

// ---------- hand-off text ----------

// One line for Lyricpad's "Topic / feel" field.
export function lyricpadTopic(idea, plan) {
  const bits = [`${idea.title}: ${idea.topic}`, idea.angle && `Angle: ${idea.angle}`, idea.hook && `Hook: ${idea.hook}`,
    plan?.tone ? `Tone: ${plan.tone}` : idea.theme && `Theme: ${idea.theme}`];
  return bits.filter(Boolean).join(". ").replace(/\.\./g, ".");
}

// Tempo and key for the structure's first line: the pasted structure, else Earprint's analysis, else the style prompt.
function tempoKey(structure, inputs = {}) {
  const ep = inputs.earprint || "", st = inputs.style || "";
  const bpm = structure?.bpm || /(?:^|\n)Tempo(?: \(estimated\))?:\s*(\d+(?:\.\d+)?)\s*BPM/i.exec(ep)?.[1] || /\b(\d{2,3})\s*BPM\b/i.exec(st)?.[1] || "";
  const key = structure?.key || /(?:^|\n)Key(?: \(estimated\))?:\s*([^(\n]+)/i.exec(ep)?.[1]?.trim() || /\b([A-G][#b♯♭]?\s+(?:major|minor))\b/i.exec(st)?.[1] || "";
  return { bpm, key };
}

const sentence = (t) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t && !/[.!?]$/.test(t) ? t + "." : t; };

/**
 * The plan as a song structure in GP Blueprint's copy format (gp-songtools/gp-blueprint docs/structure-format.md),
 * so Lyricpad's "Write a whole song from a structure" (and Idea Wizard itself) can read it. Section shapes come from
 * the pasted structure, else the AI's suggestions; the story, images and any line-by-line directions go in each
 * section's description, which Lyricpad passes to its lyric writer.
 */
export function structureText(plan, structure, inputs, deeper = {}) {
  const { bpm, key } = tempoKey(structure, inputs);
  const tempo = Number(bpm) || 120;
  const out = [];
  const head = [bpm && `${bpm} BPM`, key].filter(Boolean).join(", ");
  if (head) out.push(head);
  plan.sections.forEach((sec, n) => {
    const st = sec.struct || {}, lines = st.lines || 0;
    const bars = st.bars || (lines ? lines * 2 : 8);
    const secs = st.seconds || Math.round(bars * 4 * 60 / tempo);
    const desc = [st.suggested ? "" : st.description, `${lines ? "Story" : "Music"}: ${sentence(sec.beat)}`, sec.images.length && `Images: ${sec.images.join(", ")}.`];
    const d = deeper[n];
    if (d && lines) desc.push("Line by line: " + d.lines.slice(0, lines).map((l, k) => `${k + 1}) ${sentence(l.beat.replace(/[.!?]+$/, "") + (l.image ? ` (${l.image})` : "") + (l.end_word_ideas.length ? `, end words: ${l.end_word_ideas.join(", ")}` : ""))}`).join(" "));
    const shape = lines
      ? `${bars} bars, ${secs} secs, ${lines} lines.${st.rhyme ? ` Rhyme: ${st.rhyme}.` : ""}${st.syllables?.length ? ` Syllables: ${st.syllables.join(".")}.` : ""}`
      : `${bars} bars, ${secs} secs, instrumental.`;
    out.push(`${st.tag || sec.tag}\n${[shape, ...desc.filter(Boolean).map(sentence)].join(" ").replace(/\s+/g, " ").trim()}`);
  });
  return out.join("\n\n");
}

export function fullIdeaText(idea, plan, deeper = {}) {
  const out = [`# ${idea.title}`, "", ideaText(idea), `Why it fits: ${idea.why_it_fits}`];
  if (plan) {
    out.push("", "## Song plan", `Logline: ${plan.logline}`, `Perspective: ${plan.perspective}`, `Tone: ${plan.tone}`, "");
    plan.sections.forEach((sec, i) => {
      out.push(`${sec.tag}`, `  ${sec.beat}`);
      if (sec.images.length) out.push(`  Images: ${sec.images.join(", ")}`);
      const d = deeper[i];
      if (d) d.lines.forEach((l, n) => out.push(`  ${n + 1}. ${l.beat}${l.image ? ` (${l.image})` : ""}${l.end_word_ideas.length ? ` → ${l.end_word_ideas.join(" / ")}` : ""}`));
    });
    out.push("", `Hook ideas: ${plan.hook_ideas.join(" · ")}`, `Word bank: ${plan.word_bank.join(", ")}`, `Other titles: ${plan.title_options.join(" · ")}`, `Avoid: ${plan.avoid.join(" · ")}`);
  }
  return out.join("\n");
}
