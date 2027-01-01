import assert from "node:assert/strict";
import test from "node:test";

import {
  capabilityCoverage,
  missingRequiredCapabilities,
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
    /cannot turn off Groq yet/
  );
  assert.match(
    validateProviderToggle(mandatoryOnly, "pollinations", false) ?? "",
    /cannot turn off Pollinations yet/
  );
  assert.match(
    validateProviderToggle(mandatoryOnly, "pexels", false) ?? "",
    /cannot turn off Pexels yet/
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
    /cannot turn off/
  );
  const altGone = [...mandatoryOnly, state("gemini", false, true)];
  assert.match(
    validateProviderToggle(altGone, "groq", false) ?? "",
    /cannot turn off/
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
    /cannot handle/
  );
  assert.match(
    validateRoutingAssignment(states, "voice", "openai") ?? "",
    /Connect .* first/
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
    /background music is pinned to it/
  );
});

test("missing capabilities honour alternatives and on/off", () => {
  // Groq off but Gemini on: text is covered, nothing missing.
  assert.deepEqual(
    missingRequiredCapabilities([
      state("groq", true, false),
      state("gemini"),
      state("pollinations"),
      state("pexels", true, false),
      state("pixabay"),
    ]),
    []
  );
  // Only text connected: image and footage reported, in order.
  assert.deepEqual(missingRequiredCapabilities([state("gemini")]), [
    "image",
    "footage",
  ]);
  // Connected but switched off does not count as coverage.
  assert.deepEqual(
    missingRequiredCapabilities([
      state("groq", true, false),
      state("pollinations"),
      state("pexels"),
    ]),
    ["text"]
  );
});
