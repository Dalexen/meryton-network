/* ===========================================================================
   app.js — the only scripting the Network pages need: an "Are you sure?"
   question before removing a name. Everything works without it.
   =========================================================================== */
(function () {
  'use strict';
  // Forms with data-confirm="question" ask before they submit.
  document.addEventListener('submit', function (e) {
    var q = e.target.getAttribute && e.target.getAttribute('data-confirm');
    if (q && !window.confirm(q)) e.preventDefault();
  });
}());
