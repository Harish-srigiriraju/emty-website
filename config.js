/* emty waitlist config.
   FORM_ENDPOINT is a relative path. The Railway service serves
   the static site and the waitlist API from the same origin, so
   the form posts to /api/waitlist on emty.health itself.
   Do NOT put an API key or secret in this file. */
window.EMTY_CONFIG = {
  FORM_ENDPOINT: "/api/waitlist"
};
