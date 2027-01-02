// The browser sends this header once the person has ticked the AI processing box.
module.exports = (req) =>
  String(process.env.REQUIRE_AI_CONSENT).toLowerCase() !== "true" || req.get("X-AI-Consent") === "yes";
