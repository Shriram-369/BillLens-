import { LanguageSwitcher } from "./i18n";
import React, { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  NavLink,
  Routes,
  Route,
  useLocation,
  useNavigate,
  Navigate,
} from "react-router-dom";
import {
  ScanLine,
  Tags,
  ChevronDown,
  ArrowRight,
  ArrowUpRight,
  ShieldCheck,
  Moon,
  Sun,
  FileCheck2,
  Search,
  FileUp,
  ClipboardList,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { AppContext, api, base, useApp } from "./api";
import "@fontsource-variable/inter";
import "./style.css";
const Audit = lazy(() => import("./Audit")),
  Products = lazy(() => import("./Products")),
  Account = lazy(() => import("./Account"));
function Home() {
  const { demo } = useApp();
  return (
    <>
      <section className="hero">
        <div>
          <div className="eyebrow">
            <ShieldCheck /> Medical bill review
          </div>
          <h1>
            Your medical bill deserves a <em>second look.</em>
          </h1>
          <p>
            See what you paid for, spot repeated charges and compare medical
            prices. Get clear questions to take back to the hospital.
          </p>
          <div className="actions">
            <Link className="btn" to="/analyze">
              Analyze Your Bill <ArrowRight />
            </Link>
            <Link className="secondary" to="/check-price">
              <Search />
              Check Price
            </Link>
          </div>
          <button className="link mt-5" onClick={demo}>
            Try a sample bill <ArrowUpRight />
          </button>
        </div>
        <div className="sample">
          <div className="paper">
            <div className="row">
              <strong className="flex items-center gap-2">
                <img src="/logo.svg" width="27" />
                BillLens
              </strong>
              <small>Sample audit</small>
            </div>
            <div className="mt-6">Hospital bill</div>
            <h2 className="text-3xl">₹14,000</h2>
            <div className="stripe">
              <i />
              <i />
              <i />
              <i />
            </div>
            {["MRI Brain Plain", "Room charge", "CBC", "Nursing"].map(
              (s, i) => (
                <div className="row py-2" key={s}>
                  <span>
                    <i className={"dot d" + i} />
                    {s}
                  </span>
                  <strong>
                    {["₹7,500", "₹3,200", "₹650 × 2", "₹1,100"][i]}
                  </strong>
                </div>
              ),
            )}
            <div className="notice mt-4">
              <FileCheck2 /> CBC appears twice. Ask for both reports.
            </div>
          </div>
        </div>
      </section>
      <section className="py-10">
        <h2>How it works</h2>
        <div className="grid md:grid-cols-3 gap-5 mt-6">
          {[
            [
              FileUp,
              "Upload once",
              "Add the bill, estimate and supporting records together.",
            ],
            [
              ScanLine,
              "Check the charges",
              "We check calculations, repeated items and matching prices.",
            ],
            [
              ClipboardList,
              "Ask with evidence",
              "Open any line, review its source and download a clarification letter.",
            ],
          ].map(([I, n, s]) => (
            <article key={n}>
              <I className="accent" />
              <h3 className="mt-4">{n}</h3>
              <p>{s}</p>
            </article>
          ))}
        </div>
      </section>
      <div className="grid md:grid-cols-2 gap-6">
        <article>
          <h2>Look up a medical product</h2>
          <p>
            Search for a medicine, scan its label or compare supplies like
            sterile gloves and bandages.
          </p>
          <Link className="link" to="/check-price">
            Browse products <ArrowRight />
          </Link>
        </article>
        <article>
          <h2>Common questions</h2>
          {[
            [
              "Who sees my files?",
              "Audits are private to your account. Raw files expire under your retention setting. Extracted records stay until you delete them. Document AI is optional.",
            ],
            [
              "Does a flag mean I was overcharged?",
              "A flag is a question to check with your hospital. Benchmarks depend on the product, date and eligibility.",
            ],
            [
              "Do I need an account?",
              "Use Check Price freely. Sign in to upload medical records or save products.",
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </article>
      </div>
    </>
  );
}
function Auth({ action }) {
  const { setUser, health, notify } = useApp(),
    nav = useNavigate(),
    loc = useLocation(),
    {
      register,
      handleSubmit,
      formState: { isSubmitting },
    } = useForm();
  const title = {
    login: "Welcome back",
    register: "Create your account",
    "forgot-password": "Recover access",
    "reset-password": "Choose a password",
    "verify-email": "Verify email",
  }[action];
  const [error, set] = useState("");
  async function submit(data) {
    try {
      const user = await api("/auth/" + action, {
        ...data,
        token: loc.hash.slice(1),
      });
      if (user.id) {
        setUser(user);
        nav(loc.state?.back || "/account", { replace: true });
      } else {
        notify(
          action === "forgot-password"
            ? "Check your inbox if registered."
            : "Done. Please sign in.",
        );
        nav("/login");
      }
    } catch (e) {
      set(e.message);
    }
  }
  return (
    <article className="mx-auto max-w-md my-12">
      <h2>{title}</h2>
      <form className="stack mt-6" onSubmit={handleSubmit(submit)}>
        {action === "register" && (
          <label>
            Full name
            <input required {...register("name")} />
          </label>
        )}
        {["login", "register", "forgot-password"].includes(action) && (
          <label>
            Email
            <input required type="email" {...register("email")} />
          </label>
        )}
        {["login", "register", "reset-password"].includes(action) && (
          <label>
            Password
            <input
              required
              type="password"
              minLength="8"
              placeholder="At least 8 characters"
              {...register("password")}
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="btn" disabled={isSubmitting}>
          {action === "login" ? "Sign in" : title}
        </button>
        {health.google && (
          <a className="secondary" href={base + "/auth/google"}>
            Continue with Google
          </a>
        )}
        {action === "login" ? (
          <div className="row">
            <Link className="link" state={loc.state} to="/register">
              Create account
            </Link>
            <Link to="/forgot-password">Forgot password?</Link>
          </div>
        ) : (
          <Link className="link" state={loc.state} to="/login">
            Sign in
          </Link>
        )}
      </form>
    </article>
  );
}
function App() {
  const [user, setUser] = useState(),
    [health, healthSet] = useState({}),
    [msg, notify] = useState(""),
    [dark, theme] = useState(localStorage.theme === "dark");
  const loc = useLocation(),
    nav = useNavigate();
  useEffect(() => {
    api("/auth/session")
      .then((u) => (u.id ? u : u.refresh ? api("/auth/refresh", {}) : null))
      .then(setUser)
      .catch(() => setUser(null));
    api("/health")
      .then(healthSet)
      .catch(() => healthSet({ offline: true }));
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);
  useEffect(() => {
    if (msg) {
      const t = setTimeout(() => notify(""), 5000);
      return () => clearTimeout(t);
    }
  }, [msg]);
  const demo = async () => {
    if (!user) return nav("/login", { state: { back: "/analyze?demo=1" } });
    try {
      const a = await api("/audits/demo", {});
      nav("/audit/" + a.sessionId + "/processing");
    } catch (e) {
      notify(e.message);
    }
  };
  const guard = (el) =>
    user === undefined ? (
      <p>Opening account…</p>
    ) : user ? (
      el
    ) : (
      <Navigate
        replace
        to="/login"
        state={{ back: loc.pathname + loc.search }}
      />
    );
  return (
    <AppContext.Provider value={{ user, setUser, health, notify, demo }}>
      <header>
        <div className="wrap flex flex-wrap items-center">
          <Link className="logo" to="/">
            <img src="/logo.svg" width="36" />
            BillLens
          </Link>
          <nav>
            <Link
              className={
                /^\/(audit|analyze)/.test(loc.pathname) ? "active" : ""
              }
              to="/analyze"
            >
              <ScanLine />
              Analyze Your Bill
            </Link>
            <NavLink to="/check-price">
              <Tags />
              Check Price
            </NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <LanguageSwitcher />
            <button
              aria-label="Toggle theme"
              className="icon"
              onClick={() => theme(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            {user ? (
              <details key={loc.pathname} className="menu">
                <summary>
                  <b>{user.name[0]}</b>
                  <ChevronDown />
                </summary>
                <aside>
                  {[
                    "",
                    "audits",
                    "saved",
                    "family",
                    "expenses",
                    "settings",
                  ].map((p, i) => (
                    <Link key={p} to={"/account/" + p}>
                      {
                        [
                          "My Dashboard",
                          "My Audits",
                          "Saved Products",
                          "Family Profiles",
                          "Medical Expenses",
                          "Settings",
                        ][i]
                      }
                    </Link>
                  ))}
                  {user.admin && <Link to="/admin">Administration</Link>}
                  <button
                    onClick={async () => {
                      await sessionStorage.removeItem("billlens.prescription"), api("/auth/logout", {});
                      window.location.assign("/");
                    }}
                  >
                    Sign out
                  </button>
                </aside>
              </details>
            ) : (
              <>
                <Link to="/login">Sign in</Link>
                <Link className="btn hidden sm:inline-flex" to="/register">
                  Get started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        {health.offline && (
          <p role="alert">The server is offline. Check the API connection.</p>
        )}
        <Suspense fallback={<p>Loading…</p>}>
          <Routes>
            <Route path="/" element={<Home />} />
            {[
              "login",
              "register",
              "reset-password",
              "forgot-password",
              "verify-email",
            ].map((a) => (
              <Route
                path={"/" + a}
                key={a}
                element={<Auth key={a} action={a} />}
              />
            ))}
            <Route path="/analyze" element={guard(<Audit />)} />
            <Route
              path="/audit/:id/:page"
              element={guard(<Audit key={loc.pathname} />)}
            />
            <Route
              path="/check-price/*"
              element={<Products key={loc.pathname} />}
            />
            <Route
              path="/account/*"
              element={guard(<Account key={loc.pathname} />)}
            />
            <Route path="/admin" element={guard(<Account admin />)} />
            <Route
              path="*"
              element={<Link to="/">Page unavailable · Return home</Link>}
            />
          </Routes>
        </Suspense>
      </main>
      {msg && (
        <button className="toast" role="status" onClick={() => notify("")}>
          {msg}
        </button>
      )}
      <footer>
        <div className="wrap row">
          <b>BillLens</b>
          <span>Don’t just pay your medical bill. Understand it.</span>
        </div>
      </footer>
    </AppContext.Provider>
  );
}
createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
