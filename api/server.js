/* emty waitlist API.
   Single Railway service: serves the static coming soon site and
   POST /api/waitlist. No secrets in this file. Database access comes
   only from the DATABASE_URL environment variable, set by Railway.
   If DATABASE_URL is not set, the site still serves and waitlist
   signups return a clear error instead of crashing. */
var express = require("express");
var cors = require("cors");
var path = require("path");
var Pool = require("pg").Pool;

var PORT = parseInt(process.env.PORT || "3000", 10);
var PUBLIC_DIR = path.join(__dirname, "..");

var ALLOWED_ORIGINS = [
  "https://emty.health",
  "https://www.emty.health",
  "http://localhost:3000",
  "http://localhost:8080",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:8080",
];

var DISPOSABLE_DOMAINS = [
  "mailinator.com", "yopmail.com", "yopmail.fr", "tempmail.com",
  "temp-mail.org", "guerrillamail.com", "10minutemail.com",
  "sharklasers.com", "maildrop.cc", "getnada.com", "trashmail.com",
];

var app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "10kb" }));
app.use(cors({
  origin: function (origin, callback) {
    if (!origin) return callback(null, true);
    if (ALLOWED_ORIGINS.indexOf(origin) !== -1) return callback(null, true);
    return callback(new Error("Origin not allowed"));
  },
}));

/* In memory rate limits. 5 signups per IP per minute, and 5 per
   email per minute. The database unique constraint is the real
   duplicate guard. These limits only slow down bursts. */
var RATE_WINDOW_MS = 60 * 1000;
var RATE_MAX = 5;
var ipHits = new Map();
var emailHits = new Map();

function hitCount(store, key, now) {
  var times = (store.get(key) || []).filter(function (t) {
    return now - t < RATE_WINDOW_MS;
  });
  times.push(now);
  store.set(key, times);
  return times.length;
}

function normaliseEmail(raw) {
  var email = String(raw || "").trim().toLowerCase();
  var parts = email.split("@");
  if (parts.length !== 2) return email;
  var local = parts[0];
  var domain = parts[1];
  if (domain === "gmail.com" || domain === "googlemail.com") {
    local = local.split("+")[0].replace(/\./g, "");
    if (domain === "googlemail.com") domain = "gmail.com";
  } else {
    local = local.split("+")[0];
  }
  return local + "@" + domain;
}

function isDisposable(email) {
  var domain = email.split("@")[1] || "";
  return DISPOSABLE_DOMAINS.some(function (d) {
    return domain === d || domain.endsWith("." + d);
  });
}

/* Postgres pool, created only when DATABASE_URL is set. */
var pool = null;
var dbReady = false;
if (process.env.DATABASE_URL) {
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL.indexOf("localhost") === -1
      ? { rejectUnauthorized: false }
      : false,
    max: 5,
  });
  pool.on("error", function (err) {
    console.error("Postgres pool error", err.message);
    dbReady = false;
  });
}

function initDb() {
  if (!pool) return Promise.resolve(false);
  return pool.query(
    "CREATE TABLE IF NOT EXISTS waitlist_signups (" +
    "id SERIAL PRIMARY KEY, " +
    "email TEXT UNIQUE NOT NULL, " +
    "created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), " +
    "confirmed BOOLEAN NOT NULL DEFAULT FALSE, " +
    "source TEXT NOT NULL DEFAULT 'emty.health')"
  ).then(function () {
    dbReady = true;
    return true;
  }).catch(function (err) {
    console.error("Could not create waitlist table", err.message);
    dbReady = false;
    return false;
  });
}

function waitlistPosition(email) {
  return pool.query(
    "SELECT COUNT(*) AS n FROM waitlist_signups " +
    "WHERE created_at <= (SELECT created_at FROM waitlist_signups WHERE email = $1)",
    [email]
  ).then(function (res) {
    return parseInt(res.rows[0].n, 10);
  });
}

app.get("/health", function (req, res) {
  res.json({ ok: true, db: dbReady });
});

app.post("/api/waitlist", function (req, res) {
  var now = Date.now();
  var body = req.body || {};
  var rawEmail = body.email;
  var email = normaliseEmail(rawEmail);

  /* Honeypot: a filled company field means a bot. Reply with a
     generic success and store nothing, so the bot cannot tell. */
  if (body.company) {
    return res.json({ ok: true, already: false, position: null });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return res.status(400).json({ ok: false, error: "Please enter a valid email." });
  }
  if (isDisposable(email)) {
    return res.status(400).json({ ok: false, error: "That looks like a throwaway email. Please use an inbox you actually check." });
  }
  if (hitCount(ipHits, req.ip || "unknown", now) > RATE_MAX) {
    return res.status(429).json({ ok: false, error: "Too many tries just now. Please wait a minute and try again." });
  }
  if (hitCount(emailHits, email, now) > RATE_MAX) {
    return res.status(429).json({ ok: false, error: "Too many tries just now. Please wait a minute and try again." });
  }
  if (!pool || !dbReady) {
    return res.status(503).json({ ok: false, error: "The waitlist is not connected yet. Please check back soon." });
  }

  pool.query(
    "INSERT INTO waitlist_signups (email, source) VALUES ($1, $2) " +
    "ON CONFLICT (email) DO NOTHING RETURNING id, created_at",
    [email, "emty.health"]
  ).then(function (inserted) {
    if (inserted.rows.length > 0) {
      return waitlistPosition(email).then(function (position) {
        res.json({ ok: true, already: false, position: position });
      });
    }
    return waitlistPosition(email).then(function (position) {
      res.json({ ok: true, already: true, position: position });
    });
  }).catch(function (err) {
    console.error("Waitlist insert failed", err.message);
    res.status(500).json({ ok: false, error: "Something went wrong. Please try again." });
  });
});

/* Static site. This must come after the API routes above. */
app.use(express.static(PUBLIC_DIR));
app.get("/", function (req, res) {
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

initDb().then(function () {
  app.listen(PORT, "0.0.0.0", function () {
    console.log("emty website listening on port " + PORT + ", db ready: " + dbReady);
  });
});
