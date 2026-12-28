/**
 * Variant B interactions: smooth apply CTAs, FAQ accordion, form helpers.
 * Kit's ck.5.js still owns the actual form POST.
 */
(function () {
  "use strict";

  function scrollToApply(event) {
    var link = event.target.closest("[data-academy-cta='apply']");
    if (!link) return;
    var target = document.getElementById("apply");
    if (!target) return;
    event.preventDefault();
    function go() {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    go();
    // Lazy images can change layout while the page is scrolling.
    window.setTimeout(go, 450);
    var first = target.querySelector("input, select, textarea");
    if (first) {
      window.setTimeout(function () {
        first.focus({ preventScroll: true });
      }, 700);
    }
  }

  function wireFaq() {
    var items = document.querySelectorAll(".vb-faq details");
    items.forEach(function (item) {
      item.addEventListener("toggle", function () {
        if (!item.open) return;
        items.forEach(function (other) {
          if (other !== item) other.open = false;
        });
      });
    });
  }

  function combineGoals(form) {
    var goals = form.querySelector("[data-academy-goals]");
    var bestTime = form.querySelector("[name='fields[best_time_to_call]']");
    if (!goals || !bestTime) return;
    var goalText = (goals.value || "").trim();
    if (!goalText) return;
    var timeText = (bestTime.value || "").trim();
    bestTime.value = timeText
      ? timeText + " | Athlete goals: " + goalText
      : "Athlete goals: " + goalText;
  }

  function wireForms() {
    document.querySelectorAll("form[data-academy-form]").forEach(function (form) {
      form.addEventListener("submit", function () {
        combineGoals(form);
      });
    });
  }

  document.addEventListener("click", scrollToApply);
  document.addEventListener("DOMContentLoaded", function () {
    wireFaq();
    wireForms();
  });
})();
