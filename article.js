/* Measure a reading opportunity using viewport geometry and foreground time. */
(function () {
  function observeArticle(body) {
    let visibleLongEnough = false;
    let timer;
    function checkDepth() {
      if (!visibleLongEnough || document.hidden) return;
      const bounds = body.getBoundingClientRect();
      if (bounds.top + bounds.height / 2 > window.innerHeight) return;
      window.removeEventListener("scroll", checkDepth);
      document.removeEventListener("visibilitychange", startTimer);
      window.aismallbizguruAnalytics.track("article_engaged");
    }
    function startTimer() {
      window.clearTimeout(timer);
      visibleLongEnough = false;
      if (!document.hidden) {
        timer = window.setTimeout(function () {
          visibleLongEnough = true;
          checkDepth();
        }, 30000);
      }
    }
    window.addEventListener("scroll", checkDepth, { passive: true });
    document.addEventListener("visibilitychange", startTimer);
    startTimer();
  }

  const body = document.querySelector("[data-editorial-body]");
  if (body && window.aismallbizguruAnalytics) observeArticle(body);
}());
