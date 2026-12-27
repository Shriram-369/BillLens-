const { User, Session } = require("../models/models");
const { fail, digest, token, z, text } = require("../utils/lib");
const jwt = require("jsonwebtoken"),
  bcrypt = require("bcryptjs"),
  { OAuth2Client } = require("google-auth-library");
const E = process.env,
  router = require("express").Router();
const email = z
    .email()
    .max(254)
    .transform((e) => e.toLowerCase()),
  password = z
    .string()
    .min(8)
    .max(72)
    .refine((s) => Buffer.byteLength(s) <= 72);
const cookie = {
  httpOnly: true,
  sameSite: "lax",
  secure: E.COOKIE_SECURE === "true" || E.NODE_ENV === "production",
  path: "/api",
};
const admin = (u) =>
  !!(u?.verified && E.ADMIN_EMAIL && u.email === E.ADMIN_EMAIL.toLowerCase());
const view = (u) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  verified: !!u.verified,
  admin: admin(u),
  preferences: u.preferences || {},
  saved: u.saved,
});
async function issue(u, res, existing) {
  const s = existing || new Session({ owner: u.id }),
    payload = { sub: u.id, sid: s.id, jti: token() };
  const sign = (k, d) =>
    jwt.sign(payload, k, { expiresIn: d, issuer: "billlens" });
  const a = sign(E.JWT_ACCESS_SECRET, E.ACCESS_TOKEN_EXPIRY || "15m"),
    r = sign(E.JWT_REFRESH_SECRET, E.REFRESH_TOKEN_EXPIRY || "7d");
  s.refresh = digest(r);
  s.expiry = new Date(jwt.decode(r).exp * 1000);
  await s.save();
  for (const [key, value] of [
    ["access", a],
    ["refresh", r],
  ])
    res.cookie(key, value, {
      ...cookie,
      expires: new Date(jwt.decode(value).exp * 1000),
    });
  return view(u);
}
async function identity(req, res, next) {
  const refresh = req.path === "/auth/refresh";
  const value = req.cookies[refresh ? "refresh" : "access"];
  if (!value) return next();
  let p;
  try {
    p = jwt.verify(
      value,
      refresh ? E.JWT_REFRESH_SECRET : E.JWT_ACCESS_SECRET,
      { issuer: "billlens", algorithms: ["HS256"] },
    );
  } catch {
    return next();
  }
  const session = await Session.findOne({
    _id: p.sid,
    owner: p.sub,
    expiry: { $gt: new Date() },
    ...(refresh ? { refresh: digest(value) } : {}),
  });
  if (session) {
    req.session = session;
    req.user = await User.findById(p.sub);
  }
  next();
}
const auth = (req, res, next) =>
  req.user ? next() : fail("Please sign in again.", 401);
const clear = (res) => {
  for (const k of ["access", "refresh"]) res.clearCookie(k, cookie);
};
async function send(u, action) {
  if (!E.SMTP_HOST || !E.EMAIL_FROM)
    fail("Email delivery is not configured.", 503);
  const code = token();
  u.token = digest(code);
  u.action = action;
  u.until = new Date(Date.now() + 1800000);
  await u.save();
  const transport = require("nodemailer").createTransport({
    host: E.SMTP_HOST,
    port: +E.SMTP_PORT || 587,
    secure: +E.SMTP_PORT === 465,
    auth: E.SMTP_USER
      ? { user: E.SMTP_USER, pass: E.SMTP_PASSWORD }
      : undefined,
  });
  await transport.sendMail({
    to: u.email,
    from: E.EMAIL_FROM,
    subject: "BillLens · " + action,
    text:
      "Open this link within 30 minutes.\n" +
      E.CLIENT_URL +
      "/" +
      action +
      "#" +
      code,
  });
}
router.post("/register", async ({ body }, res) => {
  const data = z.object({ name: text, email, password }).parse(body);
  const u = await User.create({
    ...data,
    hash: await bcrypt.hash(data.password, 12),
  });
  res.status(201).json(await issue(u, res));
});
router.post("/login", async ({ body }, res) => {
  const u = await User.findOne({ email: email.parse(body.email) });
  if (
    !u?.hash ||
    !(await bcrypt.compare(password.parse(body.password), u.hash))
  )
    fail("Invalid email or password.", 403);
  res.json(await issue(u, res));
});
router.get("/session", (req, res) =>
  res.json(req.user ? view(req.user) : { refresh: !!req.cookies.refresh }),
);
router.get("/me", auth, (req, res) => res.json(view(req.user)));
router.post("/refresh", auth, async (req, res) =>
  res.json(await issue(req.user, res, req.session)),
);
for (const route of ["logout", "logout-all"])
  router.post("/" + route, async (req, res) => {
    if (route === "logout-all") {
      if (!req.user) fail("Sign in again", 401);
      await Session.deleteMany({ owner: req.user.id });
    } else if (req.cookies.refresh)
      await Session.deleteOne({ refresh: digest(req.cookies.refresh) });
    clear(res);
    res.json({ ok: true });
  });
router.post("/send-verification", auth, async (req, res) => {
  await send(req.user, "verify-email");
  res.json({ ok: true });
});
router.post("/forgot-password", async ({ body }, res) => {
  if (!E.SMTP_HOST) fail("Email delivery is not configured.", 503);
  const u = await User.findOne({ email: email.parse(body.email) });
  if (u) await send(u, "reset-password");
  res.json({ ok: true });
});
for (const action of ["reset-password", "verify-email"])
  router.post("/" + action, async ({ body }, res) => {
    const update =
      action === "verify-email"
        ? { verified: true }
        : { hash: await bcrypt.hash(password.parse(body.password), 12) };
    const user = await User.findOneAndUpdate(
      {
        action,
        token: digest(text.parse(body.token)),
        until: { $gt: new Date() },
      },
      { $set: update, $unset: { token: 1, action: 1, until: 1 } },
    );
    if (!user) fail("This link is invalid or expired.");
    if (update.hash) {
      await Session.deleteMany({ owner: user.id });
      clear(res);
    }
    res.json({ ok: true });
  });
router.post("/change-password", auth, async ({ user, body }, res) => {
  if (!user.hash || !(await bcrypt.compare(String(body.current), user.hash)))
    fail("Check current password or use email reset.");
  user.hash = await bcrypt.hash(password.parse(body.password), 12);
  user.token = undefined;
  await user.save();
  await Session.deleteMany({ owner: user.id });
  clear(res);
  res.json({ ok: true });
});
const google = new OAuth2Client(
  E.GOOGLE_CLIENT_ID,
  E.GOOGLE_CLIENT_SECRET,
  E.GOOGLE_CALLBACK_URL,
);
router.get("/google", (req, res) => {
  if (!E.GOOGLE_CLIENT_SECRET) fail("Google sign-in is not configured.", 503);
  const state = token();
  res.cookie("oauth", state, { ...cookie, maxAge: 600000 });
  res.redirect(
    google.generateAuthUrl({ scope: ["openid", "email", "profile"], state }),
  );
});
router.get("/google/callback", async (req, res) => {
  if (!req.cookies.oauth || req.cookies.oauth !== req.query.state)
    fail("Invalid sign-in request.");
  res.clearCookie("oauth", cookie);
  const { tokens } = await google.getToken(String(req.query.code));
  const info = (
    await google.verifyIdToken({
      idToken: tokens.id_token,
      audience: E.GOOGLE_CLIENT_ID,
    })
  ).getPayload();
  if (!info.email_verified) fail("Use a verified email.");
  const addr = email.parse(info.email);
  let u = await User.findOne({ email: addr });
  if (u && u.googleId !== info.sub)
    fail("Please use your original sign-in method.");
  if (!u)
    u = await User.create({
      name: info.name || addr,
      email: addr,
      googleId: info.sub,
      verified: true,
    });
  await issue(u, res);
  res.redirect(E.CLIENT_URL + "/account");
});
module.exports = { router, auth, identity, view, admin, clear, email };
