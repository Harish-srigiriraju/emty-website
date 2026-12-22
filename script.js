(function () {
  var DISPOSABLE_DOMAINS = [
    "mailinator.com", "yopmail.com", "yopmail.fr", "tempmail.com",
    "temp-mail.org", "guerrillamail.com", "10minutemail.com",
    "sharklasers.com", "maildrop.cc", "getnada.com", "trashmail.com"
  ];
  var MAX_PER_MINUTE = 3;
  var RATE_KEY = "emty_waitlist_times";
  var SEEN_KEY = "emty_waitlist_emails";

  function getTimes() {
    try { return JSON.parse(localStorage.getItem(RATE_KEY) || "[]"); } catch (e) { return []; }
  }
  function getSeen() {
    try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"); } catch (e) { return []; }
  }
  function normalise(email) {
    return String(email || "").trim().toLowerCase();
  }
  function isDisposable(email) {
    var domain = normalise(email).split("@")[1] || "";
    return DISPOSABLE_DOMAINS.some(function (d) {
      return domain === d || domain.endsWith("." + d);
    });
  }

  document.querySelectorAll("[data-waitlist-form]").forEach(function (form) {
    var status = form.querySelector("[data-status]");
    var button = form.querySelector("button[type=submit]");
    var input = form.querySelector("input[name=email]");
    var honeypot = form.querySelector("input[name=company]");

    function say(message, isError) {
      status.textContent = message;
      status.classList.toggle("error", !!isError);
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var email = normalise(input.value);

      if (honeypot && honeypot.value) { return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        say("Please enter a valid email.", true);
        return;
      }
      if (isDisposable(email)) {
        say("That looks like a throwaway email. Please use an inbox you actually check.", true);
        return;
      }
      var now = Date.now();
      var times = getTimes().filter(function (t) { return now - t < 60000; });
      if (times.length >= MAX_PER_MINUTE) {
        say("Too many tries just now. Please wait a minute and try again.", true);
        return;
      }
      var seen = getSeen();
      if (seen.indexOf(email) !== -1) {
        say("You are already on the waitlist. We will email you when emty launches.", false);
        return;
      }

      var endpoint = (window.EMTY_CONFIG && window.EMTY_CONFIG.FORM_ENDPOINT) || "";
      if (!endpoint) {
        say("The waitlist is not connected yet. Please check back soon.", true);
        return;
      }

      button.disabled = true;
      say("Joining the waitlist…");
      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email, company: honeypot ? honeypot.value : "" })
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) { throw new Error(data.error || "Request failed"); }
          return data;
        });
      }).then(function (data) {
        times.push(now);
        localStorage.setItem(RATE_KEY, JSON.stringify(times));
        seen.push(email);
        localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
        var position = data.position || data.count || "";
        if (data.already) {
          say(position ? ("You are already on the waitlist. Your waitlist spot is " + position + ".") : "You are already on the waitlist. We will email you when emty launches.");
        } else {
          say(position ? ("You are in. Your waitlist spot is " + position + ".") : "You are in. We will email you when emty launches.");
        }
        form.reset();
      }).catch(function (err) {
        say(err && err.message ? err.message : "Something went wrong. Please try again.", true);
      }).finally(function () {
        button.disabled = false;
      });
    });
  });
})();
