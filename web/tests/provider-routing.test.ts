import assert from "node:assert/strict";
import test from "node:test";

import {
  capabilityCoverage,
  requiredCapabilitiesCovered,
  validateProviderToggle,
  validateRoutingAssignment,
  type ProviderState,
} from "../src/lib/ai-providers/routing-core.ts";

const state = (
  provider: string,
  connected = true,
  isEnabled = true
): ProviderState => ({ provider, connected, isEnabled });

const mandatoryOnly = [state("groq"), state("pollinations"), state("pexels")];

test("mandatory provider cannot turn off without alternative", () => {
  assert.match(
    validateProviderToggle(mandatoryOnly, "groq", false) ?? "",
    /Groq abhi off nahi kar sakte/
  );
  assert.match(
    validateProviderToggle(mandatoryOnly, "pollinations", false) ?? "",
    /Pollinations abhi off nahi kar sakte/
  );
  assert.match(
    validateProviderToggle(mandatoryOnly, "pexels", false) ?? "",
    /Pexels abhi off nahi kar sakte/
  );
});

test("mandatory provider can turn off when alternative connected + on", () => {
  const withAlts = [
    ...mandatoryOnly,
    state("gemini"),
    state("stability"),
    state("pixabay"),
  ];
  assert.equal(validateProviderToggle(withAlts, "groq", false), null);
  assert.equal(
    validateProviderToggle(withAlts, "pollinations", false),
    null
  );
  assert.equal(validateProviderToggle(withAlts, "pexels", false), null);
});

test("alternative that is off or disconnected does not count", () => {
  const altOff = [...mandatoryOnly, state("gemini", true, false)];
  assert.match(
    validateProviderToggle(altOff, "groq", false) ?? "",
    /off nahi kar sakte/
  );
  const altGone = [...mandatoryOnly, state("gemini", false, true)];
  assert.match(
    validateProviderToggle(altGone, "groq", false) ?? "",
    /off nahi kar sakte/
  );
});

test("optional voice/music providers can always turn off", () => {
  const states = [...mandatoryOnly, state("elevenlabs"), state("openai")];
  assert.equal(
    validateProviderToggle(states, "elevenlabs", false),
    null
  );
  assert.equal(validateProviderToggle(states, "openai", false), null);
  assert.equal(validateProviderToggle(states, "groq", true), null);
});

test("coverage and workspace unlock follow capabilities", () => {
  assert.equal(requiredCapabilitiesCovered(mandatoryOnly), true);
  const groqOffWithGemini = [
    state("groq", true, false),
    state("gemini"),
    state("pollinations"),
    state("pexels"),
  ];
  assert.equal(requiredCapabilitiesCovered(groqOffWithGemini), true);
  assert.equal(capabilityCoverage(groqOffWithGemini).text, true);
  const noFootage = [state("groq"), state("pollinations")];
  assert.equal(requiredCapabilitiesCovered(noFootage), false);
});

test("routing assignment validation", () => {
  const states = [...mandatoryOnly, state("gemini"), state("elevenlabs")];
  assert.equal(
    validateRoutingAssignment(states, "script", "gemini"),
    null
  );
  assert.equal(validateRoutingAssignment(states, "script", null), null);
  assert.match(
    validateRoutingAssignment(states, "script", "pexels") ?? "",
    /nahi kar sakta/
  );
  assert.match(
    validateRoutingAssignment(states, "voice", "openai") ?? "",
    /pehle connect karo/
  );
  assert.equal(
    validateRoutingAssignment(states, "voice", "elevenlabs"),
    null
  );
});

test("ElevenLabs required for music but not for unlock", () => {
  assert.equal(requiredCapabilitiesCovered(mandatoryOnly), true);
  assert.equal(capabilityCoverage(mandatoryOnly).music, false);
  const withEleven = [...mandatoryOnly, state("elevenlabs")];
  assert.equal(capabilityCoverage(withEleven).music, true);
  // Off allowed when music not pinned to it
  assert.equal(validateProviderToggle(withEleven, "elevenlabs", false), null);
  assert.equal(validateProviderToggle(withEleven, "elevenlabs", false, {}), null);
  // Blocked while sole music provider and music pinned to it
  assert.match(
    validateProviderToggle(withEleven, "elevenlabs", false, { music: "elevenlabs" }) ?? "",
    /Background music isi par pin hai/
  );
});
